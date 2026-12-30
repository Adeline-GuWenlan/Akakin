/** The screens before and after a hand, as rooms that `show` can paint. The engine plays the hands, so their numbers are real ones. */
import { claimManeman } from '../../src/engine/match';
import { viewFor } from '../../src/engine/view';
import type { MatchState } from '../../src/engine/types';
import { RESULT_MS, type RoomView, type SeatSummary } from '../../src/shared/protocol';
import { SEATS } from '../../src/shared/seats';
import { Game, JUNK, type Deal } from '../support/deal';
import { LONG, paintedRoom } from './painted';

/** What seat 0 sees of this match, `elapsed` milliseconds after the end of the hand. */
export function roomOf(state: MatchState, { names = LONG, elapsed = 60_000 } = {}): RoomView {
  const view = viewFor(state, 0);
  const deadline = Date.now() + RESULT_MS - elapsed;
  const room = paintedRoom({ names });
  return { ...room, phase: view.final ? 'over' : 'table', table: { ...view, clock: view.decision && { freeUntil: deadline, deadline, reserve: 0 } } };
}

const piled = (state: MatchState) => void Object.assign(state, { honba: 3, bets: 2 });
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
  'three winners': () => {
    const game = Game.deal(THREE, piled);
    for (const [seat, tile] of (['5za', '4za', '7za', '6za'] as const).entries()) game.do(seat as 0, 'riichi', tile, false).pass();
    return game.discard(0, '4ma', true).do(1, 'ron').do(2, 'ron').do(3, 'ron').state;
  },
  'four hands in tenpai': () =>
    drift(Game.deal({ hands: ['234m678p234p67s88s', '345m678m345p56s22s', '678m123s678p99p12p', '789m123p789p44z13s'] }, piled)),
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

const seat = (at: number, more: Partial<SeatSummary> = {}): SeatSummary => ({ seat: at as 0, name: LONG[at]!, ready: false, connected: true, host: at === 0, newLinks: 0, ...more });
const free = (at: number) => seat(at, { name: null, connected: false });

const lobby = (you: RoomView['you'], seats: SeatSummary[], more: Partial<RoomView> = {}): RoomView => ({ ...paintedRoom({}), phase: 'lobby', players: null, mayRenew: false, table: null, you, seats, ...more });

export const ROOMS: Record<string, () => RoomView> = {
  'a visitor chooses a seat': () => lobby(null, [seat(0), free(1), free(2), free(3)]),
  'a visitor of an almost full room': () => lobby(null, [seat(0, { ready: true }), seat(1, { ready: true }), seat(2), free(3)]),
  'the host starts': () => lobby(0, SEATS.map((at) => seat(at, { ready: true }))),
  'a player gets ready': () => lobby(2, [seat(0, { ready: true }), seat(1, { connected: false }), seat(2), free(3)]),
  'a visitor during a match': () => lobby(null, SEATS.map((at) => seat(at, { ready: true, newLinks: at === 1 ? 1 : 0 })), { phase: 'table', players: LONG }),
  'the host without a window': () => lobby(null, SEATS.map((at) => seat(at, { ready: true, connected: at > 1 })), { phase: 'table', players: LONG, mayRenew: true }),
};
