/**
 * This window's connection to the server, as an external store for React.
 *
 * The seat credential lives in `sessionStorage`, which belongs to one tab. Local storage and cookies are shared between
 * windows and are never used. A duplicated tab starts with a copy of the credential; the server then refuses it while
 * the first window is alive, and this window shows the `in_use` state.
 */
import {
  CLOSE_SUPERSEDED,
  WS_PATH,
  type ClientMessage,
  type RoomView,
  type SeatedMessage,
  type ServerMessage,
  type TimeLimit,
} from '../shared/protocol';
import type { Action } from '../engine/types';
import type { Seat } from '../shared/seats';

/** `in_use`: another window controls our seat. `superseded`: another window took it from us. */
export type Control = 'visitor' | 'seated' | 'in_use' | 'superseded';

export interface SessionState {
  roomId: string | null;
  room: RoomView | null;
  control: Control;
  online: boolean;
  missing: boolean;
  /** Where friends reach this server. Null while the tunnel to it is down, and undefined if this address is the right one. */
  publicOrigin?: string | null;
  /** The link that this window has just asked for, to send to the player of an offline seat. */
  seatLink: SeatLink | null;
  notice: string | null;
  /** The server's clock minus this computer's, from the latest message. */
  clockOffset: number;
  /** The decision this window has just answered. Its controls stay locked until the server has replied. */
  answered: string | null;
}

/** How long an open connection may take to answer a window that comes back, before a new one takes its place */
const ANSWER_MS = 1_000;

/** Names one decision of one match: decisions are counted per match, and the epoch changes between matches. */
export const decisionKey = (room: RoomView): string | null =>
  room.table?.decision ? `${room.epoch}:${room.table.decision.id}` : null;

export interface SeatLink {
  seat: Seat;
  secret: string;
  /** For somebody at this computer. */
  local: boolean;
}

/** The secret stands behind the `#`, which browsers never send to a server, so it cannot get into any log on the way. */
export const seatHash = ({ seat, secret }: Omit<SeatLink, 'local'>): string => `#seat=${seat}.${secret}`;

function readSeatHash(): Omit<SeatLink, 'local'> | null {
  const [, seat, secret] = /^#seat=([0-3])\.([\w-]+)$/.exec(location.hash) ?? [];
  return seat && secret ? { seat: Number(seat) as Seat, secret } : null;
}

interface StoredSeat {
  seat: Seat;
  credential: string;
}

type Without<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type SeatAction = Without<SeatedMessage, 'v' | 'seat' | 'epoch' | 'seq'>;
type Opening = Extract<ClientMessage, { type: 'create_room' | 'claim_seat' | 'resume_seat' | 'watch_room' | 'open_link' }>;

const storageKey = (roomId: string) => `akakin:seat:${roomId}`;

export class Session {
  private state: SessionState;
  private readonly listeners = new Set<() => void>();
  private socket: WebSocket | null = null;
  private nextSeq = 1;
  private retryDelay = 250;
  private retry: ReturnType<typeof setTimeout> | undefined;
  /** Runs while nobody knows whether the open connection still works. */
  private doubt: ReturnType<typeof setTimeout> | undefined;
  /** The link for a seat that opened this window, until the server has answered. */
  private link: Omit<SeatLink, 'local'> | null = null;
  private lastOrigin: string | null = null;
  /** To say as soon as this window has its seat back. */
  private warning: string | null = null;

