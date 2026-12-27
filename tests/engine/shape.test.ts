import { describe, expect, test } from 'vitest';
import type { Meld } from '../../src/engine/scoring/types';
import { countKinds, isComplete, isStandardShape, waits, winningCompletions } from '../../src/engine/shape';
import { TILES, isSpecial, kindName, type TileId } from '../../src/engine/tiles';
import { seededRandom } from '../support/players';

/** `123m 5pr`: a tile without a copy is any free one, ordinary copies first. */
function tiles(text: string): TileId[] {
  const names = [...text.matchAll(/([1-9]+)([mpsz])([rgx]?)/g)].flatMap(([, ranks, suit, copy]) =>
    [...ranks!].map((rank) => rank + suit + copy),
  );
  const free = new Set<TileId>([...TILES].sort((a, b) => Number(isSpecial(a)) - Number(isSpecial(b))));
  for (const name of names) free.delete(name as TileId);
  return names.map((name) => {
    if (name.length === 3) return name as TileId;
    const tile = [...free].find((t) => t.startsWith(name))!;
    free.delete(tile);
    return tile;
  });
}
const waitNames = (text: string, melds: Meld[] = []) => waits(tiles(text), melds).map(kindName).join(' ');
const pon: Meld = { type: 'pon', tiles: tiles('111z'), called: '1za', from: 0 };

describe('waits', () => {
  test.each([
    ['123m456p789s11z23s', '1s 4s'],
    ['123m456p789s1122z', '1z 2z'],
    ['123m456p789s1z234s', '1z'],
    ['1112345678999m', '1m 2m 3m 4m 5m 6m 7m 8m 9m'],
    ['19m19p19s1234567z', '1m 9m 1p 9p 1s 9s 1z 2z 3z 4z 5z 6z 7z'],
    ['119m19p19s123456z', '7z'],
    ['1133m5577p2244s6z', '6z'],
    ['147m258p369s1234z', ''],
  ])('%s waits for %s', (hand, expected) => expect(waitNames(hand)).toBe(expected));

  test('Kansai Chiitoi: four identical tiles are two pairs', () => {
    expect(waitNames('1111m3355p2244s6z')).toBe('6z');
    // The third copy also waits to become two pairs.
    expect(waitNames('111m335577p2244s')).toBe('1m');
  });

  test('a fifth copy is never a wait', () => {
    // 1111m would pair up with a fifth 1m only.
    expect(waitNames('1111m234567p888s')).toBe('');
    expect(waitNames('1111m234567p', [{ ...pon, tiles: tiles('888s') }])).toBe('');
  });

  test('a held Aka Chun is a Chun or any five, in an open hand too', () => {
    expect(waitNames('123m456p789s11z3s7zr')).toBe('4s');
    // As 5s: 4567899s waits for 3s (345 678), 6s (456 678) and 9s (456 789).
    expect(waitNames('123m456p4678s99s7zr')).toBe('3s 6s 9s');
    expect(waitNames('123m44p6s7zr234p', [pon])).toBe('4s 7s');
    // Four sets and the Aka Chun: each of its faces waits for its own pair. As 5s it also gives 2s with 345s.
    expect(waitNames('123m456p789s234s7zr')).toBe('5m 5p 2s 5s 7z');
  });

  test('a melded Aka Chun is only a Chun', () => {
    const chun: Meld = { type: 'pon', tiles: tiles('77z7zr'), called: '7za', from: 0 };
    expect(waitNames('123m44p6s234p1s', [chun])).toBe('');
    expect(waitNames('123m44p67s234p', [chun])).toBe('5s 8s');
  });
});

describe('the winning tile', () => {
  const faces = (hand: string, winningTile: TileId, method: 'tsumo' | 'ron', melds: Meld[] = []) => [
    ...new Set(
      winningCompletions({ concealed: tiles(hand), melds, winningTile, method, riichi: null }).map((c) => kindName(c.winAs)),
    ),
  ];
  const closed = '123m456p789s11z46s';
  const open = '123m456p22z46s';

  test('a drawn Aka Chun is any five, but a discarded one is only a Chun', () => {
    expect(faces(closed, '7zr', 'tsumo')).toEqual(['5s']);
    expect(faces(closed, '7zr', 'ron')).toEqual([]);
    expect(faces('123m456p789s11z77z', '7zr', 'ron')).toEqual(['7z']);
    expect(faces(open, '7zr', 'tsumo', [pon])).toEqual(['5s']);
  });

  test('Shiro Pocchi is wild only when a closed tenpai hand draws it', () => {
    expect(faces(closed, '5zr', 'tsumo')).toEqual(['5s']);
    expect(faces(closed, '5zr', 'ron')).toEqual([]);
    expect(faces(open, '5zr', 'tsumo', [pon])).toEqual([]);
    expect(faces('123m456p789s23s11z', '5zr', 'tsumo')).toEqual(['1s', '4s']);
    expect(faces('147m258p369s1234z', '5zr', 'tsumo')).toEqual([]);
    expect(faces('123m456p789s11z55z', '5zr', 'ron')).toEqual(['5z']);
  });

  test('the Golden Hatsu is wild only when an open tenpai hand draws it', () => {
    expect(faces(open, '6zg', 'tsumo', [pon])).toEqual(['5s']);
    expect(faces(open, '6zg', 'ron', [pon])).toEqual([]);
    expect(faces(closed, '6zg', 'tsumo')).toEqual([]);
    const ankan: Meld = { type: 'ankan', tiles: tiles('1111z'), called: null, from: null };
    expect(faces(open, '6zg', 'tsumo', [ankan])).toEqual([]);
    expect(faces(open, '5zr', 'tsumo', [ankan])).toEqual(['5s']);
  });
});

test('built hands are complete, and the fast check agrees with a plain search', () => {
  const random = seededRandom(1);
  const plain = (c: number[], sets: number, pair: boolean): boolean => {
    const i = c.findIndex((n) => n > 0);
    if (i < 0) return sets === 0 && pair;
    const use = (ks: number[], rest: () => boolean) => {
      for (const k of ks) c[k]! -= 1;
      const ok = ks.every((k) => c[k]! >= 0) && rest();
      for (const k of ks) c[k]! += 1;
      return ok;
    };
    return (
      (!pair && use([i, i], () => plain(c, sets, true))) ||
      use([i, i, i], () => plain(c, sets - 1, pair)) ||
      (i < 27 && i % 9 <= 6 && use([i, i + 1, i + 2], () => plain(c, sets - 1, pair)))
    );
  };
  let complete = 0;
  for (let n = 0; n < 20_000; n++) {
    // Few kinds, so that many hands are complete or nearly so.
    const counts = countKinds([]);
    const base = Math.floor(random() * 3) * 9;
    for (let held = 0; held < 14; ) {
      const kind = random() < 0.9 ? base + Math.floor(random() * 9) : 27 + Math.floor(random() * 7);
      if (counts[kind]! < 4) (counts[kind]! += 1), (held += 1);
    }
    const expected = plain([...counts], 4, false);
    if (expected) complete += 1;
    expect(isStandardShape(counts)).toBe(expected);
    if (expected) expect(isComplete(counts, [])).toBe(true);
  }
  expect(complete).toBeGreaterThan(200);
});
