/**
 * The wire contract between the browser and the server.
 *
 * Client messages are validated at runtime by `schema.ts`, which only the server loads. Server messages are typed only:
 * the client trusts the server that served it.
 */
import type { z } from 'zod';
import type { SeatView } from '../engine/view';
import type { clientMessageSchema } from './schema';
import { STARTING_WINDS, type Seat } from './seats';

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
  /** Only the host's own computer may create rooms. */
  | 'not_local'
  | 'already_seated'
  | 'room_full'
  | 'bad_credential'
  | 'seat_in_use'
  /** The link for a seat was used before, is too old, or its player came back first. */
  | 'bad_link'
  | 'not_seated'
  | 'wrong_seat'
  | 'duplicate_or_stale_seq'
  | 'seq_gap'
  | 'stale_epoch'
  | 'wrong_phase'
  | 'not_host'
  | 'not_ready'
  | 'seat_connected'
  /** The time was up, and the server has answered for this player. The message says what it did. */
  | 'too_late'
  /** The answer is not for the decision that is open now: it came twice, or somebody else's claim was first. */
  | 'stale_decision'
  | 'illegal_action'
  /** No AI is set up on the host's computer. */
  | 'no_ai'
  /** A person cannot be called what an AI is called. */
  | 'reserved_name';

/** The time of a room, in whole seconds. */
export interface TimeLimit {
  /** Free for each decision. */
  action: number;
  /** For everything beyond that, for each seat in a whole hand. */
  reserve: number;
}
export const DEFAULT_TIME: TimeLimit = { action: 5, reserve: 20 };
/** The least and the most that can be chosen. */
export const TIME_RANGE = { action: [1, 600], reserve: [0, 3_600] } as const;
/** After a riichi the server discards the drawn tile. This is how long everybody can see that it was drawn. */
export const RIICHI_DISCARD_MS = 1_000;
/** A result screen closes by itself after this long, so an absent player cannot stop the match. */
export const RESULT_MS = 75_000;

/** How long the host's new link for a lost seat can be used. */
export const SEAT_LINK_MS = 10 * 60_000;

/** The clock of one open decision. Times are the server's, in milliseconds since the epoch. */
export interface ClockView {
  /** Until then the decision is free. After it, the reserve runs. Before it runs, it stands still for a moment. */
  freeUntil: number;
  /** When both are used up. The server waits a little longer for the answer. */
  deadline: number;
  /** The reserve when the decision was opened. */
  reserve: number;
}

/** What one seat sees of the match, and its own clock. Nobody sees another seat's clock: it would show who may call. */
export interface TableView extends SeatView {
  clock: ClockView | null;
}

/**
 * `over`: the match has ended. Its players still see the final result. Seats work as in the lobby again, so that a rematch
 * can start with the same players or with somebody new.
 */
export type Phase = 'lobby' | 'table' | 'over';

export interface SeatSummary {
  /** A wind during a match, and only a place before the first one. */
  seat: Seat;
  /** null while the seat is free. */
  name: string | null;
  /** Nobody sits there: a program plays it. */
  ai: boolean;
  ready: boolean;
  connected: boolean;
  host: boolean;
  /** How many new links the host has made for this seat in this match. Whoever opened one has seen the hand. */
  newLinks: number;
}

/** `missing`: none is set up. `stopped`: the program does not answer now, and the clock plays for its seats. */
export type AiState = 'missing' | 'ready' | 'stopped';

export interface RoomView {
  roomId: string;
  phase: Phase;
  epoch: number;
  seats: SeatSummary[];
  /** The seats as the room shows them before a match: the host, then the others in the order in which they joined, then free ones. */
  boxes: Seat[];
  /** Who plays, or played, the match in `table`. The seats may have new owners after it. Null when `table` is. */
  players: string[] | null;
  /** The recipient's own seat, or null for a visitor. */
  you: Seat | null;
  /** This window may make a new link for a seat that has lost its window. */
  mayRenew: boolean;
  /** For the host's window only, which can add one. Null for all others. */
  ai: AiState | null;
  /** The host's computer keeps a record of every match in this room. */
  recorded: boolean;
  /** Chosen by whoever created the room: a match goes on for an extra round if nobody has 30,000 points at its end. */
  extraRound: boolean;
  /** Chosen by whoever created the room, for all of its matches. */
  timeLimit: TimeLimit;
  /** This recipient's view of the table. Null in the lobby, for visitors, and for players who joined after the match. */
  table: TableView | null;
}

/** What the screens call the player of a seat during a match and after it. */
export const nameOf = (room: RoomView, seat: Seat): string => room.players?.[seat] ?? room.seats[seat]!.name ?? STARTING_WINDS[seat];

export type ServerMessage =
  /** Sent when this recipient's view changed. `now` is the server's time, for showing the clock. */
  | { v: 1; type: 'room'; now: number; room: RoomView }
  /**
   * Sent only to the window that just joined or resumed the seat. `nextSeq` is the next sequence number to use. When the seats
   * are drawn, `you` in the next view is the new seat, and everything else here stays as it is.
   */
  | { v: 1; type: 'seated'; roomId: string; seat: Seat; credential: string; nextSeq: number }
  /**
   * Sent only to the window that asked for it: the secret of a link that gives the seat away once. `local`: the window that
   * was lost was on the host's computer, so the link is for that computer too.
   */
  | { v: 1; type: 'seat_link'; seat: Seat; secret: string; local: boolean }
  /** The seat was given up; the credential is dead and the window is a visitor again. */
  | { v: 1; type: 'unseated'; reason: 'left' | 'freed' }
  | { v: 1; type: 'superseded' }
  /**
   * Only for windows on the host's computer, and only while the game is open to the internet: where friends reach it, for
   * the join link. Null while there is no tunnel. Friends have the right address in their own browser already.
   */
  | { v: 1; type: 'public_address'; origin: string | null }
  /** `nextSeq` is present for rejected seated messages, so the window can realign its counter. */
  | { v: 1; type: 'rejected'; code: RejectCode; message: string; nextSeq?: number };
