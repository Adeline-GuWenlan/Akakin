import { JUNK, type Deal } from '../support/deal';
import { expect, test, tilesIn } from './rigged';

type Hands = Deal['hands'];
const QUIET = [...JUNK] as Hands;

test('each window shows the table from its own side, and only what its player may see', async ({ table }) => {
  const pages = await table.open([{ hands: QUIET, draws: '9p 9p 9s 9s' }]);
  await table.discard(0, '2za');
  await table.discard(1, '3zb');

  const hands = await Promise.all(pages.map((page) => tilesIn(page.getByTestId('hand'))));
  for (const [seat, page] of pages.entries()) {
    const middle = (await page.getByTestId('remaining').boundingBox())!;
    for (const [offset, position] of ['bottom', 'right', 'top', 'left'].entries()) {
      const other = (seat + offset) % 4;
      await expect(page.getByTestId(`area-${other}`)).toHaveAttribute('data-position', position);
      await expect(page.getByTestId(`plate-${other}`)).toContainText(`Player ${other}`);
      await expect(page.getByTestId(`plate-${other}`)).toContainText('25,000');
      await expect(page.getByTestId(`plate-${other}`)).toContainText('20 chips');
      await expect(page.getByTestId(`wind-${other}`)).toHaveText(['东', '南', '西', '北'][other]!);
      if (other === seat) continue;
      // The hands of the others are really on their sides, and nothing tells what is in them.
      const box = (await page.getByTestId(`concealed-${other}`).boundingBox())!;
      const [dx, dy] = [box.x + box.width / 2 - middle.x - middle.width / 2, box.y + box.height / 2 - middle.y];
      expect(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'bottom' : 'top').toBe(position);
      const html = await page.content();
      for (const tile of hands[other]!) expect(html).not.toContain(tile);
    }
    // West has drawn its tile; it lies apart from the hand.
    await expect(page.getByTestId('wind-2')).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('remaining')).toHaveText('67');
  }
  const drawn = (await pages[2]!.getByTestId('drawn').boundingBox())!;
  const last = (await pages[2]!.getByTestId('hand').getByRole('button').nth(12).boundingBox())!;
  const nextToLast = (await pages[2]!.getByTestId('hand').getByRole('button').nth(11).boundingBox())!;
  expect(drawn.x - last.x).toBeGreaterThan(last.x - nextToLast.x + 10);
  // Only the player whose turn it is has a clock.
  for (const [seat, page] of pages.entries()) {
    await expect(page.getByRole('timer', { name: 'Time left' })).toHaveCount(seat === 2 ? 1 : 0);
  }
});

