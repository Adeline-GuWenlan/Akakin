/** The deck for training: five of the special tiles are ordinary. Nothing that people play can reach it. */
import { expect, test } from 'vitest';
import { createMatch } from '../../src/engine/match';
import { PLAIN_IN_TRAINING, TILES, isGold, isPrismatic, isRed, isSpecial, isTileId, kindOf, plainCopy, sameVariant, sortTiles } from '../../src/engine/tiles';
import { shuffledWall } from '../../src/engine/wall';
import { clientMessageSchema } from '../../src/shared/schema';

const wall = createMatch({ seed: 'deck', plain: PLAIN_IN_TRAINING }).wall;

test('136 different tiles, four of each kind, and only the red and gold numbers are special', () => {
  expect(new Set(wall).size).toBe(136);
  const counts = new Map<number, number>();
  for (const tile of wall) counts.set(kindOf(tile), (counts.get(kindOf(tile)) ?? 0) + 1);
  expect([...counts.values()]).toEqual(Array(34).fill(4));
  expect(wall.filter(isRed).sort()).toEqual(['3mr', '3pr', '3sr', '5mr', '5pr', '5sr']);
  expect(wall.filter(isGold).sort()).toEqual(['5mg', '5pg', '5sg', '7mg', '7pg', '7sg']);
  expect(wall.filter(isPrismatic)).toEqual([]);
});

test('each stand-in is an ordinary copy in the place of its special tile', () => {
  expect(PLAIN_IN_TRAINING.map(plainCopy)).toEqual(['7zd', '5zd', '6zd', '4zd', '5pb']);
  const game = shuffledWall('deck', 0);
  game.forEach((tile, place) => expect(wall[place]).toBe(PLAIN_IN_TRAINING.includes(tile) ? plainCopy(tile) : tile));
  expect(sameVariant('7zd', '7za')).toBe(true);
  expect(sortTiles(['7zd', '1ma', '7za', '5pb', '5pa', '5pr'])).toEqual(['1ma', '5pr', '5pa', '5pb', '7za', '7zd']);
  // Any special tile can be replaced without using an id twice.
  const all = TILES.map((tile) => (isSpecial(tile) ? plainCopy(tile) : tile));
  expect(new Set(all).size).toBe(136);
  expect(all.some(isSpecial)).toBe(false);
});

test('the game has its own 136 tiles, and refuses the ids of the stand-ins in messages', () => {
  expect(createMatch({ seed: 'deck' }).wall).toEqual(shuffledWall('deck', 0));
  expect([...shuffledWall('deck', 0)].sort()).toEqual([...TILES].sort());
  for (const tile of PLAIN_IN_TRAINING.map(plainCopy)) {
    expect(isTileId(tile)).toBe(false);
    const message = { v: 1, seat: 0, epoch: 1, seq: 1, type: 'play', decision: 1, action: { type: 'discard', tile } };
    expect(clientMessageSchema.safeParse(message).success).toBe(false);
    expect(clientMessageSchema.safeParse({ ...message, action: { type: 'discard', tile: '7za' } }).success).toBe(true);
  }
  for (const extra of [{ plain: ['7zr'] }, { seed: 'x' }]) {
    expect(clientMessageSchema.safeParse({ v: 1, seat: 0, epoch: 0, seq: 1, type: 'start_match', ...extra }).success).toBe(false);
  }
});
