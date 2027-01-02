/** Where melds lie: the first one at the far right of its player, and each later one to the left of it, next to the hand. */
import type { Locator } from '@playwright/test';
import { expect, test, type RiggedTable } from './rigged';

/** To the right of the player, on the screen. The areas of the others are turned. */
const RIGHT = { bottom: [1, 0], left: [0, 1], top: [-1, 0], right: [0, -1] } as const;
type Side = keyof typeof RIGHT;

/** The melds from the player's left to right, like `9s 9s _9s`: `_` lies sideways and `?` face down. `read` is their order in the page. */
const lying = (group: Locator, side: Side) =>
  group.evaluate((group, [x, y]) => {
    const at = (element: Element) => {
      const box = element.getBoundingClientRect();
      return x * (box.left + box.right) + y * (box.top + box.bottom);
    };
    const inOrder = (elements: Element[]) => elements.toSorted((a, b) => at(a) - at(b));
    const name = (tile: Element) => (tile.classList.contains('sideways') ? '_' : '') + (tile.getAttribute('data-tile')?.slice(0, 2) ?? '?');
    const text = (meld: Element) => inOrder([...meld.querySelectorAll('.tile')]).map(name).join(' ');
    const melds = [...group.querySelectorAll('.meld')];
    return { seen: inOrder(melds).map(text), read: melds.map(text) };
  }, RIGHT[side]);

/** East's melds, in the windows of all four players: at the bottom, on the left, at the top and on the right. */
async function expectMelds(table: RiggedTable, melds: string[]): Promise<void> {
  const sides: Side[] = [];
  for (const page of table.pages) {
    const side = (await page.getByTestId('area-0').getAttribute('data-position')) as Side;
    const group = page.getByRole('group', { name: side === 'bottom' ? 'Your melds' : 'Player 0: melds' });
    await expect.poll(() => lying(group, side), side).toEqual({ seen: melds, read: melds });
    sides.push(side);
  }
  expect(sides.sort()).toEqual(['bottom', 'left', 'right', 'top']);
}

/** The right edge of East's first meld in its own window. */
const edge = async (table: RiggedTable) => {
  const box = (await table.page(0).locator('.own-melds .meld').last().boundingBox())!;
  return box.x + box.width;
};

test('a closed kan after a pon lies to the left of it, and a chi to the left of both', async ({ table }) => {
  await table.open([{ hands: ['99s888p23m1235z57s', '', '', ''], draws: '9pa 9s 1p 1s 2s 8p 1p 1s 1m', replacements: '4z' }]);
  await table.discard(0, '9pa');
  await table.runOutUntil(table.action(0, 'Pon'));
  await table.press(0, 'Pon');
  await expectMelds(table, ['9s 9s _9s']);
  const right = await edge(table);
  await table.discard(0, '1za');
  await table.runOutUntil(table.action(0, 'Kan'));
  await table.press(0, 'Kan');
  await expectMelds(table, ['? 8p 8p ?', '9s 9s _9s']);
  await table.discard(0, '4za');
  await table.runOutUntil(table.action(0, 'Chi'));
  await table.press(0, 'Chi');
  await expectMelds(table, ['_1m 2m 3m', '? 8p 8p ?', '9s 9s _9s']);
  expect(await edge(table)).toBeCloseTo(right, 1);
});

test('a pon that becomes a kan after a chi keeps its place, and the added tile lies on top of the called one', async ({ table }) => {
  await table.open([{ hands: ['99s23m147p1235z57s', '', '', ''], draws: '9pa 9s 1p 1s 1m 1p 2s 6p 9s' }]);
  await table.discard(0, '9pa');
  await table.runOutUntil(table.action(0, 'Pon'));
  await table.press(0, 'Pon');
  await table.discard(0, '1za');
  await table.runOutUntil(table.action(0, 'Chi'));
  await table.press(0, 'Chi');
  await expectMelds(table, ['_1m 2m 3m', '9s 9s _9s']);
  const right = await edge(table);
  await table.discard(0, '2za');
  await table.runOutUntil(table.action(0, 'Kan'));
  await table.press(0, 'Kan');
  await expectMelds(table, ['_1m 2m 3m', '9s 9s _9s _9s']);
  expect(await edge(table)).toBeCloseTo(right, 1);
});

test('the result shows an open and a closed kan after a pon in the same order as the table', async ({ table }) => {
  await table.open([{ hands: ['99s111m888p234s53z', '', '', ''], draws: '9pa 9s 1m', replacements: '8p 5z' }]);
  await table.discard(0, '9pa');
  await table.runOutUntil(table.action(0, 'Pon'));
  await table.press(0, 'Pon');
  await table.discard(0, '3za');
  await table.runOutUntil(table.action(0, 'Kan'));
  await table.press(0, 'Kan');
  await expectMelds(table, ['1m 1m 1m _1m', '9s 9s _9s']);
  await table.press(0, 'Kan');
  const melds = ['? 8p 8p ?', '1m 1m 1m _1m', '9s 9s _9s'];
  await expectMelds(table, melds);
  await table.press(0, 'Tsumo');
  for (const page of table.pages) {
    const win = page.getByTestId('win-0');
    await expect.poll(() => lying(win.getByRole('group', { name: 'Melds' }), 'bottom')).toEqual({ seen: melds, read: melds });
    await expect(win.getByTestId('kans').locator('span')).toHaveText([/^Closed Kan 8 pin/, /^Open Kan 1 man/]);
  }
});
