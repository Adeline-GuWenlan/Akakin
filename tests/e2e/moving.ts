/** One window at a real match that runs inside the test: the engine makes every view, and the page shows them as the server would send them. */
import type { Page } from '@playwright/test';
import { viewFor } from '../../src/engine/view';
import type { RoomView } from '../../src/shared/protocol';
import type { Seat } from '../../src/shared/seats';
import { Game, type Deal } from '../support/deal';
import { paintedRoom, show, type Shown } from './painted';

export interface Play {
  deal: Deal;
  /** What has happened before anybody looks */
  before?: (game: Game) => unknown;
  /** The one action that moves tiles */
  act: (game: Game) => unknown;
}

/** Hands that can do nothing about the discards of the others */
const SOUTH = '258m147p369s1235z', WEST = '369m28p147s12367z', NORTH = '147m369p28s23677z';
const EAST = '147m369p258s1234z';

/** East acts in each of them. */
export const PLAYS: Record<string, Play> = {
  'the drawn tile': { deal: { hands: [EAST, SOUTH, WEST, NORTH], draws: '9m9s' }, act: (game) => game.discard(0, '9m') },
  'a tile of the hand': { deal: { hands: [EAST, SOUTH, WEST, NORTH], draws: '9m9s' }, act: (game) => game.discard(0, '4m') },
  riichi: { deal: { hands: ['123456789m112p9s', SOUTH, WEST, NORTH], draws: '3p9s' }, act: (game) => game.do(0, 'riichi', '9s', false).pass() },
  'open riichi': { deal: { hands: ['123456789m112p9s', SOUTH, WEST, NORTH], draws: '3p9s' }, act: (game) => game.do(0, 'riichi', '9s', true).pass() },
  chi: { deal: { hands: ['23m369p258s12344z', SOUTH, WEST, NORTH], draws: '9m9s9p8m' }, before: (game) => game.discards(0, '9m9s9p').do(3, 'discard', '1m'), act: (game) => game.do(0, 'chi') },
  pon: { deal: { hands: ['147m369p258s3455z', SOUTH, WEST, NORTH], draws: '9m9s' }, before: (game) => game.discard(0, '9m').do(1, 'discard', '5z'), act: (game) => game.do(0, 'pon') },
  'an open kan': {
    deal: { hands: ['147m369p28s34666z', SOUTH, '369m28p147s1237z6zg', '147m369p28s23577z'], draws: '9m9s9p' },
    before: (game) => game.discards(0, '9m9s').do(2, 'discard', '6zg'),
    act: (game) => game.do(0, 'kan'),
  },
  'an added kan': {
    deal: { hands: ['147m369p258s3455z', SOUTH, WEST, NORTH], draws: '9m9s9p1s8p5zr' },
    before: (game) => game.discard(0, '9m').do(1, 'discard', '5z').do(0, 'pon').discards(0, '1m9p1s8p'),
    act: (game) => game.do(0, 'kakan').pass(),
  },
  // With the Golden Pei, which nobody can put aside in this game: it leaves a hand only in a meld or as a discard.
  'a closed kan': { deal: { hands: ['147m369p28s12444z', SOUTH, WEST, NORTH], draws: '4zg' }, act: (game) => game.do(0, 'ankan').pass() },
};
export const start = ({ deal, before }: Play): Game => {
  const game = Game.deal(deal);
  before?.(game);
  return game;
};

export class Table {
  private shown!: Shown;
  constructor(private readonly page: Page, public game: Game, public you: Seat) {}

  room(change: Partial<RoomView> = {}): RoomView {
    const room = paintedRoom({});
    return { ...room, you: this.you, table: { ...viewFor(this.game.state, this.you), clock: null }, ...change };
  }
  async open(origin: string): Promise<this> {
    this.shown = await show(this.page, origin, this.room());
    return this;
  }
  send(change?: Partial<RoomView>): void {
    this.shown.next(this.room(change));
  }
}
