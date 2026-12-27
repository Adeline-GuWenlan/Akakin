/** Which yaku a hand has, once every wild tile has a face and every tile has its place. */
import type { Counts } from '../shape';
import {
  CHUN,
  EAST,
  HAKU,
  HATSU,
  NORTH,
  PRISMATIC_5P,
  isHonor,
  isTerminalOrHonor,
  isWind,
  type Kind,
  type TileId,
} from '../tiles';
import { RULES, YAKU_HAN } from './config';
import type { Form, Group } from './forms';
import type { WinContext, YakuLine } from './types';

export interface Hand {
  form: Form;
  closed: boolean;
  /** How often each face appears in the whole hand, melds included. */
  faces: Counts;
  /** The physical tiles of the whole hand. */
  tiles: readonly TileId[];
}

type YakuId = keyof typeof YAKU_HAN;

/** All yakuman of the hand if there are any, otherwise all other yaku. */
export function yakuOf(context: WinContext, hand: Hand): YakuLine[] {
  const stars = allStars(hand);
  const yakuman = [...yakumanIds(context, hand), ...stars.filter((id) => id === 'yakuman-all-stars')];
  if (yakuman.length > 0) return yakuman.map((id) => ({ id, han: 0, yakuman: 1 }));

  const ids = [...situation(context, hand), ...patterns(context, hand), ...(stars as YakuId[])];
  const lines: YakuLine[] = ids
    .map((id) => ({ id, han: YAKU_HAN[id][hand.closed ? 0 : 1], yakuman: 0 }))
    .filter(({ han }) => han > 0);
  // One declaration: this line adds to Riichi or Open Riichi and does not repeat it.
  if (context.riichi?.double) lines.push({ id: 'double-riichi', han: RULES.doubleRiichiExtraHan, yakuman: 0 });
  if (lines.length === 0 && !hand.closed && hand.tiles.includes(PRISMATIC_5P)) {
    lines.push({ id: 'prismatic-5p', han: YAKU_HAN['prismatic-5p'][1], yakuman: 0 });
  }
  return lines;
}

// --- All Stars ---

/** The tiers that the physical tiles reach, highest first. The faces of wild tiles play no part. */
function allStars({ closed, tiles }: Hand): string[] {
  const { sets, honors } = RULES.allStars[closed ? 'closed' : 'open'];
  const has = (wanted: readonly TileId[]) => wanted.every((tile) => tiles.includes(tile));
  const complete = sets.filter(has).length;
  const tiers = [
    ...(complete === sets.length && has(honors) ? ['yakuman-all-stars'] : []),
    ...(complete === sets.length ? ['big-all-stars'] : []),
    ...Array<string>(complete).fill('all-stars'),
  ];
  return RULES.allStars.highestTierOnly ? tiers.slice(0, 1) : tiers;
}

// --- Yakuman ---

const GREEN: readonly Kind[] = [19, 20, 21, 23, 25, HATSU];

export const tripletsAmong = (groups: readonly Group[], from: Kind, to: Kind): Group[] =>
  groups.filter(({ type, kind }) => type === 'triplet' && kind >= from && kind <= to);

function yakumanIds(context: WinContext, hand: Hand): string[] {
  const { riichi, method, discarderInRiichi, firstTurn, seat, dealer, melds } = context;
  const { form, faces } = hand;
  const groups = form.type === 'sets' ? form.groups : [];
  const pair = form.type === 'sets' ? form.pair : null;
  const only = (allowed: (kind: Kind) => boolean) => faces.every((n, kind) => n === 0 || allowed(kind));
  const winds = tripletsAmong(groups, EAST, NORTH).length;
  const found: [string, boolean][] = [
    ['open-riichi', !!riichi?.open && method === 'ron' && !discarderInRiichi],
    ['heavenly-hand', firstTurn && seat === dealer],
    ['earthly-hand', firstTurn && seat !== dealer],
    ['thirteen-orphans', form.type === 'thirteen-orphans'],
    ['nine-gates', melds.length === 0 && isNineGates(faces)],
    ['four-concealed-triplets', groups.filter((g) => g.type === 'triplet' && !g.melded).length === 4],
    ['four-kans', groups.filter((g) => g.kan).length === 4],
    ['big-three-dragons', tripletsAmong(groups, HAKU, CHUN).length === 3],
    ['little-four-winds', winds === 3 && pair !== null && isWind(pair)],
    ['big-four-winds', winds === 4],
    ['all-honors', only(isHonor)],
    ['all-terminals', only((kind) => isTerminalOrHonor(kind) && !isHonor(kind))],
    // Colors play no part: the red 3s and the Golden Hatsu are allowed.
    ['all-green', only((kind) => GREEN.includes(kind))],
  ];
  return found.filter(([, applies]) => applies).map(([id]) => id);
}

