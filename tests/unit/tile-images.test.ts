/** Special tiles have the ordinary ground, and only their pattern is special. */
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

const inks = (drawing: string) => new Set(drawing.match(/#[0-9a-f]{6}/g));
const [BLACK, ORANGE] = ['#26211d', '#f2590f'];

test('red and gold tiles have the ordinary ground and their own pattern', () => {
  for (const tile of TILES.filter((t) => isRed(t) || isGold(t))) {
    expect(image(tile).split(GROUND)).toHaveLength(2);
    expect(pattern(tile)).not.toBe(pattern(kindName(kindOf(tile))));
  }
});

test('red tiles have one ink: bright red, or orange for the Aka Chun', () => {
  for (const tile of TILES.filter(isRed)) {
    const ink = inks(pattern(tile));
    ink.delete('#ffffff');
    expect([...ink]).toEqual([tile === '7zr' ? ORANGE : '#e30613']);
  }
});

test('gold tiles are gold and black, and the honors are gold only', () => {
  for (const tile of TILES.filter(isGold)) {
    expect(pattern(tile)).toContain('url(#gold)');
    expect([...inks(pattern(tile))]).toEqual(tile.includes('z') ? [] : [BLACK]);
    // An outline would fill the gaps of small tiles.
    expect(image(tile)).not.toContain('<filter');
  }
});

test('the gold coins and sticks show the right number', () => {
  for (const [tile, black] of [['5pg', 1], ['7pg', 4], ['5sg', 1], ['7sg', 1]] as const) {
    const shapes = pattern(tile).match(/<use [^>]*>/g)!;
    expect(shapes).toHaveLength(Number(tile[0]));
    expect(shapes.filter((shape) => shape.includes(BLACK))).toHaveLength(black);
  }
});

test('one dot marks the two red tiles that can be wild', () => {
  expect(pattern('5zr').match(/<circle/g)).toHaveLength(1);
  expect(pattern('7zr').match(/<circle/g)).toHaveLength(1);
  expect(pattern('7z')).not.toContain('<circle');
});
