/** Words for everything that the engine names by id. */
import type { HandResult } from '../../engine/types';
import type { Limit } from '../../engine/scoring/types';

const YAKU: Record<string, string> = {
  riichi: 'Riichi',
  'open-riichi': 'Open Riichi',
  'double-riichi': 'Double Riichi (extra)',
  ippatsu: 'Ippatsu',
  tsumo: 'Menzen Tsumo',
  pinfu: 'Pinfu',
  'pure-double-sequence': 'Iipeikou',
  'all-simples': 'Tanyao',
  'white-dragon': 'Yakuhai: Haku',
  'green-dragon': 'Yakuhai: Hatsu',
  'red-dragon': 'Yakuhai: Chun',
  'seat-wind': 'Yakuhai: seat wind',
  'round-wind': 'Yakuhai: round wind',
  'after-a-kan': 'Rinshan Kaihou',
  'robbing-a-kan': 'Chankan',
  'last-draw': 'Haitei Raoyue',
  'last-discard': 'Houtei Raoyui',
  'seven-pairs': 'Chiitoitsu',
  'mixed-triple-sequence': 'Sanshoku Doujun',
  'pure-straight': 'Ittsuu',
  'half-outside-hand': 'Chanta',
  'triple-triplet': 'Sanshoku Doukou',
  'three-concealed-triplets': 'Sanankou',
  'three-kans': 'Sankantsu',
  'all-triplets': 'Toitoi',
  'little-three-dragons': 'Shousangen',
  'all-terminals-and-honors': 'Honroutou',
  'twice-pure-double-sequence': 'Ryanpeikou',
  'half-flush': 'Honitsu',
  'full-outside-hand': 'Junchan',
  'full-flush': 'Chinitsu',
  'all-stars': 'All Stars',
  'big-all-stars': 'Big All Stars',
  'prismatic-5p': 'Prismatic 5 pin',
  'yakuman-all-stars': 'Yakuman All Stars',
  'heavenly-hand': 'Tenhou',
  'earthly-hand': 'Chiihou',
  'thirteen-orphans': 'Kokushi Musou',
  'nine-gates': 'Chuuren Poutou',
  'four-concealed-triplets': 'Suuankou',
  'four-kans': 'Suukantsu',
  'big-three-dragons': 'Daisangen',
  'little-four-winds': 'Shousuushii',
  'big-four-winds': 'Daisuushii',
  'all-honors': 'Tsuuiisou',
  'all-terminals': 'Chinroutou',
  'all-green': 'Ryuuiisou',
};

const BONUSES: Record<string, string> = {
  dora: 'Dora',
  'ura-dora': 'Ura dora',
  red: 'Red tiles',
  gold: 'Gold tiles',
  prismatic: 'Prismatic 5 pin',
  ippatsu: 'Ippatsu',
  yakuman: 'Yakuman',
  'golden-pei': 'Golden Pei, pon',
  'golden-pei-kan': 'Golden Pei, kan',
};

const LIMITS: Record<Limit, string> = {
  mangan: 'Mangan',
  haneman: 'Haneman',
  baiman: 'Baiman',
  sanbaiman: 'Sanbaiman',
  yonbaiman: 'Yonbaiman',
  yakuman: 'Yakuman',
};

export const yakuLabel = (id: string): string => YAKU[id] ?? id;
export const bonusLabel = (id: string): string => BONUSES[id] ?? id;
export const limitLabel = (limit: Limit): string => LIMITS[limit];

export const ENDINGS: Record<HandResult['reason'], string> = {
  win: 'Win',
  maneman: 'Maneman',
  'nagashi-mangan': 'Nagashi Mangan',
  exhaustive: 'Exhaustive draw',
  'four-winds': 'Aborted: four equal winds',
  'nine-terminals': 'Aborted: nine terminals and honors',
};

/** An added kan is an open one: it grew out of a pon. */
export const CALLS = { chi: 'Chi', pon: 'Pon', ankan: 'Closed Kan', kakan: 'Open Kan', daiminkan: 'Open Kan' } as const;

const number = new Intl.NumberFormat('en-US');
export const points = (value: number): string => number.format(value).replace('-', '−');
export const change = (value: number): string => (value > 0 ? `+${points(value)}` : value === 0 ? '0' : points(value));
export const count = (n: number, one: string, many = `${one}s`): string => `${points(n)} ${Math.abs(n) === 1 ? one : many}`;
