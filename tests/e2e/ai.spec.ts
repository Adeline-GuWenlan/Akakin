/** AI players in the room, at the table and after the match. A program of the tests plays for them (`tests/support/fake-ai.mjs`). */
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { JUNK, type Deal } from '../support/deal';
import { expect, fakeAi, joinAs, startServer, test as plain } from './fixtures';
import { showAll, test } from './rigged';

const names = (page: Page) => page.locator('.box h3');
const box = (page: Page, name: string) => page.locator('.box').filter({ has: page.getByRole('heading', { name, exact: true }) });
const add = (page: Page) => page.getByRole('button', { name: 'Add AI', exact: true });
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

async function room(page: Page, origin: string): Promise<void> {
  await page.goto(origin);
  await page.getByLabel('Your name').fill('Host');
  await press(page, 'Create room');
  await expect(box(page, 'Host')).toBeVisible();
}

/** East feeds the thirteen orphans of South, and is bust. */
const BUST: Deal = { hands: [JUNK[0], '19m19p19s1234567z', JUNK[2], '4z147m369p28s2356z'], draws: '9p' };
const program = { command: process.execPath, args: ['tests/support/fake-ai.mjs'] };

plain('the host adds AIs with the real start command, plays with them, and the program ends with the server', async ({ context }) => {
  const ai = fakeAi();
  const pids = () => readFileSync(ai.log, 'utf8').split('\n').flatMap((line) => (line.startsWith('{"pid"') ? [(JSON.parse(line) as { pid: number }).pid] : []));
  const alive = (pid: number) => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  // Once as Ctrl+C ends it, and once as a crash does.
  for (const signal of ['SIGINT', 'SIGKILL'] as const) {
    const server = await startServer([], { AKAKIN_AI: ai.folder });
    try {
      const host = await context.newPage();
      await room(host, server.origin);
      await expect(add(host)).toHaveCount(3);
      const friend = await context.newPage();
      await friend.goto(host.url());
      await expect(add(friend)).toHaveCount(0);
      await joinAs(friend, 'Mina');
      await expect(add(friend)).toHaveCount(0);

      for (const left of [1, 0]) {
        await add(host).first().click();
        await expect(add(host)).toHaveCount(left);
      }
      for (const page of [host, friend]) {
        await expect(names(page)).toHaveText(['Host', 'Mina', 'AI 1', 'AI 2']);
        await expect(box(page, 'AI 1').getByRole('listitem')).toHaveText(['Computer player']);
        await expect(box(page, 'AI 1').locator('.readiness')).toHaveText('Ready');
        await expect(box(page, 'Mina')).not.toContainText('Computer player');
      }
      await expect(friend.getByRole('button', { name: 'Remove' })).toHaveCount(0);
      // Mina makes room for a third AI, and the host changes their mind about the first one.
      await press(friend, 'Leave');
      await add(host).click();
      await box(host, 'AI 1').getByRole('button', { name: 'Remove' }).click();
      await expect(names(host)).toHaveText(['Host', 'AI 2', 'AI 3', 'Free seat']);
      await add(host).click();
      await expect(names(host)).toHaveText(['Host', 'AI 2', 'AI 3', 'AI 1']);

      await press(host, 'Ready');
      await press(host, 'Start match');
      const you = Number(await host.getByTestId('table').getAttribute('data-you'));
      for (const seat of [0, 1, 2, 3].filter((s) => s !== you)) await expect(host.getByTestId(`plate-${seat}`)).toContainText(/AI [123]/);
      // The dealer begins. After that the AIs play by themselves.
      if (you === 0) for (let i = 0; i < 2; i++) await host.getByTestId('hand').getByRole('button').last().click();
      await expect(host.getByTestId(`area-${you === 0 ? 1 : 0}`).getByRole('list').locator('[data-tile]').first()).toBeVisible({ timeout: 15_000 });
      await expect(host.getByText('The AI does not answer')).toHaveCount(0);

      const pid = pids().at(-1)!;
      expect(alive(pid)).toBe(true);
      await server.stop(signal);
      await expect.poll(() => alive(pid)).toBe(false);
      await Promise.all([host.close(), friend.close()]);
    } finally {
      await server.stop('SIGKILL');
      server.remove();
    }
  }
  expect(new Set(pids()).size).toBe(2);
  ai.remove();
});

