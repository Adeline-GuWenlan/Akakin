/** Connects sockets to rooms: which connection controls which seat, and who is told about each change. */
import { randomInt } from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  CLOSE_SUPERSEDED,
  PROTOCOL_VERSION,
  RIICHI_DISCARD_MS,
  type ClientMessage,
  type RejectCode,
  type ServerMessage,
} from '../shared/protocol';
import { clientMessageSchema } from '../shared/schema';
import { consult } from '../engine/connector';
import { SEATS, type Seat } from '../shared/seats';
import { Ai, type Program, type Question } from './ai';
import { systemTime, type TimeSource } from './clock';
import { Rejection, Room, checkName, type RoomOptions, type SeatOrder } from './room';

export interface HubOptions extends Pick<RoomOptions, 'newMatch' | 'drawSeats' | 'recordDeal' | 'recordMatch'> {
  /** The time behind the game clock. Connection checks always use real time. */
  time?: TimeSource;
  /** How long the window that controls a seat has to answer a ping before another window may have the seat. */
  probeTimeoutMs?: number;
  /** How often idle connections are checked. */
  heartbeatMs?: number;
  maxRooms?: number;
  /** The program for AI seats. Without it nobody can add one. */
  ai?: Program | undefined;
  /** How long the program may take for one answer. */
  aiPatienceMs?: number;
  /** How long an AI waits before it acts. */
  aiPause?: () => number;
}

/** An AI waits this long before it acts, so that people can follow: milliseconds, at random. It has to fit into the shortest time that a room can have. */
const AI_PAUSE = [900, 1_600] as const;

/** Where a connection comes from. `visitor` names somebody from the internet, and is null for windows on this computer. */
export interface Source {
  visitor: string | null;
}

interface Connection extends Source {
  socket: WebSocket;
  entry: RoomEntry | null;
  seat: Seat | null;
  alive: boolean;
  /** The last room view that was sent, as JSON. */
  shown: string | null;
}

interface RoomEntry {
  room: Room;
  connections: Set<Connection>;
  /** At most one controlling connection per seat. This array is the single source of truth for control. */
  controllers: (Connection | null)[];
  /** Whether the latest window of each seat was on this computer. */
  local: boolean[];
  cancelTimer: (() => void) | null;
  /** The room is gone, and nothing that was under way for it counts. */
  ended: boolean;
}

/**
 * Limits for the internet. Windows on the host's computer have none, and nobody in a room can be pushed out by a stranger.
 * Three friends behind one address, with two windows each, stay far below them.
 */
const VISITOR_CONNECTIONS = 16;
/** Visitors who have not named an existing room. The tunnel itself carries 200 requests at a time. */
const STRANGERS = 32;
/** Wrong room ids of one address each minute, and other refused messages from outside a room. */
const VISITOR_REFUSALS = 10;
const REFUSALS_MS = 60_000;

const ROOM_ID_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

export class Hub {
  private readonly rooms = new Map<string, RoomEntry>();
  private readonly connections = new Set<Connection>();
  private readonly heartbeat: NodeJS.Timeout;
  private readonly probeTimeoutMs: number;
  private readonly maxRooms: number;
  private readonly time: TimeSource;
  private readonly ai: Ai | null;
  private refusals = new Map<string, number>();
  private readonly forgiving: NodeJS.Timeout;
  /** Undefined unless this server was opened to the internet, and null while the tunnel is down. */
  private publicOrigin: string | null | undefined;

  constructor(private readonly options: HubOptions = {}) {
    this.time = options.time ?? systemTime;
    const onChange = () => {
      for (const entry of this.rooms.values()) this.broadcast(entry);
    };
    this.ai = options.ai ? new Ai(options.ai, { now: () => this.time.now(), onChange, patienceMs: options.aiPatienceMs }) : null;
    this.probeTimeoutMs = options.probeTimeoutMs ?? 1500;
    this.maxRooms = options.maxRooms ?? 200;
    this.heartbeat = setInterval(() => this.checkConnections(), options.heartbeatMs ?? 10_000);
    this.heartbeat.unref();
    this.forgiving = setInterval(() => this.refusals.clear(), REFUSALS_MS);
    this.forgiving.unref();
  }

