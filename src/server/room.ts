/** One room's rules: seats, readiness, host and phase. No sockets and no timers, so tests can drive it directly. */
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { DEFAULT_TIME, SEAT_LINK_MS, type AiState, type Phase, type RejectCode, type RoomView, type SeatedMessage, type TimeLimit } from '../shared/protocol';
import type { MatchOptions } from '../engine/match';
import type { Action, MatchState } from '../engine/types';
import { tileLabel } from '../shared/names';
import { SEATS, type Seat } from '../shared/seats';
import type { Question } from './ai';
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
  /** Played by the program. It has no window, and nothing that could give its seat to one. It is always there and ready. */
  ai: boolean;
  /** Which one they were of all who ever joined this room */
  joined: number;
  /** Null for an AI */
  credential: string | null;
  ready: boolean;
  connected: boolean;
  lastSeq: number;
  /** Sat at the table in the latest match, and so may see its final result. */
  played: boolean;
  /** The link that gives this seat to whoever opens it first. */
  link: { secret: string; until: number } | null;
  newLinks: number;
}

/** What an AI is called, and what reads like it. No person may have such a name. */
const AI_NAME = /^[aаα][ilіι1|]\s*\d+$/iu;

const newSecret = () => randomBytes(32).toString('base64url');

function same(one: string, other: string): boolean {
  const [a, b] = [Buffer.from(one), Buffer.from(other)];
  return a.length === b.length && timingSafeEqual(a, b);
}

/** An AI's name on the table has no mark beside it, so it must say enough. */
export function checkName(name: string): void {
  if (AI_NAME.test(name.normalize('NFKC'))) throw new Rejection('reserved_name', 'That is a name for AI players. Please choose another one.');
}

/** What the clock did in a player's place, for that player. */
const tooLate = (action: Action): string =>
  `Too late: your time was up, so ${action.type === 'discard' ? `${tileLabel(action.tile)} was discarded for you` : 'you passed'}.`;

/** What the caller must do to connections after a message was applied. */
export type Effect = { unseat: Seat; reason: 'left' | 'freed' } | { order: SeatOrder } | null;

/** Where everybody goes when a match starts: whoever sat in place `order[seat]` gets `seat`. */
export type SeatOrder = readonly Seat[];

/** Each of the 24 orders is equally likely (Fisher-Yates). */
export function drawSeats(): SeatOrder {
  const order: Seat[] = [...SEATS];
  for (let last = order.length - 1; last > 0; last--) {
    const other = randomInt(last + 1);
    [order[last], order[other]] = [order[other]!, order[last]!];
  }
  return order;
}

export interface RoomOptions {
  now?: () => number;
  /**
   * Where each match gets its secret seed from. Tests pass a fixed seed, or the exact wall of the first deal. Only code
   * that starts a server can set this: `main.ts` does not, and no message, address or environment variable reaches it.
   */
  newMatch?: () => MatchOptions;
  /** How the seats of each match are drawn. Tests pass fixed orders, under the same limits as `newMatch`. */
  drawSeats?: () => SeatOrder;
  /** Whether the matches of this room have an extra round if nobody has 30,000 points at the end. They do unless this is false. */
  extraRound?: boolean;
  /** The time for all matches of this room. */
  timeLimit?: TimeLimit;
  /** Whether the server has an AI that can play. */
  hasAi?: boolean;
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
  private joined = 0;
  /** The latest decision for which each AI seat was asked. */
  private readonly asked: (string | null)[] = [null, null, null, null];
  private readonly occupants: (Occupant | null)[] = [null, null, null, null];

  private readonly now: () => number;
  private readonly newMatch: () => MatchOptions;
  private readonly drawSeats: () => SeatOrder;
  private readonly extraRound: boolean;
  private readonly timeLimit: TimeLimit;
  private readonly hasAi: boolean;
  private readonly recordDeal: RecordDeal | undefined;
  private readonly recordMatch: RecordMatch | undefined;

  constructor(
    readonly id: string,
    options: RoomOptions = {},
  ) {
    this.now = options.now ?? systemTime.now;
    this.newMatch = options.newMatch ?? (() => ({ seed: randomBytes(32).toString('hex') }));
    this.drawSeats = options.drawSeats ?? drawSeats;
    this.extraRound = options.extraRound ?? true;
    this.timeLimit = options.timeLimit ?? DEFAULT_TIME;
    this.hasAi = options.hasAi ?? false;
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
    this.goOn();
    return changed;
  }

  /** What the AI seats have to decide now. Each decision is given out once. */
  questions(): (Question & { deadline: number })[] {
    const { table } = this;
    if (this.phase !== 'table' || !table) return [];
    return SEATS.flatMap((seat) => {
      const question = this.occupants[seat]?.ai ? table.question(seat) : null;
      const name = question && `${this.epoch}:${question.view.decision!.id}`;
      if (!question || this.asked[seat] === name) return [];
      this.asked[seat] = name;
      return [question];
    });
  }

  /** The answer of an AI, or null if it has none. Like a player's, it changes nothing if the decision is closed by now. */
  answer(seat: Seat, decision: number, action: Action | null): void {
    if (this.phase !== 'table' || !this.table) return;
    if (action) this.table.play(seat, decision, action, this.now(), 'ai');
    else this.table.giveUp(seat, decision, this.now());
    this.goOn();
  }

