/** One room's rules: seats, readiness, host and phase. No sockets and no timers, so tests can drive it directly. */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { DEFAULT_TIME, SEAT_LINK_MS, type Phase, type RejectCode, type RoomView, type SeatedMessage, type TimeLimit } from '../shared/protocol';
import type { MatchOptions } from '../engine/match';
import type { Action, MatchState } from '../engine/types';
import { tileLabel } from '../shared/names';
import { SEATS, type Seat } from '../shared/seats';
import { systemTime } from './clock';
import type { HandNotes, RecordMatch } from './match-log';
import { recordOf, type RecordDeal } from './shuffle-log';
import { Table } from './table';

export class Rejection extends Error {
  constructor(
    readonly code: RejectCode,
    message: string,
  ) {
    super(message);
  }
}

interface Occupant {
  name: string;
  credential: string;
  ready: boolean;
  connected: boolean;
  lastSeq: number;
  /** Sat at the table in the latest match, and so may see its final result. */
  played: boolean;
  /** The link that gives this seat to whoever opens it first. */
  link: { secret: string; until: number } | null;
  newLinks: number;
}

const newSecret = () => randomBytes(32).toString('base64url');

function same(one: string, other: string): boolean {
  const [a, b] = [Buffer.from(one), Buffer.from(other)];
  return a.length === b.length && timingSafeEqual(a, b);
}

/** What the clock did in a player's place, for that player. */
const tooLate = (action: Action): string =>
  `Too late: your time was up, so ${action.type === 'discard' ? `${tileLabel(action.tile)} was discarded for you` : 'you passed'}.`;

/** What the caller must do to connections after a message was applied. */
export type Effect = { unseat: Seat; reason: 'left' | 'freed' } | null;

export interface RoomOptions {
  now?: () => number;
  /**
   * Where each match gets its secret seed from. Tests pass a fixed seed, or the exact wall of the first deal. Only code
   * that starts a server can set this: `main.ts` does not, and no message, address or environment variable reaches it.
   */
  newMatch?: () => MatchOptions;
  /** Whether the matches of this room have an extra round if nobody has 30,000 points at the end. They do unless this is false. */
  extraRound?: boolean;
  /** The time for all matches of this room. */
  timeLimit?: TimeLimit;
  /** Gets each deal when its hand is over, or when the room closes. */
  recordDeal?: RecordDeal;
  /** Gets everything about each match, hand by hand. Without it nothing is recorded, and nobody is told so. */
  recordMatch?: RecordMatch;
}

export class Room {
  phase: Phase = 'lobby';
  epoch = 0;
  host: Seat | null = null;
  private table: Table | null = null;
  private players: string[] = [];
  private matches = 0;
  private readonly occupants: (Occupant | null)[] = [null, null, null, null];

  private readonly now: () => number;
  private readonly newMatch: () => MatchOptions;
  private readonly extraRound: boolean;
  private readonly timeLimit: TimeLimit;
  private readonly recordDeal: RecordDeal | undefined;
  private readonly recordMatch: RecordMatch | undefined;

  constructor(
    readonly id: string,
    options: RoomOptions = {},
  ) {
    this.now = options.now ?? systemTime.now;
    this.newMatch = options.newMatch ?? (() => ({ seed: randomBytes(32).toString('hex') }));
    this.extraRound = options.extraRound ?? true;
    this.timeLimit = options.timeLimit ?? DEFAULT_TIME;
    this.recordDeal = options.recordDeal;
    this.recordMatch = options.recordMatch;
  }

  /** The room ends. A hand that is still being played is recorded now. */
  close(): void {
    this.table?.close();
  }

  /** When the next seat runs out of time, or null while nobody is on the clock. */
  nextDeadline(): number | null {
    return this.table?.nextDeadline() ?? null;
  }

  /** Act for the seats whose time is up. Returns whether anything changed. */
  expire(): boolean {
    const changed = this.table?.expire(this.now()) ?? false;
    this.noticeEnd();
    return changed;
  }

  /** After the match, everybody has to agree again before the next one. */
  private noticeEnd(): void {
    if (this.phase !== 'table' || !this.table?.over) return;
    this.phase = 'over';
    this.epoch += 1;
    for (const occupant of this.occupants) if (occupant) occupant.ready = false;
  }

  claim(seat: Seat, name: string): string {
    if (this.phase === 'table') throw new Rejection('wrong_phase', 'The match has already started.');
    if (this.occupants[seat]) throw new Rejection('seat_taken', 'Someone else just took that seat.');
    const credential = newSecret();
    this.occupants[seat] = { name, credential, ready: false, connected: true, lastSeq: 0, played: false, link: null, newLinks: 0 };
    this.host ??= seat;
    return credential;
  }

  holdsCredential(seat: Seat, credential: string): boolean {
    const actual = this.occupants[seat]?.credential;
    return actual !== undefined && same(actual, credential);
  }

  /** A secret that gives this seat to somebody else once. Only for a seat that has lost its window during a match. */
  renew(seat: Seat): string {
    if (this.phase !== 'table') throw new Rejection('wrong_phase', 'Seats get new links only during a match.');
    const occupant = this.occupant(seat);
    if (occupant.connected) throw new Rejection('seat_connected', 'That player is still connected.');
    const secret = newSecret();
    occupant.link = { secret, until: this.now() + SEAT_LINK_MS };
    occupant.newLinks += 1;
    return secret;
  }

