import type { WebSocketRoute } from '@playwright/test';
import { JUNK, type Deal } from '../support/deal';
import { expect, test, tilesIn } from './rigged';

const QUIET: Deal = { hands: [...JUNK] as Deal['hands'], draws: '9pa 9p 9s 9s' };

test('the server plays for a frozen window in the background after 25 real seconds', async ({ table, context }) => {
  test.setTimeout(60_000);
  const started = Date.now();
  const pages = await table.open([QUIET], { realTime: true });
  const before = await tilesIn(pages[0]!.getByTestId('hand'));
  await pages[1]!.bringToFront();
  // Stronger than a hidden tab: the browser runs no script in this window at all.
  const devtools = await context.newCDPSession(pages[0]!);
  await devtools.send('Page.setWebLifecycleState', { state: 'frozen' });
  await expect(table.river(1, 0).locator('[data-tile]')).toHaveCount(0);

  await expect(table.river(1, 0).locator('[data-tile]')).toHaveCount(1, { timeout: 35_000 });
  expect(Date.now() - started).toBeGreaterThan(25_000);
  expect(await tilesIn(table.river(1, 0))).toEqual(['9pa']);
  await devtools.send('Page.setWebLifecycleState', { state: 'active' });
  await expect(table.river(0, 0).locator('[data-tile]')).toHaveCount(1);
  expect(await tilesIn(pages[0]!.getByTestId('hand'))).toEqual(before.filter((tile) => tile !== '9pa'));
});

test('a refresh during a decision keeps the decision and its deadline', async ({ table }) => {
  const [page] = await table.open([QUIET]);
  const clock = page!.getByRole('timer', { name: 'Time left' });
  const deadline = await clock.getAttribute('data-deadline');
  const hand = await tilesIn(page!.getByTestId('hand'));
  table.time.advance(8_000);
  await page!.reload();
  await expect(clock).toHaveAttribute('data-deadline', deadline!);
  // 8 of 25 seconds are gone: the free ones, and 3 of the reserve.
  await expect(clock).toHaveText(/^0 \+ 1[67]$/);
  expect(await tilesIn(page!.getByTestId('hand'))).toEqual(hand);

  table.time.advance(16_999);
  await expect(table.river(1, 0).locator('[data-tile]')).toHaveCount(0);
  table.time.advance(1);
  await expect(table.river(1, 0).locator('[data-tile]')).toHaveCount(1);
});

test('a refresh during a call decision keeps it too', async ({ table }) => {
  const pages = await table.open([
    { hands: ['5p147m369p47s1234z', JUNK[1], '5pr5pg5px19m147s11447z', JUNK[3]], draws: '9p' },
  ]);
  await table.discard(0, '5pa');
  const clock = pages[2]!.getByRole('timer', { name: 'Time left' });
  const deadline = await clock.getAttribute('data-deadline');
  table.time.advance(3_000);
  await pages[2]!.reload();
  await expect(clock).toHaveAttribute('data-deadline', deadline!);
  await expect(table.action(2, 'Pon')).toBeVisible();
  await expect(table.action(2, 'Kan')).toBeVisible();
});

test('a click that arrives after the timeout does not discard again', async ({ table, context }) => {
  let holding = false;
  const held: (() => void)[] = [];
  await context.routeWebSocket(/\/ws$/, (page: WebSocketRoute) => {
    const server = page.connectToServer();
    page.onMessage((message) => (holding ? void held.push(() => server.send(message)) : server.send(message)));
  });
  const [page] = await table.open([QUIET]);
  const before = await tilesIn(page!.getByTestId('hand'));

  // The click is on its way while the time runs out.
  holding = true;
  await table.own(0, '1ma').click();
  await table.own(0, '1ma').click();
  // The controls are locked until the server has answered, so impatient clicks send nothing.
  await expect(table.own(0, '1ma')).toBeDisabled();
  await table.own(0, '1ma').click({ force: true });
  await expect.poll(() => held.length).toBe(1);
  table.time.advance(25_000);
  await expect(table.river(0, 0).locator('[data-tile]')).toHaveCount(1);
  holding = false;
  for (const release of held) release();

  await expect(page!.getByRole('alert')).toHaveText('That decision is already closed.');
  for (const viewer of [0, 1, 2, 3]) expect(await tilesIn(table.river(viewer, 0))).toEqual(['9pa']);
  expect(await tilesIn(page!.getByTestId('hand'))).toEqual(before.filter((tile) => tile !== '9pa'));
  await expect(page!.getByTestId('wind-1')).toHaveAttribute('data-active', 'true');
});
