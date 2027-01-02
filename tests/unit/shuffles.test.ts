/** Every deal can be traced: a fixed id for its order, a line in the log once its hand is over, and a report. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TILES, type TileId } from '../../src/engine/tiles';
import { shuffleId, shuffledWall } from '../../src/engine/wall';
import { Room } from '../../src/server/room';
import { shuffleLog, type DealRecord } from '../../src/server/shuffle-log';
import { ShuffleCounter, chiSquareTail, dealText, findDeals, parseLog, statisticsText } from '../../src/server/shuffle-report';
import { SEATS } from '../../src/shared/seats';
import { inPlace } from '../support/draw';

describe('the id', () => {
  test('is fixed for an order: it never changes, whatever version of the game reads an old log', () => {
    // Both values were worked out by a separate program, which had the shuffle written again from its description.
    expect(shuffleId(TILES)).toBe('f185-5fe2-6e61');
    expect(shuffleId(shuffledWall('seed', 3))).toBe('6302-58e6-714e');
  });

  test('changes when any two tiles change places, also two copies of the same kind', () => {
    const swapped = [...TILES];
    [swapped[0], swapped[1]] = [swapped[1]!, swapped[0]!];
    expect(shuffleId(swapped)).not.toBe(shuffleId(TILES));
    const ids = Array.from({ length: 2_000 }, (_, deal) => shuffleId(shuffledWall('many', deal)));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

/** A room with a running match whose players never answer. Time is a number here. */
function running(recordDeal: (record: DealRecord) => void) {
  let now = 1_000_000;
  const room = new Room('abcdefghijkm', { now: () => now, newMatch: () => ({ seed: 'traced' }), drawSeats: inPlace, recordDeal });
  for (const seat of SEATS) room.claim(seat, `P${seat}`);
  const act = (seat: 0 | 1 | 2 | 3, action: { type: 'set_ready'; ready: boolean } | { type: 'start_match' }) =>
    room.apply(seat, { v: 1, seat, epoch: room.epoch, seq: room.nextSeq(seat), ...action });
  for (const seat of SEATS) act(seat, { type: 'set_ready', ready: true });
  act(0, { type: 'start_match' });
  const wait = (ms: number) => ((now += ms), room.expire());
  return { room, wait, table: () => room.view(2).table! };
}

describe('the log', () => {
  let folder: string;
  beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), 'akakin-log-'))));
  afterEach(() => rmSync(folder, { recursive: true }));

  test('gets a deal when its hand is over and not before, with the id that everybody saw', () => {
    const records: DealRecord[] = [];
    const { room, wait, table } = running((record) => records.push(record));
    const seen: string[] = [];
    for (let i = 0; i < 5_000 && room.phase === 'table'; i++) {
      const { shuffleId: id, result } = table();
      for (const seat of SEATS) expect(room.view(seat).table!.shuffleId).toBe(id);
      if (seen.at(-1) !== id) seen.push(id);
      expect(records).toHaveLength(result ? seen.length : seen.length - 1);
      wait(5_000);
    }
    expect(room.phase).toBe('over');
    expect(seen.length).toBeGreaterThan(3);
    expect(records.map((record) => record.id)).toEqual(seen);
    records.forEach((record, deal) => {
      expect(record).toMatchObject({ room: 'abcdefghijkm', match: 1, deal: deal + 1 });
      expect(record.tiles).toEqual(shuffledWall('traced', deal));
    });
    expect(records[0]).toMatchObject({ time: new Date(1_000_000).toISOString(), round: 0, dealer: 0, honba: 0 });
    expect(new Set(records.map((record) => record.time)).size).toBe(records.length);
    room.close();
    expect(records).toHaveLength(seen.length);
  });

  test('gets the unfinished hand when the server stops, once', () => {
    const records: DealRecord[] = [];
    const { room, table } = running((record) => records.push(record));
    room.close();
    room.close();
    expect(records.map((record) => record.id)).toEqual([table().shuffleId]);
  });

  test('is a file with one line for each deal, and never holds the seed', () => {
    const path = join(folder, 'new', 'shuffles.jsonl');
    const { wait, room } = running(shuffleLog(path));
    while (room.phase === 'table') wait(30_000);
    const text = readFileSync(path, 'utf8');
    expect(text).not.toMatch(/traced|seed/);
    const { records, broken } = parseLog(text);
    expect(broken).toBe(0);
    expect(records.length).toBe(text.trimEnd().split('\n').length);
    for (const record of records) expect(shuffleId(record.tiles)).toBe(record.id);
  });

  test('may fail without disturbing the game, and says so once', () => {
    const complain = vi.spyOn(console, 'error').mockImplementation(() => {});
    writeFileSync(join(folder, 'file'), '');
    const { wait, room } = running(shuffleLog(join(folder, 'file', 'shuffles.jsonl')));
    while (room.phase === 'table') wait(30_000);
    expect(room.phase).toBe('over');
    expect(complain).toHaveBeenCalledTimes(1);
    complain.mockRestore();
  });
});

