import { JUNK, type Deal } from '../support/deal';
import { RIICHI_DISCARD_MS } from '../../src/shared/protocol';
import { expect, sourceOf, test, tilesIn } from './rigged';

/** East draws 9m and is ready for 4s 7s. Discarding 9m or 6m keeps the hand ready. South can discard 4s. */
const DEAL: Deal = {
  hands: ['24m3mr678m234p56s88s', '4s258m147p39s1235z', JUNK[2], '147m369p2s123567z'],
  draws: '9ma 9p',
  dora: '1z',
  ura: '2s',
};

test('Riichi: only eligible discards, cancelled twice, then declared', async ({ table }) => {
  const pages = await table.open([DEAL]);
  await table.press(0, 'Riichi');
  await expect(table.own(0, '2ma')).toBeDisabled();
  await expect(table.own(0, '9ma')).toBeEnabled();
  await table.own(0, '9ma').click();

  // A selected tile is not a declaration yet.
  await table.press(0, 'Cancel');
  await expect(table.own(0, '2ma')).toBeEnabled();
  await expect(table.own(0, '9ma')).toHaveAttribute('aria-pressed', 'false');
  await table.press(0, 'Riichi');
  await pages[0]!.keyboard.press('Escape');
  await expect(table.action(0, 'Open Riichi')).toBeVisible();
  await expect(table.river(1, 0).locator('[data-tile]')).toHaveCount(0);

  await table.press(0, 'Riichi');
  await table.discard(0, '9ma');
  for (const page of pages) {
    const plate = page.getByTestId('plate-0');
    await expect(plate.getByText('Riichi', { exact: true })).toBeVisible();
    await expect(plate).toContainText('24,000');
    await expect(plate.getByRole('group', { name: /^Waits/ })).toHaveCount(0);
    await expect(page.getByTestId('bets')).toHaveText('1 riichi stick');
    // The stick lies in the middle, on the side of the player who paid it.
    const stick = (await page.getByRole('img', { name: 'Riichi stick of Player 0' }).boundingBox())!;
    const box = (await page.getByRole('region', { name: 'Wall and winds' }).boundingBox())!;
    const river = (await page.getByTestId('area-0').getByRole('list').boundingBox())!;
    expect(stick.x >= box.x && stick.y >= box.y && stick.x + stick.width <= box.x + box.width && stick.y + stick.height <= box.y + box.height).toBe(true);
    const away = (a: typeof stick, b: typeof stick) => Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2);
    expect(away(stick, river)).toBeLessThan(away(box, river));
    await expect(page.locator('.bet')).toHaveCount(1);
    await expect(page.getByTestId('area-0').locator('.river .sideways[data-tile="9ma"]')).toBeVisible();
  }
});

test('Open Riichi: free, shows only the wait, and a Ron on a player without riichi is a yakuman', async ({ table }) => {
  const pages = await table.open([DEAL]);
  await table.press(0, 'Open Riichi');
  await table.press(0, 'Cancel');
  await table.press(0, 'Open Riichi');
  await expect(table.own(0, '2ma')).toBeDisabled();
  await table.discard(0, '9ma');

  const hand = await tilesIn(pages[0]!.getByTestId('hand'));
  for (const page of pages.slice(1)) {
    const plate = page.getByTestId('plate-0');
    await expect(plate.getByText('Open Riichi')).toBeVisible();
    await expect(plate).toContainText('25,000');
    await expect(page.locator('.bet')).toHaveCount(0);
    const waits = plate.getByRole('group', { name: 'Waits of Player 0' });
    await expect(waits.getByRole('img')).toHaveCount(2);
    await expect(waits.getByRole('img', { name: '4 sou' })).toBeVisible();
    await expect(waits.getByRole('img', { name: '7 sou' })).toBeVisible();
    const html = await sourceOf(page);
    for (const tile of hand) expect(html).not.toContain(tile);
  }

  await table.own(1, '4sa').click();
  await table.own(1, '4sa').click();
  await table.press(0, 'Ron');
  for (const page of pages) {
    await expect(page.getByTestId('win-0')).toContainText('Ron from Player 1');
    await expect(page.getByTestId('yaku')).toHaveText('Open RiichiYakuman');
    await expect(page.getByTestId('value')).toHaveText('Yakuman');
    // A dealer's yakuman is 48,000. Chips: 10, one for the red 3m, one for ippatsu.
    await expect(page.getByTestId('settlement-0')).toContainText('+48,000');
    await expect(page.getByTestId('settlement-1')).toContainText('−48,000');
    await expect(page.getByTestId('settlement-0')).toContainText('+12');
  }
});

test('after a riichi the drawn tile goes by itself, and only a win is asked for', async ({ table }) => {
  // East draws 1p, which is useless, and then 4s, which wins.
  const pages = await table.open([{ ...DEAL, draws: '9ma 9p 9p 9s 1pb 8p 8p 8s 4sc' }]);
  const [east] = pages;
  await table.press(0, 'Riichi');
  await table.discard(0, '9ma');
  await expect(table.river(1, 0).locator('[data-tile]')).toHaveCount(1);
  await table.runOutUntil(east!.getByTestId('drawn').locator('[data-tile="1pb"]'));
  // The hand is locked: no clock, no button, and clicks on tiles do nothing.
  await expect(east!.getByRole('timer', { name: 'Time left' })).toHaveCount(0);
  await expect(east!.getByRole('group', { name: 'Actions' }).getByRole('button')).toHaveCount(0);
  for (const tile of ['2ma', '1pb'] as const) {
    await expect(table.own(0, tile)).toBeDisabled();
    await table.own(0, tile).click({ force: true, clickCount: 2 });
  }
  await expect(table.river(1, 0).locator('[data-tile]')).toHaveCount(1);
  table.time.advance(RIICHI_DISCARD_MS);
  for (const viewer of [0, 1, 2, 3]) await expect.poll(() => tilesIn(table.river(viewer, 0))).toEqual(['9ma', '1pb']);

  await table.runOutUntil(table.action(0, 'Tsumo'));
  await expect(east!.getByRole('timer', { name: 'Time left' })).toBeVisible();
  table.time.advance(RIICHI_DISCARD_MS);
  await expect(table.action(0, 'Tsumo')).toBeVisible();
  // Passing on the win discards the tile.
  await table.press(0, 'Pass');
  await expect(table.river(1, 0).locator('[data-tile="4sc"]')).toBeVisible();
});

test('a timeout while choosing the riichi discard discards the drawn tile without a riichi', async ({ table }) => {
  const pages = await table.open([DEAL]);
  await table.press(0, 'Riichi');
  await table.own(0, '6ma').click();
  table.time.advance(25_000);
  for (const page of pages) {
    await expect(page.getByTestId('area-0').locator('.river [data-tile="9ma"]')).toBeVisible();
    await expect(page.getByTestId('area-0').locator('.river .sideways')).toHaveCount(0);
    await expect(page.getByTestId('plate-0').getByText('Riichi')).toHaveCount(0);
  }
  // The unfinished choice is gone too.
  await expect(table.own(0, '6ma')).toHaveAttribute('aria-pressed', 'false');
  await expect(table.action(0, 'Cancel')).toHaveCount(0);
});
