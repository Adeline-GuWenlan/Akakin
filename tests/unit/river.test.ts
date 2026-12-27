import { expect, test } from 'vitest';
import { discarded, lying } from '../../src/client/table/river';
import type { Discard } from '../../src/engine/types';
import type { TileId } from '../../src/engine/tiles';

/** `!` marks the riichi discard and `*` a called one. */
const discards = (text: string): Discard[] =>
  text.split(' ').map((word) => ({ tile: word.slice(0, 3) as TileId, drawn: false, riichi: word.includes('!'), calledBy: word.includes('*') ? 2 : null }));
const shown = (text: string) => lying(discards(text)).map(({ tile, sideways }) => tile + (sideways ? '!' : '')).join(' ');

test('a called discard leaves no gap: the next one takes its place', () => {
  expect(shown('1ma 2ma* 3ma 4ma* 5ma* 6ma')).toBe('1ma 3ma 6ma');
  expect(shown('1ma*')).toBe('');
});

test('if the sideways tile of a riichi is called, the next one that stays lies sideways', () => {
  expect(shown('1ma 2ma! 3ma')).toBe('1ma 2ma! 3ma');
  expect(shown('1ma 2ma!* 3ma 4ma')).toBe('1ma 3ma! 4ma');
  expect(shown('1ma 2ma!* 3ma* 4ma 5ma')).toBe('1ma 4ma! 5ma');
  expect(shown('1ma 2ma!*')).toBe('1ma');
});

test('the list for Maneman keeps the called ones', () => {
  expect(discarded(discards('1ma 2ma!* 3ma')).map(({ tile }) => tile)).toEqual(['1ma', '2ma', '3ma']);
});
