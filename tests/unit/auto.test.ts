import { describe, expect, test } from 'vitest';
import { AUTO_OFF, automatic, inPlace, offered, type Auto } from '../../src/client/table/auto';
import type { Action } from '../../src/engine/types';
import type { TileId } from '../../src/engine/tiles';

const on = (...names: (keyof Auto)[]): Auto => ({ ...AUTO_OFF, ...Object.fromEntries(names.map((name) => [name, true])) });
const discard = (tile: TileId): Action => ({ type: 'discard', tile });
const PASS: Action = { type: 'pass' };
const RON: Action = { type: 'ron' };
const TSUMO: Action = { type: 'tsumo' };
const PON: Action = { type: 'pon', tiles: ['1ma', '1mb'] };
const CHI: Action = { type: 'chi', tiles: ['2ma', '3ma'] };
const KAN: Action = { type: 'kan', tiles: ['1ma', '1mb', '1mc'] };
const ANKAN: Action = { type: 'ankan', tiles: ['1ma', '1mb', '1mc', '1md'] };
const TURN = [ANKAN, { type: 'riichi', tile: '9ma', open: false } as Action, discard('2ma'), discard('9ma')];

test('with every switch off the player decides everything', () => {
  for (const actions of [TURN, [TSUMO, ...TURN], [RON, PASS], [CHI, PON, PASS]]) {
    expect(automatic(AUTO_OFF, actions, '9ma')).toBeNull();
    expect(offered(AUTO_OFF, actions)).toEqual(actions);
  }
});

describe('no open calls', () => {
  const auto = on('noCalls');
  test('chi, pon and an open kan are passed on', () => expect(automatic(auto, [CHI, PON, KAN, PASS], null)).toEqual(PASS));
  test('a win on the same tile is still offered, without the calls', () => {
    expect(automatic(auto, [RON, PON, PASS], null)).toBeNull();
    expect(offered(auto, [RON, PON, PASS])).toEqual([RON, PASS]);
  });
  test('Maneman is no call', () => expect(automatic(auto, [{ type: 'maneman' }, PASS], null)).toBeNull());
  test('the own turn stays as it is, with closed kans', () => {
    expect(automatic(auto, TURN, '9ma')).toBeNull();
    expect(offered(auto, TURN)).toEqual(TURN);
  });
});

test('auto win takes a Ron and a Tsumo, and nothing else', () => {
  expect(automatic(on('win'), [RON, PON, PASS], null)).toEqual(RON);
  expect(automatic(on('win', 'discard'), [TSUMO, ...TURN], '9ma')).toEqual(TSUMO);
  expect(automatic(on('win'), [PON, PASS], null)).toBeNull();
  expect(automatic(on('win'), TURN, '9ma')).toBeNull();
});

describe('auto discard', () => {
  test('the drawn tile goes', () => expect(automatic(on('discard'), TURN, '9ma')).toEqual(discard('9ma')));
  test('but never a winning one', () => expect(automatic(on('discard'), [TSUMO, ...TURN], '9ma')).toBeNull());
  test('after a call there is no drawn tile, so the player chooses', () => {
    expect(automatic(on('discard'), [discard('2ma'), discard('9ma')], null)).toBeNull();
  });
  test('it does not pass on calls', () => expect(automatic(on('discard'), [PON, PASS], null)).toBeNull());
});

test('without sorting, tiles keep their places and new ones come to the right end', () => {
  expect(inPlace(['1ma', '5pa', '9sa'], ['1ma', '3pa', '9sa'])).toEqual(['1ma', '9sa', '3pa']);
  expect(inPlace(['1ma', '9sa', '3pa'], ['1ma', '9sa'])).toEqual(['1ma', '9sa']);
});
