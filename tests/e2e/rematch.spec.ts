import { JUNK, type Deal } from '../support/deal';
import { sitHere } from './fixtures';
import { expect, showAll, test, tilesIn, type RiggedTable } from './rigged';

/** South waits for all thirteen orphans. East discards one and goes bust. */
const BUST: Deal = { hands: [JUNK[0], '19m19p19s1234567z', JUNK[2], '4z147m369p28s2356z'], draws: '9p' };

async function playToTheEnd(table: RiggedTable) {
  await table.own(0, '1za').click();
  await table.own(0, '1za').click();
  await table.press(1, 'Ron');
  for (const page of table.pages) {
    await showAll(page);
    await page.getByRole('button', { name: 'Final standings' }).click();
  }
  for (const page of table.pages) await expect(page.getByTestId('final')).toBeVisible();
}

test('final placements convert the chips, and four players start a rematch', async ({ table }) => {
  const pages = await table.open([BUST, { hands: ['5pr5pg5px147m36s1234z9s', JUNK[1], JUNK[2], JUNK[3]] }]);
  await playToTheEnd(table);
  // The yakuman is 32,000 and 10 chips from East: -7,000, 57,000, 25,000, 25,000. Counted from 30,000:
  // South 27,000 + 30,000 uma + 20,000 oka + 20,000 for 10 chips more than at the start. West and North share
  // second and third place: 0 uma.
  // East -37,000 - 30,000 - 20,000. The scores add up to 0.
  const rows = {
    1: ['1', '57,000', '+27,000', '+50,000', '30', '+20,000', '+97,000'],
    2: ['2', '25,000', '−5,000', '0', '20', '0', '−5,000'],
    3: ['2', '25,000', '−5,000', '0', '20', '0', '−5,000'],
    0: ['4', '−7,000', '−37,000', '−30,000', '10', '−20,000', '−87,000'],
  };
  for (const page of pages) {
    for (const [seat, cells] of Object.entries(rows)) {
      await expect(page.getByTestId(`standing-${seat}`).getByRole('cell')).toHaveText(cells);
      await expect(page.getByTestId(`standing-${seat}`).getByRole('rowheader')).toHaveText(`Player ${seat}`);
    }
  }

  const start = pages[0]!.getByRole('button', { name: 'Start rematch' });
  for (const page of pages.slice(0, 3)) await page.getByRole('button', { name: 'Rematch', exact: true }).click();
  await expect(pages[3]!.getByTestId('rematch-0')).toContainText('Wants a rematch');
  await expect(start).toBeDisabled();
  // A refresh does not lose the standings.
  await pages[3]!.reload();
  await expect(pages[3]!.getByTestId('final')).toBeVisible();
  await pages[3]!.getByRole('button', { name: 'Rematch', exact: true }).click();
  await start.click();
  for (const [seat, page] of pages.entries()) {
    await expect(page.getByTestId('final')).toHaveCount(0);
    await expect(page.getByTestId('table')).toHaveAttribute('data-you', String(seat));
    await expect(page.getByTestId('remaining')).toHaveText('69');
    for (const other of [0, 1, 2, 3]) await expect(page.getByTestId(`plate-${other}`)).toContainText('25,000');
  }
  // The new match can be played.
  expect(await tilesIn(pages[0]!.getByTestId('hand'))).toContain('5px');
  await table.discard(0, '5pg');
});

test('someone else can take the place of a player who leaves after the match', async ({ table, context }) => {
  const pages = await table.open([BUST]);
  await playToTheEnd(table);
  await pages[3]!.getByRole('button', { name: 'Leave the room' }).click();
  await expect(pages[0]!.getByTestId('rematch-3')).toContainText('Free seat');
  // The result keeps the name of the player who earned it.
  await expect(pages[0]!.getByTestId('standing-3')).toContainText('Player 3');

  const late = await context.newPage();
  await late.goto(pages[0]!.url());
  await late.getByLabel('Your name').fill('Late');
  await sitHere(late, 3).click();
  await expect(pages[0]!.getByTestId('rematch-3')).toContainText('Late');
  // The newcomer was not at the table and gets nothing from the old match.
  await expect(late.locator('[data-tile]')).toHaveCount(0);
  await late.getByRole('button', { name: 'Ready', exact: true }).click();
  for (const page of pages.slice(0, 3)) await page.getByRole('button', { name: 'Rematch', exact: true }).click();
  await pages[0]!.getByRole('button', { name: 'Start rematch' }).click();
  await expect(late.getByTestId('table')).toHaveAttribute('data-you', '3');
  await expect(late.getByTestId('hand').getByRole('button')).toHaveCount(13);
});

test('a new public address between two matches: the host sees the new link of the room', async ({ table, context }) => {
  const pages = await table.open([BUST]);
  await playToTheEnd(table);
  const host = pages[0]!;
  table.goPublic('first.trycloudflare.com');
  await expect(host.getByLabel('Join link')).toHaveCount(0);
  await pages[3]!.close();
  const { pathname } = new URL(host.url());
  await expect(host.getByLabel('Join link')).toHaveValue(`https://first.trycloudflare.com${pathname}`);

  // The same in a lobby, which this second room still is.
  const lobby = await context.newPage();
  await lobby.goto(new URL(host.url()).origin);
  await lobby.getByLabel('Your name').fill('Host');
  await lobby.getByRole('button', { name: 'Create room' }).click();
  await expect(lobby.getByLabel('Join link')).toHaveValue(/^https:\/\/first\./);

  table.goPublic(null);
  for (const page of [host, lobby]) await expect(page.getByText('Opening the public link…')).toBeVisible();
  table.goPublic('second.trycloudflare.com');
  await expect(host.getByLabel('Join link')).toHaveValue(`https://second.trycloudflare.com${pathname}`);
  await expect(lobby.getByLabel('Join link')).toHaveValue(/^https:\/\/second\./);
  await expect(lobby.getByRole('alert')).toHaveText('The public address has changed. Your friends need a new link.');
});
