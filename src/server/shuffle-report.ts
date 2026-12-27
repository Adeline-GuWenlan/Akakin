/** What the shuffle log says: one deal in order, and statistics over many deals. Everything here returns text or numbers. */
import { doraIndicators, replacementTile, shuffleId, uraIndicators, DEAD_WALL, FIRST_DRAW, HAND_SIZE } from '../engine/wall';
import { TILES, isSpecial, kindName, kindOf, sortTiles, type TileId } from '../engine/tiles';
import { roundLabel, tileLabel } from '../shared/names';
import { STARTING_WINDS } from '../shared/seats';
import type { DealRecord } from './shuffle-log';

/** The places of a shuffle by what they are used for. The winds are those of the hand, so 东 is the dealer. */
export const ZONES = [
  ...STARTING_WINDS.map((wind, i) => ({ name: `${wind} hand`, from: i * HAND_SIZE, to: (i + 1) * HAND_SIZE })),
  { name: 'Live wall', from: FIRST_DRAW, to: DEAD_WALL },
  { name: 'Dead wall', from: DEAD_WALL, to: TILES.length },
];
const PLACES = TILES.length;
const SPECIALS = TILES.filter(isSpecial);
const PLACE_OF_ID = new Map(TILES.map((tile, i) => [tile, i]));

// --- Statistics ---

export interface ChiSquare {
  value: number;
  degrees: number;
  /** How often chance alone gives at least this value. Null while there are too few deals for the test. */
  p: number | null;
}

export interface Statistics {
  deals: number;
  /** Deals whose order had been dealt before. */
  repeats: number;
  /** Tiles that lie in the same place as in the deal before, per pair of deals. Chance gives 1 of 136. */
  samePlaces: { pairs: number; mean: number; z: number };
  /** Every kind in every place. */
  kinds: ChiSquare;
  /** Where each special tile was: how often in each of `ZONES`. */
  specials: { tile: TileId; zones: number[]; test: ChiSquare }[];
}

/** A test needs about five expected cases in its smallest cell. */
const ENOUGH = 5;
export const DEALS_FOR_KINDS = Math.ceil((ENOUGH * PLACES) / 4);
export const DEALS_FOR_SPECIALS = Math.ceil((ENOUGH * PLACES) / HAND_SIZE);

/** Collects deals one by one, so that a long simulation needs no memory for them. */
export class ShuffleCounter {
  private deals = 0;
  private readonly ids = new Set<string>();
  private same = 0;
  private last: readonly TileId[] | null = null;
  private readonly kindAt = Array.from({ length: PLACES / 4 }, () => new Float64Array(PLACES));
  private readonly special = new Map(SPECIALS.map((tile) => [tile, ZONES.map(() => 0)]));

  add(wall: readonly TileId[]): void {
    this.deals += 1;
    this.ids.add(shuffleId(wall));
    wall.forEach((tile, place) => {
      this.kindAt[kindOf(tile)]![place]! += 1;
      if (isSpecial(tile)) this.special.get(tile)![ZONES.findIndex((zone) => place < zone.to)]! += 1;
      if (this.last?.[place] === tile) this.same += 1;
    });
    this.last = wall;
  }

  statistics(): Statistics {
    const { deals } = this;
    const pairs = Math.max(0, deals - 1);
    const mean = pairs === 0 ? 0 : this.same / pairs;
    const kinds = this.kindAt.length;
    const each = (deals * 4) / PLACES;
    const spread = this.kindAt.reduce((sum, row) => sum + row.reduce((part, n) => part + (n - each) ** 2 / each, 0), 0);
    return {
      deals,
      repeats: deals - this.ids.size,
      // The number of equal places between two independent orders has the mean 1 and the variance 1.
      samePlaces: { pairs, mean, z: (mean - 1) * Math.sqrt(pairs) },
      // The tiles of one deal are drawn without putting them back, which makes the sum larger by 136/135.
      kinds: judged((spread * (PLACES - 1)) / PLACES, (kinds - 1) * (PLACES - 1), deals >= DEALS_FOR_KINDS),
      specials: SPECIALS.map((tile) => {
        const zones = this.special.get(tile)!;
        const value = zones.reduce((sum, n, i) => sum + (n - expectedIn(i, deals)) ** 2 / expectedIn(i, deals), 0);
        return { tile, zones, test: judged(value, ZONES.length - 1, deals >= DEALS_FOR_SPECIALS) };
      }),
    };
  }
}

