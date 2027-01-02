import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import { aiProgram } from '../support/ai-program';

export { expect };

/** The real startup command, on a free port and with its logs in a folder of its own. `words` follow the command. */
export async function startServer(words: string[] = [], more: Record<string, string> = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'akakin-e2e-'));
  const env = { ...process.env, PORT: '0', AKAKIN_UPDATE: 'off', SHUFFLE_LOG: join(folder, 'logs', 'shuffles.jsonl'), MATCH_LOG: join(folder, 'logs', 'matches'), ...more };
  const child = spawn(process.execPath, ['scripts/start.mjs', ...words], { env });
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  let output = '';
  const origin = await new Promise<string>((resolve, reject) => {
    const onData = (data: Buffer) => {
      output += data.toString();
      const match = /http:\/\/localhost:\d+/.exec(output);
      if (match) resolve(match[0]);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', () => reject(new Error(`The server stopped: ${output}`)));
  });
  const stop = (signal: NodeJS.Signals = 'SIGTERM') => (child.kill(signal), exited);
  return { origin, env, output: () => output, stop, remove: () => rmSync(folder, { recursive: true, force: true }) };
}

/** A folder like that of the AI, with the program of the tests in it. */
export async function aiFolder() {
  const { program, pids, close } = await aiProgram();
  const folder = mkdtempSync(join(tmpdir(), 'akakin-e2e-ai-'));
  const put = (path: string, text = '') => {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
    return join(folder, path);
  };
  put('scripts/serve.py');
  put('weights/model.pth');
  const python = put('tools/play/bin/python', `#!/bin/sh\nexec ${[program.command, ...program.args].map((word) => `"${word}"`).join(' ')}\n`);
  chmodSync(python, 0o755);
  return { folder, pids, remove: () => (rmSync(folder, { recursive: true, force: true }), close()) };
}

/** Each worker runs its own server. */
export const test = base.extend<object, { origin: string }>({
  origin: [
    async ({}, use) => {
      const server = await startServer();
      await use(server.origin);
      await server.stop();
      server.remove();
    },
    { scope: 'worker' },
  ],
});

export const WINDS = ['東', '南', '西', '北'] as const;

export const seatCard = (page: Page, seat: number) => page.getByTestId(`seat-${seat}`);

/** From the link of the room into it */
export async function joinAs(page: Page, name: string, press: 'click' | 'tap' = 'click'): Promise<void> {
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Join', exact: true })[press]();
  await expect(page.locator('.box.you')).toContainText(name);
}

/**
 * Four pages of ONE browser context, so they share cookies and local storage. Or the guests come from other contexts. `choose`
 * may change what the start page offers.
 */
export async function seatFour(context: BrowserContext, origin: string, guestContexts: Pick<BrowserContext, 'newPage'>[] = [context, context, context], choose = async (_host: Page) => {}): Promise<Page[]> {
  const host = await context.newPage();
  await host.goto(origin);
  await host.getByLabel('Your name').fill('Player 0');
  await choose(host);
  await host.getByRole('button', { name: 'Create room' }).click();
  await expect(host.getByTestId('lobby')).toBeVisible();
  const link = await host.getByLabel('Join link').inputValue();

  const guests = await Promise.all(
    guestContexts.map(async (guest) => {
      const page = await guest.newPage();
      // Whoever sits at the host's computer uses the address in its own browser.
      await page.goto(guest === context ? host.url() : link);
      return page;
    }),
  );
  // One after the other, so that Player 1 gets place 1.
  for (const [i, page] of guests.entries()) await joinAs(page, `Player ${i + 1}`);
  return [host, ...guests];
}

/** Gives the pages in the order of their seats. Where the seats are really drawn, that is another order than before. */
export async function startMatch(pages: Page[]): Promise<Page[]> {
  for (const page of pages) await page.getByRole('button', { name: 'Ready', exact: true }).click();
  await pages[0]!.getByRole('button', { name: 'Start match' }).click();
  const seated: Page[] = [];
  for (const page of pages) seated[Number(await page.getByTestId('table').getAttribute('data-you'))] = page;
  return seated;
}
