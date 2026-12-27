import { spawn } from 'node:child_process';
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';

export { expect };

/** Each worker runs its own server, started with the real startup command on a free port. */
export const test = base.extend<object, { origin: string }>({
  origin: [
    async ({}, use) => {
      const child = spawn(process.execPath, ['scripts/start.mjs'], { env: { ...process.env, PORT: '0' } });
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
      await use(origin);
      child.kill();
      await exited;
    },
    { scope: 'worker' },
  ],
});

export const WINDS = ['East', 'South', 'West', 'North'] as const;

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