describe('the report', () => {
  const record = (tiles: TileId[], id = shuffleId(tiles)): DealRecord => ({
    ...{ id, time: '2026-12-27T18:00:00.000Z', room: 'abcdefghijkm', match: 1, deal: 1, round: 0, dealer: 2, honba: 1, tiles },
  });

  test('prints a deal with every special tile in its place', () => {
    // In hand order the first 13 tiles are 1m to 4m, and the last 14 are the dragons and two 北.
    const text = dealText(record([...TILES]));
    expect(text).toContain('東西 round, hand 3, 1 honba');
    expect(text).toContain('The order matches its id.');
    expect(text).toMatch(/東 hand {3}1m {2}1m {2}1m {2}1m {2}2m {2}2m {2}2m {2}2m {2}3mR 3m {2}3m {2}3m {2}4m/);
    expect(text).toMatch(/Red 3 man +東 hand\n/);
    expect(text).toMatch(/Golden Pei +draw 69\n/);
    expect(text).toMatch(/Shiro Pocchi +replacement 3\n/);
    expect(text).toMatch(/Golden Hatsu +dora indicator 2\n/);
    expect(text).toMatch(/Aka Chun +dora indicator 4\n/);
    expect(dealText(record([...TILES], '0000-0000-0000'))).toContain('WARNING');
  });

  test('finds deals by a whole id or by its beginning, and leaves out damaged lines', () => {
    const lines = [0, 1, 2].map((deal) => JSON.stringify(record(shuffledWall('log', deal))));
    const { records, broken } = parseLog(`${lines[0]}\n${lines[1]!.slice(0, 90)}\n{"tiles":["1ma"]}\n${lines[2]}\n`);
    expect([records.length, broken]).toEqual([2, 2]);
    const { id } = records[1]!;
    expect(findDeals(records, id)).toEqual([records[1]]);
    expect(findDeals(records, id.replaceAll('-', '').slice(0, 6).toUpperCase())).toEqual([records[1]]);
    expect(findDeals(records, 'zzzz')).toEqual([]);
  });

  test('chi-square tails match the usual tables', () => {
    for (const [value, degrees, p] of [[11.07, 5, 0.05], [20.515, 5, 0.001], [4.351, 5, 0.5], [124.342, 100, 0.05], [4611.4, 4455, 0.05]] as const) {
      expect(chiSquareTail(value, degrees)).toBeCloseTo(p, 3);
    }
  });

  const count = (walls: Iterable<TileId[]>) => {
    const counter = new ShuffleCounter();
    for (const wall of walls) counter.add(wall);
    return counter.statistics();
  };
  const deals = (n: number, wall = (deal: number) => shuffledWall('diverse', deal)) => Array.from({ length: n }, (_, deal) => wall(deal));

  test('finds nothing unusual in the shuffle of the game', () => {
    const result = count(deals(4_000));
    expect(result).toMatchObject({ deals: 4_000, repeats: 0 });
    expect(Math.abs(result.samePlaces.z)).toBeLessThan(4);
    for (const { p } of [result.kinds, ...result.specials.map((s) => s.test)]) expect(p).toBeGreaterThan(0.0005);
    for (const { zones } of result.specials) expect(zones.reduce((a, b) => a + b)).toBe(4_000);
    expect(statisticsText(result)).not.toContain('UNUSUAL');
  });

  test('sees repeated orders, tiles that stay in place, and a special tile that favours one hand', () => {
    expect(count([TILES, shuffledWall('a', 0), TILES].map((wall) => [...wall])).repeats).toBe(1);
    const stuck = count(deals(200, (deal) => shuffledWall('b', deal >> 1)));
    expect(stuck.repeats).toBe(100);
    expect(stuck.samePlaces.z).toBeGreaterThan(100);
    const favoured = count(
      deals(400, (deal) => {
        const wall = shuffledWall('c', deal);
        const at = wall.indexOf('5pg');
        // In every third deal the dealer gets the gold 5 pin.
        if (deal % 3 === 0) [wall[at], wall[0]] = [wall[0]!, wall[at]!];
        return wall;
      }),
    );
    expect(favoured.specials.filter(({ test }) => test.p! < 0.001).map(({ tile }) => tile)).toEqual(['5pg']);
    expect(statisticsText(favoured)).toMatch(/Gold 5 pin .*UNUSUAL/);
  });

  test('does not judge a handful of deals', () => {
    const few = count(deals(20));
    expect(few.kinds.p).toBeNull();
    expect(few.specials.every(({ test }) => test.p === null)).toBe(true);
    expect(statisticsText(few)).toContain('not judged, needs 53 deals');
    expect(statisticsText(count([]))).toContain('Deals: 0.');
  });
});
