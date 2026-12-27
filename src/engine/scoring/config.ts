/** Every variant constant and provisional rule. `docs/ASSUMPTIONS.md` refers to these keys by name. */
import { EAST, NORTH, SOUTH, WEST } from '../tiles';

export const RULES = {
  startingPoints: 25_000,
  /** Points are counted from here at the end. The 5,000 per player above the start is the oka, won by first place. */
  returnPoints: 30_000,
  uma: [30_000, 10_000, -10_000, -30_000],
  /** What one chip is worth at the final conversion. */
  chipValue: 2_000,

  /** Tonshaba: both winds of a round are round winds. One entry per round of four dealers. */
  roundWinds: [
    [EAST, WEST],
    [SOUTH, NORTH],
  ],
  /** After a win or a tenpai draw in the last hand, the match ends if the dealer is alone in first at `returnPoints`. */
  leadingDealerEndsMatch: true,

  /** Points per honba for a Ron. A Tsumo splits it between the three payers. */
  honba: 1_500,
  riichiBet: 1_000,
  notenPayment: 3_000,

  /** Base points of the limits, before the multipliers for dealer and method. */
  limits: { mangan: 2_000, haneman: 3_000, baiman: 4_000, sanbaiman: 6_000, yonbaiman: 8_000, yakuman: 8_000 },

  openRiichiHan: 2,
  /** Four identical tiles count as two pairs. */
  kansaiChiitoi: true,

  /** Shiro Pocchi is wild when drawn by any closed tenpai hand. `true` would also ask for a riichi. */
  shiroPocchiNeedsRiichi: false,

  /** Maneman: how many of the first discards must match another player's, in order. */
  manemanRows: [
    { discards: 6, limit: 'mangan' },
    { discards: 12, limit: 'yakuman' },
  ],

  chips: {
    yakumanRon: 10,
    yakumanTsumoEach: 5,
    /** Paid at once: by the discarder for a pon with the Golden Pei, or by each player for a kan with it. */
    goldenPeiPon: 1,
    goldenPeiKanEach: 1,
  },
} as const;
