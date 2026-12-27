/**
 * Four windows at a table whose deals and time the test controls. The server runs inside the test, because the seeds and
 * the time source are arguments of the code that starts it. `npm start` passes none, and nothing a window sends can.
 */
import { fileURLToPath } from 'node:url';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import type { MatchOptions } from '../../src/engine/match';
import type { TileId } from '../../src/engine/tiles';
import { systemTime } from '../../src/server/clock';
import { startApp, type App } from '../../src/server/http';
import { rig, type Deal } from '../support/deal';
import { FakeTime } from '../support/time';
import { expect, seatFour, startMatch, test as base } from './fixtures';

export { expect };

export class RiggedTable {
  pages: Page[] = [];
  readonly time = new FakeTime();
  private readonly apps: App[] = [];

  constructor(private readonly context: BrowserContext) {}

  /** Start a server and seat four windows. Each match takes the next of `matches`, and after them random ones. */
  async open(matches: (Deal | MatchOptions)[], { realTime = false } = {}): Promise<Page[]> {
    const queue = matches.map((match) => ('hands' in match ? { seed: 'rigged', firstWall: rig(match) } : match));
    const app = await startApp({
      port: 0,
      clientDir: fileURLToPath(new URL('../../dist/client', import.meta.url)),
      time: realTime ? systemTime : this.time,
      newMatch: () => queue.shift() ?? { seed: 'later' },
    });
    this.apps.push(app);
    this.pages = await seatFour(this.context, `http://localhost:${app.port}`);
    await startMatch(this.pages);
    return this.pages;
  }

  async close(): Promise<void> {
    await Promise.all(this.apps.map((app) => app.close()));
  }

  page = (seat: number): Page => this.pages[seat]!;

  /** Everybody lets the time run out until `seat` is asked: turns discard the drawn tile, and claims are passed. */
  async waitUntilAsked(seat: number, limit = 80): Promise<void> {
    const asked = this.page(seat).getByRole('timer', { name: 'Time left' });
    for (let i = 0; i < limit; i++) {
      await this.settle();
      if (await asked.isVisible()) return;
      this.time.advance(25_000);
    }
    throw new Error(`Seat ${seat} was never asked.`);
  }

  /** Let everybody's time run out until the result of the hand is on the screen. */
  async runOut(): Promise<void> {
    for (let i = 0; i < 90; i++) {
      this.time.advance(25_000);
      await this.settle();
      if (await this.page(0).getByTestId('result').isVisible()) return;
    }
    throw new Error('The hand did not end.');
  }

  /** Every message sent so far has reached the pages: a round trip through each page's own connection order. */
  private async settle(): Promise<void> {
    await new Promise((resolve) => setImmediate(resolve));
    await Promise.all(this.pages.map((page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r))))));
  }

  /** Click a tile to select it, and again to discard it. */
  async discard(seat: number, tile: TileId): Promise<void> {
    await this.own(seat, tile).click();
    await this.own(seat, tile).click();
    await expect(this.river(seat, seat).locator(`[data-tile="${tile}"]`)).toBeVisible();
  }

  async press(seat: number, name: string): Promise<void> {
    await this.action(seat, name).click();
  }

  action = (seat: number, name: string): Locator =>
    this.page(seat).getByRole('group', { name: 'Actions' }).getByRole('button', { name, exact: true });

  /** One of the player's own tiles, by its physical identity. */
  own = (seat: number, tile: TileId): Locator =>
    this.page(seat).getByTestId('hand').getByRole('button').filter({ has: this.page(seat).locator(`[data-tile="${tile}"]`) });

  /** The discards of `of`, as `viewer` sees them. */
  river = (viewer: number, of: number): Locator => this.page(viewer).getByTestId(`area-${of}`).getByRole('list');

  /** All four windows leave the result. */
  async continue(): Promise<void> {
    for (const page of this.pages) {
      await page.getByTestId('result').getByRole('button').click();
    }
  }
}

export const test = base.extend<{ table: RiggedTable }>({
  table: async ({ context }, use) => {
    const table = new RiggedTable(context);
    await use(table);
    await table.close();
  },
});

export const tilesIn = (place: Locator): Promise<(string | null)[]> =>
  place.locator('[data-tile]').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-tile')));
