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
import { COPIED, JUNK, rig, type Deal } from '../support/deal';
import { caller, sensible, type Style } from '../support/players';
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
          expect(ms).toBeLessThanOrEqual(28_000);
          if (by === 'riichi') expect(ms).toBeGreaterThanOrEqual(1_000);
          if (by === 'clock') expect(ms).toBeGreaterThanOrEqual(8_000);
        }
      }
    }
    expect([...makers].sort()).toEqual(['clock', 'player', 'riichi']);
  });

  test('has the time that the room has chosen', () => {
    const timeLimit = { action: 60, reserve: 100 };
    recordMatch({ match: { seed: 'log-1' }, seed: 1, choose: sensible, hands: 1 }, { recordMatch: matchLog(folder), timeLimit });
    expect(parseMatch(texts()[0]!).header.timeLimit).toEqual(timeLimit);
  });

  test('has the extra round and whether the room wanted it, so that both kinds of matches can be played again', () => {
    // Nobody has 30,000 points after the last hand of this match. A change in scoring may need another seed.
    const play = (extraRound: boolean) => {
      const { ends } = recordMatch({ match: { seed: 'log-26' }, seed: 26, choose: sensible }, { recordMatch: matchLog(folder), extraRound });
      const [text] = texts();
      rmSync(folder, { recursive: true });
      mkdirSync(folder);
      const record = parseMatch(text!);
      expect(record.header.extraRound).toBe(extraRound);
      expect(exportMatch(record)[0]).toMatchObject({ type: 'match', extraRound });
      return { ends, text: text! };
    };
    const [on, off] = [play(true), play(false)];
    const last = off.ends.at(-1)!;
    expect(last).toMatchObject({ round: 1, dealer: 3, result: { last: true } });
    expect(Math.max(...last.points)).toBeLessThan(30_000);
    expect(on.ends[off.ends.length - 1]).toMatchObject({ round: 1, dealer: 3, points: last.points, result: { last: false } });
    expect(on.ends.at(-1)).toMatchObject({ round: 2, dealer: 0, result: { last: true } });
    expect(Math.max(...on.ends.at(-1)!.points)).toBeGreaterThanOrEqual(30_000);

    // A changed choice is found, even with correct digests.
    let before = '';
    const lines = on.text.trimEnd().split('\n').map((line) => {
      const { digest: _, ...content } = JSON.parse(line) as LogLine & { digest: string };
      if (content.type === 'match') content.extraRound = false;
      before = digestOf(content as LogLine, before);
      return JSON.stringify({ ...content, digest: before });
    });
    expect(() => replay(parseMatch(lines.join('\n')))).toThrow('hand');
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

/** Change the lines, and work out the digests again, as somebody who knows this program could. */
function forge(text: string, change: (hands: HandLine[], final: FinalLine) => void): string {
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

/** A whole match: everybody discards what they draw in the first hand, unless `first` chooses, and then plays as usual. */
function rigged(deal: Deal, first: Style = () => undefined as never): string {
  let shuffle: string | null = null;
  const choose: Style = (view, random) => {
    shuffle ??= view.shuffleId;
    if (view.shuffleId !== shuffle || view.result) return sensible(view, random);
    return first(view, random) ?? view.decision!.actions.find((action) => (view.drawn ? action.type === 'discard' && action.tile === view.drawn : action.type === 'pass'))!;
  };
  recordMatch({ match: { seed: 'rigged', firstWall: rig(deal) }, seed: 60, choose }, { recordMatch: matchLog(folder) });
  return texts()[0]!;
}

describe('a Maneman, which the server claims', () => {
  const claimed = { seat: 2, ms: 0, by: 'maneman', action: { type: 'maneman' } };
  const pays = { reason: 'maneman', special: [{ seat: 2, from: 0, limit: 'mangan' }] };

  test('is recorded right after the discard, replayed and exported', () => {
    const text = rigged({ ...COPIED, hands: [...JUNK] });
    const [hand] = parseMatch(text).hands;
    expect(hand!.actions.at(-2)).toMatchObject({ seat: 2, action: { type: 'discard' } });
    expect(hand!.actions.at(-1)).toEqual(claimed);
    expect(hand!.result).toMatchObject(pays);
    expect(verdict(text)).toBe('the same');
    const { decisions, hands } = checkExport(text);
    expect(hands[0]!.events.at(-1)).toEqual({ type: 'end', reason: 'maneman' });
    expect(hands[0]!.result).toMatchObject(pays);
    // The player did not choose it, so it is nothing to learn from.
    expect(decisions.filter(({ hand, view, choice }) => hand === 1 && view.decision!.actions[choice]!.type === 'maneman')).toEqual([]);
  });

  test.each([
    ['is settled after somebody passed on a Ron', false, pays],
    ['comes after a Ron on the same discard', true, { reason: 'win', wins: [{ seat: 1, from: 2 }] }],
  ])('%s', (_, taken, result) => {
    const text = rigged(COPIED, ({ decision, players }) =>
      taken && players[2]!.discards.length === 6 ? decision!.actions.find((action) => action.type === 'ron')! : (undefined as never));
    const [hand] = parseMatch(text).hands;
    expect(hand!.actions.at(-2)).toEqual(claimed);
    expect(hand!.actions.at(-1)).toMatchObject({ seat: 1, action: { type: taken ? 'ron' : 'pass' } });
    expect(hand!.result).toMatchObject(result);
    expect(verdict(text)).toBe('the same');
    checkExport(text);
  });

  test('cannot be left out, or be somebody else\'s doing', () => {
    const text = rigged(COPIED);
    const { length } = parseMatch(text).hands[0]!.actions;
    const changed = (change: (actions: HandLine['actions']) => void) => verdict(forge(text, ([hand]) => change(hand!.actions)));
    expect(changed((actions) => void actions.splice(-2, 1))).toBe(`hand 1: action ${length - 1} was not made by "player"`);
    expect(changed((actions) => void (actions.at(-2)!.by = 'player'))).toBe(`hand 1: action ${length - 1} was not made by "player"`);
    expect(changed((actions) => void (actions.at(-2)!.action = { type: 'pass' }))).toBe(`hand 1: action ${length - 1} is not a Maneman`);
    expect(changed((actions) => void (actions[0]!.by = 'maneman'))).toBe('hand 1: action 1 was not made by "maneman"');
  });
});

test('an Open Riichi is recorded, replayed and exported with the tiles that it shows, and without its wait', () => {
  // East waits for 4s and 7s with 5s 6s.
  const deal: Deal = { hands: ['234678m234p56s88s', JUNK[1], JUNK[2], '147m369p28s12367z'], draws: '9m 1p 9p 9s', bury: '44477s7sg' };
  const text = rigged(deal, ({ decision }) => decision!.actions.find((action) => action.type === 'riichi' && action.open)!);
  expect(parseMatch(text).hands[0]!.actions[0]).toMatchObject({ seat: 0, action: { type: 'riichi', open: true } });
  expect(verdict(text)).toBe('the same');
  expect(text).not.toContain('waits');

  const { decisions, hands } = checkExport(text);
  expect(hands[0]!.events.find((event) => event.type === 'riichi')).toEqual({ type: 'riichi', seat: 0, open: true, shown: ['5sa', '6sa'] });
  const later = decisions.filter(({ hand, events }) => hand === 1 && events > 3);
  expect(new Set(later.map(({ seat }) => seat)).size).toBeGreaterThanOrEqual(3);
  for (const { view } of later) expect(view.players.map(({ shown }) => shown)).toEqual([['5sa', '6sa'], null, null, null]);
});

test('a file of the first format is refused, and not called wrong', () => {
  const [header, ...lines] = recorded(5).trimEnd().split('\n').map((line) => JSON.parse(line) as LogLine & { digest?: string });
  let digest = '';
  const old = [{ ...header!, format: 1 } as typeof header, ...lines].map((line) => {
    const { digest: _, ...content } = line!;
    return JSON.stringify({ ...content, digest: (digest = digestOf(content as LogLine, digest)) });
  });
  expect(verdict(old.join('\n'))).toBe('the format 1 is unknown, this program reads 2');
});

describe('a change is found', () => {
  let text: string;
  beforeEach(() => void (text = recorded(5)));

  const forged = (change: Parameters<typeof forge>[1]) => forge(text, change);

  test('nothing is wrong with the file itself', () => {
    expect(verdict(text)).toBe('the same');
    expect(verdict(forged(() => {}))).toBe('the same');
  });

  test('a match of older rules is named as such, even if all constants are the same', () => {
    const match = parseMatch(text);
    expect(() => replay({ ...match, header: { ...match.header, rulesVersion: match.header.rulesVersion - 1 } })).toThrow('it was played with other rules (version 1)');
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
    // This match reaches a fourth hand. A change in the clock may need another seed.
    const text = recorded(11, 4);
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
