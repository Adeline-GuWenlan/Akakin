/** Seats are numbered in turn order. In a match, seat 0 is the first dealer (East). Before it they are only places at the table. */
export const SEATS = [0, 1, 2, 3] as const;
export type Seat = (typeof SEATS)[number];

/** What every screen calls the winds. */
export const STARTING_WINDS = ['東', '南', '西', '北'] as const;

/** Where a seat appears on a viewer's screen. Play passes to the player on the right. */
export type Position = 'bottom' | 'right' | 'top' | 'left';
const POSITIONS: readonly Position[] = ['bottom', 'right', 'top', 'left'];

export function positionOf(viewer: Seat, seat: Seat): Position {
  return POSITIONS[(seat - viewer + 4) % 4]!;
}
