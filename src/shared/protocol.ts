/**
 * The wire contract between the browser and the server.
 *
 * Client messages are validated at runtime by `schema.ts`, which only the server loads. Server messages are typed only:
 * the client trusts the server that served it.
 */
import type { z } from 'zod';
import type { SeatView } from '../engine/view';
import type { clientMessageSchema } from './schema';
import type { Seat } from './seats';

export const PROTOCOL_VERSION = 1;
export const WS_PATH = '/ws';
export const NAME_MAX = 20;
/** Close code sent to a window whose seat was moved to another window. That window must not reconnect by itself. */
export const CLOSE_SUPERSEDED = 4001;

export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type SeatedMessage = Extract<ClientMessage, { seq: number }>;

export type RejectCode =
  | 'bad_message'
  | 'bad_version'
  | 'no_such_room'
  | 'room_limit'
  | 'already_seated'
  | 'seat_taken'
  | 'bad_credential'
  | 'seat_in_use'
  | 'not_seated'
  | 'wrong_seat'
  | 'duplicate_or_stale_seq'
  | 'seq_gap'
  | 'stale_epoch'
  | 'wrong_phase'
  | 'not_host'
  | 'not_ready'
  | 'seat_connected'
  /** The answer is not for the decision that is open now: it came too late, or twice. */
  | 'stale_decision'
  | 'illegal_action';

/** The clock of one open decision. Times are the server's, in milliseconds since the epoch. */
export interface ClockView {
  /** Until then the decision is free. After it, the reserve runs. */
  freeUntil: number;
  deadline: number;
  /** The reserve when the decision was opened. */
  reserve: number;
}

/** What one seat sees of the match, and its own clock. Nobody sees another seat's clock: it would show who may call. */
export interface TableView extends SeatView {
  clock: ClockView | null;
}

export type Phase = 'lobby' | 'table';

export interface SeatSummary {
  seat: Seat;
  /** null while the seat is free. */
  name: string | null;
  ready: boolean;
  connected: boolean;
  host: boolean;
}

export interface RoomView {
  roomId: string;
  phase: Phase;
  epoch: number;
  seats: SeatSummary[];
  /** The recipient's own seat, or null for a visitor. */
  you: Seat | null;
  /** This recipient's view of the table. Null in the lobby and for visitors. */
  table: TableView | null;
}

export type ServerMessage =
  /** Sent when this recipient's view changed. `now` is the server's time, for showing the clock. */
  | { v: 1; type: 'room'; now: number; room: RoomView }
  /** Sent only to the window that just claimed or resumed the seat. `nextSeq` is the next sequence number to use. */
  | { v: 1; type: 'seated'; roomId: string; seat: Seat; credential: string; nextSeq: number }
  /** The seat was given up; the credential is dead and the window is a visitor again. */
  | { v: 1; type: 'unseated'; reason: 'left' | 'freed' }
  | { v: 1; type: 'superseded' }
  /** `nextSeq` is present for rejected seated messages, so the window can realign its counter. */
  | { v: 1; type: 'rejected'; code: RejectCode; message: string; nextSeq?: number };
