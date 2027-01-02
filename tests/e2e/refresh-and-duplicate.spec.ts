import type { Page } from '@playwright/test';
import { expect, seatCard, seatFour, sitHere, startMatch, test } from './fixtures';

/** `window.open` without `noopener` copies session storage, exactly like the browser's "Duplicate tab". */
async function duplicate(page: Page): Promise<Page> {
  const [copy] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => void window.open(location.href))]);
  const stored = () => JSON.stringify(sessionStorage);
  expect(await copy.evaluate(stored)).toBe(await page.evaluate(stored));
  return copy;
}

test('refreshing keeps the seat and the ready mark, in the lobby and at the table', async ({ context, origin }) => {
  const pages = await seatFour(context, origin);
  const page = pages[2]!;
  await page.getByRole('button', { name: 'Ready', exact: true }).click();
  await expect(seatCard(page, 2).getByText('Ready', { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('lobby')).toHaveAttribute('data-you', '2');
  // The page came back ready, so the button now offers the opposite. Undo it, so that all four can get ready.
  await page.getByRole('button', { name: 'Not ready', exact: true }).click();

  const seat = (await startMatch(pages)).indexOf(page);
  await page.reload();
  await expect(page.getByTestId('table')).toHaveAttribute('data-you', String(seat));
  await expect(pages[0]!.getByTestId(`plate-${seat}`)).not.toContainText('Offline');
});

test('a duplicated tab does not control the seat, and says so', async ({ context, origin }) => {
  const pages = await seatFour(context, origin);
  const original = pages[1]!;
  const copy = await duplicate(original);

  await expect(copy.getByRole('heading', { name: 'Another window controls this seat' })).toBeVisible();
  await expect(copy.getByRole('button', { name: 'Ready', exact: true })).toHaveCount(0);
  await original.getByRole('button', { name: 'Ready', exact: true }).click();
  await expect(seatCard(pages[0]!, 1)).toContainText('Ready');

  // Refreshing the original does not let the waiting copy slip in.
  await original.reload();
  await expect(original.getByTestId('lobby')).toHaveAttribute('data-you', '1');
  await expect(copy.getByTestId('elsewhere')).toBeVisible();

  // The player can move the seat on purpose. Then the first window is the one without control.
  await copy.getByRole('button', { name: 'Play this seat here' }).click();
  await expect(copy.getByTestId('lobby')).toHaveAttribute('data-you', '1');
  await expect(original.getByRole('heading', { name: 'This seat moved to another window' })).toBeVisible();
});

test('a duplicated tab can join as a new player instead', async ({ context, origin }) => {
  const pages = await seatFour(context, origin);
  await pages[3]!.getByRole('button', { name: 'Leave seat' }).click();
  const copy = await duplicate(pages[1]!);
  await copy.getByRole('button', { name: 'Join as a new player' }).click();
  await copy.getByLabel('Your name').fill('Newcomer');
  await sitHere(copy, 3).click();
  await expect(copy.getByTestId('lobby')).toHaveAttribute('data-you', '3');
  await expect(pages[1]!.getByTestId('lobby')).toHaveAttribute('data-you', '1');
});
