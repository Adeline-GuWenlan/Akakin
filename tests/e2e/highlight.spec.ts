import type { Locator, Page } from '@playwright/test';
import { JUNK } from '../support/deal';
import { expect, test, tilesIn } from './rigged';

/** Everything that is lit, as tile ids, or as kinds where no tile is shown but a wait. */
const lit = (page: Page) =>
  page.locator('.tile.alike').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-tile') ?? tile.getAttribute('data-kind')).sort());
const away = (page: Page) => page.getByTestId('remaining').hover();

test('the tile under the pointer lights up every visible tile of its kind, whatever the color', async ({ table }) => {
  const pages = await table.open([
    { hands: ['5p147m369p47s1234z', '46p258m369s12356z', '5pr5pg5px19m147s11447z', JUNK[3]], draws: '9p', dora: '7z' },
  ]);
  await table.discard(0, '5pa');
  await table.press(2, 'Pon');
  await pages[2]!.getByRole('button', { name: 'Pon with Gold 5 pin, Prismatic 5 pin' }).click();
  const [east, , west] = pages as [Page, Page, Page, Page];

  await away(east);
  // A meld on the table, seen by its owner, who still holds the red one.
  await west.locator('.own-melds [data-tile="5pg"]').hover();
  await expect.poll(() => lit(west)).toEqual(['5pa', '5pg', '5pr', '5px']);
  // Nobody else is shown that tile, and nobody else's window lights up.
  expect(await lit(east)).toEqual([]);
  await away(west);
  await expect.poll(() => lit(west)).toEqual([]);
  await east.getByRole('group', { name: 'Player 2: melds' }).locator('[data-tile="5px"]').hover();
  await expect.poll(() => lit(east)).toEqual(['5pa', '5pg', '5px']);

  // It is not East's turn, and none of its own tiles can be clicked, but they light up.
  await expect(table.own(0, '4za')).toBeDisabled();
  const own = table.own(0, '4za').locator('.tile');
  await point(east, own);
  await expect.poll(() => lit(east)).toEqual(['4za']);
  await point(east, east.getByRole('group', { name: 'Dora indicators' }).locator('[data-tile]'));
  await expect.poll(() => lit(east)).toEqual(await tilesIn(east.getByRole('group', { name: 'Dora indicators' })));
  // A tile that lies face down is nothing to compare with.
  await point(east, east.getByTestId('concealed-1'));
  await expect.poll(() => lit(east)).toEqual([]);
  await point(east, own);
  await east.mouse.move(0, 0);
  await expect.poll(() => lit(east)).toEqual([]);
});

test('hovering a tile of the own hand finds the discards, and the lit tiles look different', async ({ table }) => {
  const pages = await table.open([{ hands: [...JUNK] as [string, string, string, string], draws: '9p 9p 9s 9s' }]);
  await table.discard(0, '1ma');
  const page = pages[3]!;
  const discard = table.river(3, 0).locator('[data-tile="1ma"]');
  const look = () => discard.evaluate((tile) => [getComputedStyle(tile).boxShadow, getComputedStyle(tile, '::after').backgroundColor].join());
  const plain = await look();
  await point(page, table.own(3, '1mb').locator('.tile'));
  await expect.poll(() => lit(page)).toEqual(['1ma', '1mb']);
  expect(await look()).not.toBe(plain);
  await away(page);
  await expect.poll(look).toBe(plain);
});

/** Move the real pointer. `hover()` would wait for a button that cannot be clicked now. */
async function point(page: Page, place: Locator): Promise<void> {
  const box = (await place.first().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
}