  constructor() {
    const roomId = /^\/r\/([a-z0-9]+)$/.exec(location.pathname)?.[1] ?? null;
    this.state = {
      roomId,
      room: null,
      control: 'visitor',
      online: false,
      missing: false,
      seatLink: null,
      notice: null,
      clockOffset: 0,
      answered: null,
    };
    // Back and forward between the start page and a room: a fresh load is the simplest correct answer.
    addEventListener('popstate', () => location.reload());
    // A phone cuts the connection of a page in the background, or freezes the page and lets it believe that the connection is open.
    document.addEventListener('visibilitychange', () => document.hidden || this.wake());
    addEventListener('pageshow', (event) => event.persisted && this.wake());
    addEventListener('online', () => this.wake());
    if (!roomId) return;
    this.link = readSeatHash();
    const stored = this.load(roomId);
    if (this.link && stored && stored.seat !== this.link.seat) {
      this.dropLink();
      this.warning = 'This window has another seat already. Open the link in a new window.';
    }
    this.connect();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly snapshot = (): SessionState => this.state;

  createRoom(name: string, seat: Seat, extraRound: boolean, timeLimit: TimeLimit): void {
    this.connect({ v: 1, type: 'create_room', name, seat, extraRound, timeLimit });
  }

  claimSeat(seat: Seat, name: string): void {
    if (this.state.roomId) this.transmit({ v: 1, type: 'claim_seat', roomId: this.state.roomId, seat, name });
  }

  /** Move the seat into this window. Only ever called from an explicit click. */
  takeOver(): void {
    const { roomId } = this.state;
    const stored = roomId && this.load(roomId);
    if (!roomId || !stored) return;
    const message = { v: 1, type: 'resume_seat', roomId, ...stored, takeover: true } as const;
    if (this.state.online) this.transmit(message);
    else this.connect(message);
  }

  /** Give up this window's copy of the credential and pick another seat. */
  joinAsNewPlayer(): void {
    const { roomId } = this.state;
    if (!roomId) return;
    sessionStorage.removeItem(storageKey(roomId));
    this.update({ control: 'visitor', notice: null });
    if (!this.state.online) this.connect();
  }

  act(action: SeatAction): void {
    const { room, control, online } = this.state;
    if (!online || control !== 'seated' || !room || room.you === null) return;
    this.transmit({ v: 1, seat: room.you, epoch: room.epoch, seq: this.nextSeq, ...action });
    this.nextSeq += 1;
  }

  /** Answer the open decision. A second click before the server's reply does nothing. */
  answer(action: Action): void {
    const { room, answered, online } = this.state;
    const key = room && decisionKey(room);
    if (!online || !key || key === answered) return;
    this.act({ type: 'play', decision: room.table!.decision!.id, action });
    this.update({ answered: key });
  }

  /** Ask for a link that gives an offline seat a new window. Only the host's window may. */
  renewSeat(seat: Seat): void {
    this.transmit({ v: 1, type: 'renew_seat', seat });
  }

  closeSeatLink(): void {
    this.update({ seatLink: null });
  }

  dismissNotice(): void {
    this.update({ notice: null });
  }

  /** The player looks at this window again. A lost connection comes back now and not at the next attempt, and an open one has to prove itself. */
  private wake(): void {
    const { roomId, missing, control } = this.state;
    if (!roomId || missing || control === 'superseded') return;
    if (this.socket?.readyState !== WebSocket.OPEN) return this.reconnect();
    // The server answers this in any case, and it changes nothing for a window that has its seat.
    this.transmit(this.returning()!);
    clearTimeout(this.doubt);
    this.doubt = setTimeout(() => this.reconnect(), ANSWER_MS);
  }

  private reconnect(): void {
    clearTimeout(this.retry);
    clearTimeout(this.doubt);
    const old = this.socket;
    // From here on nobody listens to the old one. If it still works, the server hears of its end before it is asked for the seat.
    this.socket = null;
    old?.close();
    this.retryDelay = 250;
    this.update({ online: false });
    this.connect();
  }

  private connect(opening?: Opening): void {
    const url = new URL(WS_PATH, location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url);
    this.socket = socket;
    socket.onopen = () => {
      this.retryDelay = 250;
      this.update({ online: true });
      const first = opening ?? this.returning();
      if (first) this.transmit(first);
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      clearTimeout(this.doubt);
      this.receive(JSON.parse(event.data as string) as ServerMessage);
    };
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      clearTimeout(this.doubt);
      this.update({ online: false });
      if (event.code === CLOSE_SUPERSEDED || this.state.missing) return;
      // Reconnecting never repeats a player's action. It only asks for the seat, or for the room.
      if (!this.state.roomId) return this.update({ notice: 'The server cannot be reached. Is it running?' });
      this.retry = setTimeout(() => this.connect(), this.retryDelay);
      this.retryDelay = Math.min(this.retryDelay * 2, 3000);
    };
  }

