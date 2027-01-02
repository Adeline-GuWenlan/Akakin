/**
 * Friends on the internet. An https proxy on this computer takes the place of Cloudflare (tests/support/edge.ts), and the
 * browser finds every `*.trycloudflare.com` there. No test opens a real tunnel or asks Cloudflare for anything.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { startApp, type App } from '../../src/server/http';
import { matchLog } from '../../src/server/match-log';
import { parseMatch, replay } from '../../src/server/match-report';
import type { Seat } from '../../src/shared/seats';
import { rig } from '../support/deal';
import { inPlace } from '../support/draw';
import { fakeCloudflared, runs, startEdge, type Edge } from '../support/edge';
import { caller, sensible } from '../support/players';
import { FakeTime } from '../support/time';
import { checkTraffic } from '../support/traffic';
import { expect, seatFour, startMatch, startServer, test as base } from './fixtures';
import { ClickedMatch, settlementOf, settlementOn } from './play';
import { RON, watch } from './settlement';

const PUBLIC_HOST = 'our-table.trycloudflare.com';
const CLIENT = fileURLToPath(new URL('../../dist/client', import.meta.url));

interface Internet {
  /** A browser that finds the public address at the proxy in front of `port`. */
  browserFor(port: number): Promise<Browser>;
  /** End every connection that goes through a proxy. */
  cut(): void;
}

const test = base.extend<{ internet: Internet }>({
  internet: async ({ playwright, launchOptions }, use) => {
    const closing: (() => Promise<unknown>)[] = [];
    const edges: Edge[] = [];
    await use({
      cut: () => edges.forEach((edge) => edge.cut()),
      browserFor: async (port) => {
        const edge = await startEdge(port, { tls: true });
        edges.push(edge);
        const args = [`--host-resolver-rules=MAP *.trycloudflare.com 127.0.0.1:${edge.port}`];
        const browser = await playwright.chromium.launch({ ...launchOptions, args });
        closing.push(() => browser.close(), () => edge.close());
        return browser;
      },
    });
    for (const close of closing) await close();
  },
});

const newContext = (browser: Browser): Promise<BrowserContext> =>
  browser.newContext({ ignoreHTTPSErrors: true, reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });

interface Interruption {
  app: App;
  pages: Page[];
  /** The seat that is about to act. */
  seat: Seat;
}

/**
 * Play the first hand of a seeded match in four windows. Each seat of `reloads` refreshes once, in the middle of a decision.
 * `interrupt` runs once in the middle of the hand, and may put other windows into `pages`.
 */
async function playHand(
  { internet, seed, style, reloads, interrupt }: {
    internet: Internet;
    seed: number;
    style: typeof caller;
    reloads: Seat[];
    interrupt?: (now: Interruption) => Promise<void>;
  },
  arrange: (browser: Browser) => Promise<{ host: BrowserContext; guests: BrowserContext[] }>,
) {
  const time = new FakeTime();
  const app = await startApp({ port: 0, clientDir: CLIENT, time, newMatch: () => ({ seed: `clicked-${seed}` }), drawSeats: inPlace });
  try {
    app.setPublicHost(PUBLIC_HOST);
    const { host, guests } = await arrange(await internet.browserFor(app.port));
    const received = new Map<Page, string[]>();
    for (const context of new Set([host, ...guests])) {
      context.on('page', (page) => {
        const texts: string[] = [];
        received.set(page, texts);
        page.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => void texts.push(payload.toString())));
      });
    }
    const pages = await seatFour(host, `http://localhost:${app.port}`, guests);
    await startMatch(pages);
    const match = new ClickedMatch(pages, `clicked-${seed}`, time);
    const waiting = new Set(reloads);
    const windows = pages.map((page) => [page]);
    let interrupted = false;
    await match.play(style, seed, (state) => state.deal === 1, async (seat, action) => {
      if (action >= 12 && interrupt && !interrupted) {
        interrupted = true;
        await interrupt({ app, pages, seat });
        pages.forEach((page, i) => windows[i]!.includes(page) || windows[i]!.push(page));
        await match.check();
      }
      if (action < 6 || !waiting.delete(seat)) return;
      const page = pages[seat]!;
      const deadline = await page.getByRole('timer').first().getAttribute('data-deadline');
      await page.reload();
      await expect(page.getByTestId('table')).toHaveAttribute('data-you', String(seat));
      expect(await page.getByRole('timer').first().getAttribute('data-deadline')).toBe(deadline);
      await match.check();
    });
    expect([...waiting]).toEqual([]);
    expect(interrupted).toBe(interrupt !== undefined);
    const summary = checkTraffic(windows.map((own) => own.flatMap((page) => received.get(page)!)), match.states);
    expect(summary.refused).toEqual([]);
    expect(summary.byType.seated).toBe(windows.flat().length + reloads.length);
    return { pages, match };
  } finally {
    await app.close();
  }
}