  close(): void {
    clearInterval(this.heartbeat);
    clearInterval(this.forgiving);
    this.ai?.end();
    for (const entry of this.rooms.values()) this.end(entry);
    for (const c of this.connections) c.socket.terminate();
  }

  /** Whether this visitor may open one more connection. */
  admits({ visitor }: Source): boolean {
    if (visitor === null) return true;
    return !this.tooManyRefusals(visitor) && [...this.connections].filter((c) => c.visitor === visitor).length < VISITOR_CONNECTIONS;
  }

  /** Tell the windows on this computer where friends can reach the game. */
  announce(origin: string | null): void {
    this.publicOrigin = origin;
    for (const connection of this.connections) this.sendAddress(connection);
  }

  openRooms(): string[] {
    return [...this.rooms.values()].filter((entry) => entry.connections.size > 0).map((entry) => entry.room.id);
  }

  accept(socket: WebSocket, { visitor }: Source): void {
    const connection: Connection = { socket, visitor, entry: null, seat: null, alive: true, shown: null };
    const strangers = [...this.connections].filter(isStranger);
    // Whoever has the link names the room at once. So the oldest stranger is the one that is not going to.
    if (visitor !== null && strangers.length >= STRANGERS) this.dismiss(strangers[0]!);
    this.connections.add(connection);
    this.sendAddress(connection);
    socket.on('message', (data, isBinary) => this.receive(connection, isBinary ? null : data.toString()));
    socket.on('pong', () => (connection.alive = true));
    socket.on('error', () => socket.terminate());
    socket.on('close', () => this.drop(connection));
  }

  private receive(connection: Connection, text: string | null): void {
    // From here on not even the right id is accepted. Otherwise guessing could go on.
    const { visitor, seat } = connection;
    if (visitor !== null && seat === null && this.tooManyRefusals(visitor)) return this.dismiss(connection);
    try {
      this.handle(connection, parse(text));
    } catch (error) {
      if (error instanceof Rejection) {
        if (visitor !== null && (error.code === 'no_such_room' || isStranger(connection))) {
          this.refusals.set(visitor, (this.refusals.get(visitor) ?? 0) + 1);
        }
        this.reject(connection, error.code, error.message);
      } else this.fail(connection, error);
    }
  }

  private handle(connection: Connection, message: ClientMessage): void {
    switch (message.type) {
      case 'create_room': {
        requireUnseated(connection);
        if (connection.visitor !== null) throw new Rejection('not_local', 'Only the host can create a room. Ask for the link of the room.');
        checkName(message.name);
        const entry = this.createRoom(message);
        this.join(connection, entry, message.name);
        return;
      }
      case 'watch_room': {
        requireUnseated(connection);
        const entry = this.find(message.roomId);
        this.enter(connection, entry);
        this.sendRoom(connection);
        return;
      }
      case 'join_room':
        requireUnseated(connection);
        this.join(connection, this.find(message.roomId), message.name);
        return;
      case 'resume_seat': {
        requireUnseated(connection);
        const entry = this.find(message.roomId);
        this.enter(connection, entry);
        this.resume(connection, entry, message.credential, message.takeover).catch((error: unknown) =>
          this.fail(connection, error),
        );
        return;
      }
      case 'renew_seat': {
        const { entry } = connection;
        if (!entry || !this.mayRenew(connection)) {
          throw new Rejection('not_host', 'Only the host can make a new link for a seat, on the computer that runs the game.');
        }
        const secret = entry.room.renew(message.seat);
        this.send(connection, { v: PROTOCOL_VERSION, type: 'seat_link', seat: message.seat, secret, local: entry.local[message.seat]! });
        this.broadcast(entry);
        return;
      }
      case 'open_link': {
        requireUnseated(connection);
        const entry = this.find(message.roomId);
        this.enter(connection, entry);
        this.openLink(connection, entry, message.seat, message.secret);
        return;
      }
      default: {
        const { entry, seat } = connection;
        if (!entry || seat === null) throw new Rejection('not_seated', 'This window has no seat.');
        // Time that ran out before this message counts first, even if its timer has not fired yet.
        this.expire(entry);
        const effect = entry.room.apply(seat, message);
        if (message.type === 'add_ai') this.ai?.start();
        if (effect && 'order' in effect) this.reseat(entry, effect.order);
        else if (effect) this.unseat(entry, effect.unseat, effect.reason);
        this.broadcast(entry);
        this.schedule(entry);
      }
    }
  }