  private returning(): Opening | null {
    const { roomId, control } = this.state;
    if (!roomId) return null;
    if (this.link) return { v: 1, type: 'open_link', roomId, ...this.link };
    const stored = this.load(roomId);
    // A window that was told the seat is in use only watches, until the player asks for the seat.
    if (!stored || control === 'in_use') return { v: 1, type: 'watch_room', roomId };
    return { v: 1, type: 'resume_seat', roomId, ...stored, takeover: false };
  }

  private receive(message: ServerMessage): void {
    switch (message.type) {
      case 'room':
        return this.showRoom(message.room, message.now);
      case 'seated': {
        const { roomId, seat, credential } = message;
        sessionStorage.setItem(storageKey(roomId), JSON.stringify({ seat, credential } satisfies StoredSeat));
        this.nextSeq = message.nextSeq;
        this.dropLink();
        if (location.pathname !== `/r/${roomId}`) history.pushState(null, '', `/r/${roomId}`);
        const notice = this.warning;
        this.warning = null;
        return this.update({ roomId, control: 'seated', notice, answered: null });
      }
      case 'unseated':
        this.forget();
        return this.update({ control: 'visitor', notice: message.reason === 'freed' ? 'Your seat was freed.' : null });
      case 'public_address':
        if (message.origin && this.lastOrigin && message.origin !== this.lastOrigin && this.state.room) {
          this.update({ notice: 'The public address has changed. Your friends need a new link.' });
        }
        this.lastOrigin = message.origin ?? this.lastOrigin;
        return this.update({ publicOrigin: message.origin });
      case 'seat_link': {
        const { seat, secret, local } = message;
        return this.update({ seatLink: { seat, secret, local } });
      }
      case 'superseded':
        return this.update({ control: 'superseded', notice: null });
      case 'rejected':
        // The answer to `wake`: this connection works. An action may be on its way, so nothing else follows from it.
        if (message.code === 'already_seated') return;
        if (message.nextSeq !== undefined) this.nextSeq = message.nextSeq;
        this.update({ answered: null });
        // A second click, or somebody else was first. The table shows what happened.
        if (message.code === 'stale_decision') return;
        if (message.code === 'seat_in_use') return this.update({ control: 'in_use', notice: null });
        if (message.code === 'no_such_room') {
          this.forget();
          return this.update({ missing: true });
        }
        if (message.code === 'bad_link') {
          this.dropLink();
          // Perhaps its player opened it again, in a window that has the seat.
          const again = this.returning();
          if (again?.type === 'resume_seat') this.transmit(again);
        }
        if (message.code === 'bad_credential') {
          this.forget();
          this.update({ control: 'visitor' });
        }
        return this.update({ notice: message.message });
    }
  }

  private showRoom(room: RoomView, now: number): void {
    const before = this.state.room;
    const renewed = room.seats.find(({ seat, newLinks }) => before?.epoch === room.epoch && newLinks > before.seats[seat]!.newLinks);
    const { seatLink } = this.state;
    this.update({
      room,
      clockOffset: now - Date.now(),
      ...(renewed ? { notice: `The host made a new link for the seat of ${renewed.name}. Whoever opens it gets that hand.` } : {}),
      // Used, or not needed any more.
      ...(seatLink && room.seats[seatLink.seat]!.connected ? { seatLink: null } : {}),
    });
  }

  /** Its secret must not stay in the address bar, where it could be copied or seen. */
  private dropLink(): void {
    this.link = null;
    if (location.hash) history.replaceState(null, '', location.pathname);
  }

  private load(roomId: string): StoredSeat | null {
    try {
      return JSON.parse(sessionStorage.getItem(storageKey(roomId)) ?? 'null') as StoredSeat | null;
    } catch {
      return null;
    }
  }

  private forget(): void {
    if (this.state.roomId) sessionStorage.removeItem(storageKey(this.state.roomId));
  }

  private transmit(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private update(change: Partial<SessionState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}
