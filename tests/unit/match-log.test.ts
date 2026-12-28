/** The match log: written hand by hand, every change in it is found, and its export tells nothing that a seat did not know. */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { HandResult } from '../../src/engine/types';
import { PLAIN_IN_TRAINING } from '../../src/engine/tiles';
import { digestOf, matchLog, type FinalLine, type HandLine, type LogLine } from '../../src/server/match-log';
import { exportMatch, parseMatch, replay, summary } from '../../src/server/match-report';
import { Room } from '../../src/server/room';
import { SEATS } from '../../src/shared/seats';
import { caller, sensible } from '../support/players';
import { NAMES, ROOM_ID, recordMatch } from '../support/record';
import { checkExport } from '../support/replays';

let folder: string;
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), 'akakin-matches-'))));
afterEach(() => rmSync(folder, { recursive: true }));

const texts = () => readdirSync(folder).sort().map((name) => readFileSync(join(folder, name), 'utf8'));

function recorded(seed: number, hands?: number): string {
  recordMatch({ match: { seed: `log-${seed}` }, seed, choose: sensible, ...(hands ? { hands } : {}) }, { recordMatch: matchLog(folder) });
  const [text] = texts();
  rmSync(folder, { recursive: true });
  mkdirSync(folder);
  return text!;
}

describe('the file', () => {
  test('gets each hand when it is over and not before', () => {
    let checks = 0;
    const { ends } = recordMatch({ match: { seed: 'timing' }, seed: 1, choose: sensible }, { recordMatch: matchLog(folder) }, (room) => {
      const lines = texts()[0]!.trimEnd().split('\n').map((line) => JSON.parse(line) as LogLine);
      const over = room.view(0).table!.result !== null;
      // One line for the match, and one for each hand before this one.
      const hands = lines.filter((line) => line.type === 'hand');
      const deals = new Set(hands.map((hand) => hand.deal));
      expect(hands).toHaveLength(deals.size);
      expect(lines[0]).toMatchObject({ type: 'match', names: [...NAMES], room: ROOM_ID, match: 1 });
      const playing = room.view(0).table!.shuffleId;
      if (!over && playing !== last) dealt += 1;
      last = playing;
      expect(hands).toHaveLength(over ? dealt : dealt - 1);
      checks += 1;
    });
    expect(ends.length).toBeGreaterThan(3);
    expect(checks).toBeGreaterThan(300);
    expect(readdirSync(folder)).toEqual([expect.stringMatching(/^2031-04-06T07-\d\d-\d\d-zyxwvutsrqpn-1\.jsonl$/)]);
  });
  let last = '';
  let dealt = 0;

  test('tells who made each action and how long it took', () => {
    const makers = new Set<string>();
    for (let seed = 20; seed < 24; seed++) {
      for (const { actions } of parseMatch(recorded(seed)).hands) {
        for (const { by, ms } of actions) {
          makers.add(by);
          expect(ms).toBeGreaterThanOrEqual(0);
          expect(ms).toBeLessThanOrEqual(25_000);
          if (by === 'riichi') expect(ms).toBeGreaterThanOrEqual(1_000);
          if (by === 'clock') expect(ms).toBeGreaterThanOrEqual(5_000);
        }
      }
    }
    expect([...makers].sort()).toEqual(['clock', 'player', 'riichi']);
  });

  test('marks the hand in which the server stopped, and has no standings then', () => {
    const { hands, final } = parseMatch(recorded(5, 3));
    expect(hands.map((hand) => hand.result === null)).toEqual([false, false, true]);
    expect(hands[2]!.actions.length).toBeGreaterThan(0);
    expect(final).toBeNull();
  });

  test('may fail without disturbing the game, says so once, and is complete again when the disk is', () => {
    const complain = vi.spyOn(console, 'error').mockImplementation(() => {});
    const blocked = join(folder, 'blocked');
    writeFileSync(blocked, '');
    let steps = 0;
    const { room } = recordMatch({ match: { seed: 'disk' }, seed: 4, choose: sensible }, { recordMatch: matchLog(blocked) }, () => {
      if ((steps += 1) === 60) rmSync(blocked);
    });
    expect(room.phase).toBe('over');
    expect(complain).toHaveBeenCalledTimes(1);
    complain.mockRestore();
    const [name] = readdirSync(blocked);
    replay(parseMatch(readFileSync(join(blocked, name!), 'utf8')));
  });

  test('is announced in the room only if there is one', () => {
    expect(new Room(ROOM_ID, { recordMatch: matchLog(folder) }).view(null).recorded).toBe(true);
    expect(new Room(ROOM_ID).view(null).recorded).toBe(false);
  });
});

