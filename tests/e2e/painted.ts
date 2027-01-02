/**
 * One window with a table that the test makes up, for positions that a real match hardly ever reaches. Only the messages of
 * the server are made up: the page is the real one, and it shows them as it shows any others.
 */
import type { Page } from '@playwright/test';
import type { Meld } from '../../src/engine/scoring/types';
import { TILES, kindOf, sortTiles, type Kind, type TileId } from '../../src/engine/tiles';
import type { PlayerView } from '../../src/engine/view';
import type { Action } from '../../src/engine/types';
import { DEFAULT_TIME, type ClientMessage, type RoomView, type ServerMessage } from '../../src/shared/protocol';
import { SEATS, type Seat } from '../../src/shared/seats';

export interface Painted {
  points?: number[];
  chips?: number[];
  names?: string[];
  /** How many tiles lie in each river. */
  rivers?: number[];
  /** How many open kans, the widest melds, each player has. */
  kans?: number[];
  /** The melds of each player by their type, for all other kinds. They come after the open kans. */
  melds?: Meld['type'][][];
  riichi?: PlayerView['riichi'][];
  /** How many tiles each Open Riichi shows. */
  shown?: number[];
  /** These players have lost their window. The viewer is the host, who may make a new link for them. */
  offline?: Seat[];
  /** These got their window through such a link. */
  renewed?: Seat[];
  active?: Seat;
  /** What the viewer, who is seat 0, is asked. */
  asked?: boolean;
  round?: number;
  dealer?: Seat;
  honba?: number;
  bets?: number;
  remaining?: number;
  dora?: number;
  /** Whether the viewer is furiten. The made-up hand does not have to fit. */
  furiten?: boolean;
}

const four = <T>(value: T): T[] => SEATS.map(() => value);

export function paintedRoom(p: Painted): RoomView {
  const { rivers = four(0), kans = four(0), riichi = four(null), shown = four(0), offline = [], renewed = [] } = p;
  const names = p.names ?? SEATS.map((seat) => `Player ${seat}`);
  const active = p.active ?? 0;
  // Every tile is used once, so that the page has no two with the same name. Kans take whole kinds, from the last on.
  const free = new Set<TileId>(TILES);
  const take = (n: number) => [...free].filter((_, i) => (i * 37) % free.size < n).slice(0, n).map((tile) => (free.delete(tile), tile));
  let kind = 33;
  const kan = (seat: Seat): Meld => {
    const tiles = [...free].filter((tile) => kindOf(tile) === kind);
    kind -= 1;
    for (const tile of tiles) free.delete(tile);
    return { type: 'daiminkan', tiles, called: tiles[0]!, from: ((seat + 1) % 4) as Seat };
  };
  let low = 0;
  const meld = (seat: Seat, type: Meld['type'], i: number): Meld => {
    if (type === 'chi') {
      const tiles = [0, 1, 2].map((more) => [...free].find((tile) => kindOf(tile) === low + more)!);
      low += 3;
      for (const tile of tiles) free.delete(tile);
      return { type, tiles, called: tiles[1]!, from: ((seat + 3) % 4) as Seat };
    }
    const { tiles } = kan(seat);
    // Called from the right, from across and from the left in turn
    const source = { called: tiles[0]!, from: ((seat + 1 + (i % 3)) % 4) as Seat };
    if (type === 'pon') return { type, tiles: tiles.slice(0, 3), ...source };
    return { type, tiles, ...(type === 'ankan' ? { called: null, from: null } : source) };
  };
  const melds = SEATS.map((seat) => [...Array.from({ length: kans[seat]! }, () => kan(seat)), ...(p.melds?.[seat] ?? []).map((type, i) => meld(seat, type, i))]);
  const held = SEATS.map((seat) => 13 - 3 * melds[seat]!.length);
  const hand = sortTiles(take(held[0]!));
  const drawn = active === 0 ? take(1)[0]! : null;
  const opened = SEATS.map((seat) => (seat === 0 ? hand.slice(0, shown[0]) : sortTiles(take(shown[seat]!))));
  const dealer = p.dealer ?? 0;
  const now = Date.now();
  return {
    roomId: 'painted',
    phase: 'table',
    epoch: 1,
    seats: SEATS.map((seat) => ({ seat, name: names[seat]!, ai: false, ready: true, connected: !offline.includes(seat), host: seat === 0, newLinks: renewed.includes(seat) ? 1 : 0 })),
    boxes: [...SEATS],
    players: names,
    you: 0,
    mayRenew: true,
    ai: 'missing',
    recorded: true, extraRound: true, timeLimit: DEFAULT_TIME,
    table: {
      you: 0,
      shuffleId: '20261228-a1b2c',
      round: p.round ?? 0,
      roundWinds: [27, 29] as Kind[],
      dealer,
      honba: p.honba ?? 0,
      bets: p.bets ?? riichi.filter((kind) => kind === 'riichi').length,
      remaining: p.remaining ?? 69 - rivers.reduce((sum, n) => sum + n, 0),
      doraIndicators: take(p.dora ?? 1),
      active,
      players: SEATS.map((seat) => ({
        seat,
        wind: (27 + ((seat - dealer + 4) % 4)) as Kind,
        points: p.points?.[seat] ?? 25_000,
        chips: p.chips?.[seat] ?? 20,
        concealedCount: held[seat]!,
        hasDrawn: active === seat,
        melds: melds[seat]!,
        discards: take(rivers[seat]!).map((tile, i) => ({ tile, drawn: false, riichi: riichi[seat] !== null && i === Math.min(5, rivers[seat]! - 1), calledBy: null })),
        riichi: riichi[seat]!,
        stick: riichi[seat] === 'riichi',
        shown: riichi[seat] === 'open' ? opened[seat]! : null,
      })),
      hand,
      drawn,
      furiten: p.furiten ?? false,
      decision: p.asked
        ? {
            id: 1,
            actions: [
              ...[...hand, ...(drawn ? [drawn] : [])].flatMap((tile) => [
                { type: 'discard' as const, tile },
                { type: 'riichi' as const, tile, open: false },
                { type: 'riichi' as const, tile, open: true },
              ]),
              { type: 'tsumo' },
            ],
          }
        : null,
      events: { no: 1, list: [] },
      result: null,
      final: null,
      clock: p.asked ? { freeUntil: now + 3_600_000, deadline: now + 3_620_000, reserve: 20_000 } : null,
    },
  };
}