  /** The seat's new credential, in exchange for the secret of its link. Neither the secret nor the old credential works again. */
  redeem(seat: Seat, secret: string): string {
    const occupant = this.occupants[seat];
    const link = occupant?.link;
    if (!occupant || !link || this.now() >= link.until || !same(link.secret, secret)) {
      throw new Rejection('bad_link', 'This link for a seat does not work any more. Ask the host for a new one.');
    }
    occupant.link = null;
    occupant.credential = newSecret();
    return occupant.credential;
  }

  setConnected(seat: Seat, connected: boolean): void {
    const occupant = this.occupants[seat];
    if (!occupant) return;
    occupant.connected = connected;
    // A player who came back alone needs no link, and nobody else may use it later.
    if (connected) occupant.link = null;
  }

  nextSeq(seat: Seat): number {
    return this.occupant(seat).lastSeq + 1;
  }

  /**
   * Apply one message from the connection that controls `seat`.
   * The checks run from identity to order to meaning. Only a message in the right order uses up its sequence number,
   * and it does so even if the action itself is then refused.
   */
  apply(seat: Seat, message: SeatedMessage): Effect {
    const me = this.occupant(seat);
    if (message.seat !== seat) throw new Rejection('wrong_seat', 'This window does not control that seat.');
    if (message.seq <= me.lastSeq) throw new Rejection('duplicate_or_stale_seq', 'That action was already handled.');
    if (message.seq !== me.lastSeq + 1) throw new Rejection('seq_gap', 'An earlier action is missing.');
    me.lastSeq = message.seq;
    if (message.epoch !== this.epoch) throw new Rejection('stale_epoch', 'The room has moved on since that action.');
    if (message.type === 'play') {
      if (this.phase !== 'table' || !this.table) throw new Rejection('wrong_phase', 'No match is being played.');
      const outcome = this.table.play(seat, message.decision, message.action, this.now());
      if (outcome === 'stale') {
        const made = this.table.madeByClock(seat, message.decision);
        if (made) throw new Rejection('too_late', tooLate(made));
        throw new Rejection('stale_decision', 'That decision is already closed.');
      }
      // Never say why. The view tells a player about their own furiten, and a refusal tells nobody anything.
      if (outcome === 'illegal') throw new Rejection('illegal_action', 'That action is not available.');
      this.noticeEnd();
      return null;
    }
    if (this.phase === 'table') throw new Rejection('wrong_phase', 'That is not possible during a match.');

    switch (message.type) {
      case 'set_ready':
        me.ready = message.ready;
        return null;
      case 'leave_seat':
        this.vacate(seat);
        return { unseat: seat, reason: 'left' };
      case 'free_seat': {
        const target = this.occupants[message.target];
        if (!target) return null;
        if (target.connected) throw new Rejection('seat_connected', 'That player is still connected.');
        this.vacate(message.target);
        return { unseat: message.target, reason: 'freed' };
      }
      case 'start_match':
        if (this.host !== seat) throw new Rejection('not_host', 'Only the host can start the match.');
        if (!this.occupants.every((o) => o?.ready && o.connected)) {
          throw new Rejection('not_ready', 'Four connected, ready players are needed.');
        }
        this.phase = 'table';
        this.epoch += 1;
        this.players = this.occupants.map((occupant) => occupant!.name);
        this.table = this.newTable();
        for (const occupant of this.occupants) Object.assign(occupant!, { played: true, newLinks: 0 });
        return null;
    }
  }

  private newTable(): Table {
    const match = (this.matches += 1);
    const { extraRound, timeLimit } = this;
    const recordHand = this.recordMatch?.({ startedAt: this.now(), room: this.id, match, names: this.players, extraRound, timeLimit });
    const onDealOver = (state: MatchState, notes: HandNotes) => {
      this.recordDeal?.(recordOf(state, notes.dealtAt, this.id, match));
      recordHand?.(state, notes);
    };
    return new Table({ ...this.newMatch(), extraRound }, this.now(), onDealOver, timeLimit);
  }

  /** The only way room data leaves the server. Built field by field for one recipient. */
  view(you: Seat | null, mayRenew = false): RoomView {
    const table = this.table && you !== null && this.occupants[you]?.played ? this.table.view(you) : null;
    return {
      roomId: this.id,
      phase: this.phase,
      epoch: this.epoch,
      seats: SEATS.map((seat) => {
        const o = this.occupants[seat];
        return {
          seat,
          name: o?.name ?? null,
          ready: o?.ready ?? false,
          connected: o?.connected ?? false,
          host: this.host === seat,
          newLinks: o?.newLinks ?? 0,
        };
      }),
      players: table && this.players,
      you,
      mayRenew,
      recorded: this.recordMatch !== undefined,
      extraRound: this.extraRound,
      timeLimit: this.timeLimit,
      table,
    };
  }

  private occupant(seat: Seat): Occupant {
    const occupant = this.occupants[seat];
    if (!occupant) throw new Rejection('not_seated', 'That seat is empty.');
    return occupant;
  }

  private vacate(seat: Seat): void {
    this.occupants[seat] = null;
    if (this.host !== seat) return;
    // Prefer a connected player, so the room is not left with an absent host.
    const next = SEATS.filter((s) => this.occupants[s]);
    this.host = next.find((s) => this.occupants[s]!.connected) ?? next[0] ?? null;
  }
}