/** 1112345678999 of one suit and any one more tile of it. */
const isNineGates = (faces: Counts): boolean =>
  [0, 9, 18].some((start) => {
    const suit = faces.slice(start, start + 9);
    return suit.reduce((sum, n) => sum + n, 0) === 14 && suit.every((n, i) => n >= (i === 0 || i === 8 ? 3 : 1));
  });

// --- Yaku from how the hand was won ---

function situation({ riichi, method, rinshan, chankan, lastTile }: WinContext, { closed }: Hand): YakuId[] {
  const found: [YakuId, boolean][] = [
    ['riichi', !!riichi && !riichi.open],
    ['open-riichi', !!riichi?.open],
    ['ippatsu', !!riichi?.ippatsu],
    ['tsumo', method === 'tsumo' && closed],
    ['after-a-kan', rinshan],
    ['robbing-a-kan', chankan],
    ['last-draw', lastTile && method === 'tsumo'],
    ['last-discard', lastTile && method === 'ron'],
  ];
  return found.filter(([, applies]) => applies).map(([id]) => id);
}

// --- Yaku from the tiles ---

function patterns(context: WinContext, hand: Hand): YakuId[] {
  const { form, faces } = hand;
  const present = [...faces.keys()].filter((kind) => faces[kind]! > 0);
  const honors = present.some(isHonor);
  const suits = new Set(present.filter((kind) => !isHonor(kind)).map((kind) => Math.floor(kind / 9)));
  const found: [YakuId, boolean][] = [
    ['all-simples', !present.some(isTerminalOrHonor)],
    ['all-terminals-and-honors', present.every(isTerminalOrHonor)],
    ['half-flush', suits.size === 1 && honors],
    ['full-flush', suits.size === 1 && !honors],
    ['seven-pairs', form.type === 'seven-pairs'],
  ];
  if (form.type === 'sets') found.push(...setPatterns(context, form, honors));
  return found.filter(([, applies]) => applies).map(([id]) => id);
}

type SetsForm = Extract<Form, { type: 'sets' }>;

function setPatterns(context: WinContext, form: SetsForm, honors: boolean): [YakuId, boolean][] {
  const { groups, pair } = form;
  const sequences = groups.filter((group) => group.type === 'sequence').map((group) => group.kind);
  const triplets = groups.filter((group) => group.type === 'triplet');
  const tripletOf = (kind: Kind) => triplets.some((group) => group.kind === kind);
  /** The same number in all three suits. */
  const inAllSuits = (kinds: readonly Kind[]) =>
    kinds.some((kind) => kind < 9 && kinds.includes(kind + 9) && kinds.includes(kind + 18));
  const doubles = identicalPairs(sequences);
  const dragons = tripletsAmong(groups, HAKU, CHUN).length;
  const outside =
    sequences.length > 0 &&
    isTerminalOrHonor(pair) &&
    triplets.every(({ kind }) => isTerminalOrHonor(kind)) &&
    sequences.every((kind) => kind % 9 === 0 || kind % 9 === 6);
  return [
    ['pinfu', isPinfu(context, form)],
    ['pure-double-sequence', doubles === 1],
    ['twice-pure-double-sequence', doubles === 2],
    ['white-dragon', tripletOf(HAKU)],
    ['green-dragon', tripletOf(HATSU)],
    ['red-dragon', tripletOf(CHUN)],
    ['seat-wind', tripletOf(context.seatWind)],
    // A round has two round winds, and a hand can hold triplets of both.
    ...context.roundWinds.map((wind): [YakuId, boolean] => ['round-wind', tripletOf(wind)]),
    ['mixed-triple-sequence', inAllSuits(sequences)],
    ['pure-straight', [0, 9, 18].some((suit) => [0, 3, 6].every((n) => sequences.includes(suit + n)))],
    ['half-outside-hand', outside && honors],
    ['full-outside-hand', outside && !honors],
    ['all-triplets', triplets.length === 4],
    ['triple-triplet', inAllSuits(triplets.map((group) => group.kind))],
    ['three-concealed-triplets', triplets.filter((group) => !group.melded).length === 3],
    ['three-kans', groups.filter((group) => group.kan).length === 3],
    ['little-three-dragons', dragons === 2 && pair >= HAKU],
  ];
}

/** How many separate pairs of equal sequences there are. */
function identicalPairs(sequences: readonly Kind[]): number {
  const copies = new Map<Kind, number>();
  for (const kind of sequences) copies.set(kind, (copies.get(kind) ?? 0) + 1);
  return [...copies.values()].reduce((sum, n) => sum + Math.floor(n / 2), 0);
}

export const isValuePair = ({ seatWind, roundWinds }: WinContext, pair: Kind): boolean =>
  pair >= HAKU || pair === seatWind || roundWinds.includes(pair);

/** Only sequences, a pair without value and a two-sided wait. In a closed hand this is a yaku. */
export const isPinfu = (context: WinContext, { groups, pair, wait }: SetsForm): boolean =>
  wait === 'two-sided' && groups.every((group) => group.type === 'sequence') && !isValuePair(context, pair);