describe('a change is found', () => {
  let text: string;
  beforeEach(() => void (text = recorded(5)));

  /** Change the lines, and work out the digests again, as somebody who knows this program could. */
  function forged(change: (hands: HandLine[], final: FinalLine) => void): string {
    const { header, hands, final } = parseMatch(text);
    change(hands, final!);
    let digest = '';
    return [header, ...hands, final!].map((line) => JSON.stringify({ ...line, digest: (digest = digestOf(line, digest)) })).join('\n');
  }
  const verdict = (changed: string) => {
    try {
      replay(parseMatch(changed));
      return 'the same';
    } catch (error) {
      return (error as Error).message;
    }
  };

  test('nothing is wrong with the file itself', () => {
    expect(verdict(text)).toBe('the same');
    expect(verdict(forged(() => {}))).toBe('the same');
  });

  test('by the digests: an action, a tile that nobody drew, a result, a time, a missing or an extra line', () => {
    const lines = text.trimEnd().split('\n');
    const edited = (edit: (line: string) => string) => [lines[0], edit(lines[1]!), ...lines.slice(2)].join('\n');
    const damaged = /^line 2 was changed or is damaged$/;
    const ordinary = /("type":"discard","tile":"\d[mpsz])a"/;
    expect(lines[1]).toMatch(ordinary);
    expect(verdict(edited((line) => line.replace(ordinary, '$1b"')))).toMatch(damaged);
    const { wall } = parseMatch(text).hands[0]!;
    // The last two places are the fifth indicators, which need four kans.
    expect(verdict(edited((line) => line.replace(`"${wall[134]}","${wall[135]}"]`, `"${wall[135]}","${wall[134]}"]`)))).toMatch(damaged);
    expect(verdict(edited((line) => line.replace(/"points":\[(\d+)/, '"points":[1$1')))).toMatch(damaged);
    expect(verdict(edited((line) => line.replace(/"ms":(\d+)/, '"ms":1$1')))).toMatch(damaged);
    expect(verdict([lines[0], ...lines.slice(2)].join('\n'))).toMatch(damaged);
    expect(verdict([...lines.slice(0, 2), lines[1], ...lines.slice(2)].join('\n'))).toMatch(/^line 3 was changed/);
    expect(verdict(text.slice(0, -40))).toMatch(/is damaged$/);
  });

  test('by playing again: results, points, chips, standings, walls and actions, even with new digests', () => {
    const result = (change: (result: HandResult) => void) => verdict(forged(([hand]) => change(hand!.result!)));
    expect(result((r) => void (r.points[0]! += 100))).toBe('hand 1: the result is different');
    expect(result((r) => void (r.chipTotals[0]! += 1))).toBe('hand 1: the result is different');
    expect(result((r) => void (r.reason = 'four-winds'))).toBe('hand 1: the result is different');
    expect(verdict(forged((_, final) => void (final.standings[0]!.total += 1000)))).toBe('the final standings are different');
    expect(verdict(forged(([hand]) => void (hand!.wall[0] = hand!.wall[1]!)))).toBe('hand 1: the wall is not a set of 136 tiles');
    expect(verdict(forged(([hand]) => void (hand!.wall = [...hand!.wall].reverse())))).toMatch(/^hand 1: /);
    expect(verdict(forged(([hand]) => void hand!.actions.splice(3, 1)))).toMatch(/^hand 1: /);
    expect(verdict(forged(([hand]) => void hand!.actions.pop()))).toMatch(/^hand 1: /);
    expect(verdict(forged(([hand]) => void (hand!.actions[0]!.by = 'riichi')))).toBe('hand 1: action 1 was not made by "riichi"');
    expect(verdict(forged((hands) => void (hands[1]!.honba += 1)))).toBe('hand 2: the round, dealer, honba or sticks are different');
    expect(verdict(forged((hands) => void hands.pop()))).toBe('the final standings come too early');
  });
});

describe('the export', () => {
  test.each([
    ['sensible players', sensible, 30, {}],
    ['players who call a lot', caller, 40, {}],
    ['the training deck', sensible, 50, { plain: PLAIN_IN_TRAINING }],
  ])('shows each seat only what it could see: %s', { timeout: 60_000 }, (_, choose, from, options) => {
    const types = new Set<string>();
    for (let seed = from; seed < from + 3; seed++) {
      recordMatch({ match: { ...options, seed: `export-${seed}` }, seed, choose }, { recordMatch: matchLog(folder) });
      const text = texts().at(-1)!;
      const { decisions, hands } = checkExport(text);
      for (const { events } of hands) for (const event of events) types.add(event.type);

      // For each seat, the changes of all hands add up to the end of the match.
      const { final } = parseMatch(text);
      for (const { seat, place, total, points, chips } of final!.standings) {
        const own = decisions.filter((line) => line.seat === seat);
        for (const { outcome } of own) expect(outcome).toMatchObject({ place, total });
        const changes = hands.map((hand, i) => (hands[i + 1]?.points ?? hand.result.points)[seat]! - hand.points[seat]!);
        for (const { hand, outcome } of own) expect(outcome.points).toBe(changes[hand - 1]);
        expect(25_000 + changes.reduce((a, b) => a + b, 0)).toBe(points);
        expect(hands.at(-1)!.result.chipTotals[seat]).toBe(chips);
      }
    }
    expect([...types]).toEqual(expect.arrayContaining(['deal', 'draw', 'discard', 'chi', 'pon', 'dora', 'end']));
  });

  test('leaves out a hand that was not finished, and then has no standings', () => {
    const text = recorded(10, 4);
    const [match, ...lines] = exportMatch(parseMatch(text));
    expect(match).toMatchObject({ type: 'match', standings: null });
    expect(lines.filter((line) => line.type === 'hand').map((line) => line.hand)).toEqual([1, 2, 3]);
    for (const line of lines) if (line.type === 'decision') expect(line.outcome).toMatchObject({ place: null, total: null });
    checkExport(text);
  });

  test('has the calls with their tiles, and the events up to a decision end where the view is', () => {
    const { decisions, hands } = checkExport(recorded(7));
    for (const { view, events, hand } of decisions) {
      const before = hands[hand - 1]!.events.slice(0, events);
      const discards = SEATS.map((seat) => before.filter((event) => event.type === 'discard' && event.seat === seat).length);
      expect(view.players.map((player) => player.discards.length)).toEqual(discards);
      for (const player of view.players) {
        const last = before.findLast((event) => 'tiles' in event && event.seat === player.seat);
        if (last && 'tiles' in last) expect(player.melds).toContainEqual({ type: last.type, tiles: last.tiles, called: last.called, from: last.from });
      }
      const kans = before.filter((event) => event.type === 'dora').length;
      expect(before.filter((event) => event.type === 'draw' && !event.rinshan)).toHaveLength(70 - kans - view.remaining);
    }
  });
});

test('the list names the players in their final order', () => {
  const { header, hands, final } = parseMatch(recorded(8));
  const text = summary({ header, hands, final });
  const names = final!.standings.map(({ seat }) => NAMES[seat]);
  expect(text).toMatch(new RegExp(`${hands.length} hands  1\\. ${names[0]} .*${names[1]}.*${names[2]}.*${names[3]}`));
  expect(summary({ header, hands, final: null })).toContain('not finished');
});