test('the host and three friends on the internet play a hand over https, and one of them reloads', async ({ internet }) => {
  test.setTimeout(90_000);
  const { pages } = await playHand({ internet, seed: 13, style: caller, reloads: [2] }, async (browser) => ({
    host: await newContext(browser),
    guests: await Promise.all([1, 2, 3].map(() => newContext(browser))),
  }));
  expect(new URL(pages[0]!.url()).hostname).toBe('localhost');
  for (const page of pages.slice(1)) expect(page.url()).toMatch(`https://${PUBLIC_HOST}/r/`);
});

test('two people with two windows each: four seats, all of them play, and each window keeps its own after a reload', async ({ internet }) => {
  test.setTimeout(90_000);
  const { pages, match } = await playHand({ internet, seed: 14, style: sensible, reloads: [0, 1, 2, 3] }, async (browser) => {
    const [host, friend] = [await newContext(browser), await newContext(browser)];
    return { host, guests: [host, friend, friend] };
  });
  expect(pages.map((page) => new URL(page.url()).hostname)).toEqual(['localhost', 'localhost', PUBLIC_HOST, PUBLIC_HOST]);
  expect(new Set(match.states.flatMap((state) => state.seats.flatMap((seat, i) => (seat.discards.length > 0 ? [i] : [])))).size).toBe(4);
});

test('the public address changes in the middle of a hand, and each friend goes on with the same hand through a link of the host', async ({ internet }) => {
  test.setTimeout(90_000);
  const nextHost = 'the-next-one.trycloudflare.com';
  await playHand(
    {
      internet,
      seed: 13,
      style: caller,
      reloads: [2],
      interrupt: async ({ app, pages, seat }) => {
        const host = pages[0]!;
        const deadline = () => pages[seat]!.getByRole('timer').first().getAttribute('data-deadline');
        const before = await deadline();
        app.setPublicHost(null);
        internet.cut();
        for (const friend of [1, 2, 3]) await expect(host.getByTestId(`plate-${friend}`)).toContainText('Offline');
        app.setPublicHost(nextHost);
        await expect(host.getByRole('alert')).toContainText('The public address has changed');
        await host.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(host.url()).origin });

        for (const friend of [2, 1, 3]) {
          await expect(pages[friend]!.getByText('Reconnecting…')).toBeVisible();
          await host.getByTestId(`plate-${friend}`).getByRole('button', { name: 'New link for this seat' }).click();
          const panel = host.getByRole('region', { name: 'New link for a seat' });
          const link = await panel.getByLabel(`Link for the seat of Player ${friend}`).inputValue();
          expect(link).toMatch(new RegExp(`^https://${nextHost}/r/[a-z0-9]{12}#seat=${friend}\\.[\\w-]{43}$`));
          await expect(panel.getByRole('button', { name: 'Copied' })).toBeVisible();
          expect(await host.evaluate(() => navigator.clipboard.readText())).toBe(link);

          const page = await pages[friend]!.context().newPage();
          await pages[friend]!.close();
          await page.goto(link);
          await expect(page.getByTestId('table')).toHaveAttribute('data-you', String(friend));
          expect(page.url()).toBe(link.slice(0, link.indexOf('#')));
          await expect(panel).toBeHidden();
          pages[friend] = page;
        }
        expect(await deadline()).toBe(before);
        for (const page of pages) {
          for (const friend of [1, 2, 3]) {
            await expect(page.getByTestId(`plate-${friend}`)).toContainText('New link by the host');
            await expect(page.getByTestId(`plate-${friend}`)).not.toContainText('Offline');
          }
          await expect(page.getByTestId('plate-0')).not.toContainText('New link');
        }
      },
    },
    async (browser) => ({
      host: await newContext(browser),
      guests: await Promise.all([1, 2, 3].map(() => newContext(browser))),
    }),
  );
});

