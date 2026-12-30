/**
 * Every scoring value, variant constant and provisional rule. `docs/ASSUMPTIONS.md` refers to these keys by name.
 *
 * The optional local yaku of the Akakin ruleset (Sanrenko, Uumensai, Shiiaru Raotai, Daichisei) are not implemented, so
 * there is nothing to switch on.
 */
import { EAST, NORTH, SOUTH, WEST } from '../tiles';

/** Stands in every match log. Raise it with each change that lets the same tiles and actions end in another result. */
export const RULES_VERSION = 2;

export const RULES = {
  startingPoints: 25_000,
  /** Points are counted from here at the end. The 5,000 per player above the start is the oka, won by first place. */
  returnPoints: 30_000,
  uma: [30_000, 10_000, -10_000, -30_000],
  /** Everybody starts with these chips. The final conversion pays for each chip above them and charges for each below. */
  startingChips: 20,
  /** What one chip is worth at the final conversion. */
  chipValue: 2_000,

  /**
   * Tonshaba: both winds of a round are round winds. One entry per round of four dealers. The rounds after the first
   * `rounds` are extra ones, for a match in which nobody has `returnPoints` yet. The host can switch them off.
   */
  roundWinds: [
    [EAST, WEST],
    [SOUTH, NORTH],
    [EAST, WEST],
  ],
  rounds: 2,
  /** `true` would end the match after a win or a tenpai draw in the last hand if the dealer is alone in first at `returnPoints`. */
  leadingDealerEndsMatch: false,

  /** Points per honba for a Ron. A Tsumo splits it between the three payers. */
  honba: 1_500,
  riichiBet: 1_000,
  notenPayment: 3_000,

  /** Base points of the limits, before the multipliers for dealer and method. */
  limits: { mangan: 2_000, haneman: 3_000, baiman: 4_000, sanbaiman: 6_000, yonbaiman: 8_000, yakuman: 8_000 },
  /** The least han for each limit. Kazoe (13 han and more) is a Yonbaiman, not a yakuman. */
  hanLimits: [
    { han: 13, limit: 'yonbaiman' },
    { han: 11, limit: 'sanbaiman' },
    { han: 8, limit: 'baiman' },
    { han: 6, limit: 'haneman' },
    { han: 5, limit: 'mangan' },
  ],
  /** `true` would round 4 han 30 fu and 3 han 60 fu up to a mangan. */
  kiriageMangan: false,

  /** Different yakuman in one hand are added up, in points and in yakuman chips. No single yakuman counts double. */
  yakumanStack: true,
  /** The player who fed the last set of Big Three Dragons or Big Four Winds pays for it. */
  liability: true,

  fu: {
    base: 20,
    closedRon: 10,
    /** Not with Pinfu. */
    tsumo: 2,
    /** An open hand without any other fu. */
    openPinfu: 2,
    /** Exact, and never rounded. */
    sevenPairs: 25,
    /** An edge, closed or pair wait. */
    wait: 2,
    /** A pair of dragons, of the seat wind or of a round wind. */
    valuePair: 2,
    /** A pair that is both the seat wind and a round wind. */
    doubleWindPair: 4,
    /** A melded triplet of simples. Doubled for terminals and honors, doubled if concealed, times four for a kan. */
    triplet: 2,
  },

  /** What a riichi in the first go-around adds to Riichi or Open Riichi. */
  doubleRiichiExtraHan: 1,
  /** Four identical tiles count as two pairs. */
  kansaiChiitoi: true,

  /** Shiro Pocchi is wild when drawn by any closed tenpai hand. `true` would also ask for a riichi. */
  shiroPocchiNeedsRiichi: false,

  /**
   * All Stars. The physical tiles must match the state of the hand: red when closed, gold when open. PROVISIONAL: only
   * the highest tier counts, and only once. `false` would add up every tier that is reached.
   */
  allStars: {
    highestTierOnly: true,
    closed: { sets: [['3mr', '3pr', '3sr'], ['5mr', '5pr', '5sr']], honors: ['5zr', '7zr'] },
    open: { sets: [['5mg', '5pg', '5sg'], ['7mg', '7pg', '7sg']], honors: ['4zg', '6zg'] },
  },

  /**
   * PROVISIONAL: which of several legal readings of a hand is settled. The first difference decides. If there is none,
   * the reading found first is kept: a wild tile stays itself if it can, then stands for the lowest face in hand order.
   */
  preferredReading: ['points', 'chips', 'han', 'fu'],

  /** Maneman: how many of the first discards must match another player's, in order. */
  manemanRows: [
    { discards: 6, limit: 'mangan' },
    { discards: 12, limit: 'yakuman' },
  ],

  /** The discarder pays these once on a Ron, and each of the three others pays them on a Tsumo. */
  chips: {
    /** For each red tile (with the Prismatic 5p) in a closed hand, or each gold tile in an open one. */
    specialTile: 1,
    ippatsu: 1,
    /** For each ura dora in the hand. */
    uraDora: 1,
    /** For each yakuman, on top of the other chips of the hand. */
    yakumanRon: 10,
    yakumanTsumoEach: 5,
    /** Paid at once: by the discarder for a pon with the Golden Pei, or by each player for a kan with it. */
    goldenPeiPon: 1,
    goldenPeiKanEach: 1,
  },
} as const;

/** The han of each yaku in a closed and in an open hand. 0: the yaku does not count in an open hand. */
export const YAKU_HAN = {
  riichi: [1, 0],
  /** This includes the riichi itself. */
  'open-riichi': [2, 0],
  ippatsu: [1, 0],
  tsumo: [1, 0],
  pinfu: [1, 0],
  'pure-double-sequence': [1, 0],
  'all-simples': [1, 1],
  'white-dragon': [1, 1],
  'green-dragon': [1, 1],
  'red-dragon': [1, 1],
  'seat-wind': [1, 1],
  'round-wind': [1, 1],
  'after-a-kan': [1, 1],
  'robbing-a-kan': [1, 1],
  'last-draw': [1, 1],
  'last-discard': [1, 1],
  'seven-pairs': [2, 0],
  'mixed-triple-sequence': [2, 1],
  'pure-straight': [2, 1],
  'half-outside-hand': [2, 1],
  'triple-triplet': [2, 2],
  'three-concealed-triplets': [2, 2],
  'three-kans': [2, 2],
  'all-triplets': [2, 2],
  'little-three-dragons': [2, 2],
  'all-terminals-and-honors': [2, 2],
  'twice-pure-double-sequence': [3, 0],
  'half-flush': [3, 2],
  'full-outside-hand': [3, 2],
  'full-flush': [6, 5],

  'all-stars': [1, 1],
  'big-all-stars': [3, 3],
  /** Only for an open hand that has no other yaku. In a closed hand the tile is a red dora instead. */
  'prismatic-5p': [0, 1],
} as const satisfies Record<string, readonly [closed: number, open: number]>;
