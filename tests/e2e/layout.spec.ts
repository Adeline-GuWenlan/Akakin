/** Buttons and switches at the windows people have: the table is laid out once and scaled, with and without a browser's bars. */
import type { Page } from '@playwright/test';
import { JUNK, type Deal } from '../support/deal';
import { expect, test, type RiggedTable } from './rigged';

const WINDOWS = [[1280, 720], [1366, 768], [1440, 900], [1920, 1080], [1280, 600], [1366, 650], [1440, 780], [1920, 950]] as const;
const BUTTONS = '.actions button';
const SWITCHES = '.switches button';
/** What no button may cover. */
const PLAYER = ['.gear', '.clock', '.prompt', '.own-tile .tile', '.own-melds .tile', '.chooser', '.words', '.numbers', '.wind-tag', SWITCHES];
/** What no switch may touch: everything else on the table. */
const TABLE = ['.gear', '.words', '.numbers', '.hand-info > *', '.tile', '.middle', '.clock', '.prompt', '.chooser', BUTTONS];

/** What the tiles of an Open Riichi may not touch. */
const AROUND = ['.words', '.numbers', '.hand-info > *', '.river .tile', '.own-tile .tile', '.middle', '.clock', '.prompt', BUTTONS, SWITCHES];

/** Every pair of these that overlaps, and what is not inside the window. */
const collisions = (page: Page, things: string, others: readonly string[]) =>
  page.evaluate(
    ([things, others]) => {
      const find = (selector: string) =>
        [...document.querySelectorAll(selector)].map((element) => ({ name: `${selector} ${element.textContent}`, box: element.getBoundingClientRect() }));
      return find(things).flatMap(({ name, box: a }) => [
        ...(a.left >= 0 && a.top >= 0 && a.right <= innerWidth && a.bottom <= innerHeight ? [] : [`${name} is cut off`]),
        ...others
          .flatMap(find)
          .filter(({ box: b }) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
          .map((other) => `${name} covers ${other.name}`),
      ]);
    },
    [things, others] as const,
  );

const still = (page: Page) => page.evaluate(() => Promise.allSettled(document.getAnimations().filter((one) => one.effect!.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished)));

/** The buttons stand in this order, in one line, and cover nothing, whatever the size of the window. */
async function expectOneLine(page: Page, names: string[]): Promise<void> {
  const buttons = page.locator(BUTTONS);
  await expect(buttons).toHaveCount(names.length);
  for (const [width, height] of WINDOWS) {
    await page.setViewportSize({ width, height });
    const scale = Math.min(width / 1280, height / 720);
    await expect.poll(async () => Math.round((await page.locator('.stage').boundingBox())!.width)).toBe(Math.round(1280 * scale));
    await still(page);
    const line = await buttons.evaluateAll((all) =>
      all.map((button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return { name: button.querySelector('img')!.alt, x, y, width, height };
      }),
    );
    expect(line.map(({ name }) => name)).toEqual(names);
    for (const [i, { x, y, height: high }] of line.entries()) {
      expect(y).toBeCloseTo(line[0]!.y, 1);
      expect(high).toBeCloseTo(42 * scale, 1);
      if (i > 0) expect(x).toBeGreaterThan(line[i - 1]!.x + line[i - 1]!.width);
    }
    expect(await collisions(page, BUTTONS, PLAYER), `${width}×${height}`).toEqual([]);
  }
}

const SETS = '234m678m88s';
const offer = async (table: RiggedTable, south: string): Promise<Page> => {
  const pages = await table.open([{ hands: ['4p147m39p147s1234z', south, JUNK[2], JUNK[3]], draws: '9p' }]);
  await table.discard(0, '4pa');
  return pages[1]!;
};

test('chi, pon, kan and pass stand in one line in every window', async ({ table }) => {
  await expectOneLine(await offer(table, '444p56p19m19s1235z'), ['Chi', 'Pon', 'Kan', 'Pass']);
});

test('a Ron stands before them in the same line', async ({ table }) => {
  await expectOneLine(await offer(table, `444p56p${SETS}`), ['Ron', 'Chi', 'Pon', 'Kan', 'Pass']);
});

test('a turn with a win, both riichi and a kan has one line, also while a tile is selected and next to a closed kan', async ({ table }) => {
  const hands: Deal['hands'] = [`444p56p${SETS}`, '', '', ''];
  const [page] = await table.open([{ hands, draws: '4p', replacements: '7p' }]);
  await expectOneLine(page!, ['Tsumo', 'Riichi', 'Open Riichi', 'Kan']);
  for (const tile of [0, 12]) {
    await page!.getByTestId('hand').getByRole('button').nth(tile).click();
    await expect(page!.locator('.prompt')).toHaveText('Click again to discard');
    await expectOneLine(page!, ['Tsumo', 'Riichi', 'Open Riichi', 'Kan']);
  }
  await table.press(0, 'Kan');
  await expect(page!.locator('.own-melds [data-meld="ankan"]')).toBeVisible();
  await expectOneLine(page!, ['Tsumo', 'Riichi', 'Open Riichi']);
});

test('the widest turn has one line: thirteen orphans in the first go-around', async ({ table }) => {
  const [page] = await table.open([{ hands: ['19m19p19s1234567z', '', '', ''], draws: '1m' }]);
  await page!.getByTestId('hand').getByRole('button').nth(5).click();
  await expectOneLine(page!, ['Tsumo', 'Riichi', 'Open Riichi', 'Ryuukyoku']);
});

test('the button to cancel covers neither the prompt nor the tiles to choose from', async ({ table }) => {
  const [, , page] = await table.open([
    { hands: ['5p147m369p47s1234z', '46p258m369s12356z', '5pr5pg5px19m147s11447z', JUNK[3]], draws: '9p' },
  ]);
  await table.discard(0, '5pa');
  await table.press(2, 'Pon');
  await expect(page!.locator('.chooser button')).toHaveCount(3);
  await expectOneLine(page!, ['Cancel']);
});

test('the switches stand below each other, in the order of Riichi City', async ({ table }) => {
  const [page] = await table.open([{ hands: [...JUNK] }]);
  const boxes = await page!.locator(SWITCHES).evaluateAll((all) => all.map((one) => ({ name: one.textContent, left: one.getBoundingClientRect().left, top: one.getBoundingClientRect().top, bottom: one.getBoundingClientRect().bottom })));
  expect(boxes.map(({ name }) => name)).toEqual(['Auto sort', 'Auto win', 'No open calls', 'Auto discard']);
  for (const [i, box] of boxes.entries()) {
    expect(box.left).toBe(boxes[0]!.left);
    if (i > 0) expect(box.top).toBeGreaterThan(boxes[i - 1]!.bottom);
  }
});

test('the switches touch nothing, on or off, also when players show many tiles', async ({ table }) => {
  // East shows seven tiles. North, on the left of East, shows all thirteen.
  const pages = await table.open([
    { hands: ['2223456s123m789m', '258m147p369s1235z', '369m28p147s1237z', '19m19p19s1234567z'], draws: '9pd 8p 8s 5pa' },
  ]);
  const check = async () => {
    for (const page of pages) {
      await still(page);
      expect(await collisions(page, SWITCHES, TABLE)).toEqual([]);
      expect(await collisions(page, '.backs .open', AROUND)).toEqual([]);
    }
  };
  await check();
  await table.press(0, 'Open Riichi');
  await table.discard(0, '9pd');
  await expect(pages[0]!.getByTestId('plate-0').getByText('Open Riichi')).toBeVisible();
  await check();
  await table.runOutUntil(table.action(3, 'Open Riichi'));
  await table.press(3, 'Open Riichi');
  await table.discard(3, '5pa');
  for (const page of pages) await expect(page.getByTestId('plate-3').getByText('Open Riichi')).toBeVisible();
  await check();

  const places = () => pages[1]!.locator(SWITCHES).evaluateAll((all) => all.map((one) => JSON.stringify(one.getBoundingClientRect())));
  const looks = () => pages[1]!.locator(SWITCHES).evaluateAll((all) => all.map((one) => getComputedStyle(one).fontWeight));
  const before = await places();
  for (const name of ['No open calls', 'Auto win', 'Auto discard']) await pages[1]!.getByRole('switch', { name }).click();
  // Bold words, not only another color, and nothing moves.
  expect(await looks()).toEqual(['700', '700', '700', '700']);
  expect(await places()).toEqual(before);
  await pages[1]!.getByRole('switch', { name: 'Auto sort' }).click();
  expect((await looks())[0]).toBe('400');
  await check();
});

test('seven shown tiles next to two closed kans touch nothing', async ({ table }) => {
  const pages = await table.open([{ hands: ['111z222z2223456s', '', '', ''], draws: '1z', replacements: '2z 9ma' }]);
  await table.press(0, 'Kan');
  await expect(pages[0]!.locator('.own-melds .meld')).toHaveCount(1);
  await table.press(0, 'Kan');
  await expect(pages[0]!.locator('.own-melds .meld')).toHaveCount(2);
  await table.press(0, 'Open Riichi');
  await table.discard(0, '9ma');
  // South is next to the row, and has a prompt and a clock.
  await table.runOutUntil(pages[1]!.getByTestId('drawn'));
  await expect(pages[1]!.locator('.prompt')).toBeVisible();
  for (const page of pages.slice(1)) {
    await still(page);
    await expect(page.locator('.backs .open')).toHaveCount(7);
    expect(await collisions(page, '.strip .tile', AROUND)).toEqual([]);
  }
});