test('the result in steps, for friends who come through the public link, load it again or open a new link in the middle of it', async ({ internet }) => {
  const time = new FakeTime();
  const folder = mkdtempSync(join(tmpdir(), 'akakin-result-'));
  const app = await startApp({ port: 0, clientDir: CLIENT, time, newMatch: () => ({ seed: 'rigged', firstWall: rig(RON) }), drawSeats: inPlace, recordMatch: matchLog(folder) });
  try {
    app.setPublicHost(PUBLIC_HOST);
    const browser = await internet.browserFor(app.port);
    const guests = await Promise.all([1, 2, 3].map(() => newContext(browser)));
    const pages = await seatFour(await newContext(browser), `http://localhost:${app.port}`, guests);
    const [host, south, west, north] = pages as [Page, Page, Page, Page];
    await startMatch(pages);

    // West has lost their window, and the host has made a link for them before the hand ends.
    await west.close();
    await host.getByTestId('plate-2').getByRole('button', { name: 'New link for this seat' }).click();
    const link = await host.getByLabel('Link for the seat of Player 2').inputValue();
    expect(link).toContain(`https://${PUBLIC_HOST}/`);
    const watching = [host, north].map(watch);
    const tile = host.getByTestId('hand').locator('button:has([data-tile="4sa"])');
    await tile.click();
    await tile.click();
    await south.getByRole('group', { name: 'Actions' }).getByRole('button', { name: 'Ron' }).click();
    await expect(south.getByTestId('result')).toBeVisible();
    // The link stays in the host's window, and covers nothing of the result but its title.
    await expect(host.getByTestId('result')).toBeVisible();
    const covered = await host.getByRole('region', { name: 'New link for a seat' }).evaluate((panel) => {
      const box = panel.getBoundingClientRect();
      return [...document.querySelectorAll('.result .indicators, .win > *, .result aside > *, .result footer > *')]
        .filter((element) => {
          const { left, right, top, bottom } = element.getBoundingClientRect();
          return left < box.right && box.left < right && top < box.bottom && box.top < bottom;
        })
        .map((element) => element.className || element.tagName);
    });
    expect(covered).toEqual([]);

    // The server's clock stands at 1.8 seconds: after the value, before the changes.
    time.advance(1_800);
    const late = await guests[1]!.newPage();
    const again = [south.reload().then(() => watch(south)), late.goto(link).then(() => watch(late))];
    for (const { order, at, moved } of await Promise.all(again)) {
      expect(order).toEqual(['hand', 'value', 'changes', 'button']);
      expect(at.value).toBeLessThan(300);
      expect(at.changes).toBeGreaterThan(800);
      expect(at.changes).toBeLessThan(3_000);
      expect(moved).toEqual([]);
    }
    await expect(late.getByTestId('table')).toHaveAttribute('data-you', '2');
    expect(late.url()).toBe(link.slice(0, link.indexOf('#')));
    // Nobody else's steps have noticed.
    for (const { order, moved } of await Promise.all(watching)) {
      expect(order).toEqual(['hand', 'value', 'changes', 'button']);
      expect(moved).toEqual([]);
    }

    // The match log, played again, has the result that is on every screen.
    const [name] = readdirSync(folder);
    const record = parseMatch(readFileSync(join(folder, name!), 'utf8'));
    replay(record);
    const windows = [host, south, late, north];
    for (const page of windows) expect(await settlementOn(page)).toEqual(settlementOf(record.hands[0]!.result!));

    for (const page of windows) await page.getByRole('button', { name: 'Next hand' }).click();
    for (const page of windows) {
      await expect(page.getByTestId('result')).toHaveCount(0);
      for (const [seat, points] of ['23,000', '27,000', '25,000', '25,000'].entries()) await expect(page.getByTestId(`plate-${seat}`)).toContainText(points);
    }
  } finally {
    await app.close();
    rmSync(folder, { recursive: true });
  }
});

