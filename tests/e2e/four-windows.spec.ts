import { WINDS, expect, seatCard, seatFour, startMatch, test } from './fixtures';

test('four windows of one browser profile take four seats and start', async ({ context, origin }) => {
  const pages = await seatFour(context, origin);
  for (const [seat, page] of pages.entries()) {
    await expect(page.getByTestId('lobby')).toHaveAttribute('data-you', String(seat));
    for (const [offset, position] of ['bottom', 'right', 'top', 'left'].entries()) {
      const card = seatCard(page, (seat + offset) % 4);
      await expect(card).toHaveAttribute('data-position', position);
      await expect(card).toContainText(WINDS[(seat + offset) % 4]!);
      await expect(card).toContainText(`Player ${(seat + offset) % 4}`);
    }
  }

  // The attribute is not enough: the player's own card must really be the lowest one on the screen.
  for (const [seat, page] of pages.entries()) {
    const tops = await Promise.all([0, 1, 2, 3].map(async (s) => (await seatCard(page, s).boundingBox())!.y));
    expect(tops.indexOf(Math.max(...tops))).toBe(seat);
  }

  await expect(pages[0]!.getByRole('button', { name: 'Start match' })).toBeDisabled();
  await startMatch(pages);
  // The claimed seat is the starting wind, and East deals first.
  await expect(pages[2]!.getByTestId('wind-2')).toHaveText('West');
  await expect(pages[2]!.getByTestId('wind-0')).toHaveAttribute('data-active', 'true');

  // Nothing about seats is in storage that the windows share.
  expect(await context.cookies()).toEqual([]);
  expect(await pages[0]!.evaluate(() => localStorage.length)).toBe(0);
});

test('a fifth window sees a full room and can take a seat that someone leaves', async ({ context, origin }) => {
  const pages = await seatFour(context, origin);
  const fifth = await context.newPage();
  await fifth.goto(pages[0]!.url());
  await expect(fifth.getByText('The room is full.')).toBeVisible();
  await expect(fifth.getByRole('button', { name: /^Sit/ })).toHaveCount(0);

  await pages[3]!.getByRole('button', { name: 'Leave seat' }).click();
  await fifth.getByLabel('Your name').fill('Late');
  await fifth.getByRole('button', { name: 'Sit North' }).click();
  await expect(seatCard(pages[0]!, 3)).toContainText('Late');
});

test('an unknown room says so', async ({ page, origin }) => {
  await page.goto(`${origin}/r/aaaaaaaaaaaa`);
  await expect(page.getByRole('heading', { name: 'This room does not exist' })).toBeVisible();
});