/** Open the page, or show the next position in it. */
export const paint = async (page: Page, origin: string, position: Painted): Promise<void> => void (await show(page, origin, paintedRoom(position)));

/** Before the page opens: the light does not pass over the dora in this window. Only for pictures that are compared with each other. */
export const withoutLight = (page: Page): Promise<unknown> => page.addInitScript(() => localStorage.setItem('akakin:look', '{"shiny":"off"}'));

export interface Shown {
  /** What the server says next */
  say(message: ServerMessage): void;
  next(room: RoomView): void;
  /** Cut the connection. The window comes back by itself, and then the server shows this room. */
  drop(room: RoomView): void;
  /** The answers that the window has given */
  answers: Action[];
  /** Everything that the window has sent */
  sent: ClientMessage[];
}

/** Open the page with this room. */
export async function show(page: Page, origin: string, room: RoomView): Promise<Shown> {
  const roomMessage = (room: RoomView): ServerMessage => ({ v: 1, type: 'room', now: Date.now(), room });
  const seated: ServerMessage[] = room.you === null ? [] : [{ v: 1, type: 'seated', roomId: 'painted', seat: room.you, credential: 'painted', nextSeq: 1 }];
  const messages = [...seated, roomMessage(room)];
  const answers: Action[] = [];
  const asked: ClientMessage[] = [];
  let say: Shown['say'] = () => {};
  let cut = () => {};
  await page.unrouteAll();
  await page.routeWebSocket(/\/ws$/, (socket) => {
    let sent = false;
    say = (message) => socket.send(JSON.stringify(message));
    cut = () => void socket.close();
    socket.onMessage((text) => {
      const message = JSON.parse(String(text)) as ClientMessage;
      asked.push(message);
      if (message.type === 'play') answers.push(message.action);
      if (!sent) for (const message of messages) socket.send(JSON.stringify(message));
      sent = true;
    });
  });
  await page.goto(`${origin}/r/painted`);
  await page.getByTestId(room.phase).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode().catch(() => {}))));
  return { say: (message) => say(message), next: (room) => say(roomMessage(room)), drop: (room) => (messages.splice(-1, 1, roomMessage(room)), cut()), answers, sent: asked };
}

