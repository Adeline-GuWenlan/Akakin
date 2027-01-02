/** The draw of the seats, decided by a test. */
import type { SeatOrder } from '../../src/server/room';
import { SEATS } from '../../src/shared/seats';

/** Everybody gets the seat of the place where they sat down. */
export const inPlace = (): SeatOrder => SEATS;
