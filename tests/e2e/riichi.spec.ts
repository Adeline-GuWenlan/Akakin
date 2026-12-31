import type { Page } from '@playwright/test';
import { JUNK, type Deal } from '../support/deal';
import { RIICHI_DISCARD_MS } from '../../src/shared/protocol';
import { expect, showAll, sourceOf, test, tilesIn } from './rigged';
import { paymentsOn, pursesOn } from './settlement';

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
    await expect(page.getByTestId('concealed-0').locator('[data-tile]')).toHaveCount(0);
    await expect(page.locator('.own-tile.open')).toHaveCount(0);
    await expect(page.getByTestId('bets')).toHaveText('1 riichi stick');
    // The stick lies in the middle, on the side of the player who paid it.
    const stick = (await page.getByRole('img', { name: 'Riichi stick of Player 0' }).boundingBox())!;
    const box = (await page.getByRole('region', { name: 'Round and wall' }).boundingBox())!;
    const river = (await page.getByTestId('area-0').getByRole('list').boundingBox())!;
    expect(stick.x >= box.x && stick.y >= box.y && stick.x + stick.width <= box.x + box.width && stick.y + stick.height <= box.y + box.height).toBe(true);
    const away = (a: typeof stick, b: typeof stick) => Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2);
    expect(away(stick, river)).toBeLessThan(away(box, river));
    await expect(page.locator('.stick')).toHaveCount(1);
    await expect(page.getByTestId('area-0').locator('.river .sideways[data-tile="9ma"]')).toBeVisible();
  }
});

test('Open Riichi: free, shows only the tiles around the wait, and a Ron on a player without riichi is a yakuman', async ({ table }) => {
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
    await expect(page.locator('.stick')).toHaveCount(0);
    // Nothing on the plate tells the wait.
    await expect(plate.getByRole('img')).toHaveCount(0);
    expect(await tilesIn(page.getByTestId('concealed-0'))).toEqual(['5sa', '6sa']);
    const html = await sourceOf(page);
    expect(hand.filter((tile) => html.includes(tile!))).toEqual(['5sa', '6sa']);
  }

  await table.own(1, '4sa').click();
  await table.own(1, '4sa').click();
  await table.press(0, 'Ron');
  for (const page of pages) {
    await expect(page.getByTestId('win-0')).toContainText('Ron from Player 1');
    await expect(page.getByTestId('yaku')).toHaveText('Open RiichiYakuman');
    await expect(page.getByTestId('value')).toHaveText('Yakuman');
    // A dealer's yakuman is 48,000. Chips: 10, one for the red 3m, one for ippatsu.
    await showAll(page);
    expect(await paymentsOn(page)).toEqual(['1>0 48000 12']);
    // West and North neither pay nor get anything.
    expect(await pursesOn(page)).toEqual({ 0: '73,000 32', 1: '−23,000 8' });
  }
});

/** The row of East's concealed tiles as `page` shows it: `-` is a back, and `|` stands before a drawn tile. */
const rowOf = (page: Page) =>
  page.getByTestId('concealed-0').evaluate((row) =>
    [...row.children].map((tile) => (tile.classList.contains('drawn') ? '|' : '') + ((tile as HTMLElement).dataset.tile ?? '-')).join(' '),
  );
const backs = (n: number) => Array<string>(n).fill('-').join(' ');