export const LONG = ['Maximilian of Orange', 'Wilhelmina Longworth', 'Christopher Marlowe2', 'WWWWWWWWWWWWWWWWWWWW'];
const ORDINARY: Painted = {
  rivers: [10, 10, 9, 9], kans: [0, 0, 0, 1], points: [31_300, 24_000, 18_700, 25_000], chips: [22, 20, 17, 21],
  riichi: [null, 'riichi', null, null], active: 2, honba: 1, dora: 2,
};

/** The positions in which the table has the least room left. */
export const POSITIONS: Record<string, Painted> = {
  start: { asked: true },
  ordinary: ORDINARY,
  'your turn': { ...ORDINARY, active: 0, asked: true },
  'large numbers': {
    points: [-101_300, 123_400, 104_900, -26_900], chips: [-12, 45, 88, -41], names: LONG, rivers: [22, 21, 21, 21],
    riichi: four('riichi'), bets: 12, honba: 12, round: 1, dealer: 3, active: 3, remaining: 0, dora: 5,
  },
  'four kans on the left': { kans: [0, 0, 0, 4], rivers: [12, 12, 12, 12], active: 3, dora: 5, names: LONG },
  'four kans on the right': { kans: [0, 4, 0, 0], rivers: [12, 12, 12, 12], active: 1, dora: 5, names: LONG },
  'four kans at the top': { kans: [0, 0, 4, 0], rivers: [12, 12, 12, 12], active: 2, dora: 5, names: LONG },
  'your own four kans': { kans: [4, 0, 0, 0], rivers: [12, 12, 12, 12], active: 0, asked: true, dora: 5, names: LONG },
  'a pon, a chi and every kind of kan': {
    melds: [['kakan', 'pon', 'ankan', 'chi'], ['pon', 'ankan', 'chi', 'kakan'], ['ankan', 'pon', 'chi'], ['chi', 'ankan', 'pon']], rivers: [12, 12, 12, 12], active: 0, asked: true, names: LONG,
  },
  'four mixed kans of your own': { melds: [['kakan', 'ankan', 'daiminkan', 'kakan']], rivers: [18, 17, 17, 16], active: 0, asked: true, dora: 5, names: LONG },
  'four added kans on the left': { melds: [[], [], [], ['kakan', 'kakan', 'kakan', 'kakan']], rivers: [18, 17, 17, 16], active: 0, asked: true, dora: 5, names: LONG },
  'four added kans on the right': { melds: [[], ['kakan', 'kakan', 'kakan', 'kakan']], rivers: [12, 12, 12, 12], active: 1, dora: 5, names: LONG },
  'four added kans at the top': { melds: [[], [], ['kakan', 'kakan', 'kakan', 'kakan']], rivers: [12, 12, 12, 12], active: 2, dora: 5, names: LONG },
  // More than about 24 discards cannot stay in one river of a real hand.
  'long rivers': { rivers: [25, 25, 25, 25], active: 1, remaining: 2, riichi: four('riichi') },
  'open hands': {
    riichi: four('open'), shown: [7, 7, 7, 13], rivers: [18, 18, 18, 18], active: 0, asked: true, names: LONG, points: four(123_400),
  },
  'your own long name': {
    names: [LONG[3]!, LONG[2]!, LONG[1]!, LONG[0]!], renewed: [0], riichi: four('riichi'), rivers: [25, 25, 25, 25], active: 0, asked: true, remaining: 1, dora: 5,
  },
  'offline players': {
    offline: [1, 2, 3], renewed: [0, 1, 2, 3], riichi: ['open', 'open', 'open', 'open'], shown: [7, 7, 7, 13], rivers: [12, 12, 12, 12],
    names: LONG, active: 2, bets: 4,
  },
};
