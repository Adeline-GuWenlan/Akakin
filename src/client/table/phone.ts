/**
 * The table on a phone in landscape: sizes and places in real pixels of the screen, because one picture scaled down to a phone
 * has tiles too small to read and to tap. Your own hand comes first, then the rivers, and the middle takes the rest.
 */
import { createContext, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import type { Meld } from '../../engine/scoring/types';
import type { PlayerView } from '../../engine/view';
import type { Position } from '../../shared/seats';
import { isZoomed, onZoom } from './zoom';

/** A phone is known by the short side of its window. Tablets and browsers on a desk have more. */
const SHORT = 500;
/** What the layout needs at least. A smaller window shows it scaled down. */
const LEAST = { width: 640, height: 300 };

/** Between two tiles of your hand, and before the drawn one */
const OWN_GAP = 0.5;
const HAND_GAP = 8;
const HAND_BOTTOM = 4;
/** The thin backs above the river at the top, with the space around them */
const TOP_ROW = 11;
/** How thick the backs of the others are, and how long */
export const BACK = { thick: 7, long: 8.5 };
/** How far the thin backs at the sides reach, with the space behind them */
export const SIDE_ROW = BACK.thick + 3;
/** The height of a button, and its distance from your hand and from the next row */
export const BUTTON = { height: 40, away: 12, gap: 6 };

export interface PhoneSizes {
  width: number;
  height: number;
  /** The width of a tile in your hand, in a river of up to three rows, and of a dora indicator */
  own: number;
  river: number;
  dora: number;
  handLeft: number;
  handTop: number;
  /** The upper edge of the lowest row of buttons */
  rowTop: number;
  /** The centre of the middle, and its size */
  x: number;
  y: number;
  middle: { width: number; height: number };
  /** From the centre to what lies behind a river at the side */
  side: number;
}

const quarter = (size: number) => Math.floor(size * 4) / 4;

/** The height of a river with three rows. Longer ones get smaller tiles, and take the same height. */
const riverHeight = (tile: number) => 4 * tile + 2;
/** Half of a river's width on the side where a sideways tile makes a row longer */
const riverHalf = (tile: number) => 3 * tile + 2.5 + tile / 3;

export function phoneSizes(width: number, height: number): PhoneSizes {
  // Only the width counts for your hand, so that it stays where it is when the browser hides or shows its bars.
  const own = quarter(Math.min((width - 102) / 14.1, Math.max(44, width * 0.052), 52));
  const handTop = height - HAND_BOTTOM - (own * 4) / 3;
  const free = handTop - 9 - TOP_ROW;
  const river = quarter(((free - Math.max(86, 93 + (free - 257) * 0.6)) / 2 - 2) / 4);
  const middle = { width: 2 * (riverHalf(river) + 2), height: free - 2 * riverHeight(river) };
  const hand = 14 * (own + OWN_GAP) + HAND_GAP;
  return {
    width, height, own, river, handTop, middle,
    dora: quarter(Math.min(24, Math.max(18, width * 0.0285))),
    // Your name stands on the left of it.
    handLeft: Math.min(width - hand - 6, Math.max(96, (width - hand) / 2)),
    rowTop: handTop - BUTTON.away - BUTTON.height,
    // A little left of the middle, because the buttons on the right need more room than the switches on the left.
    x: Math.round(width / 2) - 20,
    y: TOP_ROW + riverHeight(river) + middle.height / 2,
    side: middle.width / 2 + riverHeight(river) + 3,
  };
}

/** The width of the tiles in a river. Six in a row stays the rule. */
export const riverTile = (sizes: PhoneSizes, tiles: number): number =>
  tiles <= 18 ? sizes.river : quarter((riverHeight(sizes.river) + 1) / Math.ceil(tiles / 6) - 1) * 0.75;

/** Where the melds of another player lie, and the tiles that an Open Riichi shows: lines beside the row of backs, as seen by that player. */
export interface Laid {
  tile: number;
  left: number;
  length: number;
  /** How far the lines reach */
  depth: number;
}

type Open = Pick<PlayerView, 'melds' | 'shown'>;
const MELD_GAP = 5;
const LINE_GAP = 2;
/** What the clock needs on the left of the player on the left, for the longest numbers */
const CLOCK_ROOM = 82;

/** How long a meld is: all but a closed kan have a tile that lies sideways. The one that is added to a pon lies on top of it. */
export const meldLength = ({ type }: Pick<Meld, 'type'>, tile: number): number =>
  type === 'ankan' ? 4 * tile + 3 : type === 'daiminkan' ? (13 / 3) * tile + 3 : (10 / 3) * tile + 2;

/** How high each line is that this takes. Melds are not broken, a shown hand may be. An added kan makes its line higher. */
export function linesOf({ melds, shown }: Open, tile: number, length: number): number[] {
  const flat = (tile * 4) / 3;
  const lines: number[] = [];
  let used = Infinity;
  const add = (part: number, high: number) => {
    if (used + MELD_GAP + part <= length) {
      used += MELD_GAP + part;
      lines.push(Math.max(lines.pop()!, high));
    } else {
      used = part;
      lines.push(high);
    }
  };
  for (const meld of melds) add(meldLength(meld, tile), meld.type === 'kakan' ? 2 * tile + 1 : flat);
  const all = shown?.length ?? 0;
  const inLine = Math.floor((length + 1) / (tile + 1));
  if (all > inLine) return [...lines, ...Array<number>(Math.ceil(all / inLine)).fill(flat)];
  if (all) add(all * (tile + 1) - 1, flat);
  return lines;
}

function lay(open: Open, largest: number, left: number, length: number, depth: number): Laid {
  const high = (tile: number) => linesOf(open, tile, length).reduce((sum, line) => sum + line + LINE_GAP, 0);
  let tile = largest;
  while (tile > 10 && high(tile) > depth) tile -= 0.25;
  return { tile, left, length, depth: high(tile) };
}

export function layOut(sizes: PhoneSizes, players: Record<Exclude<Position, 'bottom'>, Open>): Record<Exclude<Position, 'bottom'>, Laid> {
  const { x, y, river, dora, rowTop, side } = sizes;
  // The player at the top has the corner beside the dora, up to the river on the left.
  const from = 8 + 5 * dora + 4 * 2 + 8;
  const to = x - riverHalf(river) - 6;
  const top = lay(players.top, river, x - to, to - from, y - 3 * river - 2.5 - 4);
  const low = rowTop - 8;
  const start = Math.max(36, 2 + top.depth + 4);
  const two = 2 * ((river * 4) / 3 + LINE_GAP);
  // One of them may have an added kan, and keeps its full size. On the left that must not make the clock smaller.
  const more = ({ melds }: Open) => (melds.some(({ type }) => type === 'kakan') ? (river * 2) / 3 + 1 : 0);
  const spare = Math.max(0, x - side - SIDE_ROW - 11 - CLOCK_ROOM - two);
  return {
    top,
    left: lay(players.left, river, start - y, low - start, two + Math.min(spare, more(players.left))),
    right: lay(players.right, river, y - low, low - 24, two + more(players.right)),
  };
}

/** The pictures of the buttons, as wide as they are at 68 pixels of height (scripts/make-buttons.py) */
const WIDTHS: Record<string, number> = {
  cancel: 295, chi: 225, kan: 224, 'nine-terminals': 411, 'open-riichi': 413, pass: 241, pon: 224, riichi: 270, ron: 226, tsumo: 293,
};
/** Pictures may shrink by this much if that saves a row. The place that takes the tap keeps its height. */
const SHRINK = 0.85;
const BESIDE = 2;

export interface Rows {
  /** The place in the order at which each row but the first starts */
  breaks: number[];
  widths: number[];
}

/** Puts the buttons into as few rows as fit, in their order. The lowest row has more room than those beside the player on the right. */
export function buttonRows(looks: readonly string[], lowest: number, others: number): Rows {
  const full = looks.map((look) => (WIDTHS[look]! * BUTTON.height) / 68);
  let best = { scale: 0, breaks: [] as number[] };
  for (let rows = 1; rows <= looks.length && best.scale < SHRINK; rows++) {
    for (let set = 0; set < 2 ** (looks.length - 1); set++) {
      const breaks = looks.map((_, i) => i).filter((i) => i > 0 && set & (1 << (i - 1)));
      if (breaks.length !== rows - 1) continue;
      const scales = [0, ...breaks].map((start, row) => {
        const part = full.slice(start, breaks[row] ?? looks.length);
        const room = (row === rows - 1 ? lowest : others) - BESIDE * (part.length - 1);
        return room / part.reduce((sum, width) => sum + width, 0);
      });
      const scale = Math.min(1, ...scales);
      if (scale > best.scale) best = { scale, breaks };
    }
  }
  return { breaks: best.breaks, widths: full.map((width) => width * best.scale) };
}

export interface Phone {
  sizes: PhoneSizes;
  laid: Record<Exclude<Position, 'bottom'>, Laid>;
  /** What a row of buttons may take. The lowest one ends at your own river, those above it at the tiles of the player on the right. */
  rows: { lowest: number; others: number; switches: number };
  /** The lower edge of the gear, which is not scaled with the table */
  gear: number;
}

/** The highest that a window of this width gets on a phone, once the browser has hidden its bars */
const highest = (width: number) => Math.min(width * 0.5625, Math.max(392, width * 0.4625));

export function arrange({ width, height, less }: NonNullable<Fit['phone']>, players: Record<Exclude<Position, 'bottom'>, Open>): Phone {
  const sizes = phoneSizes(width, height);
  // The rivers grow with the height. The buttons must not move under a finger when the bars go, so they always leave that room.
  const high = phoneSizes(width, Math.max(height, highest(width)));
  const half = riverHalf(high.river) + 4;
  const beside = high.side + SIDE_ROW + layOut(high, players).right.depth + 4;
  return {
    sizes,
    laid: layOut(sizes, players),
    rows: { lowest: width - 3 - high.x - half, others: width - 3 - high.x - beside, switches: high.x - half - 10 },
    gear: 46 / less,
  };
}

/** Null in every window that is not a phone's. */
export const PhoneContext = createContext<Phone | null>(null);

/** The lines in the middle, from the edge inwards: the frame with the sticks, the ring with the numbers, the panel. */
export function middleLines({ middle: { height } }: PhoneSizes) {
  const digits = Math.min(16, Math.max(12, Math.floor(height * 0.134 * 2) / 2));
  const frame = height * 0.092;
  const ring = digits + 3;
  return { digits, frame, ring, remaining: (height - 2 * (frame + ring)) * 0.56, sideRing: 2 * digits + 5, corner: height * 0.22 };
}

/** The space around the result, and between its two halves */
const RESULT = { edge: 10, gap: 14 };

/** The result of a hand has the winning hands on the left, and the payments with the button on the right. */
export function resultWidths({ width }: Pick<PhoneSizes, 'width'>): { hands: number; payments: number } {
  const payments = Math.round(Math.min(380, Math.max(316, width * 0.43)));
  return { hands: width - 2 * RESULT.edge - RESULT.gap - payments, payments };
}

/**
 * The largest tile of a hand in the result, and the room for the hand. One winning hand has a line of its own above both parts, but in a
 * low window it must leave them their height. `drawn` hands of a draw are shown.
 */
export function resultHand(sizes: Pick<PhoneSizes, 'width' | 'height'>, winners: number, drawn = 0): { most: number; room: number } {
  if (winners === 1) return { most: sizes.height < 360 ? 38 : 50, room: sizes.width - 2 * RESULT.edge - 12 };
  return { most: winners > 0 || drawn === 1 ? 36 : 23, room: resultWidths(sizes).hands - 16 };
}

/** Everything that phone.css needs to know */
export function phoneStyle({ sizes, laid, rows, gear }: Phone): CSSProperties {
  const { frame, ring, sideRing, corner, digits, remaining } = middleLines(sizes);
  const px = {
    'stage-width': sizes.width, 'stage-height': sizes.height, own: sizes.own, river: sizes.river, 'hand-left': sizes.handLeft, 'hand-top': sizes.handTop, 'row-top': sizes.rowTop,
    'centre-x': sizes.x, centre: sizes.y, 'middle-width': sizes.middle.width, 'middle-height': sizes.middle.height, side: sizes.side, 'side-row': SIDE_ROW,
    'river-half': riverHalf(sizes.river), frame, ring, 'side-ring': sideRing, corner, digits, remaining,
    'left-depth': laid.left.depth, 'right-depth': laid.right.depth, 'back-long': BACK.long, 'back-thick': BACK.thick,
    'top-depth': laid.top.depth, 'lowest-row': rows.lowest, switches: rows.switches, gear,
    'result-edge': RESULT.edge, 'result-gap': RESULT.gap, 'result-payments': resultWidths(sizes).payments,
  };
  return Object.fromEntries(Object.entries(px).map(([name, size]) => [`--${name}`, `${size}px`])) as CSSProperties;
}

interface Size {
  width: number;
  height: number;
}

export interface Fit {
  /** Set if the window is a phone's: the size of the table before it is scaled, and the scale that a very small one needs */
  phone: (Size & { less: number }) | null;
  scale: number;
}

/**
 * How the table fits into a window, of which `safe` is the part without notch and home bar. There is no layout for a phone that
 * is held upright: it shows what the same phone shows in landscape, scaled down to its width.
 */
export function fit(window: Size, safe: Size): Fit {
  if (Math.min(window.width, window.height) >= SHORT) return { phone: null, scale: Math.min(window.width / 1280, window.height / 720) };
  const upright = window.height > window.width;
  const room = upright ? { width: window.height, height: window.width } : safe;
  const less = Math.min(1, room.width / LEAST.width, room.height / LEAST.height);
  const phone = { width: room.width / less, height: room.height / less, less: upright ? 1 : less };
  return { phone, scale: Math.min(1, safe.width / phone.width, safe.height / phone.height) };
}

/**
 * Follows the window, also when the browser hides or shows its bars. While the browser itself has zoomed in, some tell the size of
 * what is in sight as that of the window, and the table would be laid out for a smaller one. Its own box keeps its size.
 */
export function useFit(): { fit: Fit; safe: RefObject<HTMLDivElement | null> } {
  const safe = useRef<HTMLDivElement>(null);
  const all = { width: innerWidth, height: innerHeight };
  const [state, setState] = useState(() => fit(all, all));
  useLayoutEffect(() => {
    const element = safe.current!;
    const measure = () => {
      const { clientWidth, clientHeight } = element.parentElement!;
      const window = isZoomed() ? { width: clientWidth, height: clientHeight } : { width: innerWidth, height: innerHeight };
      const next = fit(window, { width: element.clientWidth, height: element.clientHeight });
      setState((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    addEventListener('resize', measure);
    const leave = onZoom(measure);
    return () => {
      observer.disconnect();
      removeEventListener('resize', measure);
      leave();
    };
  }, []);
  return { fit: state, safe };
}