test('the shown tiles lie in the middle of the row for each of the others, also after a kan and without auto sort', async ({ table, context }) => {
  const received = new Map<Page, string[]>();
  context.on('page', (page) => {
    const texts: string[] = [];
    received.set(page, texts);
    page.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => void texts.push(payload.toString())));
  });
  // 6s 8s stand at the end of the hand.
  const hands: Deal['hands'] = ['111m234p678p99p68s', '258m147p369s235z', '369m28p147s2367z', '69m369p28s123567z'];
  const pages = await table.open([{ hands, draws: '9ma 8p 8p 9s 1m', dora: '7z', replacements: '1p' }]);
  const [east, ...others] = pages as [Page, ...Page[]];
  // Where the row lies at rest. In the first half second after the riichi it still closes up.
  for (const page of others) await page.emulateMedia({ reducedMotion: 'reduce' });
  await east.getByRole('switch', { name: 'Auto sort' }).click();
  await table.press(0, 'Open Riichi');
  await table.discard(0, '9ma');
  const hand = await tilesIn(east.getByTestId('hand'));
  expect(hand).toHaveLength(13);
  const row = `${backs(5)} 6sa 8sa ${backs(6)}`;
  for (const page of others) {
    await expect.poll(() => rowOf(page)).toBe(row);
    // They are larger than the backs, and really next to each other in the middle of that side.
    const boxes = await page.getByTestId('concealed-0').evaluate((place) => {
      const box = ({ x, y, width, height }: DOMRect) => ({ x: x + width / 2, y: y + height / 2, size: width * height });
      return { row: box(place.getBoundingClientRect()), tiles: [...place.children].map((tile) => box(tile.getBoundingClientRect())) };
    });
    const [six, eight] = [boxes.tiles[5]!, boxes.tiles[6]!];
    expect(six.size).toBeGreaterThan(1.5 * boxes.tiles[0]!.size);
    expect(Math.hypot((six.x + eight.x) / 2 - boxes.row.x, (six.y + eight.y) / 2 - boxes.row.y)).toBeLessThan(20);
  }

  // The player sees which tiles are open. They stay where they were.
  const marked = () => tilesIn(east.locator('.own-tile.open'));
  expect(await marked()).toEqual(['6sa', '8sa']);
  expect(hand.slice(-2)).toEqual(['6sa', '8sa']);
  await expect(east.getByTestId('hand').getByRole('button', { name: '6 sou, open to the others' })).toBeVisible();

  // Like any open tile, they light up their kind.
  await others[0]!.getByTestId('concealed-0').locator('[data-tile="6sa"]').hover();
  await expect(others[0]!.locator('.tile.alike[data-tile="6sa"]')).toHaveCount(1);
  await expect(others[0]!.locator('.tile.alike:not([data-tile^="6s"])')).toHaveCount(0);

  // East draws the fourth 1m.
  await table.runOutUntil(table.action(0, 'Kan'));
  for (const page of others) await expect.poll(() => rowOf(page)).toBe(`${row} |-`);
  await table.press(0, 'Kan');
  for (const page of others) {
    await expect(page.getByTestId('area-0').locator('[data-meld="ankan"]')).toBeVisible();
    await expect.poll(async () => (await rowOf(page)).replace(' |-', '')).toBe(`${backs(4)} 6sa 8sa ${backs(4)}`);
  }
  expect(await marked()).toEqual(['6sa', '8sa']);

  // Whoever reads the messages learns no more than whoever looks at the table.
  const secret = hand.filter((tile) => !tile!.startsWith('1m') && !['6sa', '8sa'].includes(tile!));
  expect(secret).toHaveLength(8);
  for (const page of others) {
    const texts = received.get(page)!.map((text) => text.replace(/"(roomId|credential|shuffleId)":"[^"]*"/g, ''));
    expect(texts.some((text) => text.includes('"shown":["6sa","8sa"]'))).toBe(true);
    for (const text of texts) {
      expect(text).not.toMatch(/waits/i);
      expect(secret.filter((tile) => text.includes(tile!))).toEqual([]);
    }
  }
});

test('a wait on many sides shows all the tiles around it: five of them', async ({ table }) => {
  // 23456s waits for 1s 4s 7s.
  const pages = await table.open([{ hands: ['123m456p99m2s3sr456s', '', '', ''], draws: '1za' }]);
  await table.press(0, 'Open Riichi');
  await table.discard(0, '1za');
  const five = ['2sa', '3sr', '4sa', '5sa', '6sa'];
  for (const page of pages.slice(1)) {
    await expect.poll(() => rowOf(page)).toBe(`${backs(4)} ${five.join(' ')} ${backs(4)}`);
    await expect(page.getByTestId('plate-0').getByRole('img')).toHaveCount(0);
  }
  expect(await tilesIn(pages[0]!.locator('.own-tile.open'))).toEqual(five);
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
  table.time.advance(28_000);
  for (const page of pages) {
    await expect(page.getByTestId('area-0').locator('.river [data-tile="9ma"]')).toBeVisible();
    await expect(page.getByTestId('area-0').locator('.river .sideways')).toHaveCount(0);
    await expect(page.getByTestId('plate-0').getByText('Riichi')).toHaveCount(0);
  }
  // The unfinished choice is gone too.
  await expect(table.own(0, '6ma')).toHaveAttribute('aria-pressed', 'false');
  await expect(table.action(0, 'Cancel')).toHaveCount(0);
});
