/** The screens before and after a hand, as rooms that `show` can paint. The engine plays the hands, so their numbers are real ones. */
import { claimManeman } from '../../src/engine/match';
import { viewFor } from '../../src/engine/view';
import type { MatchState } from '../../src/engine/types';
import { RESULT_MS, type RoomView, type SeatSummary } from '../../src/shared/protocol';
import { SEATS } from '../../src/shared/seats';
import { Game, JUNK, type Deal } from '../support/deal';
import { contextOf, type Win } from '../support/fixture';
import { LONG, paintedRoom } from './painted';

/** What seat 0 sees of this match, `elapsed` milliseconds after the end of the hand. */
export function roomOf(state: MatchState, { names = LONG, elapsed = 60_000 } = {}): RoomView {
  const view = viewFor(state, 0);
  const deadline = Date.now() + RESULT_MS - elapsed;
  const room = paintedRoom({ names });
  return { ...room, phase: view.final ? 'over' : 'table', table: { ...view, clock: view.decision && { freeUntil: deadline, deadline, reserve: 0 } } };
}

const piled = (state: MatchState) => Object.assign(state, { honba: 3, bets: 2 });
/** Everybody discards what they draw until the hand ends. A Maneman is claimed at once, as the server does it. */
function drift(game: Game): MatchState {
  while (game.state.step.type === 'turn') {
    const { seat } = game.state.step;
    game.do(seat, 'discard', game.state.seats[seat]!.drawn!);
    game.state = claimManeman(game.state);
    game.pass();
  }
  return game.state;
}

/** South wins with this hand, whatever it took to get there: on a discard of East, or on its own first draw. */
function south(win: Pick<Win, 'hand' | 'melds' | 'tile' | 'from'>): MatchState {
  const { concealed, melds, winningTile } = contextOf(win);
  const game = Game.deal({ hands: [...JUNK] as Deal['hands'], draws: win.from === undefined ? `8m${winningTile}` : winningTile }, (state) => {
    // Its calls have ended the first go-around.
    Object.assign(piled(state), { interrupted: true });
    Object.assign(state.seats[1]!, { concealed, melds });
  });
  if (win.from === undefined) return game.discard(0, '8m').do(1, 'tsumo').state;
  return game.discard(0, winningTile, true).do(1, 'ron').state;
}

/** Three sets of dragons on the table. West fed the last of them. */
const DRAGONS = { hand: '234m9p', melds: ['pon 555z @0', 'pon 666z @0', 'pon 777z @2'], tile: '9p' };

/** The wall is empty after the first discard, and only these players are tenpai. */
function noten(ready: readonly number[]): MatchState {
  const hands: Deal['hands'] = ['234m678p234p67s88s', '345m678m345p56s22s', '678m123s678p99p12p', '789m123p789p44z13s'];
  const game = Game.deal({ hands, draws: '8m' }, piled);
  for (const seat of SEATS) if (!ready.includes(seat)) game.state.seats[seat]!.concealed = [];
  return game.emptyWall().discard(0, game.state.seats[0]!.drawn!).state;
}

/** Everybody but these discards a simple tile. */
const nagashi = (achieved: readonly number[]): MatchState => {
  const terminals = ['1m', '9p', '1s', '9s', '1z', '3z', '5z', '7z'];
  const game = Game.deal({ hands: [...JUNK] as Deal['hands'], draws: achieved.includes(0) ? '9m' : '8m' }, (state) => {
    piled(state);
    for (const seat of SEATS) {
      const kinds = achieved.includes(seat) ? [...terminals, ...terminals] : ['2m', '5p', '3s', '1z'];
      state.seats[seat]!.discards = kinds.map((kind, i) => ({ tile: `${kind}${'abcd'[(seat + (i > 7 ? 2 : 0)) % 4]}` as never, drawn: true, riichi: false, calledBy: null }));
    }
  });
  return game.emptyWall().discard(0, game.state.seats[0]!.drawn!).state;
};

/** Seats 1, 2 and 3 win on the same tile of East, and all four have declared riichi. */
const THREE: Deal = {
  hands: ['1z1z1z2z2z2z3z3z3z9p9p9p1p', '3mr5mr3pr4p5pr3sr4s5sr678s88p', '56m234p567p234s22p', '23m678m678p789s22s'],
  draws: '5za 4za 7za 6za 4ma',
  dora: '7p',
  ura: '2s',
};

