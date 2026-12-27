/** Winning hands written as text, scored without playing a match. */
import { isTileId, isSpecial, TILES, kindOf, EAST, type TileId } from '../../src/engine/tiles';
import { RULES } from '../../src/engine/scoring/config';
import { scoreWin } from '../../src/engine/scoring/score';
import type { Meld, MeldType, WinContext, WinResult } from '../../src/engine/scoring/types';
import type { Seat } from '../../src/shared/seats';
import { tokens } from './deal';

export interface Win {
  /** The concealed tiles without the winning tile, for example `234m 5pr 77z`. */
  hand: string;
  /** `pon 555p`, `chi 123m`, `ankan 1111z`, `daiminkan 2222s`, `kakan 3333p`. An `@0` at the end names who fed it. */
  melds?: string[];
  tile: string;
  /** Who dealt in. Without it the win is a Tsumo. */
  from?: Seat | undefined;
  /** Default: South wins, East deals, so the seat wind is South and the round winds are East and West. */
  seat?: Seat;
  dealer?: Seat;
  round?: 0 | 1;
  riichi?: 'riichi' | 'open' | undefined;
  double?: boolean;
  ippatsu?: boolean;
  discarderInRiichi?: boolean;
  rinshan?: boolean;
  chankan?: boolean;
  lastTile?: boolean;
  firstTurn?: boolean;
  /** Indicators, not the dora themselves. Default: none. */
  dora?: string;
  ura?: string;
}

/** Gives every token a different physical tile. Exact copies are taken first. */
function allocate(groups: string[][]): TileId[][] {
  const free = new Set<TileId>(TILES);
  const take = (tile: TileId | undefined, token: string) => {
    if (!tile || !free.delete(tile)) throw new Error(`There is no ${token} left.`);
    return tile;
  };
  const exact = groups.map((group) => group.map((token) => (isTileId(token) ? take(token, token) : token)));
  return exact.map((group) =>
    group.map((token) =>
      isTileId(token) ? token : take([...free].find((t) => t.startsWith(token) && !isSpecial(t)), token),
    ),
  );
}

export function contextOf(win: Win): WinContext {
  const { seat = 1, dealer = 0, round = 0 } = win;
  const melds = (win.melds ?? []).map((text) => {
    const [, type, tiles, from] = /^(\w+) ([^@]+?)(?: ?@(\d))?$/.exec(text)!;
    return { type: type as MeldType, tiles: tokens(tiles!), from: from ? (Number(from) as Seat) : (((seat + 3) % 4) as Seat) };
  });
  const [concealed, tile, ...melded] = allocate([tokens(win.hand), tokens(win.tile), ...melds.map((m) => m.tiles)]);
  // A miscounted hand could never win, and a test that expects no win would pass for the wrong reason.
  if (concealed!.length + 3 * melds.length !== 13) throw new Error(`${win.hand} has ${concealed!.length} tiles.`);
  // Indicators may repeat a tile of the hand, because only their kind matters here.
  const indicators = (text: string) => tokens(text).map((token) => TILES.find((t) => t.startsWith(token))!);
  return {
    seat,
    dealer,
    seatWind: EAST + ((seat - dealer + 4) % 4),
    roundWinds: RULES.roundWinds[round],
    concealed: concealed!,
    melds: melds.map(({ type, from }, i): Meld => {
      const closed = type === 'ankan';
      return { type, tiles: melded[i]!, called: closed ? null : melded[i]![0]!, from: closed ? null : from };
    }),
    winningTile: tile![0]!,
    method: win.from === undefined ? 'tsumo' : 'ron',
    from: win.from ?? null,
    riichi: win.riichi ? { open: win.riichi === 'open', double: !!win.double, ippatsu: !!win.ippatsu } : null,
    discarderInRiichi: !!win.discarderInRiichi,
    rinshan: !!win.rinshan,
    chankan: !!win.chankan,
    lastTile: !!win.lastTile,
    firstTurn: !!win.firstTurn,
    doraIndicators: indicators(win.dora ?? ''),
    uraIndicators: win.riichi ? indicators(win.ura ?? '') : [],
  };
}

export const chipTotals = (result: WinResult): number[] =>
  [0, 1, 2, 3].map((seat) => result.chips.reduce((sum, line) => sum + line.deltas[seat]!, 0));

/** What a test compares: `yaku` as `id han`, dora as `id han`, and the four balances. Null if the hand cannot win. */
export function settle(win: Win) {
  const result = scoreWin(contextOf(win));
  if (!result) return null;
  return {
    yaku: result.yaku.map((line) => (line.yakuman ? `${line.id} yakuman` : `${line.id} ${line.han}`)).sort(),
    dora: result.dora.map((line) => `${line.id} ${line.han}`).sort(),
    han: result.han,
    fu: result.fu,
    limit: result.limit,
    points: result.pointDeltas,
    chips: chipTotals(result),
  };
}

/** The balances only. */
export function balances(win: Win) {
  const settled = settle(win);
  return settled && { points: settled.points, chips: settled.chips };
}

export const yakuIn = (win: Win): string[] => settle(win)?.yaku ?? [];

/** The face of each tile that had a choice, as `7zr=5p`. */
export function wildsIn(win: Win): string[] {
  const name = (kind: number) => TILES.find((tile) => kindOf(tile) === kind)!.slice(0, 2);
  return scoreWin(contextOf(win))!.wilds.map(({ tile, as }) => `${tile}=${name(as)}`);
}