plain('without an AI the buttons are there but do nothing, and the host reads what to do', async ({ context, origin }) => {
  const host = await context.newPage();
  await room(host, origin);
  await expect(add(host)).toHaveCount(3);
  for (const button of await add(host).all()) await expect(button).toBeDisabled();
  await expect(host.getByText('To add an AI, set it up on this computer first')).toBeVisible();
  const link = host.getByRole('link', { name: 'how to do it' });
  const heading = (await link.getAttribute('href'))!.split('#')[1]!;
  expect(readFileSync('README.md', 'utf8').split('\n').filter((line) => line.startsWith('## ')).map((line) => line.slice(3).toLowerCase().replaceAll(' ', '-'))).toContain(heading);

  const friend = await context.newPage();
  await friend.goto(host.url());
  await joinAs(friend, 'Mina');
  await expect(add(friend)).toHaveCount(0);
  await expect(friend.getByText('To add an AI')).toHaveCount(0);
});

plain('a folder without the AI is named in the terminal, and the game runs', async () => {
  const server = await startServer([], { AKAKIN_AI: '/nowhere' });
  expect(server.output()).toContain('AKAKIN_AI is not the folder of the AI');
  await server.stop();
  server.remove();
});

test('after a match a friend leaves, an AI takes the seat, and all AIs want a rematch', async ({ table }) => {
  const pages = await table.open([BUST], {
    ai: program,
    seating: async (context, port) => {
      const origin = `http://localhost:${port}`;
      const [host, friend] = [await context.newPage(), await context.newPage()];
      await room(host, origin);
      await friend.goto(host.url());
      await joinAs(friend, 'Mina');
      await add(host).first().click();
      await add(host).click();
      await press(host, 'Ready');
      await press(friend, 'Ready');
      await press(host, 'Start match');
      return [host, friend];
    },
  });
  const [host, friend] = pages as [Page, Page];
  await table.own(0, '1za').click();
  await table.own(0, '1za').click();
  await table.press(1, 'Ron');
  // Two people look at the result, and nobody waits for the AIs.
  for (const page of pages) {
    await showAll(page);
    await page.getByRole('button', { name: 'Final standings' }).click();
  }
  await expect(host.getByTestId('final')).toBeVisible();
  for (const seat of [2, 3]) await expect(host.getByTestId(`rematch-${seat}`)).toContainText('Wants a rematch');
  await expect(add(host)).toHaveCount(0);
  await press(friend, 'Leave the room');
  await expect(friend.getByTestId('over')).toBeVisible();
  await expect(add(friend)).toHaveCount(0);
  await add(host).click();
  await expect(host.getByTestId('rematch-1')).toContainText('AI 3');
  await expect(host.getByTestId('standing-1')).toContainText('Mina');
  await expect(host.getByRole('button', { name: 'Remove' })).toHaveCount(3);
  await press(host, 'Rematch');
  await press(host, 'Start rematch');
  await expect(host.getByTestId('final')).toHaveCount(0);
  await expect(host.getByTestId('remaining')).toHaveText('69');
});

test('the host is told at the table when the AI does not answer, and nobody else is', async ({ table }) => {
  const pages = await table.open([{ seed: 'stopped' }], {
    realTime: true,
    ai: { command: process.execPath, args: ['tests/support/fake-ai.mjs', '', 'exit'] },
    seating: async (context, port) => {
      const [host, friend] = [await context.newPage(), await context.newPage()];
      await room(host, `http://localhost:${port}`);
      await friend.goto(host.url());
      await joinAs(friend, 'Mina');
      await add(host).first().click();
      await add(host).click();
      await expect(host.getByText('The AI does not answer')).toBeVisible();
      await press(host, 'Ready');
      await press(friend, 'Ready');
      await press(host, 'Start match');
      return [host, friend];
    },
  });
  await expect(pages[0]!.getByTestId('table').getByText('The AI does not answer')).toBeVisible();
  await expect(pages[1]!.getByTestId('table')).toBeVisible();
  await expect(pages[1]!.getByText('The AI does not answer')).toHaveCount(0);
});