export const RESULTS: Record<string, () => MatchState> = {
  'a win with everything': () =>
    Game.deal({ hands: ['234m567m345s9p9p4z4z', JUNK[1], JUNK[2], JUNK[3]], draws: '9ma 1p 9s 9s 5zr', dora: '8p', ura: '3za' }, piled)
      .do(0, 'riichi', '9ma', false).pass().discards(1, '1p9s9s').do(0, 'tsumo').state,
  'a win with two kans': () =>
    Game.deal({ hands: ['111z999s234m78p55m', '28m147p36s234567z', '369m28p147s22367z', '147m369p28s23567z'], draws: '9s 1z', replacements: '4s 6p', dora: '8m8m8m' }, piled)
      .do(0, 'ankan').discard(0, '4s').discard(1, '1z', true).do(0, 'kan').do(0, 'tsumo').state,
  'a Ron without a riichi': () => south({ hand: '234678m234p56s88s', tile: '4s', from: 0 }),
  'a win with four kans': () => south({ hand: '9m', melds: ['ankan 2222m', 'daiminkan 4444p @3', 'kakan 6666s @0', 'ankan 8888s'], tile: '9m' }),
  // Three called tiles lie sideways, so this is the longest hand of all.
  'a win with an added, an open and a closed kan': () => south({ hand: '9m', melds: ['kakan 2222m @2', 'daiminkan 4444p @3', 'ankan 6666s', 'kakan 8888s @0'], tile: '9m' }),
  'a yakuman': () => south({ hand: '19m19p19s1234567z', tile: '9p', from: 0 }),
  'a liable player pays a Tsumo alone': () => south(DRAGONS),
  'a liable player shares a Ron': () => south({ ...DRAGONS, from: 0 }),
  'two winners': () =>
    Game.deal({ hands: ['4s147m369p28s1235z', '234678m234p56s88s', '345m567m345p5s6s22s', '19m169p19s123467z'], draws: '9p', dora: '4z' }, piled)
      .discard(0, '4s', true).do(1, 'ron').do(2, 'ron').state,
  'three winners': () => {
    const game = Game.deal(THREE, piled);
    for (const [seat, tile] of (['5za', '4za', '7za', '6za'] as const).entries()) game.do(seat as 0, 'riichi', tile, false).pass();
    return game.discard(0, '4ma', true).do(1, 'ron').do(2, 'ron').do(3, 'ron').state;
  },
  'four hands in tenpai': () =>
    drift(Game.deal({ hands: ['234m678p234p67s88s', '345m678m345p56s22s', '678m123s678p99p12p', '789m123p789p44z13s'] }, piled)),
  'one hand in tenpai': () => noten([1]),
  'two hands in tenpai': () => noten([1, 3]),
  'three hands in tenpai': () => noten([0, 2, 3]),
  'two Nagashi Mangan': () => nagashi([1, 2]),
  'two Nagashi Mangan, one of the dealer': () => nagashi([0, 2]),
  'Nagashi Mangan': () => {
    const three = (kinds: string[]) => kinds.flatMap((kind) => [kind, kind, kind]);
    const terminals = three(['1m', '9m', '1p', '9p', '1s', '9s']);
    const simples = Array<string[]>(3).fill(['m', 'p', 's'].flatMap((s) => ['2', '4', '6', '8', '3', '7'].map((rank) => rank + s))).flat();
    return drift(Game.deal({ hands: ['', '', '', ''], draws: Array.from({ length: 70 }, (_, i) => (i % 4 === 1 ? terminals.shift() : simples.shift())).join('') }));
  },
  Maneman: () => drift(Game.deal({ hands: [...JUNK] as Deal['hands'], draws: '8m8m6s5s 9m9m6s7s 1p1p4s4s 4z4z3s3s 9p9p2s1s 8p8p' })),
  'nobody is tenpai': () => drift(Game.deal({ hands: [...JUNK] as Deal['hands'] })),
};

/** South has thirteen orphans, and East is bust. */
export const LAST: () => MatchState = () =>
  Game.deal({ hands: [JUNK[0], '19m19p19s1234567z', JUNK[2], '4z147m369p28s2356z'], draws: '9p' }).discard(0, '1z', true).do(1, 'ron').state;
export const standings = (): MatchState => {
  const state = LAST();
  return new Game(state).next().state;
};

const seat = (at: number, more: Partial<SeatSummary> = {}): SeatSummary => ({ seat: at as 0, name: LONG[at]!, ai: false, ready: false, connected: true, host: at === 0, newLinks: 0, ...more });
const ai = (at: number) => seat(at, { name: `AI ${at}`, ai: true, ready: true });
const free = (at: number) => seat(at, { name: null, connected: false });

const lobby = (you: RoomView['you'], seats: SeatSummary[], more: Partial<RoomView> = {}): RoomView => ({ ...paintedRoom({}), phase: 'lobby', players: null, mayRenew: false, ai: you === 0 ? 'ready' : null, table: null, you, seats, ...more });

export const ROOMS: Record<string, () => RoomView> = {
  'a visitor joins': () => lobby(null, [seat(0), free(1), free(2), free(3)]),
  'the host alone': () => lobby(0, [seat(0), free(1), free(2), free(3)]),
  'the host without an AI': () => lobby(0, [seat(0), free(1), free(2), free(3)], { ai: 'missing' }),
  'the host without an AI, and friends': () => lobby(0, [seat(0), seat(1), seat(2, { connected: false }), free(3)], { ai: 'missing' }),
  'the host with AIs': () => lobby(0, [seat(0), ai(1), ai(2), free(3)]),
  'the host with an AI that has stopped': () => lobby(0, [seat(0), ai(1), ai(2), ai(3)], { ai: 'stopped' }),
  'a visitor of a full room': () => lobby(null, SEATS.map((at) => seat(at, { ready: at < 2 }))),
  'a visitor of an almost full room': () => lobby(null, [seat(0, { ready: true }), seat(1, { ready: true }), seat(2), free(3)]),
  'the host starts': () => lobby(0, SEATS.map((at) => seat(at, { ready: true }))),
  'a player gets ready': () => lobby(2, [seat(0, { ready: true }), seat(1, { connected: false }), seat(2), free(3)]),
  'a visitor during a match': () => lobby(null, SEATS.map((at) => seat(at, { ready: true, newLinks: at === 1 ? 1 : 0 })), { phase: 'table', players: LONG }),
  'the host without a window': () => lobby(null, SEATS.map((at) => seat(at, { ready: true, connected: at > 1 })), { phase: 'table', players: LONG, mayRenew: true }),
};
