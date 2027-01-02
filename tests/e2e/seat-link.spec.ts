import { expect, test, tilesIn } from './rigged';

test('a closed window during a match: the host makes a link, and whoever opens it first has the seat', async ({ table, browser }, info) => {
  const pages = await table.open([{ seed: 'lost' }]);
  const [host, east2] = [pages[0]!, pages[1]!];
  const hand = await tilesIn(pages[2]!.getByTestId('hand'));
  const address = pages[2]!.url();
  await expect(host.getByRole('button', { name: 'New link for this seat' })).toHaveCount(0);
  await pages[2]!.close();

  // Only the host is offered a link.
  await expect(east2.getByTestId('plate-2')).toContainText('Offline');
  await host.getByTestId('plate-2').getByRole('button', { name: 'New link for this seat' }).click();
  await expect(east2.getByRole('alert')).toContainText('The host made a new link for the seat of Player 2.');
  await expect(east2.getByTestId('plate-2')).toContainText('New link by the host');
  await expect(east2.getByRole('button', { name: 'New link for this seat' })).toHaveCount(0);
  const link = await host.getByLabel('Link for the seat of Player 2').inputValue();
  expect(link.startsWith(`${address}#seat=2.`)).toBe(true);
  await host.screenshot({ path: info.outputPath('link.png') });

  // A window that plays already keeps its own seat, and the link stays good.
  await east2.goto(link);
  await expect(east2.getByRole('alert')).toContainText('This window has another seat already.');
  await expect(east2.getByTestId('table')).toHaveAttribute('data-you', '1');
  expect(east2.url()).toBe(address);

  const friend = await (await browser.newContext()).newPage();
  await friend.goto(link);
  await expect(friend.getByTestId('table')).toHaveAttribute('data-you', '2');
  expect(await tilesIn(friend.getByTestId('hand'))).toEqual(hand);
  expect(friend.url()).toBe(address);
  await expect(host.getByRole('region', { name: 'New link for a seat' })).toBeHidden();
  await friend.reload();
  await expect(friend.getByTestId('table')).toHaveAttribute('data-you', '2');

  const late = await (await browser.newContext()).newPage();
  await late.goto(link);
  await expect(late.getByRole('alert')).toContainText('This link for a seat does not work any more.');
  await expect(late.getByText('The match is in progress.')).toBeVisible();
  expect(late.url()).toBe(address);
  expect(await tilesIn(late.locator('body'))).toEqual([]);
});

test('a host who closed their own window gets the seat back from a new window on the same computer', async ({ table, context }, info) => {
  const pages = await table.open([{ seed: 'lost' }]);
  const hand = await tilesIn(pages[0]!.getByTestId('hand'));
  const address = pages[0]!.url();
  await pages[0]!.close();
  const watching = await context.newPage();
  await watching.goto(address);
  await watching.getByTestId('seat-0').getByRole('button', { name: 'New link for this seat' }).click();
  const link = await watching.getByLabel('Link for the seat of Player 0').inputValue();
  await watching.screenshot({ path: info.outputPath('room.png') });
  await watching.goto(link);
  await expect(watching.getByTestId('table')).toHaveAttribute('data-you', '0');
  expect(await tilesIn(watching.getByTestId('hand'))).toEqual(hand);
});

test('a window that has lost its seat to one link gets it back with the next one', async ({ table, browser }) => {
  const pages = await table.open([{ seed: 'lost' }]);
  const [host, player] = [pages[0]!, pages[1]!];
  const hand = await tilesIn(player.getByTestId('hand'));
  const newLink = async () => {
    await host.getByTestId('plate-1').getByRole('button', { name: 'New link for this seat' }).click();
    return host.getByLabel('Link for the seat of Player 1').inputValue();
  };
  await player.goto('about:blank');
  const friend = await (await browser.newContext()).newPage();
  await friend.goto(await newLink());
  await expect(friend.getByTestId('table')).toHaveAttribute('data-you', '1');
  await friend.close();
  // What this window remembers of the seat is worth nothing now, and must not keep it from the link.
  await player.goto(await newLink());
  await expect(player.getByTestId('table')).toHaveAttribute('data-you', '1');
  expect(await tilesIn(player.getByTestId('hand'))).toEqual(hand);
  await expect(player.getByRole('alert')).toHaveCount(0);
});
