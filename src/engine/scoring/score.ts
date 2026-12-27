/** Settles a winning hand: tries every legal reading and keeps the one that pays the winner most. */
import { isClosed, winningCompletions, winningFaces, type Completion } from '../shape';
import {
  AKA_CHUN,
  CHUN,
  EAST,
  HAKU,
  NORTH,
  doraFrom,
  isGold,
  isPrismatic,
  isRed,
  kindOf,
  type TileId,
} from '../tiles';
import type { Seat } from '../../shared/seats';
import { RULES } from './config';
import { formsOf, type Form } from './forms';
import { fuOf } from './fu';
import { addDeltas, chipPayment, liablePayment, pointPayment } from './payments';
import type { Limit, Meld, WinContext, WinResult, YakuLine } from './types';
import { yakuOf } from './yaku';

/** The best legal result, or null if the tile does not complete the hand or the hand has no yaku. */
export function scoreWin(context: WinContext): WinResult | null {
  let best: WinResult | null = null;
  for (const completion of winningCompletions(context)) {
    for (const form of formsOf(completion.counts, context.melds, completion.winAs, context.method)) {
      const result = scoreForm(context, completion, form);
      if (result && (!best || isBetter(context.seat, result, best))) best = result;
    }
  }
  return best;
}

const MEASURES = {
  points: (result: WinResult, seat: Seat) => result.pointDeltas[seat]!,
  chips: (result: WinResult, seat: Seat) => result.chips.reduce((sum, line) => sum + line.deltas[seat]!, 0),
  han: (result: WinResult) => result.han,
  fu: (result: WinResult) => result.fu,
};

function isBetter(seat: Seat, a: WinResult, b: WinResult): boolean {
  for (const name of RULES.preferredReading) {
    const difference = MEASURES[name](a, seat) - MEASURES[name](b, seat);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

function scoreForm(context: WinContext, completion: Completion, form: Form): WinResult | null {
  const { melds, concealed, winningTile, riichi } = context;
  const { counts, akaChunAs, winAs } = completion;
  const closed = isClosed(melds);
  const melded = melds.flatMap((meld) => meld.tiles);
  const tiles: TileId[] = [...concealed, winningTile, ...melded];
  const faces = [...counts];
  for (const tile of melded) faces[kindOf(tile)]! += 1;

  const yaku = yakuOf(context, { form, closed, faces, tiles });
  if (yaku.length === 0) return null;

  // Dora go by the face that a tile stands for, special tiles by what they physically are.
  const matches = (indicators: readonly TileId[]) =>
    indicators.reduce((sum, indicator) => sum + faces[doraFrom(indicator)]!, 0);
  const ura = matches(context.uraIndicators);
  const special = [
    { id: 'red', count: closed ? tiles.filter(isRed).length : 0 },
    { id: 'prismatic', count: closed ? tiles.filter(isPrismatic).length : 0 },
    { id: 'gold', count: closed ? 0 : tiles.filter(isGold).length },
  ];

  const met = yaku.reduce((sum, line) => sum + line.yakuman, 0);
  const yakuman = RULES.yakumanStack ? met : Math.min(met, 1);
  const dora =
    yakuman > 0
      ? []
      : [
          { id: 'dora', han: matches(context.doraIndicators) },
          { id: 'ura-dora', han: ura },
          ...special.map(({ id, count }) => ({ id, han: count })),
        ].filter((line) => line.han > 0);
  const han = [...yaku, ...dora].reduce((sum, line) => sum + line.han, 0);
  const fu = yakuman > 0 ? 0 : fuOf(context, form, closed);
  const { limit, basePoints } = yakuman > 0 ? yakumanValue(yakuman) : handValue(han, fu);
  const liable = yakuman > 0 ? liableFor(melds, yaku) : null;

  const chips = [
    ...special.map(({ id, count }) => ({ id, each: count * RULES.chips.specialTile })),
    { id: 'ippatsu', each: riichi?.ippatsu ? RULES.chips.ippatsu : 0 },
    { id: 'ura-dora', each: ura * RULES.chips.uraDora },
  ]
    .filter((line) => line.each > 0)
    .map(({ id, each }) => ({ id, deltas: chipPayment(context, each) }));
  if (yakuman > 0) chips.push({ id: 'yakuman', deltas: yakumanChips(context, yakuman, liable) });

  return {
    wilds: [
      ...(akaChunAs === null ? [] : [{ tile: AKA_CHUN, as: akaChunAs }]),
      ...(winningFaces(context).length > 1 ? [{ tile: winningTile, as: winAs }] : []),
    ],
    winAs,
    yaku,
    dora,
    han,
    fu,
    limit,
    yakuman,
    liable,
    basePoints,
    pointDeltas: winPayment(context, basePoints, liable),
    chips,
  };
}

// --- The value of the hand ---

const yakumanValue = (yakuman: number) => ({ limit: 'yakuman' as const, basePoints: yakuman * RULES.limits.yakuman });

function handValue(han: number, fu: number): { limit: Limit | null; basePoints: number } {
  const byHan = RULES.hanLimits.find((row) => han >= row.han);
  if (byHan) return { limit: byHan.limit, basePoints: RULES.limits[byHan.limit] };
  const basePoints = fu * 2 ** (han + 2);
  const { mangan } = RULES.limits;
  // 4 han 30 fu and 3 han 60 fu both have 1,920 base points.
  if (basePoints >= mangan || (RULES.kiriageMangan && basePoints >= 1_920)) return { limit: 'mangan', basePoints: mangan };
  return { limit: null, basePoints };
}

// --- Liability ---

/** The player who fed the last set of Big Three Dragons or Big Four Winds, if all of its sets lie on the table. */
function liableFor(melds: readonly Meld[], yaku: readonly YakuLine[]): Seat | null {
  if (!RULES.liability) return null;
  const has = (id: string) => yaku.some((line) => line.id === id);
  const fedBy = (from: number, to: number, sets: number) => {
    const group = melds.filter(({ type, tiles }) => type !== 'chi' && kindOf(tiles[0]!) >= from && kindOf(tiles[0]!) <= to);
    return group.length === sets ? group.at(-1)!.from : null;
  };
  if (has('big-three-dragons')) return fedBy(HAKU, CHUN, 3);
  if (has('big-four-winds')) return fedBy(EAST, NORTH, 4);
  return null;
}

/** Only one yakuman of a hand can come with liability. Everything else is paid as usual. */
function winPayment(context: WinContext, basePoints: number, liable: Seat | null): number[] {
  if (liable === null) return pointPayment(context, context.dealer, basePoints);
  const one = RULES.limits.yakuman;
  const deltas = pointPayment(context, context.dealer, basePoints - one);
  addDeltas(deltas, liablePayment(context, liable, one * (context.seat === context.dealer ? 6 : 4)));
  return deltas;
}

function yakumanChips(context: WinContext, yakuman: number, liable: Seat | null): number[] {
  const { yakumanRon, yakumanTsumoEach } = RULES.chips;
  const each = context.method === 'ron' ? yakumanRon : yakumanTsumoEach;
  if (liable === null) return chipPayment(context, each * yakuman);
  const deltas = chipPayment(context, each * (yakuman - 1));
  addDeltas(deltas, liablePayment(context, liable, context.method === 'ron' ? each : 3 * each));
  return deltas;
}
