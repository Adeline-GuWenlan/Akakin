/** The seats are drawn when the match starts: what the four windows show of it. */
import type { Page } from '@playwright/test';
import { createMatch } from '../../src/engine/match';
import { viewFor } from '../../src/engine/view';
import { SEATS } from '../../src/shared/seats';
import { JUNK, type Deal } from '../support/deal';
import { WINDS } from './fixtures';
import { expect, showAll, sourceOf, test, tilesIn } from './rigged';

/** South waits for all thirteen orphans. East discards one and goes bust. */
const BUST: Deal = { hands: [JUNK[0], '19m19p19s1234567z', JUNK[2], '4z147m369p28s2356z'], draws: '9p' };

/** Every window has the hand of its seat and nothing of the others, and shows everybody's wind and name. */
async function check(seated: Page[], names: string[], seed: string): Promise<void> {
  const truth = createMatch({ seed });
  const hands = SEATS.map((seat) => viewFor(truth, seat)).map(({ hand, drawn }) => (drawn ? [...hand, drawn] : hand));
  for (const [seat, page] of seated.entries()) {
    await expect(page.getByTestId('table')).toHaveAttribute('data-you', String(seat));
    await expect.poll(async () => (await tilesIn(page.getByTestId('hand'))).sort()).toEqual([...hands[seat]!].sort());
    const source = await sourceOf(page);
    for (const other of SEATS) if (other !== seat) for (const tile of hands[other]!) expect(source).not.toContain(`"${tile}"`);
    for (const other of SEATS) {
      await expect(page.getByTestId(`wind-${other}`)).toHaveText(WINDS[other]);
      await expect(page.getByTestId(`plate-${other}`)).toContainText(names[other]!);
    }
  }
}

test('a draw that moves everybody: each window gets its own hand, plays it, and keeps it after a refresh', async ({ table }) => {
  const pages = await table.open([{ seed: 'drawn' }], { draws: [[1, 2, 3, 0]] });
  const [north, east, south, west] = pages as [Page, Page, Page, Page];
  const seated = [east, south, west, north];
  // Right after the start, before anybody has done anything.
  await south.reload();
  await check(seated, ['Player 1', 'Player 2', 'Player 3', 'Player 0'], 'drawn');

  table.pages = seated;
  for (const seat of SEATS) {
    const [tile] = await tilesIn(seated[seat]!.getByTestId('drawn'));
    await table.discard(seat, tile as never);
    for (let i = 0; i < 3; i++) {
      // Nobody calls.
      const pass = seated.map((page) => page.getByRole('group', { name: 'Actions' }).getByRole('button', { name: 'Pass', exact: true }));
      for (const button of pass) if (await button.isVisible()) await button.click();
    }
    await expect(seated[(seat + 1) % 4]!.getByTestId('drawn')).toHaveCount(1);
  }
  // The host is North, and still the host.
  await west.close();
  await expect(north.getByRole('button', { name: 'New link for this seat' })).toBeVisible();
  await expect(south.getByRole('button', { name: 'New link for this seat' })).toHaveCount(0);
});

test('a rematch draws again, for the same four and with the next hand', async ({ table }) => {
  const pages = await table.open([BUST, { seed: 'again' }], { draws: [[1, 2, 3, 0], [3, 2, 0, 1]] });
  const first = [pages[1]!, pages[2]!, pages[3]!, pages[0]!];
  table.pages = first;
  await table.own(0, '1za').click();
  await table.own(0, '1za').click();
  await table.press(1, 'Ron');
  for (const page of first) {
    await showAll(page);
    await page.getByRole('button', { name: 'Final standings' }).click();
  }
  // The result has the winds of the match that is over, and the list for the rematch has the order of the boxes.
  await expect(pages[0]!.getByTestId('standing-1')).toContainText('Player 2');
  for (const page of pages) await expect(page.locator('.rematch li > span:first-child')).toHaveText(['Player 0', 'Player 1', 'Player 2', 'Player 3']);
  for (const page of pages) await page.getByRole('button', { name: 'Rematch', exact: true }).click();
  await pages[0]!.getByRole('button', { name: 'Start rematch' }).click();
  await check([first[3]!, first[2]!, first[0]!, first[1]!], ['Player 0', 'Player 3', 'Player 1', 'Player 2'], 'again');
});