  private expire(entry: RoomEntry): void {
    if (entry.room.expire()) this.broadcast(entry);
  }

  /** Ask the AI seats, and wake up when the next seat runs out of time, whether or not any window is awake. */
  private schedule(entry: RoomEntry): void {
    this.askAis(entry);
    entry.cancelTimer?.();
    entry.cancelTimer = null;
    const deadline = entry.room.nextDeadline();
    if (deadline === null) return;
    const wake = () => {
      try {
        this.expire(entry);
      } catch (error) {
        console.error('Unexpected error while handling a timeout:', error);
        return;
      }
      this.schedule(entry);
    };
    entry.cancelTimer = this.time.schedule(wake, Math.max(0, deadline - this.time.now()));
  }

  /**
   * How long an AI waits tells nothing: it is settled before the program is asked, and is the same for all seats that are asked at
   * the same moment. After its riichi an AI takes as long as the server, which discards for it in most turns.
   */
  private askAis(entry: RoomEntry): void {
    const questions = entry.room.questions();
    if (questions.length === 0) return;
    const pause = this.options.aiPause?.() ?? randomInt(AI_PAUSE[0], AI_PAUSE[1] + 1);
    for (const question of questions) {
      const { you, active, players } = question.view;
      const locked = active === you && players[you]!.riichi !== null;
      this.playAi(entry, question, locked ? RIICHI_DISCARD_MS : pause).catch((error: unknown) => console.error('Unexpected error while an AI played:', error));
    }
  }

  private async playAi(entry: RoomEntry, { view, events, draws, deadline }: Question & { deadline: number }, pause: number): Promise<void> {
    const { epoch } = entry.room;
    const paused = new Promise<void>((resolve) => this.time.schedule(resolve, pause));
    const [answer] = await Promise.all([consult(this.ai!.agent(events, draws), view, deadline, () => this.time.now()), paused]);
    // Another match may have begun, which counts its decisions from the beginning.
    if (entry.ended || entry.room.epoch !== epoch) return;
    this.expire(entry);
    entry.room.answer(view.you, view.decision!.id, answer.ok ? answer.action : null);
    this.broadcast(entry);
    this.schedule(entry);
  }

  private join(connection: Connection, entry: RoomEntry, name: string): void {
    const { seat, credential } = entry.room.join(name);
    this.enter(connection, entry);
    this.control(connection, entry, seat, credential);
  }

  /**
   * The new owner of a link sees the hand, so only the host may make one: a window on this computer, and the one in the
   * host's seat if that is here. A friend who comes through SSH looks local too, and must not get at an absent player's hand.
   */
  private mayRenew(connection: Connection): boolean {
    const { entry, visitor } = connection;
    if (!entry || visitor !== null || entry.room.phase !== 'table') return false;
    const host = entry.room.host === null ? null : entry.controllers[entry.room.host];
    return !host || host === connection || host.visitor !== null;
  }

  /** Give a lost seat to whoever has the host's link for it. The seat is offline, or its link would be dead. */
  private openLink(connection: Connection, entry: RoomEntry, seat: Seat, secret: string): void {
    let credential: string;
    try {
      credential = entry.room.redeem(seat, secret);
    } catch (error) {
      if (!(error instanceof Rejection)) throw error;
      this.reject(connection, error.code, error.message);
      this.sendRoom(connection);
      return;
    }
    this.control(connection, entry, seat, credential);
  }

