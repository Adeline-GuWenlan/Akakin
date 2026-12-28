/** Which tiles an Open Riichi shows. */
import { describe, expect, test } from 'vitest';
import type { Meld } from '../../src/engine/scoring/types';
import { kanKeepsRiichiHand, shownTiles, waits } from '../../src/engine/shape';
import { TILES, isSpecial, kindName, kindOf, sortTiles, type TileId } from '../../src/engine/tiles';
import { tiles } from '../support/deal';
import { waitsOf } from '../support/plain-waits';
import { seededRandom } from '../support/players';
import { randomWin } from '../support/random-hands';

const names = (shown: readonly TileId[]) => shown.map((tile) => (isSpecial(tile) ? tile : tile.slice(0, 2))).join(' ');
const show = (hand: string, melds: Meld[] = []) => names(shownTiles(tiles(hand), melds));
const waitNames = (hand: string) => waits(tiles(hand), []).map(kindName).join(' ');

const ORPHANS = '1m 9m 1p 9p 1s 9s 1z 2z 3z 4z 5z 6z 7z';
test.each([
  ['123m456p789m99p68s', '6s 8s', '7s'],
  ['123m456p99m23456s', '2s 3s 4s 5s 6s', '1s 4s 7s'],
  ['123m99p23456789s', '2s 3s 4s 5s 6s', '1s 4s 7s'],
  ['123m456p789s2288s', '2s 2s 8s 8s', '2s 8s'],
  ['123m456p789s111z5s', '5s', '5s'],
  ['123m456p789m2345s', '2s 3s 4s 5s', '2s 5s'],
  ['123m456p789m3334s', '3s 3s 3s 4s', '2s 4s 5s'],
  ['123m456p2223456s', '2s 2s 2s 3s 4s 5s 6s', '1s 3s 4s 6s 7s'],
  ['123m99p22334455s', '9p 9p 2s 2s 3s 3s 4s 4s 5s 5s', '9p 2s 5s'],
  ['1133m5577p2299s5z', '5z', '5z'],
  ['19m19p19s1234567z', ORPHANS, ORPHANS],
  ['119m19p19s123456z', `1m ${ORPHANS.replace(' 7z', '')}`, '7z'],
])('%s shows %s', (hand, shown, wait) => {
  // The rows use ordinary copies as far as there are any.
  expect(shownTiles(tiles(hand), []).map((tile) => tile.slice(0, 2)).join(' ')).toBe(shown);
  expect(waitNames(hand)).toBe(wait);
});

describe('special tiles', () => {
  test('an Aka Chun is shown if the wait needs it as a five', () => {
    expect(show('123m456p789s11z3s7zr')).toBe('3s 7zr');
    expect(show('123m456p4678s99s7zr')).toBe('4s 6s 7s 8s 7zr');
    expect(show('123m456p789s234s7zr')).toBe('2s 3s 4s 7zr');
  });

  test('an Aka Chun stays hidden if the rest explains the wait', () => {
    expect(show('123m456p4s6s7zr99s68m')).toBe('6m 8m');
    expect(show('123m456p77z7zr99s68m')).toBe('6m 8m');
  });

  test('ordinary copies go before red, gold and prismatic ones', () => {
    // 45567p waits for 3p 6p. One of the fives stays hidden, with 6p 7p.
    expect(show('123m789s99s4p5pr5p67p')).toBe('4p 5p');
    expect(show('123m789s99s4p5px5pg67p')).toBe('4p 5pg');
  });

  test('a kind of which the player holds all four is no wait of the shown tiles', () => {
    const kan: Meld = { type: 'ankan', tiles: tiles('2222s'), called: null, from: null };
    expect(show('123m456p99m34s', [kan])).toBe('3s 4s');
    expect(waits(tiles('123m456p99m34s'), [kan]).map(kindName)).toEqual(['5s']);
  });
});

/** Ready closed hands of all kinds, and what they show. */
function* readyHands(seed: number, hands: number) {
  const random = seededRandom(seed);
  for (let n = 0; n < hands; ) {
    const win = randomWin(random, { special: true });
    const [concealed, melds] = [win.concealed, [...win.melds]];
    if (melds.some((meld) => meld.type !== 'ankan') || waits(concealed, melds).length === 0) continue;
    n += 1;
    yield { concealed, melds, shown: shownTiles(concealed, melds) };
  }
}

test('what is shown explains every wait, and nothing smaller does: compared with a brute-force search', { timeout: 60_000 }, () => {
  const sizes = new Set<number>();
  const seen = { choices: 0, shownWild: 0, hiddenWild: 0, kans: 0 };
  for (const { concealed, melds, shown } of readyHands(1, 150)) {
    const what = `${concealed.join(' ')} shows ${shown.join(' ')}`;
    const all = [...waitsOf(concealed, melds)].sort().join();
    const special = shown.filter(isSpecial).length;
    expect(shown, what).toEqual(sortTiles(shown));
    expect(new Set(shown).size, what).toBe(shown.length);
    let found = false;
    // Parts with the same tiles in another order of equal copies need only one look.
    const looked = new Set<string>();
    for (let part = 1; part < 1 << concealed.length; part++) {
      const open = concealed.filter((_, i) => part & (1 << i));
      if (open.length > shown.length) continue;
      const own = open.length === shown.length && open.every((tile) => shown.includes(tile));
      const better = open.length < shown.length || open.filter(isSpecial).length < special;
      const key = sortTiles(open).map((tile) => (tile === '7zr' ? tile : tile.slice(0, 2))).join();
      if (!own && looked.has(key + better)) continue;
      looked.add(key + better);
      const hidden = concealed.filter((tile) => !open.includes(tile));
      if ([...waitsOf(open, melds, hidden)].sort().join() !== all) continue;
      if (own) found = true;
      else if (better) throw new Error(`${what}, but ${open.join(' ')} is enough.`);
      else seen.choices += 1;
    }
    expect(found, what).toBe(true);
    sizes.add(shown.length);
    if (concealed.includes('7zr')) seen[shown.includes('7zr') ? 'shownWild' : 'hiddenWild'] += 1;
    if (melds.length > 0) seen.kans += 1;
  }
  for (const size of [1, 2, 4, 5, 7, 13]) expect(sizes, `${size} tiles`).toContain(size);
  // Not one of these may be so rare that the comparison proves nothing.
  for (const [what, times] of Object.entries(seen)) expect(times, what).toBeGreaterThan(5);
});

test('a closed kan that is allowed after a riichi never takes a shown tile', { timeout: 60_000 }, () => {
  let kans = 0;
  for (const { concealed, melds, shown } of readyHands(2, 1_000)) {
    for (const kind of new Set(concealed.map(kindOf))) {
      const held = concealed.filter((tile) => kindOf(tile) === kind);
      if (held.length !== 3) continue;
      const kan: Meld = { type: 'ankan', tiles: TILES.filter((tile) => kindOf(tile) === kind), called: null, from: null };
      if (!kanKeepsRiichiHand(concealed, melds, kan)) continue;
      kans += 1;
      expect(shown.some((tile) => held.includes(tile)), `${concealed.join(' ')} shows ${shown.join(' ')}`).toBe(false);
    }
  }
  expect(kans).toBeGreaterThan(100);
});