test('rivers have six discards per row', async ({ table }) => {
  const pages = await table.open([{ hands: QUIET }]);
  await table.runOutUntil(table.river(0, 0).locator('[data-tile]').nth(7));
  for (const page of pages) {
    const rows = page.getByTestId('area-0').locator('.river-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.first().locator('[data-tile]')).toHaveCount(6);
  }
});

test('a called discard leaves its river at once, and the next discard takes its place', async ({ table }) => {
  // East declares a riichi with 9m, which West calls. The next discard of East then lies sideways.
  const pages = await table.open([
    { hands: ['234678m234p56s88s', JUNK[1], '99m28p147s123677z', '147m369p2s123567z'], draws: '9m 1p 9p 1p 4z' },
  ]);
  await table.press(0, 'Riichi');
  await table.discard(0, '9mc');
  for (const page of pages) await expect(page.getByTestId('area-0').locator('.river .sideways')).toHaveCount(1);
  await table.press(2, 'Pon');
  for (const viewer of [0, 1, 2, 3]) {
    await expect(table.page(viewer).locator('.river [data-tile]')).toHaveCount(0);
    await expect(table.page(viewer).locator('[data-meld="pon"] [data-tile="9mc"]')).toBeVisible();
  }
  await table.discard(2, '2pb');
  await table.runOutUntil(table.river(0, 0).locator('[data-tile]').nth(1));
  for (const viewer of [0, 1, 2, 3]) {
    const river = table.river(viewer, 0);
    const [first, second] = await tilesIn(river);
    expect([first, second]).not.toContain('9mc');
    await expect(river.locator(`[data-tile="${first}"]`)).toHaveClass(/sideways/);
    await expect(river.locator(`[data-tile="${second}"]`)).not.toHaveClass(/sideways/);
  }
  // The tile lies in the very first place, where the called one was.
  const corner = (await table.river(0, 0).boundingBox())!;
  const place = (await table.river(0, 0).locator('[data-tile]').first().boundingBox())!;
  expect(Math.abs(place.x - corner.x)).toBeLessThan(2);
});

test('one click selects, another tile takes the selection, and the gold 5p goes while the red and prismatic stay', async ({ table }) => {
  const [page] = await table.open([{ hands: ['5pr5pg5px147m36s1234z9s', JUNK[1], JUNK[2], JUNK[3]], draws: '9p' }]);
  await table.own(0, '5pr').click();
  await expect(table.own(0, '5pr')).toHaveAttribute('aria-pressed', 'true');
  await table.own(0, '5pg').click();
  await expect(table.own(0, '5pr')).toHaveAttribute('aria-pressed', 'false');
  await expect(table.own(0, '5pg')).toHaveAttribute('aria-pressed', 'true');
  await expect(table.river(0, 0).locator('[data-tile]')).toHaveCount(0);

  await table.own(0, '5pg').click();
  for (const viewer of [0, 1, 2, 3]) {
    await expect(table.river(viewer, 0).locator('[data-tile]')).toHaveCount(1);
    expect(await tilesIn(table.river(viewer, 0))).toEqual(['5pg']);
  }
  const hand = await tilesIn(page!.getByTestId('hand'));
  expect(hand).toHaveLength(13);
  expect(hand).toEqual(expect.arrayContaining(['5pr', '5px']));
  expect(hand).not.toContain('5pg');
});

test('a call asks for the exact copies when they differ, and keeps the others', async ({ table }) => {
  const pages = await table.open([
    { hands: ['5p147m369p47s1234z', '46p258m369s12356z', '5pr5pg5px19m147s11447z', JUNK[3]], draws: '9p' },
  ]);
  await table.discard(0, '5pa');
  await table.press(2, 'Pon');
  const chooser = pages[2]!.getByRole('group', { name: 'Tiles for Pon' });
  await expect(chooser.getByRole('button')).toHaveCount(3);
  await table.press(2, 'Cancel');
  await expect(chooser).toHaveCount(0);
  await table.press(2, 'Pon');
  await chooser.getByRole('button', { name: 'Pon with Gold 5 pin, Prismatic 5 pin' }).click();
  // South could chi and has not answered. A pon goes first, so nobody has to wait for that.

  for (const viewer of [0, 1, 3]) {
    const melds = pages[viewer]!.getByRole('group', { name: 'Player 2: melds' });
    await expect(melds.locator('[data-tile]')).toHaveCount(3);
    expect((await tilesIn(melds)).sort()).toEqual(['5pa', '5pg', '5px']);
  }
  await expect(pages[2]!.getByRole('group', { name: 'Your melds' }).locator('[data-tile]')).toHaveCount(3);
  // The called kind may not be discarded at once.
  await expect(table.own(2, '5pr')).toBeDisabled();
  await table.discard(2, '9ma');
  expect(await tilesIn(pages[2]!.getByTestId('hand'))).toContain('5pr');
});

test('a furiten player sees nothing at all: no Ron and no word about it', async ({ table }) => {
  // East is ready for 4s 7s with 7s in its own river. South then discards 4s.
  const pages = await table.open([
    { hands: ['234678m234p567s8s', '4s258m147p39s1235z', '369m28p14s123677z', JUNK[3]], draws: '8s 9p' },
  ]);
  await table.discard(0, '7sa');
  await table.discard(1, '4sa');
  await expect(pages[0]!.getByTestId('wind-2')).toHaveAttribute('data-active', 'true');
  await expect(pages[0]!.getByRole('group', { name: 'Actions' }).getByRole('button')).toHaveCount(0);
  for (const page of pages) expect(await page.content()).not.toMatch(/furiten|missed/i);
  const scripts = await pages[0]!.evaluate(async () =>
    Promise.all([...document.scripts].filter((s) => s.src).map(async (s) => (await fetch(s.src)).text())),
  );
  expect(scripts.length).toBeGreaterThan(0);
  expect(scripts.join()).not.toMatch(/furiten/i);
});