  /**
   * Give a returning window the seat of its credential, unless another live window controls it. A duplicated tab carries a copy of the
   * credential, so holding the credential is not enough. The current controller is pinged: a browser answers even for a
   * background tab, while a window that was closed, refreshed or lost its network does not.
   */
  private async resume(connection: Connection, entry: RoomEntry, credential: string, takeover: boolean): Promise<void> {
    for (;;) {
      if (!this.connections.has(connection) || connection.entry !== entry || connection.seat !== null) return;
      // Looked up again in each round: the seats may be drawn while the holder is being checked.
      const seat = entry.room.seatOf(credential);
      if (seat === null) {
        this.reject(connection, 'bad_credential', 'This seat is no longer yours.');
        this.sendRoom(connection);
        return;
      }
      const holder = entry.controllers[seat];
      if (!holder) return this.control(connection, entry, seat, credential);
      if (takeover) {
        this.supersede(holder);
        continue;
      }
      if (await this.answersPing(holder)) {
        // The holder may have given up the seat, or moved to another one, while it was being checked.
        if (entry.controllers[seat] !== holder) continue;
        this.reject(connection, 'seat_in_use', 'Another window controls this seat.');
        this.sendRoom(connection);
        return;
      }
      if (entry.controllers[seat] === holder) {
        this.drop(holder);
        holder.socket.terminate();
      }
    }
  }

  /** Bind the seat to this connection. Callers have made sure that nobody else controls it. */
  private control(connection: Connection, entry: RoomEntry, seat: Seat, credential: string): void {
    connection.seat = seat;
    entry.controllers[seat] = connection;
    entry.local[seat] = connection.visitor === null;
    entry.room.setConnected(seat, true);
    this.send(connection, {
      v: PROTOCOL_VERSION,
      type: 'seated',
      roomId: entry.room.id,
      seat,
      credential,
      nextSeq: entry.room.nextSeq(seat),
    });
    this.broadcast(entry);
  }

  private supersede(holder: Connection): void {
    this.send(holder, { v: PROTOCOL_VERSION, type: 'superseded' });
    this.drop(holder);
    holder.socket.close(CLOSE_SUPERSEDED, 'seat moved to another window');
  }

  /**
   * The seats were drawn: every window moves with its player, before anything is sent. It learns its seat from the next view,
   * and keeps its credential and its sequence number.
   */
  private reseat(entry: RoomEntry, order: SeatOrder): void {
    entry.controllers = order.map((place) => entry.controllers[place]!);
    entry.local = order.map((place) => entry.local[place]!);
    for (const seat of SEATS) if (entry.controllers[seat]) entry.controllers[seat].seat = seat;
  }

  private unseat(entry: RoomEntry, seat: Seat, reason: 'left' | 'freed'): void {
    const controller = entry.controllers[seat];
    entry.controllers[seat] = null;
    if (!controller) return;
    controller.seat = null;
    this.send(controller, { v: PROTOCOL_VERSION, type: 'unseated', reason });
  }

  private tooManyRefusals(visitor: string): boolean {
    return (this.refusals.get(visitor) ?? 0) >= VISITOR_REFUSALS;
  }

  private dismiss(connection: Connection): void {
    this.drop(connection);
    connection.socket.terminate();
  }

  /** Forget a connection. Safe to call twice: the socket's own close event may follow. */
  private drop(connection: Connection): void {
    this.connections.delete(connection);
    const { entry, seat } = connection;
    connection.entry = null;
    connection.seat = null;
    if (!entry) return;
    entry.connections.delete(connection);
    if (seat !== null && entry.controllers[seat] === connection) {
      entry.controllers[seat] = null;
      entry.room.setConnected(seat, false);
      this.broadcast(entry);
    }
  }

  private enter(connection: Connection, entry: RoomEntry): void {
    connection.entry?.connections.delete(connection);
    connection.entry = entry;
    entry.connections.add(connection);
  }

  private find(roomId: string): RoomEntry {
    const entry = this.rooms.get(roomId);
    if (!entry) throw new Rejection('no_such_room', 'This room does not exist. Rooms end when the server stops.');
    return entry;
  }

  private createRoom({ extraRound, timeLimit }: Extract<ClientMessage, { type: 'create_room' }>): RoomEntry {
    if (this.rooms.size >= this.maxRooms) {
      const abandoned = [...this.rooms.values()].find((e) => e.connections.size === 0);
      if (!abandoned) throw new Rejection('room_limit', 'Too many rooms are open on this server.');
      this.end(abandoned);
      this.rooms.delete(abandoned.room.id);
    }
    const id = Array.from({ length: 12 }, () => ROOM_ID_ALPHABET[randomInt(ROOM_ID_ALPHABET.length)]).join('');
    const { newMatch, drawSeats, recordDeal, recordMatch } = this.options;
    const entry: RoomEntry = {
      room: new Room(id, {
        now: () => this.time.now(),
        extraRound,
        timeLimit,
        hasAi: this.ai !== null,
        ...(newMatch ? { newMatch } : {}),
        ...(drawSeats ? { drawSeats } : {}),
        ...(recordDeal ? { recordDeal } : {}),
        ...(recordMatch ? { recordMatch } : {}),
      }),
      connections: new Set(),
      controllers: SEATS.map(() => null),
      local: SEATS.map(() => false),
      cancelTimer: null,
      ended: false,
    };
    this.rooms.set(id, entry);
    return entry;
  }

