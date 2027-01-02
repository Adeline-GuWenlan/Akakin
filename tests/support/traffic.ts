/** Everything the server sent to each window, and a check that every message holds only what that seat may see. */
import { isDeepStrictEqual } from 'node:util';
import type { MatchState } from '../../src/engine/types';
import { viewFor } from '../../src/engine/view';
import type { ServerMessage } from '../../src/shared/protocol';
import type { Seat } from '../../src/shared/seats';
import { checkText, tilesIn } from './leaks';

/**
 * Every field that a message may have, written down by hand and not taken from the types. `[]` stands for any place in a
 * list. A new field fails the check until somebody has decided that it is safe.
 */
const FIELDS = new Set(
  [
    'v type now room',
    'roomId phase epoch seats boxes players you mayRenew ai recorded extraRound timeLimit table'.replace(/\w+/g, 'room.$&'),
    'action reserve'.replace(/\w+/g, 'room.timeLimit.$&'),
    'seat name ai ready connected host newLinks'.replace(/\w+/g, 'room.seats[].$&'),
    'you shuffleId round roundWinds dealer honba bets remaining doraIndicators active players hand drawn furiten decision events result final clock'.replace(/\w+/g, 'room.table.$&'),
    'seat wind points chips concealedCount hasDrawn melds discards riichi stick shown'.replace(/\w+/g, 'room.table.players[].$&'),
    'type tiles called from'.replace(/\w+/g, 'room.table.players[].melds[].$&'),
    'tile drawn riichi calledBy'.replace(/\w+/g, 'room.table.players[].discards[].$&'),
    'id actions'.replace(/\w+/g, 'room.table.decision.$&'),
    'type tile tiles open'.replace(/\w+/g, 'room.table.decision.actions[].$&'),
    'no list'.replace(/\w+/g, 'room.table.events.$&'),
    'type seat tile open indicator reason'.replace(/\w+/g, 'room.table.events.list[].$&'),
    'freeUntil deadline reserve'.replace(/\w+/g, 'room.table.clock.$&'),
    'reason wins special shown honba bets pointDeltas pointLines chips chipDeltas points chipTotals last'.replace(/\w+/g, 'room.table.result.$&'),
    'seat from concealed melds winningTile result uraIndicators'.replace(/\w+/g, 'room.table.result.wins[].$&'),
    'type tiles called from'.replace(/\w+/g, 'room.table.result.wins[].melds[].$&'),
    'wilds winAs yaku dora han fu limit yakuman liable basePoints pointDeltas chips'.replace(/\w+/g, 'room.table.result.wins[].result.$&'),
    'tile as'.replace(/\w+/g, 'room.table.result.wins[].result.wilds[].$&'),
    'id han yakuman'.replace(/\w+/g, 'room.table.result.wins[].result.yaku[].$&'),
    'id han'.replace(/\w+/g, 'room.table.result.wins[].result.dora[].$&'),
    'id deltas'.replace(/\w+/g, 'room.table.result.wins[].result.chips[].$&'),
    'seat from limit'.replace(/\w+/g, 'room.table.result.special[].$&'),
    'seat tiles'.replace(/\w+/g, 'room.table.result.shown[].$&'),
    'id deltas'.replace(/\w+/g, 'room.table.result.pointLines[].$&'),
    'id deltas'.replace(/\w+/g, 'room.table.result.chips[].$&'),
    'standings',
    'seat place points overReturn placeBonus chips chipPoints total'.replace(/\w+/g, 'room.table.final.standings[].$&'),
  ]
    .join(' ')
    .replace(' standings ', ' room.table.final.standings ')
    .split(' '),
);

function* fieldsOf(value: unknown, path = ''): Generator<string> {
  if (Array.isArray(value)) for (const item of value) yield* fieldsOf(item, `${path}[]`);
  else if (value !== null && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) {
      const name = path ? `${path}.${key}` : key;
      yield name;
      yield* fieldsOf(inner, name);
    }
  }
}

const keysOf = (message: object) => Object.keys(message).sort().join(' ');

export interface TrafficSummary {
  messages: number;
  byType: Record<string, number>;
  /** Codes of refused messages. */
  refused: string[];
}

/**
 * `received` holds the raw messages of each seat in order, over all of its connections, and null for a seat without a window. `states` are the true states of
 * the matches that were played, in order. Each view must be the one that seat may see now, or the next one: nothing may
 * come early, late, or for somebody else.
 */
export function checkTraffic(received: readonly (readonly string[] | null)[], states: readonly MatchState[]): TrafficSummary {
  const summary: TrafficSummary = { messages: 0, byType: {}, refused: [] };
  const credentials = received.map((texts) =>
    (texts ?? []).map((text) => JSON.parse(text) as ServerMessage).flatMap((m) => (m.type === 'seated' ? [m.credential] : m.type === 'seat_link' ? [m.secret] : [])),
  );
  received.forEach((texts, index) => {
    if (!texts) return;
    const seat = index as Seat;
    const views: { view: unknown; state: MatchState }[] = [];
    for (const state of states) {
      const view: unknown = JSON.parse(JSON.stringify(viewFor(state, seat)));
      if (!isDeepStrictEqual(view, views.at(-1)?.view)) views.push({ view, state });
    }
    let at = -1;
    for (const text of texts) {
      const message = JSON.parse(text) as ServerMessage;
      const fail = (why: string) => {
        throw new Error(`Seat ${seat}: ${why}\n${text.slice(0, 2000)}`);
      };
      summary.messages += 1;
      summary.byType[message.type] = (summary.byType[message.type] ?? 0) + 1;
      if (credentials.some((list, owner) => owner !== seat && list.some((c) => text.includes(c)))) fail('sees a credential of another seat');

      if (message.type === 'seated') {
        if (keysOf(message) !== 'credential nextSeq roomId seat type v' || message.seat !== seat) fail('is not seated correctly');
      } else if (message.type === 'rejected') {
        if (!['code message nextSeq type v', 'code message type v'].includes(keysOf(message))) fail('gets more than a refusal');
        if (tilesIn(text).size > 0 || /furiten|yaku|wait/i.test(text)) fail('gets a reason in a refusal');
        summary.refused.push(message.code);
      } else if (message.type === 'room') {
        for (const field of fieldsOf(message)) if (!FIELDS.has(field)) fail(`gets the unknown field ${field}`);
        if (credentials[seat]!.some((c) => text.includes(c))) fail('gets its credential in a room message');
        const { table, you } = message.room;
        if (table === null) continue;
        if (you !== seat || table.you !== seat) fail('gets the view of somebody else');
        const { clock, ...view } = table;
        if ((clock === null) !== (view.decision === null)) fail('gets a clock without a decision');
        if (at < 0 || !isDeepStrictEqual(view, views[at]!.view)) at += 1;
        if (!isDeepStrictEqual(view, views[at]?.view)) fail(`gets something else than its view number ${at}`);
        // The room id is random, and a part of it may read like a tile.
        checkText(text.replaceAll(message.room.roomId, 'room'), views[at]!.state, seat);
      } else if (message.type === 'seat_link') {
        if (keysOf(message) !== 'local seat secret type v') fail('gets more than the link of a seat');
      } else if (message.type === 'public_address') {
        if (keysOf(message) !== 'origin type v') fail('gets more than the public address');
      } else fail(`gets an unexpected ${message.type} message`);
    }
    if (at !== views.length - 1) throw new Error(`Seat ${seat} got ${at + 1} of ${views.length} views.`);
  });
  return summary;
}
