/**
 * PROVISIONAL scoring. The contract in `types.ts` is final. This implementation only knows enough yaku to play and test
 * complete matches: it uses a fixed 30 fu, and it leaves out most yaku, All Stars and the Prismatic 5p rule.
 */
import { isClosed, isSevenPairs, isStandardShape, isThirteenOrphans, winningCompletions, type Completion } from '../shape';
import { EAST, HAKU, KINDS, doraFrom, isGold, isRed, isTerminalOrHonor, kindOf, type TileId } from '../tiles';
import { RULES } from './config';
import { chipPayment, pointPayment } from './payments';
import type { Limit, WinContext, WinResult, YakuLine } from './types';

/** The best legal result, or null if the tile does not complete the hand or the hand has no yaku. */
export function scoreWin(context: WinContext): WinResult | null {
  let best: WinResult | null = null;
  for (const completion of winningCompletions(context)) {
    const result = scoreCompletion(context, completion);
    if (result && (!best || gain(context, result) > gain(context, best))) best = result;
  }
  return best;
}

const gain = (context: WinContext, result: WinResult) => result.pointDeltas[context.seat]!;

function scoreCompletion(context: WinContext, { counts, akaChunAs, winAs }: Completion): WinResult | null {
  const { riichi, melds, concealed, winningTile, method } = context;
  const closed = isClosed(melds);
  const tiles: TileId[] = [...concealed, ...melds.flatMap((meld) => meld.tiles), winningTile];
  const faces = [...counts];
  for (const tile of melds.flatMap((meld) => meld.tiles)) faces[kindOf(tile)]! += 1;

  const yaku: YakuLine[] = [];
  const add = (id: string, han: number, applies: boolean) => applies && yaku.push({ id, han, yakuman: 0 });
  const yakuman = (id: string, applies: boolean) => applies && yaku.push({ id, han: 0, yakuman: 1 });
  yakuman('thirteen-orphans', melds.length === 0 && isThirteenOrphans(counts));
  yakuman('first-draw', context.firstTurn);
  yakuman('open-riichi', !!riichi?.open && method === 'ron' && !context.discarderInRiichi);
  if (yaku.length === 0) {
    add(riichi?.open ? 'open-riichi' : 'riichi', riichi?.open ? RULES.openRiichiHan : 1, riichi !== null);
    add('double-riichi', 1, !!riichi?.double);
    add('ippatsu', 1, !!riichi?.ippatsu);
    add('tsumo', 1, method === 'tsumo' && closed);
    add('after-a-kan', 1, context.rinshan);
    add('robbing-a-kan', 1, context.chankan);
    add('last-tile', 1, context.lastTile);
    add('all-simples', 1, faces.every((n, kind) => n === 0 || !isTerminalOrHonor(kind)));
    add('seven-pairs', 2, melds.length === 0 && isSevenPairs(counts) && !isStandardShape(counts));
    for (let kind = EAST; kind < KINDS; kind++) {
      if (faces[kind]! < 3) continue;
      add('value-tile', 1, kind >= HAKU);
      add('seat-wind', 1, kind === context.seatWind);
      add('round-wind', 1, context.roundWinds.includes(kind));
    }
  }
  if (yaku.length === 0) return null;

  const matches = (indicators: readonly TileId[]) =>
    indicators.reduce((sum, indicator) => sum + faces[doraFrom(indicator)]!, 0);
  const special = tiles.filter(closed ? isRed : isGold).length;
  const ura = matches(context.uraIndicators);
  const dora = [
    { id: 'dora', han: matches(context.doraIndicators) },
    { id: 'ura-dora', han: ura },
    { id: closed ? 'red' : 'gold', han: special },
  ].filter((line) => line.han > 0);

  const isYakuman = yaku.some((line) => line.yakuman > 0);
  const han = isYakuman ? 0 : [...yaku, ...dora].reduce((sum, line) => sum + line.han, 0);
  const fu = 30;
  const limit = isYakuman ? 'yakuman' : limitFor(han);
  const basePoints = limit ? RULES.limits[limit] : fu * 2 ** (2 + han);
  const chips = [
    { id: 'special-tiles', each: special },
    { id: 'ippatsu', each: riichi?.ippatsu ? 1 : 0 },
    { id: 'ura-dora', each: ura },
    { id: 'yakuman', each: !isYakuman ? 0 : method === 'ron' ? RULES.chips.yakumanRon : RULES.chips.yakumanTsumoEach },
  ].filter((line) => line.each > 0);

  return {
    wilds: [
      ...(akaChunAs === null ? [] : [{ tile: concealed.find((t) => t === '7zr')!, as: akaChunAs }]),
      ...(winAs === kindOf(winningTile) ? [] : [{ tile: winningTile, as: winAs }]),
    ],
    winAs,
    yaku,
    dora,
    han,
    fu,
    limit,
    basePoints,
    pointDeltas: pointPayment(context, context.dealer, basePoints),
    chips: chips.map(({ id, each }) => ({ id, deltas: chipPayment(context, each) })),
  };
}

function limitFor(han: number): Limit | null {
  if (han >= 13) return 'yonbaiman';
  if (han >= 11) return 'sanbaiman';
  if (han >= 8) return 'baiman';
  if (han >= 6) return 'haneman';
  if (han >= 5) return 'mangan';
  return null;
}
