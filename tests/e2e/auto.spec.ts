import type { Page } from '@playwright/test';
import { JUNK } from '../support/deal';
import { expect, test, tilesIn } from './rigged';

const toggle = (page: Page, name: string) => page.getByRole('switch', { name });

test('no open calls and auto discard play for one window only, and are off again in the next hand', async ({ table }) => {
  // South could call the first discard, 4p.
  const pages = await table.open([{ hands: ['4p147m39p147s1234z', '44p56p19m19s12345z', JUNK[2], JUNK[3]], draws: '9p 8pd' }]);
  const south = pages[1]!;
  await toggle(south, 'No open calls').click();
  await toggle(south, 'Auto discard').click();
  for (const name of ['No open calls', 'Auto discard']) {
    await expect(toggle(south, name)).toBeChecked();
    await expect(toggle(pages[2]!, name)).not.toBeChecked();
  }
  // A refresh keeps them.
  await south.reload();
  await expect(toggle(south, 'No open calls')).toBeChecked();

  await table.discard(0, '4pa');
  // Nobody touched South's window: it passed, drew 8p and discarded it.
  for (const viewer of [0, 1]) await expect.poll(() => tilesIn(table.river(viewer, 1))).toEqual(['8pd']);
  await expect(south.locator('[data-meld]')).toHaveCount(0);

  await table.runOutUntil(south.getByTestId('result'));
  await table.continue();
  await expect(toggle(south, 'Auto sort')).toBeChecked();
  for (const name of ['No open calls', 'Auto discard', 'Auto win']) await expect(toggle(south, name)).not.toBeChecked();
});

test('auto win takes the win, and auto discard alone stops for it', async ({ table }) => {
  // East is ready for 4s 7s. South discards 4s.
  const deal = { hands: ['234678m234p56s88s', '4s258m147p39s1235z', '369m28p14s123677z', JUNK[3]] as [string, string, string, string], draws: '9p 9pd' };
  const pages = await table.open([deal]);
  await toggle(pages[0]!, 'Auto discard').click();
  for (const viewer of [0, 1]) await expect.poll(() => tilesIn(table.river(viewer, 0))).toHaveLength(1);
  await table.discard(1, '4sa');
  await expect(table.action(0, 'Ron')).toBeVisible();
  await toggle(pages[0]!, 'Auto win').click();
  for (const page of pages) await expect(page.getByTestId('win-0')).toContainText('Ron from Player 1');
});

test('without auto sort, a kept tile stays at the right end until the switch is on again', async ({ table }) => {
  const pages = await table.open([{ hands: [...JUNK], draws: '1pa' }]);
  const hand = pages[0]!.getByTestId('hand');
  const before = (await tilesIn(hand)).slice(0, 13);
  await toggle(pages[0]!, 'Auto sort').click();
  await table.discard(0, '1ma');
  await expect.poll(() => tilesIn(hand)).toEqual([...before.slice(1), '1pa']);
  await toggle(pages[0]!, 'Auto sort').click();
  await expect.poll(async () => (await tilesIn(hand)).indexOf('1pa')).toBe(2);
});
