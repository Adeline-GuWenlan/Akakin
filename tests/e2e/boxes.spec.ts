/** The room before a match: four boxes, the host in the first. */
import type { Page } from '@playwright/test';
import { expect, joinAs, seatFour, test } from './fixtures';

const names = (page: Page) => page.locator('.box h3');
const box = (page: Page, name: string) => page.locator('.box').filter({ has: page.getByRole('heading', { name, exact: true }) });
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

async function room(context: { newPage(): Promise<Page> }, origin: string): Promise<Page> {
  const host = await context.newPage();
  await host.goto(origin);
  await host.getByLabel('Your name').fill('Host');
  await host.getByRole('button', { name: 'Create room' }).click();
  await expect(box(host, 'Host')).toBeVisible();
  return host;
}

test('the host is alone in the first box, under the link, and a friend joins with a name and one button', async ({ context, origin }) => {
  const host = await room(context, origin);
  await expect(names(host)).toHaveText(['Host', 'Free seat', 'Free seat', 'Free seat']);
  await expect(box(host, 'Host').getByRole('listitem')).toHaveText(['Host', 'You']);
  // The link is the first thing in the room, and the four boxes are equally large and in one row.
  const link = (await host.getByLabel('Join link').boundingBox())!;
  const boxes = await host.locator('.box').evaluateAll((all) => all.map((one) => one.getBoundingClientRect()).map(({ y, width, height }) => [y, width, height].map(Math.round)));
  expect(new Set(boxes.map(String)).size).toBe(1);
  expect(link.y + link.height).toBeLessThan(boxes[0]![0]!);

  const friend = await context.newPage();
  await friend.goto(await host.getByLabel('Join link').inputValue());
  await expect(names(friend)).toHaveText(['Host', 'Free seat', 'Free seat', 'Free seat']);
  // One button of the room, and no place to choose. The other one is the gear.
  const join = friend.getByRole('button', { name: 'Join', exact: true });
  await expect(friend.getByTestId('lobby').getByRole('button')).toHaveCount(1);
  await expect(join).toBeDisabled();
  await friend.getByLabel('Your name').fill('Mina');
  await friend.keyboard.press('Enter');
  for (const page of [host, friend]) {
    await expect(names(page)).toHaveText(['Host', 'Mina', 'Free seat', 'Free seat']);
    await expect(box(page, 'Mina')).toContainText('Not ready');
  }
  await expect(box(friend, 'Mina').getByRole('listitem')).toHaveText(['You']);
  await expect(box(friend, 'Host').getByRole('listitem')).toHaveText(['Host']);
  await expect(friend.getByLabel('Join link')).toBeVisible();
});

test('two who join at the same moment both get in, and a full room says so until somebody leaves', async ({ context, origin }) => {
  const host = await room(context, origin);
  const [a, b, c, d] = await Promise.all(
    ['A', 'B', 'C', 'D'].map(async (name) => {
      const page = await context.newPage();
      await page.goto(host.url());
      await page.getByLabel('Your name').fill(name);
      return page;
    }),
  ) as [Page, Page, Page, Page];
  await Promise.all([press(a, 'Join'), press(b, 'Join')]);
  for (const [page, name] of [[a, 'A'], [b, 'B']] as const) await expect(box(page, name)).toContainText('You');
  await press(c, 'Join');
  await expect(box(c, 'C')).toContainText('You');
  const order = await names(host).allTextContents();
  expect([order[0], order.slice(1, 3).sort(), order[3]]).toEqual(['Host', ['A', 'B'], 'C']);
  for (const page of [a, b, c, d]) await expect(names(page)).toHaveText(order);

  await expect(d.getByText('The room is full.')).toBeVisible();
  await expect(d.getByRole('button', { name: 'Join' })).toHaveCount(0);
  await press(a, 'Leave');
  await joinAs(d, 'D');
  // The newcomer has the last box, wherever A was.
  await expect(names(host)).toHaveText([...order.filter((name) => name !== 'A'), 'D']);
});

test('everybody sees who is ready, and the host can start only when all four are', async ({ context, origin }) => {
  const pages = await seatFour(context, origin);
  const host = pages[0]!;
  const start = host.getByRole('button', { name: 'Start match' });
  for (const [i, page] of pages.entries()) {
    await expect(start).toBeDisabled();
    await expect(host.getByText(`${i} of 4 players ready`)).toBeVisible();
    for (const viewer of pages) await expect(box(viewer, `Player ${i}`).locator('.readiness')).toHaveText('Not ready');
    await press(page, 'Ready');
    for (const viewer of pages) {
      await expect(box(viewer, `Player ${i}`).locator('.readiness')).toHaveText('Ready');
      await expect(box(viewer, `Player ${i}`)).toHaveClass(/ready/);
    }
  }
  await expect(start).toBeEnabled();
  await expect(pages[1]!.getByText('Waiting for Player 0 to start.')).toBeVisible();
  await expect(pages[1]!.getByRole('button', { name: 'Start match' })).toHaveCount(0);

  // Ready counts only while the player is there.
  await press(pages[2]!, 'Not ready');
  await expect(start).toBeDisabled();
  await press(pages[2]!, 'Ready');
  await expect(start).toBeEnabled();
  await pages[3]!.close();
  await expect(box(host, 'Player 3')).toContainText('Offline');
  await expect(box(host, 'Player 3')).not.toHaveClass(/ready/);
  await expect(start).toBeDisabled();
  await press(host, 'Free this seat');
  await expect(names(host)).toHaveText(['Player 0', 'Player 1', 'Player 2', 'Free seat']);
});

test('when the host leaves, the next one to have joined gets the first box and the button to start', async ({ context, origin }) => {
  const [host, next, third, fourth] = (await seatFour(context, origin)) as [Page, Page, Page, Page];
  await press(host, 'Leave');
  for (const page of [next, third, fourth, host]) await expect(names(page)).toHaveText(['Player 1', 'Player 2', 'Player 3', 'Free seat']);
  await expect(box(third, 'Player 1')).toContainText('Host');
  await expect(next.getByRole('button', { name: 'Start match' })).toBeVisible();
  // The old host comes back as the last one, and is a player like the others.
  await joinAs(host, 'Back again');
  await expect(names(third)).toHaveText(['Player 1', 'Player 2', 'Player 3', 'Back again']);
  await expect(host.getByRole('button', { name: 'Start match' })).toHaveCount(0);
  await expect(host.getByRole('button', { name: 'Leave' })).toBeVisible();
});
