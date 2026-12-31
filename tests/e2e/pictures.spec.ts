/** No tile is ever seen without its picture, also far away from the server and on the first visit. */
import type { Page } from '@playwright/test';
import { JUNK, type Deal } from '../support/deal';
import { seatFour, startMatch } from './fixtures';
import { expect, test } from './rigged';

/** South draws a prismatic, a red and a gold tile, and each of the others has its first look at a tile too. */
const DEAL: Deal = { hands: [...JUNK] as Deal['hands'], draws: '9p5px9s9s 1p7zr1m1s 1z5sg' };

interface Seen {
  /** Every tile that was on the screen in some frame before its picture. */
  blank: string[];
  /** The drawn tiles in order, and whether the first frame with each of them had its picture. */
  drawn: [string, boolean][];
}

/** Runs in the page before everything else, and looks at the tiles right before each frame is drawn. */
function look(): void {
  const seen: Seen = { blank: [], drawn: [] };
  Object.assign(window, { seen });
  const next = () => {
    for (const image of document.querySelectorAll<HTMLImageElement>('.tile img')) {
      const { tile } = image.parentElement!.dataset;
      const ready = image.complete && image.naturalWidth > 0;
      if (!ready && !seen.blank.includes(tile!)) seen.blank.push(tile!);
      if (image.closest('.drawn') && seen.drawn.at(-1)?.[0] !== tile) seen.drawn.push([tile!, ready]);
    }
    requestAnimationFrame(next);
  };
  requestAnimationFrame(next);
}

test('a tile has its picture in the first frame that shows it, with a slow network and an empty cache', async ({ table, browser }) => {
  test.setTimeout(60_000);
  const friend = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page: Page = await friend.newPage();
  await page.addInitScript(look);
  const network = await friend.newCDPSession(page);
  await network.send('Network.enable');
  await network.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: -1, uploadThroughput: -1 });

  const pages = await table.open([DEAL], {
    seating: async (context, port) => {
      const pages = await seatFour(context, `http://localhost:${port}`, [{ newPage: async () => page }, context, context]);
      await startMatch(pages);
      return pages;
    },
  });
  for (const seat of [0, 1, 2, 3, 0, 1, 2, 3, 0]) {
    await pages[seat]!.getByTestId('drawn').click();
    await pages[seat]!.getByTestId('drawn').click();
    await expect(pages[seat]!.getByTestId('drawn')).toHaveCount(0);
  }
  await expect(page.getByTestId('drawn')).toHaveCount(1);
  await expect(page.locator('.tile img').first()).toBeVisible();
  const seen = await page.evaluate(() => (window as unknown as { seen: Seen }).seen);
  expect(seen).toEqual({ blank: [], drawn: [['5px', true], ['7zr', true], ['5sg', true]] });
  await friend.close();
});
