/** Names of tiles and rounds, for the screens and for the shuffle report. */
import { kindName, kindOf, type Kind, type TileId } from '../engine/tiles';
import { STARTING_WINDS } from './seats';

const SUITS: Record<string, string> = { m: 'man', p: 'pin', s: 'sou' };
const HONORS = [...STARTING_WINDS, 'Haku', 'Hatsu', 'Chun'];
const SPECIAL_HONORS: Record<string, string> = {
  '4zg': 'Golden Pei',
  '5zr': 'Shiro Pocchi',
  '6zg': 'Golden Hatsu',
  '7zr': 'Aka Chun',
};
const COLORS: Record<string, string> = { r: 'Red ', g: 'Gold ', x: 'Prismatic ' };
const ROUNDS = ['东西', '南北'];

export function kindLabel(kind: Kind): string {
  const [rank, suit] = kindName(kind) as unknown as [string, string];
  return suit === 'z' ? HONORS[Number(rank) - 1]! : `${rank} ${SUITS[suit]}`;
}

export const tileLabel = (tile: TileId): string =>
  SPECIAL_HONORS[tile] ?? (COLORS[tile[2]!] ?? '') + kindLabel(kindOf(tile));

/** The hand within the round is the dealer's starting seat. */
export const roundLabel = (round: number, dealer: number): string => `${ROUNDS[round]} round, hand ${dealer + 1}`;
/** The short name of the hand, as other games write it: "South 2". */
export const handName = (round: number, dealer: number): string => `${['East', 'South'][round]} ${dealer + 1}`;
/** The two winds that are round winds now. */
export const roundWinds = (round: number): string => ROUNDS[round]!;