const expectedIn = (zone: number, deals: number) => (deals * (ZONES[zone]!.to - ZONES[zone]!.from)) / PLACES;

const judged = (value: number, degrees: number, enough: boolean): ChiSquare => ({
  value,
  degrees,
  p: enough ? chiSquareTail(value, degrees) : null,
});

/** The upper tail of chi-square: the regularized gamma function Q(degrees / 2, value / 2), by series or continued fraction. */
export function chiSquareTail(value: number, degrees: number): number {
  const a = degrees / 2;
  const x = value / 2;
  if (x <= 0) return 1;
  const front = Math.exp(a * Math.log(x) - x - logGamma(a));
  if (x < a + 1) {
    let term = 1 / a;
    let sum = term;
    for (let n = 1; n < 10_000 && term > sum * 1e-12; n++) sum += term *= x / (a + n);
    return Math.max(0, 1 - front * sum);
  }
  let b = x + 1 - a;
  let c = 1e300;
  let d = 1 / b;
  let h = d;
  for (let n = 1; n < 10_000; n++) {
    const an = -n * (n - a);
    b += 2;
    d = 1 / (an * d + b);
    c = b + an / c;
    h *= d * c;
    if (Math.abs(d * c - 1) < 1e-12) break;
  }
  return front * h;
}

