import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import type { SeatAction } from '../../src/client/session';
import { startApp, type App } from '../../src/server/http';
import type { HubOptions } from '../../src/server/hub';
import { DEFAULT_TIME, type ClientMessage, type RoomView, type ServerMessage, type TimeLimit } from '../../src/shared/protocol';
import type { Seat } from '../../src/shared/seats';
import { inPlace } from '../support/draw';
import { startEdge, type Edge } from '../support/edge';

type Seated = Extract<ServerMessage, { type: 'seated' }>;

export const PUBLIC_HOST = 'our-table.trycloudflare.com';

interface OpenOptions {
  autoPong?: boolean;
  origin?: string;
  /** Come from the internet: through the tunnel, or with exactly these headers. */
  tunnel?: boolean;
  headers?: Record<string, string>;
}

interface CreateOptions {
  autoPong?: boolean;
  extraRound?: boolean;
  timeLimit?: TimeLimit;
}

/** A window: one socket, plus everything it was told. */
export class Window {
  readonly log: ServerMessage[] = [];
  seated: Seated | null = null;
  /** Where its player sits now. The draw at the start of a match changes it. */
  seat: Seat | null = null;
  room: RoomView | null = null;
  closeCode: number | null = null;
  private seq = 1;
  private read = 0;
  private wake: (() => void)[] = [];

  constructor(readonly socket: WebSocket) {
    socket.on('message', (data) => {
      const message = JSON.parse(data.toString()) as ServerMessage;
      this.log.push(message);
      if (message.type === 'room') {
        this.room = message.room;
        this.seat = message.room.you ?? this.seat;
      }
      if (message.type === 'seated') {
        this.seated = message;
        this.seat = message.seat;
        this.seq = message.nextSeq;
      }
      this.notify();
    });
    socket.on('close', (code) => {
      this.closeCode = code;
      this.notify();
    });
  }

  private notify() {
    for (const wake of this.wake.splice(0)) wake();
  }

  /** Resolve once `check` holds. Event-driven: it is evaluated again after each message or close. */
  async until(check: () => boolean, what: string): Promise<void> {
    const deadline = Date.now() + 5000;
    while (!check()) {
      const left = deadline - Date.now();
      if (left <= 0) throw new Error(`Timed out waiting for ${what}. Last: ${JSON.stringify(this.log.at(-1))}`);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, left);
        this.wake.push(() => (clearTimeout(timer), resolve()));
      });
    }
  }

  /** The next unread message of a type. */
  async next<T extends ServerMessage['type']>(type: T): Promise<Extract<ServerMessage, { type: T }>> {
    const find = () => this.log.findIndex((m, i) => i >= this.read && m.type === type);
    await this.until(() => find() >= 0, `a "${type}" message`);
    const index = find();
    this.read = index + 1;
    return this.log[index] as Extract<ServerMessage, { type: T }>;
  }

  send(message: ClientMessage | Record<string, unknown> | string): void {
    this.socket.send(typeof message === 'string' ? message : JSON.stringify(message));
  }

  /** Send a correctly numbered action and return it, so that a test can replay it. */
  act(action: SeatAction): ClientMessage {
    const message = { v: 1, seat: this.seat!, epoch: this.room!.epoch, seq: this.seq, ...action } as const;
    this.seq += 1;
    this.send(message);
    return message;
  }

  async ready(): Promise<void> {
    this.act({ type: 'set_ready', ready: true });
    const seat = this.seat!;
    await this.until(() => this.room!.seats[seat]!.ready, 'being ready');
  }

  /** Close as a browser does, and wait until it is closed. */
  async close(): Promise<void> {
    this.socket.close();
    await this.until(() => this.closeCode !== null, 'the close');
  }
}

export class Server {
  private edge: Edge | null = null;

  private constructor(
    readonly app: App,
    private readonly dir: string,
  ) {}

  /** Everybody keeps their place when a match starts, unless the test brings a draw of its own. */
  static async start(options: HubOptions = {}): Promise<Server> {
    const dir = mkdtempSync(join(tmpdir(), 'akakin-test-'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>page</title>');
    return new Server(await startApp({ clientDir: dir, port: 0, drawSeats: inPlace, ...options }), dir);
  }

  /** Open the server under `PUBLIC_HOST`, as `npm run host` does when the tunnel is there. */
  async goPublic(): Promise<void> {
    this.edge = await startEdge(this.app.port);
    this.app.setPublicHost(PUBLIC_HOST);
  }

  async stop(): Promise<void> {
    await Promise.all([this.app.close(), this.edge?.close()]);
    rmSync(this.dir, { recursive: true });
  }

  open({ tunnel, ...options }: OpenOptions = {}): Promise<Window> {
    const visitor = tunnel ? { origin: `https://${PUBLIC_HOST}`, headers: { host: PUBLIC_HOST } } : {};
    const socket = new WebSocket(`ws://127.0.0.1:${tunnel ? this.edge!.port : this.app.port}/ws`, { ...visitor, ...options });
    return new Promise((resolve, reject) => {
      socket.once('open', () => resolve(new Window(socket)));
      socket.once('error', reject);
    });
  }

  async create(seat: Seat = 0, { extraRound = true, timeLimit = DEFAULT_TIME, ...options }: CreateOptions = {}): Promise<Window> {
    const window = await this.open(options);
    window.send({ v: 1, type: 'create_room', name: `P${seat}`, seat, extraRound, timeLimit });
    await window.next('seated');
    await window.next('room');
    return window;
  }

  async join(roomId: string, seat: Seat, options: OpenOptions = {}): Promise<Window> {
    const window = await this.open(options);
    window.send({ v: 1, type: 'claim_seat', roomId, seat, name: `P${seat}` });
    await window.next('seated');
    await window.next('room');
    return window;
  }

  async resume(from: Window, change: { credential?: string; takeover?: boolean } = {}): Promise<Window> {
    const { roomId, credential } = from.seated!;
    const window = await this.open();
    window.send({ v: 1, type: 'resume_seat', roomId, credential, takeover: false, ...change });
    return window;
  }

  /** The host sits at this computer, and the others too unless `friends` says otherwise. */
  async fourSeated(friends: OpenOptions = {}, choices: CreateOptions = {}): Promise<Window[]> {
    const host = await this.create(0, choices);
    const { roomId } = host.seated!;
    return [host, ...(await Promise.all(([1, 2, 3] as const).map((seat) => this.join(roomId, seat, friends))))];
  }
}
