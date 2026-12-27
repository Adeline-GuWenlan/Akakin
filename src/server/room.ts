/** One room's rules: seats, readiness, host and phase. No sockets and no timers, so tests can drive it directly. */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Phase, RejectCode, RoomView, SeatedMessage } from '../shared/protocol';
import { SEATS, type Seat } from '../shared/seats';
import { systemTime } from './clock';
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
}

/** What the caller must do to connections after a message was applied. */
export type Effect = { unseat: Seat; reason: 'left' | 'freed' } | null;

export interface RoomOptions {
  now?: () => number;
  /** Where each match gets its secret seed from. Tests pass a fixed one. */
  newSeed?: () => string;
}

export class Room {
  phase: Phase = 'lobby';
  epoch = 0;
  private host: Seat | null = null;
  private table: Table | null = null;
  private readonly occupants: (Occupant | null)[] = [null, null, null, null];

  private readonly now: () => number;
  private readonly newSeed: () => string;

  constructor(
    readonly id: string,
    options: RoomOptions = {},
  ) {
    this.now = options.now ?? systemTime.now;
    this.newSeed = options.newSeed ?? (() => randomBytes(32).toString('hex'));
  }

  /** When the next seat runs out of time, or null while nobody is on the clock. */
  nextDeadline(): number | null {
    return this.table?.nextDeadline() ?? null;
  }

  /** Act for the seats whose time is up. Returns whether anything changed. */
  expire(): boolean {
    return this.table?.expire(this.now()) ?? false;
  }

  claim(seat: Seat, name: string): string {
    if (this.phase !== 'lobby') throw new Rejection('wrong_phase', 'The match has already started.');
    if (this.occupants[seat]) throw new Rejection('seat_taken', 'Someone else just took that seat.');
    const credential = randomBytes(32).toString('base64url');
    this.occupants[seat] = { name, credential, ready: false, connected: true, lastSeq: 0 };
    this.host ??= seat;
    return credential;
  }

  holdsCredential(seat: Seat, credential: string): boolean {
    const actual = this.occupants[seat]?.credential;
    if (actual === undefined) return false;
    const a = Buffer.from(actual);
    const b = Buffer.from(credential);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  setConnected(seat: Seat, connected: boolean): void {
    const occupant = this.occupants[seat];
    if (occupant) occupant.connected = connected;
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
      if (!this.table) throw new Rejection('wrong_phase', 'The match has not started.');
      const outcome = this.table.play(seat, message.decision, message.action, this.now());
      if (outcome === 'stale') throw new Rejection('stale_decision', 'That decision is already closed.');
      // Never say why: a reason could tell a player that they are furiten.
      if (outcome === 'illegal') throw new Rejection('illegal_action', 'That action is not available.');
      return null;
    }
    if (this.phase !== 'lobby') throw new Rejection('wrong_phase', 'That is only possible before the match starts.');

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
        this.table = new Table({ seed: this.newSeed() }, this.now());
        return null;
    }
  }

  /** The only way room data leaves the server. Built field by field for one recipient. */
  view(you: Seat | null): RoomView {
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
        };
      }),
      you,
      table: this.table && you !== null ? this.table.view(you) : null,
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