/** Stirling's series, after moving the argument up to where it is exact enough. */
function logGamma(x: number): number {
  let shift = 0;
  while (x < 10) shift -= Math.log(x++);
  return shift + (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + 1 / (12 * x) - 1 / (360 * x ** 3) + 1 / (1260 * x ** 5);
}

/** With 18 tests on a page, a single one below 5% means nothing. Below 1 in 1,000 is worth a look. */
const verdict = ({ p }: ChiSquare, needed: number): string =>
  p === null ? `not judged, needs ${needed} deals` : `p = ${p.toFixed(3)}, ${p < 0.001 ? 'UNUSUAL' : 'as chance would do it'}`;

export function statisticsText({ deals, repeats, samePlaces, kinds, specials }: Statistics): string {
  const percent = (part: number, digits = 1) => `${(100 * part).toFixed(digits)}%`;
  const width = 11;
  const columns = ZONES.map(({ name }) => pad(name, width, true)).join('');
  const lines = [
    `Deals: ${deals}. Orders that came more than once: ${repeats}.`,
    samePlaces.pairs === 0
      ? 'Two deals are needed to compare neighbours.'
      : `A deal and the one before it have ${samePlaces.mean.toFixed(3)} of 136 tiles in the same place on average, which is ` +
        `${percent(samePlaces.mean / PLACES, 2)}. Chance gives 1.000, ${percent(1 / PLACES, 2)} (${samePlaces.z.toFixed(1)} standard deviations away).`,
    `All 34 kinds over all 136 places: chi-square ${kinds.value.toFixed(0)} with ${kinds.degrees} degrees of freedom, ${verdict(kinds, DEALS_FOR_KINDS)}.`,
    '',
    'Where the special tiles were:',
    `${pad('', 16)}${columns}`,
    `${pad('Expected', 16)}${ZONES.map(({ from, to }) => pad(percent((to - from) / PLACES), width, true)).join('')}`,
    ...specials.map(
      ({ tile, zones, test }) =>
        `${pad(tileLabel(tile), 16)}${zones.map((n) => pad(percent(deals ? n / deals : 0), width, true)).join('')}   ${verdict(test, DEALS_FOR_SPECIALS)}`,
    ),
  ];
  return lines.join('\n');
}

// --- One deal ---

const HONORS = [...STARTING_WINDS, '白', '发', '中'];
const MARKS: Record<string, string> = { r: 'R', g: 'G', x: 'P' };

/** Two columns for the face and one for the color: `5pG`, `中 `. */
function short(tile: TileId): string {
  const name = kindName(kindOf(tile));
  return (name[1] === 'z' ? HONORS[Number(name[0]) - 1]! : name) + (MARKS[tile[2]!] ?? ' ');
}

/** Chinese characters take two columns in a terminal. */
const columnsOf = (text: string) => [...text].reduce((sum, char) => sum + (char > '\u2e80' ? 2 : 1), 0);
function pad(text: string, width: number, right = false): string {
  const space = ' '.repeat(Math.max(0, width - columnsOf(text)));
  return right ? space + text : text + space;
}

const heading = ({ id, time, room, match, deal, round, dealer, honba }: DealRecord) =>
  `${id}  ${time.slice(0, 16).replace('T', ' ')} UTC  room ${room}  match ${match}  deal ${deal}  ${roundLabel(round, dealer)}, ${honba} honba`;

/** Where a place of the wall is, in words. */
function placeName(place: number): string {
  if (place < FIRST_DRAW) return ZONES[Math.floor(place / HAND_SIZE)]!.name;
  if (place < DEAD_WALL) return `draw ${place - FIRST_DRAW + 1}`;
  if (place < DEAD_WALL + 4) return `replacement ${place - DEAD_WALL + 1}`;
  const indicator = place - DEAD_WALL - 4;
  return `${indicator % 2 === 0 ? 'dora' : 'ura'} indicator ${Math.floor(indicator / 2) + 1}`;
}

export function dealText(record: DealRecord): string {
  const { tiles } = record;
  const row = (list: readonly TileId[]) => list.map(short).join(' ');
  const draws = tiles.slice(FIRST_DRAW, DEAD_WALL);
  const lines = [
    heading(record),
    shuffleId(tiles) === record.id ? 'The order matches its id.' : 'WARNING: the order does not match its id. The line was changed.',
    '',
    ...STARTING_WINDS.map((wind, i) => `${wind} hand   ${row(sortTiles(tiles.slice(i * HAND_SIZE, (i + 1) * HAND_SIZE)))}`),
    '',
    'Draws, in order. The dealer draws first, and each kan takes one from the end:',
    ...Array.from({ length: Math.ceil(draws.length / 12) }, (_, i) => `${pad(`${i * 12 + 1}`, 5, true)}    ${row(draws.slice(i * 12, i * 12 + 12))}`),
    '',
    `Replacements for kans  ${row([0, 1, 2, 3].map((kan) => replacementTile(tiles, kan)))}`,
    `Dora indicators        ${row(doraIndicators(tiles, 4))}`,
    `Ura indicators         ${row(uraIndicators(tiles, 4))}`,
    '',
    'Special tiles (R red, G gold, P prismatic):',
    ...SPECIALS.map((tile) => `  ${pad(tileLabel(tile), 16)}${placeName(tiles.indexOf(tile))}`),
    '',
    'All 136 places in order:',
    ...Array.from({ length: 8 }, (_, i) => `${pad(`${i * 17}`, 5, true)}    ${row(tiles.slice(i * 17, i * 17 + 17))}`),
  ];
  return lines.join('\n');
}

export function listText(records: readonly DealRecord[], most: number): string {
  const shown = records.slice(-most);
  const more = records.length - shown.length;
  return [...(more > 0 ? [`… ${more} earlier deals`] : []), ...shown.map(heading)].join('\n');
}

// --- Reading the log ---

/** Every line that holds a complete deal. `broken` counts the others, for example the end of a line that was cut off. */
export function parseLog(text: string): { records: DealRecord[]; broken: number } {
  const records: DealRecord[] = [];
  let broken = 0;
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    try {
      const record = JSON.parse(line) as DealRecord;
      const places = new Set(record.tiles.map((tile) => PLACE_OF_ID.get(tile)));
      if (record.tiles.length !== PLACES || places.size !== PLACES || places.has(undefined)) throw new Error('not a deal');
      records.push(record);
    } catch {
      broken += 1;
    }
  }
  return { records, broken };
}

/** An id may be typed without its dashes, or only its beginning. */
export function findDeals(records: readonly DealRecord[], typed: string): DealRecord[] {
  const plain = (id: string) => id.toLowerCase().replaceAll('-', '');
  return records.filter(({ id }) => plain(id).startsWith(plain(typed)));
}