test('npm run host: one link, a new one after the tunnel broke, the match goes on, and Ctrl+C ends both programs', async ({ internet }) => {
  test.setTimeout(60_000);
  const fake = fakeCloudflared();
  const server = await startServer(['host'], fake.env);
  try {
    await expect.poll(server.output).toContain('Public link:  https://fake-tunnel-1.trycloudflare.com');
    const browser = await internet.browserFor(Number(new URL(server.origin).port));
    const [host, friend] = [await newContext(browser), await newContext(browser)];
    const visitor = await friend.newPage();
    await visitor.goto('https://fake-tunnel-1.trycloudflare.com/');
    await expect(visitor.getByText('ask the host for the link of the room')).toBeVisible();

    const pages = await seatFour(host, server.origin, [host, friend, friend]);
    const room = new URL(pages[0]!.url()).pathname;
    await expect(pages[0]!.getByLabel('Join link')).toHaveValue(`https://fake-tunnel-1.trycloudflare.com${room}`);
    await expect(pages[2]!.getByLabel('Join link')).toHaveValue(`https://fake-tunnel-1.trycloudflare.com${room}`);
    const seated = await startMatch(pages);
    const shuffle = await pages[0]!.getByTestId('shuffle-id').textContent();

    process.kill(fake.starts()[0]!.pid, 'SIGKILL');
    await expect.poll(server.output, { timeout: 15_000 }).toContain(`https://fake-tunnel-2.trycloudflare.com${room}`);
    expect((await visitor.goto(`https://fake-tunnel-1.trycloudflare.com${room}`))!.status()).toBe(403);
    await visitor.goto(`https://fake-tunnel-2.trycloudflare.com${room}`);
    await expect(visitor.getByText('The match is in progress.')).toBeVisible();
    // The players at the host's computer have not noticed anything.
    await expect(pages[0]!.getByTestId('shuffle-id')).toHaveText(shuffle!);
    for (const [seat, page] of seated.entries()) await expect(page.getByTestId('table')).toHaveAttribute('data-you', String(seat));

    const [, second] = fake.starts();
    expect(runs(second!.pid)).toBe(true);
    await server.stop('SIGINT');
    expect(runs(second!.pid)).toBe(false);
    expect(fake.starts()).toHaveLength(2);
  } finally {
    await server.stop();
    server.remove();
    fake.remove();
  }
});

test('npm run host without cloudflared says how to install it, and starts nothing', async () => {
  const node = fileURLToPath(new URL('.', `file://${process.execPath}`));
  const env = { ...process.env, PATH: `${node}:/usr/bin:/bin`, AKAKIN_UPDATE: 'off', PORT: '0' };
  const { code, text } = await new Promise<{ code: unknown; text: string }>((resolve) =>
    execFile('npm', ['run', '--silent', 'host'], { env }, (error, out, err) => resolve({ code: error?.code, text: out + err })),
  );
  expect(code).toBe(1);
  expect(text).toContain('To let friends join over the internet, install cloudflared');
  expect(text).not.toContain('Akakin is running');
});

test('npm run host with an address of Tailscale Funnel opens the game under that name, without cloudflared', async () => {
  const wrong = await new Promise<string>((resolve) =>
    execFile(process.execPath, ['scripts/start.mjs', 'host', 'https://evil.example'], { env: { ...process.env, AKAKIN_UPDATE: 'off', PORT: '0' } }, (_error, _out, err) => resolve(err)),
  );
  expect(wrong).toContain('is not an address of Tailscale Funnel');

  const fake = fakeCloudflared();
  const server = await startServer(['host', 'https://table.tail1234.ts.net/'], fake.env);
  try {
    await expect.poll(server.output).toContain('Public link:  https://table.tail1234.ts.net');
    const status = (host: string) =>
      new Promise<number>((resolve, reject) =>
        get({ host: '127.0.0.1', port: new URL(server.origin).port, path: '/r/abcdefghijkm', headers: { host, 'x-forwarded-for': '203.0.113.1' } }, (answer) =>
          resolve(answer.resume().statusCode!),
        ).on('error', reject),
      );
    expect(await status('table.tail1234.ts.net')).toBe(200);
    expect(await status('other.tail1234.ts.net')).toBe(403);
    expect(await status(new URL(server.origin).host)).toBe(403);
    expect(fake.starts()).toEqual([]);
  } finally {
    await server.stop();
    server.remove();
    fake.remove();
  }
});
