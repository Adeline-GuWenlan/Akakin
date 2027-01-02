import type { Page } from '@playwright/test';
import { WINDS, expect, seatFour, startMatch, test } from './fixtures';

test('four windows of one browser profile take four places and start', async ({ context, origin }) => {
  const pages = await seatFour(context, origin);
  for (const [place, page] of pages.entries()) {
    await expect(page.getByTestId('lobby')).toHaveAttribute('data-you', String(place));
    await expect(page.getByText('Seats are drawn when the match starts.')).toBeVisible();
    // The same order for everybody, and a place is not a wind yet.
    await expect(page.locator('.box h3')).toHaveText(['Player 0', 'Player 1', 'Player 2', 'Player 3']);
    expect(await page.getByTestId('lobby').textContent()).not.toMatch(/[東南西北]|East|Sit/);
  }

  await expect(pages[0]!.getByRole('button', { name: 'Start match' })).toBeDisabled();
  const names = new Map(pages.map((page, place) => [page, `Player ${place}`]));
  const seated = await startMatch(pages);
  // Everybody has got one of the winds, all windows agree about them, and East deals first.
  expect(new Set(seated).size).toBe(4);
  for (const page of seated) {
    for (const [seat, wind] of WINDS.entries()) {
      await expect(page.getByTestId(`wind-${seat}`)).toHaveText(wind);
      await expect(page.getByTestId(`plate-${seat}`)).toContainText(names.get(seated[seat]!)!);
    }
    await expect(page.getByTestId('wind-0')).toHaveAttribute('data-active', 'true');
  }

  // Nothing about seats is in storage that the windows share.
  expect(await context.cookies()).toEqual([]);
  expect(await pages[0]!.evaluate(() => localStorage.length)).toBe(0);
});

test('the host can create a room without the extra round, and everybody in it sees that', async ({ context, origin }) => {
  const words = 'Extra round if nobody has 30,000 points at the end:';
  const box = (page: Page) => page.getByRole('checkbox', { name: /extra round/ });
  for (const round of ['on', 'off']) {
    const host = await context.newPage();
    await host.goto(origin);
    await expect(box(host)).toBeChecked();
    if (round === 'off') await host.getByText('Play an extra round').click();
    await host.getByLabel('Your name').fill('Host');
    await host.getByRole('button', { name: 'Create room' }).click();
    await expect(host.getByText(words)).toHaveText(`${words} ${round}`);
    const friend = await context.newPage();
    await friend.goto(host.url());
    await expect(friend.getByText(words)).toHaveText(`${words} ${round}`);
    // Not a choice of the friend.
    await expect(box(friend)).toHaveCount(0);
  }
});

test('an unknown room says so', async ({ page, origin }) => {
  await page.goto(`${origin}/r/aaaaaaaaaaaa`);
  await expect(page.getByRole('heading', { name: 'This room does not exist' })).toBeVisible();
});
