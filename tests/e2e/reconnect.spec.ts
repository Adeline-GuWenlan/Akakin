import type { WebSocketRoute } from '@playwright/test';
import { expect, seatCard, seatFour, test } from './fixtures';

test('a dropped connection comes back by itself to the same seat', async ({ context, origin }) => {
  const links: { page: WebSocketRoute; server: WebSocketRoute }[] = [];
  await context.routeWebSocket(/\/ws$/, (page) => {
    links.push({ page, server: page.connectToServer() });
  });
  const pages = await seatFour(context, origin);
  const player = pages[3]!;
  await player.getByRole('button', { name: 'Ready', exact: true }).click();
  await expect(player.getByRole('button', { name: 'Not ready' })).toBeVisible();

  const before = links.length;
  // Cut all four connections at once, on both sides, as a network drop would.
  await Promise.all(links.slice().map(async (l) => Promise.all([l.page.close({ code: 1001 }), l.server.close()])));
  await expect.poll(() => links.length).toBe(before + 4);

  for (const [seat, page] of pages.entries()) {
    await expect(page.getByText('Connected', { exact: true })).toBeVisible();
    await expect(page.getByTestId('lobby')).toHaveAttribute('data-you', String(seat));
    for (const other of [0, 1, 2, 3]) await expect(seatCard(page, other)).not.toContainText('Offline');
  }
  // The sequence continued, so the next action is accepted.
  await player.getByRole('button', { name: 'Not ready' }).click();
  await expect(player.getByRole('button', { name: 'Ready', exact: true })).toBeVisible();
});
