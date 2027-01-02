/**
 * Four windows at a table whose deals and time the test controls. The server runs inside the test, because the seeds and
 * the time source are arguments of the code that starts it. `npm start` passes none, and nothing a window sends can.
 */
import { fileURLToPath } from 'node:url';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import type { MatchOptions } from '../../src/engine/match';
import type { TileId } from '../../src/engine/tiles';
import type { Program } from '../../src/server/ai';
import { systemTime } from '../../src/server/clock';
import { startApp, type App } from '../../src/server/http';
import type { SeatOrder } from '../../src/server/room';
import { rig, type Deal } from '../support/deal';
import { inPlace } from '../support/draw';
import { FakeTime } from '../support/time';
import { expect, seatFour, startMatch, test as base } from './fixtures';

export { expect };

/**
 * The page as the browser holds it, to look for tiles that it must not contain. The build puts eight random characters into
 * the names of its files (`index-xY3zcfEG.js`), and they can look like a tile (`3zc`), so they are left out.
 */
export const sourceOf = async (page: Page): Promise<string> => (await page.content()).replace(/(\/assets\/[^"]*)-[\w-]{8}\./g, '$1.');

/** All steps of the result at once, as an impatient player gets them: by a click on the panel. */
export async function showAll(page: Page, press: 'click' | 'tap' = 'click'): Promise<void> {
  const result = page.getByTestId('result');
  await result.waitFor();
  // On a slow computer the last step may have come by itself, with its points still counting.
  const unfinished = result.locator('.later, .jumping');
  if ((await unfinished.count()) > 0) await result.getByRole('heading', { level: 2 })[press]();
  await expect(unfinished).toHaveCount(0);
}

async function seatAndStart(context: BrowserContext, port: number): Promise<Page[]> {
  const pages = await seatFour(context, `http://localhost:${port}`);
  await startMatch(pages);
  return pages;
}

export class RiggedTable {
  pages: Page[] = [];
  readonly time = new FakeTime();
  private readonly apps: App[] = [];

  constructor(private readonly context: BrowserContext) {}

  /**
   * Start a server and seat four windows. Each match takes the next of `matches`, and after them random ones. `seating` replaces the
   * usual way to the table. Everybody keeps their place unless there is an order of seats for the match in `draws`.
   */
  async open(
    matches: (Deal | MatchOptions)[],
    { realTime = false, draws = [], ai, seating = seatAndStart }: { realTime?: boolean; draws?: SeatOrder[]; ai?: Program; seating?: (context: BrowserContext, port: number) => Promise<Page[]> } = {},
  ): Promise<Page[]> {
    const queue = matches.map((match) => ('hands' in match ? { seed: 'rigged', firstWall: rig(match) } : match));
    const orders = [...draws];
    const app = await startApp({
      port: 0,
      clientDir: fileURLToPath(new URL('../../dist/client', import.meta.url)),
      time: realTime ? systemTime : this.time,
      newMatch: () => queue.shift() ?? { seed: 'later' },
      drawSeats: () => orders.shift() ?? inPlace(),
      ai,
    });
    this.apps.push(app);
    this.pages = await seating(this.context, app.port);
    return this.pages;
  }

  /** Give the server a public address, or a new one, or none while a tunnel is down. */
  goPublic(host: string | null): void {
    this.apps.at(-1)!.setPublicHost(host);
  }

  async close(): Promise<void> {
    await Promise.all(this.apps.map((app) => app.close()));
  }

  page = (seat: number): Page => this.pages[seat]!;

  /** Let everybody's time run out until `sight` can be seen: turns discard the drawn tile, and claims are passed. */
  async runOutUntil(sight: Locator, limit = 250): Promise<void> {
    for (let i = 0; i < limit; i++) {
      await this.settle();
      if (await sight.isVisible()) return;
      // One decision after the other, however long each of them may take.
      this.time.advanceToNext();
    }
    throw new Error('It never came into sight.');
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
      await showAll(page);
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
