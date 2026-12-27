import { expect, test } from 'vitest';
import { TILES, doraFrom, isGold, isPrismatic, isRed, kindName, kindOf, type TileId } from '../../src/engine/tiles';
import { doraIndicators, replacementTile, shuffledWall, uraIndicators } from '../../src/engine/wall';

test('136 distinct tiles, four of each of the 34 kinds', () => {
  expect(new Set(TILES).size).toBe(136);
  const counts = new Map<number, number>();
  for (const tile of TILES) counts.set(kindOf(tile), (counts.get(kindOf(tile)) ?? 0) + 1);
  expect(counts.size).toBe(34);
  expect([...counts.values()].every((n) => n === 4)).toBe(true);
  for (const tile of TILES) expect(tile.startsWith(kindName(kindOf(tile)))).toBe(true);
});

test('the 17 special tiles replace ordinary copies', () => {
  expect(TILES.filter(isRed).sort()).toEqual(['3mr', '3pr', '3sr', '5mr', '5pr', '5sr', '5zr', '7zr']);
  expect(TILES.filter(isGold).sort()).toEqual(['4zg', '5mg', '5pg', '5sg', '6zg', '7mg', '7pg', '7sg']);
  expect(TILES.filter(isPrismatic)).toEqual(['5px']);
  const ordinary = (name: string) => TILES.filter((t) => t.startsWith(name) && 'abcd'.includes(t[2]!)).length;
  expect(['3m', '5m', '5p', '7s', '4z', '1z', '9m'].map(ordinary)).toEqual([3, 2, 1, 3, 3, 4, 4]);
});

test('an indicator points to the next kind, within its own group', () => {
  const next = (tile: TileId) => kindName(doraFrom(tile));
  expect((['1ma', '9pa', '8sa', '1za', '4zg', '5za', '7zr'] as const).map(next)).toEqual([
    ...['2m', '1p', '9s', '2z', '1z', '6z', '5z'],
  ]);
});

test('a wall depends only on the seed and the deal, and holds every tile once', () => {
  const wall = shuffledWall('seed', 3);
  expect(shuffledWall('seed', 3)).toEqual(wall);
  expect(shuffledWall('seed', 4)).not.toEqual(wall);
  expect(shuffledWall('other', 3)).not.toEqual(wall);
  expect([...wall].sort()).toEqual([...TILES].sort());
});

test('shuffles are even: over many deals, each place sees each kind about equally often', () => {
  const deals = 3400;
  const first = new Array<number>(34).fill(0);
  const last = new Array<number>(34).fill(0);
  for (let deal = 0; deal < deals; deal++) {
    const wall = shuffledWall('even', deal);
    first[kindOf(wall[0]!)]! += 1;
    last[kindOf(wall[135]!)]! += 1;
  }
  // The expected count is 100 with a standard deviation of 10. Six deviations never happen by chance.
  for (const count of [...first, ...last]) expect(Math.abs(count - 100)).toBeLessThan(60);
});

test('replacement tiles and indicators have their own places in the dead wall', () => {
  const wall = shuffledWall('seed', 0);
  const used = [
    ...[0, 1, 2, 3].map((kan) => replacementTile(wall, kan)),
    ...doraIndicators(wall, 4),
    ...uraIndicators(wall, 4),
  ];
  expect([...used].sort()).toEqual(wall.slice(122).sort());
  expect(doraIndicators(wall, 0)).toHaveLength(1);
});
