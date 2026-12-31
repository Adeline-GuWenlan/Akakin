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

/**
 * Moves that stand still, so that a test can look at any moment of them. From `hold` on, every animation that a move starts
 * waits at its first frame. `seek` shows another moment, and ends what would have ended by then.
 */
async function prepare(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    const state = { on: false, held: new Set<Animation>(), rooms: 0 };
    Object.assign(window, { holding: state });
    Element.prototype.animate = function (...how) {
      const animation = animate.apply(this, how);
      if (state.on) {
        animation.pause();
        state.held.add(animation);
      }
      return animation;
    };
    // The page shows a message in the same moment in which it reads it.
    const parse = JSON.parse;
    JSON.parse = (...text) => {
      const message = parse(...text);
      if (message?.type === 'room') state.rooms += 1;
      return message;
    };
  });
}
type Holding = { holding: { on: boolean; held: Set<Animation>; rooms: number } };

export class Table {
  shown!: Shown;
  constructor(readonly page: Page, public game: Game, public you: Seat) {}

  room(): RoomView {
    return { ...paintedRoom({}), you: this.you, table: { ...viewFor(this.game.state, this.you), clock: null } };
  }
  async open(origin: string): Promise<this> {
    await prepare(this.page);
    this.shown = await show(this.page, origin, this.room());
    return this;
  }
  /** Another position, or the same one from another seat. That is no move. */
  async set(game: Game, you: Seat): Promise<void> {
    Object.assign(this, { game, you });
    await this.show({ ...this.room(), table: { ...this.room().table!, shuffleId: 'another' } });
    await this.show(this.room());
  }
  send = (): Promise<void> => this.show(this.room());
  /** Returns when the page has painted it. */
  async show(room: RoomView): Promise<void> {
    const before = await this.page.evaluate(() => (window as unknown as Holding).holding.rooms);
    this.shown.next(room);
    await this.page.waitForFunction((before) => (window as unknown as Holding).holding.rooms > before, before);
    await this.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
  }
  hold = (on = true): Promise<void> => this.page.evaluate((on) => void ((window as unknown as Holding).holding.on = on), on);
  /** All moves at this moment after their start. With `more`, they go on by so much, each from where it is. */
  seek = (time: number, more = false): Promise<void> =>
    this.page.evaluate(
      async ({ time, more }) => {
        const { held } = (window as unknown as Holding).holding;
        for (const animation of held) {
          const next = more ? Number(animation.currentTime) + time : time;
          if (animation.playState !== 'idle' && next < Number(animation.effect!.getComputedTiming().endTime)) animation.currentTime = next;
          else {
            held.delete(animation);
            if (animation.playState !== 'idle') animation.finish();
          }
        }
        await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
      },
      { time, more },
    );
  /** Let them run from here. */
  play = (): Promise<void> => this.page.evaluate(() => (window as unknown as Holding).holding.held.forEach((one) => one.playState === 'paused' && one.play()));
  /** Every move at its own last moment, just before it ends */
  last = (): Promise<void> =>
    this.page.evaluate(async () => {
      for (const animation of (window as unknown as Holding).holding.held) animation.currentTime = Number(animation.effect!.getComputedTiming().endTime) - 0.01;
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    });
}
