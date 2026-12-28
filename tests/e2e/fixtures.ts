import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';

export { expect };

/** The real startup command, on a free port and with its shuffle log in a folder of its own. */
export async function startServer() {
  const folder = mkdtempSync(join(tmpdir(), 'akakin-e2e-'));
  const env = { ...process.env, PORT: '0', AKAKIN_UPDATE: 'off', SHUFFLE_LOG: join(folder, 'logs', 'shuffles.jsonl') };
  const child = spawn(process.execPath, ['scripts/start.mjs'], { env });
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  const origin = await new Promise<string>((resolve, reject) => {
    let output = '';
    const onData = (data: Buffer) => {
      output += data.toString();
      const match = /http:\/\/localhost:\d+/.exec(output);
      if (match) resolve(match[0]);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', () => reject(new Error(`The server stopped: ${output}`)));
  });
  const stop = () => (child.kill(), exited);
  return { origin, env, stop, remove: () => rmSync(folder, { recursive: true, force: true }) };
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

export const WINDS = ['东', '南', '西', '北'] as const;

export const seatCard = (page: Page, seat: number) => page.getByTestId(`seat-${seat}`);

/** Four pages of ONE browser context, so they share cookies and local storage. */
export async function seatFour(context: BrowserContext, origin: string): Promise<Page[]> {
  const host = await context.newPage();
  await host.goto(origin);
  await host.getByLabel('Your name').fill('Player 0');
  await host.getByRole('button', { name: 'Create room' }).click();
  await expect(host.getByTestId('lobby')).toBeVisible();
  const link = await host.getByLabel('Join link').inputValue();

  const guests = await Promise.all(
    [1, 2, 3].map(async (seat) => {
      const page = await context.newPage();
      await page.goto(link);
      await page.getByLabel('Your name').fill(`Player ${seat}`);
      await page.getByRole('button', { name: `Sit ${WINDS[seat]}` }).click();
      await expect(seatCard(page, seat)).toContainText('You');
      return page;
    }),
  );
  return [host, ...guests];
}

export async function startMatch(pages: Page[]): Promise<void> {
  for (const page of pages) await page.getByRole('button', { name: 'Ready', exact: true }).click();
  await pages[0]!.getByRole('button', { name: 'Start match' }).click();
  for (const page of pages) await expect(page.getByTestId('table')).toBeVisible();
}
