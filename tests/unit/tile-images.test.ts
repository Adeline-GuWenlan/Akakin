/** Special tiles differ from ordinary ones in their pattern only. */
import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { TILES, isGold, isRed, isSpecial, kindName, kindOf } from '../../src/engine/tiles';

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

test('red and gold tiles have the ordinary ground, and only their ink differs', () => {
  for (const tile of TILES.filter((t) => isRed(t) || isGold(t))) {
    expect(image(tile).split(GROUND)).toHaveLength(2);
    expect(pattern(tile)).not.toBe(pattern(kindName(kindOf(tile))));
    const inks = new Set((isRed(tile) ? pattern(tile) : image(tile).match(/<mask.*<\/mask>/)![0]).match(/#[0-9a-f]{6}/g));
    inks.delete('#ffffff');
    expect([...inks]).toEqual(isRed(tile) ? ['#e30613'] : expect.arrayContaining(['#fffffe']));
  }
});

test('one red dot marks the two red tiles that can be wild', () => {
  expect(pattern('5zr').match(/<circle/g)).toHaveLength(1);
  expect(pattern('7zr').match(/<circle/g)).toHaveLength(1);
  expect(pattern('7z')).not.toContain('<circle');
});