  /** After each step of the match. An AI needs no time for a result. */
  private goOn(): void {
    if (this.phase !== 'table' || !this.table) return;
    for (const seat of SEATS) if (this.occupants[seat]?.ai) this.table.leaveResult(seat, this.now());
    this.noticeEnd();
  }

  /** After the match, everybody has to agree again before the next one. */
  private noticeEnd(): void {
    if (this.phase !== 'table' || !this.table?.over) return;
    this.phase = 'over';
    this.epoch += 1;
    for (const occupant of this.occupants) if (occupant) occupant.ready = occupant.ai;
  }

  /** Somebody new gets the next free place. */
  join(name: string): { seat: Seat; credential: string } {
    checkName(name);
    const credential = newSecret();
    const seat = this.sitDown(name, credential);
    this.host ??= seat;
    return { seat, credential };
  }

  /** Without a credential it is an AI. */
  private sitDown(name: string, credential: string | null): Seat {
    if (this.phase === 'table') throw new Rejection('wrong_phase', 'The match has already started.');
    const seat = SEATS.find((place) => !this.occupants[place]);
    if (seat === undefined) throw new Rejection('room_full', 'The room is full.');
    const ai = credential === null;
    this.joined += 1;
    this.occupants[seat] = { name, ai, joined: this.joined, credential, ready: ai, connected: true, lastSeq: 0, played: false, link: null, newLinks: 0 };
    return seat;
  }

  /** Where the holder of this credential sits now. The seat may have changed since the window last heard of it. */
  seatOf(credential: string): Seat | null {
    return (
      SEATS.find((seat) => {
        const own = this.occupants[seat]?.credential;
        return own && same(own, credential);
      }) ?? null
    );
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
    // With an old epoch, the seats may have been drawn while the message was on its way. Then it is late, and no more than that.
    if (message.seat !== seat && message.epoch === this.epoch) throw new Rejection('wrong_seat', 'This window does not control that seat.');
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
      this.goOn();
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
      case 'add_ai': {
        if (this.host !== seat) throw new Rejection('not_host', 'Only the host can add an AI.');
        if (!this.hasAi) throw new Rejection('no_ai', "No AI is set up on the host's computer.");
        const names = this.occupants.map((o) => o?.name);
        this.sitDown(['AI 1', 'AI 2', 'AI 3'].find((name) => !names.includes(name))!, null);
        return null;
      }
      case 'remove_ai':
        if (this.host !== seat) throw new Rejection('not_host', 'Only the host can remove an AI.');
        if (this.occupants[message.target]?.ai) this.vacate(message.target);
        return null;
      case 'start_match':
        if (this.host !== seat) throw new Rejection('not_host', 'Only the host can start the match.');
        if (!this.occupants.every((o) => o?.ready && o.connected)) {
          throw new Rejection('not_ready', 'Four connected, ready players are needed.');
        }
        return { order: this.start() };
    }
  }

  /** Chance decides who gets which wind, and the host stays the same person. */
  private start(): SeatOrder {
    const order = this.drawSeats();
    const host = order.indexOf(this.host!) as Seat;
    const seated = order.map((place) => this.occupants[place]!);
    this.players = seated.map(({ name }) => name);
    for (const seat of SEATS) this.occupants[seat] = Object.assign(seated[seat]!, { played: true, newLinks: 0 });
    this.table = this.newTable();
    this.phase = 'table';
    this.epoch += 1;
    this.host = host;
    return order;
  }

  private newTable(): Table {
    const match = (this.matches += 1);
    const { extraRound, timeLimit } = this;
    const ai = this.players.map((_, seat) => this.occupants[seat]!.ai);
    const recordHand = this.recordMatch?.({ startedAt: this.now(), room: this.id, match, names: this.players, ai, extraRound, timeLimit });
    const onDealOver = (state: MatchState, notes: HandNotes) => {
      this.recordDeal?.(recordOf(state, notes.dealtAt, this.id, match));
      recordHand?.(state, notes);
    };
    return new Table({ ...this.newMatch(), extraRound }, this.now(), onDealOver, timeLimit);
  }

  /** The only way room data leaves the server. Built field by field for one recipient. */
  view(you: Seat | null, mayRenew = false, ai: AiState = 'missing'): RoomView {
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
          ai: o?.ai ?? false,
          ready: o?.ready ?? false,
          connected: o?.connected ?? false,
          host: this.host === seat,
          newLinks: o?.newLinks ?? 0,
        };
      }),
      boxes: this.boxes(),
      players: table && this.players,
      you,
      mayRenew,
      ai: you !== null && you === this.host ? ai : null,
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

  private boxes(): Seat[] {
    const rank = (seat: Seat) => (seat === this.host ? 0 : (this.occupants[seat]?.joined ?? Number.MAX_SAFE_INTEGER));
    return SEATS.toSorted((a, b) => rank(a) - rank(b));
  }

  private vacate(seat: Seat): void {
    this.occupants[seat] = null;
    // An AI does not wait alone for somebody who may never come.
    if (!this.occupants.some((o) => o && !o.ai)) this.occupants.fill(null);
    if (this.host !== seat) return;
    // The next one who joined. Prefer a connected player, so the room is not left with an absent host.
    const next = this.boxes().filter((s) => this.occupants[s] && !this.occupants[s].ai);
    this.host = next.find((s) => this.occupants[s]!.connected) ?? next[0] ?? null;
  }
}
