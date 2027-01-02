/** Special tiles have the ordinary ground, and only the colors of their pattern are special. */
import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { TILES, isGold, isRed, isSpecial, kindName, kindOf, type TileId } from '../../src/engine/tiles';

const FOLDER = new URL('../../src/client/tiles/', import.meta.url);
const image = (name: string) => readFileSync(new URL(`${name}.svg`, FOLDER), 'utf8');
const GROUND = '<path fill="#fbf6e7" d="M0 0H300V400H0Z"/>';
/** What is drawn on the ground. Definitions draw nothing by themselves. */
const pattern = (name: string) => image(name).replace(/^<svg[^>]*>|<defs>.*<\/defs>|<\/svg>\n$/g, '').replace(GROUND, '');

test('there is an image for each of the 34 kinds and the 17 special tiles', () => {
  const names = new Set(TILES.map((tile) => (isSpecial(tile) ? tile : kindName(kindOf(tile)))));
  expect(readdirSync(FOLDER).sort()).toEqual([...names].map((name) => `${name}.svg`).sort());
  expect(names.size).toBe(51);
});

test('a Haku is completely blank', () => {
  expect(image('5z')).toContain(GROUND);
  expect(pattern('5z')).toMatch(/^(<g[^>]*><\/g>)?$/);
});

/** The colors of a drawing, in its order. White is left out: it draws the lines inside coins and sticks. */
const inks = (drawing: string) => drawing.match(/#[0-9a-f]{6}|url\(#gold\)/g)!.filter((ink) => ink !== '#ffffff');
const uncolored = (drawing: string) => drawing.replace(/#(?!ffffff)[0-9a-f]{6}|url\(#gold\)/g, 'ink');
const ordinary = (tile: TileId) => pattern(kindName(kindOf(tile)));
/** The colors of each coin, without its white lines. The circles of a coin have one centre and are in one group. */
const colorsOfCoins = (drawing: string) => {
  const coins = new Map<string, Set<string>>();
  const groups: number[] = [];
  for (const { 0: tag, 1: x, 2: y, 3: ink, index } of drawing.matchAll(/<g\b|<\/g>|<circle cx="([^"]+)" cy="([^"]+)" r="[^"]+" fill="([^"]+)"/g)) {
    if (tag === '<g') groups.push(index);
    else if (tag === '</g>') groups.pop();
    else if (ink !== '#ffffff') {
      const place = `${groups.at(-1)} ${x} ${y}`;
      coins.set(place, (coins.get(place) ?? new Set()).add(ink!));
    }
  }
  return [...coins.values()].map((colors) => [...colors]);
};
const [RED, ORANGE, GOLD, BLACK, RING, DARK_RED] = ['#e30613', '#f2590f', 'url(#gold)', '#26211d', '#000000', '#b51f2b'];

test('red and gold tiles have the ordinary ground and their own pattern', () => {
  for (const tile of TILES.filter((t) => isRed(t) || isGold(t))) {
    expect(image(tile).split(GROUND)).toHaveLength(2);
    expect(pattern(tile)).not.toBe(ordinary(tile));
  }
});

test('special coins and sticks are the ordinary ones in other colors', () => {
  const tiles = TILES.filter((t) => isSpecial(t) && /[ps]/.test(t));
  expect([...tiles].sort()).toEqual(['3pr', '3sr', '5pg', '5pr', '5px', '5sg', '5sr', '7pg', '7sg']);
  for (const tile of tiles) expect(uncolored(pattern(tile)), tile).toBe(uncolored(ordinary(tile)));
});

test('red tiles have one ink: bright red, or orange for the Aka Chun', () => {
  for (const tile of TILES.filter(isRed)) {
    expect(new Set(inks(pattern(tile))), tile).toEqual(new Set([tile === '7zr' ? ORANGE : RED]));
  }
});

test('gold tiles are gold and black, and the honors are gold only', () => {
  for (const tile of TILES.filter(isGold)) {
    expect(new Set(inks(pattern(tile))), tile).toEqual(new Set(tile.includes('z') ? [GOLD] : [GOLD, BLACK]));
    // An outline would fill the gaps of small tiles.
    expect(image(tile)).not.toContain('<filter');
  }
});

test('gold coins and sticks are black where the ordinary ones are dark red', () => {
  for (const tile of ['5sg', '7sg'] as const) {
    expect(inks(pattern(tile)), tile).toEqual(inks(ordinary(tile)).map((color) => (color === DARK_RED ? BLACK : GOLD)));
  }
});

test('the ring of a gold or prismatic coin has the color of the coin', () => {
  for (const tile of ['5pg', '7pg'] as const) {
    const coins = colorsOfCoins(ordinary(tile));
    expect(coins.every((colors) => colors.length === 2 && colors[0] === RING), tile).toBe(true);
    expect(colorsOfCoins(pattern(tile)), tile).toEqual(coins.map(([, ink]) => [ink === DARK_RED ? BLACK : GOLD]));
  }
  const rainbow = colorsOfCoins(pattern('5px'));
  expect(rainbow.map((colors) => colors.length)).toEqual([1, 1, 1, 1, 1]);
  // Five different colors, and none of them is black.
  expect(new Set([...rainbow.flat(), RING, BLACK]).size).toBe(7);
  // The upper two are red and gold, like the red tiles that count in closed hands and the gold ones that count in open hands.
  expect(rainbow.slice(0, 2).flat()).toEqual([RED, GOLD]);
});

test('one dot marks the two red tiles that can be wild', () => {
  expect(pattern('5zr').match(/<circle/g)).toHaveLength(1);
  expect(pattern('7zr').match(/<circle/g)).toHaveLength(1);
  expect(pattern('7z')).not.toContain('<circle');
});