  private end(entry: RoomEntry): void {
    entry.ended = true;
    entry.cancelTimer?.();
    entry.room.close();
  }

  private answersPing(connection: Connection): Promise<boolean> {
    const { socket } = connection;
    if (socket.readyState !== socket.OPEN) return Promise.resolve(false);
    return new Promise((resolve) => {
      const finish = (answered: boolean) => {
        clearTimeout(timer);
        socket.off('pong', onPong);
        socket.off('close', onClose);
        resolve(answered);
      };
      const onPong = () => finish(true);
      const onClose = () => finish(false);
      const timer = setTimeout(onClose, this.probeTimeoutMs);
      socket.on('pong', onPong);
      socket.on('close', onClose);
      socket.ping();
    });
  }

  private checkConnections(): void {
    for (const connection of this.connections) {
      if (!connection.alive) {
        connection.socket.terminate();
        continue;
      }
      connection.alive = false;
      connection.socket.ping();
    }
  }

  /**
   * Tell every window whose view changed. The others hear nothing: a message without news would show, for example, that
   * another player has just passed on a tile.
   */
  private broadcast(entry: RoomEntry): void {
    for (const connection of entry.connections) this.sendRoom(connection, true);
  }

  private sendRoom(connection: Connection, onlyNews = false): void {
    if (!connection.entry) return;
    const ai = !this.ai ? 'missing' : this.ai.stopped ? 'stopped' : 'ready';
    const room = connection.entry.room.view(connection.seat, this.mayRenew(connection), ai);
    const shown = JSON.stringify(room);
    if (onlyNews && connection.shown === shown) return;
    connection.shown = shown;
    this.send(connection, { v: PROTOCOL_VERSION, type: 'room', now: this.time.now(), room });
  }

  private sendAddress(connection: Connection): void {
    if (connection.visitor !== null || this.publicOrigin === undefined) return;
    this.send(connection, { v: PROTOCOL_VERSION, type: 'public_address', origin: this.publicOrigin });
  }

  private reject(connection: Connection, code: RejectCode, message: string): void {
    const { entry, seat } = connection;
    this.send(connection, {
      v: PROTOCOL_VERSION,
      type: 'rejected',
      code,
      message,
      ...(entry && seat !== null ? { nextSeq: entry.room.nextSeq(seat) } : {}),
    });
  }

  /** A bug, not a player's mistake: log it and drop this window, which reconnects, but keep the server running. */
  private fail(connection: Connection, error: unknown): void {
    console.error('Unexpected error while handling a message:', error);
    connection.socket.close(1011, 'internal error');
  }

  private send(connection: Connection, message: ServerMessage): void {
    if (connection.socket.readyState === connection.socket.OPEN) connection.socket.send(JSON.stringify(message));
  }
}

/** Came from the internet and has not shown that it knows a room. */
function isStranger(connection: Connection): boolean {
  return connection.visitor !== null && connection.entry === null;
}

function requireUnseated(connection: Connection): void {
  if (connection.seat !== null) throw new Rejection('already_seated', 'This window already has a seat.');
}

function parse(text: string | null): ClientMessage {
  let json: unknown;
  try {
    json = JSON.parse(text ?? '');
  } catch {
    throw new Rejection('bad_message', 'The message is not valid JSON.');
  }
  if (typeof json === 'object' && json !== null && 'v' in json && json.v !== PROTOCOL_VERSION) {
    throw new Rejection('bad_version', 'This page is out of date. Refresh it.');
  }
  const result = clientMessageSchema.safeParse(json);
  if (!result.success) throw new Rejection('bad_message', 'The message does not match the protocol.');
  return result.data;
}
