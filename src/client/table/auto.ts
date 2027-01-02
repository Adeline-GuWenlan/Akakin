/**
 * The four switches of a player's own window. They only press the buttons that the player could press: the server and the
 * other players know nothing about them.
 */
import type { Action } from '../../engine/types';
import type { TileId } from '../../engine/tiles';

export interface Auto {
  /** Keep the hand in order. Otherwise new tiles stay at the right end. */
  sort: boolean;
  /** Never offer chi, pon or an open kan. */
  noCalls: boolean;
  /** Take every win at once. */
  win: boolean;
  /** Discard what is drawn. */
  discard: boolean;
}

export const AUTO_OFF: Auto = { sort: true, noCalls: false, win: false, discard: false };

/** In the order of Riichi City, which the players know. */
export const SWITCHES: readonly [keyof Auto, string, string][] = [
  ['sort', 'Auto sort', 'Keeps your hand in order. When it is off, new tiles stay at the right end.'],
  ['win', 'Auto win', 'Takes every Ron and Tsumo at once. Off again in the next hand.'],
  ['noCalls', 'No open calls', 'Passes on chi, pon and open kan by itself. Off again in the next hand.'],
  ['discard', 'Auto discard', 'Discards the tile you draw, unless it wins. Off again in the next hand.'],
];

const OPEN_CALLS: readonly Action['type'][] = ['chi', 'pon', 'kan'];

/** What still gets a button. */
export const offered = (auto: Auto, actions: readonly Action[]): Action[] =>
  actions.filter(({ type }) => !(auto.noCalls && OPEN_CALLS.includes(type)));

/** The answer that the switches give to a decision, or null if the player has to choose. A win is never passed on. */
export function automatic(auto: Auto, actions: readonly Action[], drawn: TileId | null): Action | null {
  const win = actions.find(({ type }) => type === 'tsumo' || type === 'ron');
  if (win) return auto.win ? win : null;
  const pass = actions.find(({ type }) => type === 'pass');
  if (pass && offered(auto, actions).length === 1) return pass;
  return (auto.discard && actions.find((action) => action.type === 'discard' && action.tile === drawn)) || null;
}

/** The hand as it lies on the table without sorting: tiles keep their places, and new ones come to the right end. */
export const inPlace = (before: readonly TileId[], hand: readonly TileId[]): TileId[] => [
  ...before.filter((tile) => hand.includes(tile)),
  ...hand.filter((tile) => !before.includes(tile)),
];

/** Session storage belongs to one tab, so the switches survive a refresh and four windows do not share them. */
const KEY = 'akakin:auto';

export function loadAuto(hand: string): Auto {
  try {
    const stored = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { hand: string; auto: Auto } | null;
    if (!stored) return AUTO_OFF;
    return stored.hand === hand ? { ...AUTO_OFF, ...stored.auto } : { ...AUTO_OFF, sort: stored.auto.sort };
  } catch {
    return AUTO_OFF;
  }
}

export const saveAuto = (hand: string, auto: Auto): void => sessionStorage.setItem(KEY, JSON.stringify({ hand, auto }));
