/** The result of a hand comes in steps. The server's time stands still here, but each window's own clock runs in real time. */
import type { Page } from '@playwright/test';
import type { HandResult } from '../../src/engine/types';
import type { RoomView, ServerMessage } from '../../src/shared/protocol';
import { JUNK, type Deal } from '../support/deal';
import { expect, showAll, test, type RiggedTable } from './rigged';
import { show } from './painted';
import { RESULTS, roomOf } from './screens';
import { FITS, RON, fits, paymentsOn, pursesOn, watch } from './settlement';

const NINE: Deal = { hands: ['19m19p19s1234z258m', JUNK[1], JUNK[2], JUNK[3]], draws: '8p' };
const THREE: Deal = {
  hands: ['1z1z1z2z2z2z3z3z3z9p9p9p1p', '3mr5mr3pr4p5pr3sr4s5sr678s88p', '56m234p567p234s22p', '23m678m678p789s22s'],
  draws: '5za 4za 7za 6za 4ma',
  dora: '7p',
  ura: '2s',
};

async function ron(table: RiggedTable): Promise<void> {
  await table.own(0, '4sa').click();
  await table.own(0, '4sa').click();
  await table.press(1, 'Ron');
}

async function threeWinners(table: RiggedTable): Promise<void> {
  for (const [seat, tile] of (['5za', '4za', '7za', '6za'] as const).entries()) {
    await table.press(seat, 'Riichi');
    await table.own(seat, tile).click();
    await table.own(seat, tile).click();
  }
  await expect(table.own(0, '4ma')).toBeVisible();
  table.time.advance(1_000);
  for (const seat of [1, 2, 3]) await table.press(seat, 'Ron');
}

const value = (page: Page) => page.getByTestId('value');
const aside = (page: Page) => page.getByTestId('result').locator('aside');
const next = (page: Page) => page.getByTestId('result').getByRole('button', { name: 'Next hand' });

/** The window goes into the background, and comes back. */
const glanceAway = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });

interface Jump {
  payer: number[];
  winner: number[];
  ms: number;
  times: number;
}

/** What the points of seats 0 and 1 show from the last step on, for two seconds. Each value counts once. */
const jump = (page: Page): Promise<Jump> =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const seen = { payer: [] as number[], winner: [] as number[], ms: 0, times: 0 };
        let start = 0, from = 0;
        const read = (seat: number, values: number[]) => {
          const value = Number(document.querySelector(`[data-testid="purse-${seat}"] .points`)!.textContent!.replace(/\D/g, ''));
          if (values.at(-1) !== value) values.push(value);
        };
        const look = (now: number) => {
          if (document.querySelector('.result aside:not(.later)')) {
            start ||= now;
            read(0, seen.payer);
            read(1, seen.winner);
            const jumping = document.querySelector('.jumping') !== null;
            if (jumping && !from) (from = now, seen.times++);
            if (!jumping && from) (seen.ms = now - from, from = 0);
            if (now - start > 2_000) return resolve(seen);
          }
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }),
  );

test('one winner: the hand, then its value, then the changes with the button, and nothing moves', async ({ table }) => {
  const pages = await table.open([RON]);
  // One window wants no motion. It has the same steps, but nothing fades.
  await pages[3]!.emulateMedia({ reducedMotion: 'reduce' });
  const watching = pages.map(watch);
  await ron(table);

  await expect(value(pages[0]!)).toHaveCSS('opacity', '0');
  await expect(aside(pages[0]!)).toHaveCSS('opacity', '0');
  await expect(next(pages[0]!)).toBeHidden();
  // Screen readers have everything from the start, in the order of the steps, and no step is announced.
  const spoken = await pages[0]!.getByTestId('result').ariaSnapshot();
  const words = ['Dora indicators', 'Ron from Player 0', 'Winning tile', '2 han, 30 fu', 'Pinfu', 'No dora', 'No chips', '23,000', 'Player 0 pays Player 1', '27,000'];
  expect(words.map((word) => spoken.indexOf(word))).toEqual(words.map((word) => spoken.indexOf(word)).toSorted((a, b) => a - b));
  expect(words.filter((word) => !spoken.includes(word))).toEqual([]);
  await expect(pages[0]!.getByTestId('result').locator('[aria-live], [role="status"], [role="alert"]')).toHaveCount(0);
  await expect(value(pages[0]!)).toHaveCSS('transition-duration', '0.35s');
  await expect(value(pages[3]!)).toHaveCSS('transition-property', 'none');
  const jumps = [pages[0]!, pages[3]!].map(jump);

  for (const { order, at, moved, timer } of await Promise.all(watching)) {
    expect(order).toEqual(['hand', 'value', 'changes', 'button']);
    expect(at.hand).toBeLessThan(300);
    expect(at.value).toBeGreaterThan(1_200);
    expect(at.changes).toBeGreaterThan(3_200);
    expect(at.button).toBeLessThan(6_000);
    expect(moved).toEqual([]);
    expect(timer).toBe(true);
  }
  await expect(aside(pages[0]!)).toHaveCSS('opacity', '1');

  // The points count from the old values to the new ones, once and in about a second.
  const [counted, still] = (await Promise.all(jumps)) as [Jump, Jump];
  expect(counted.payer[0]).toBe(25_000);
  expect(counted.payer.at(-1)).toBe(23_000);
  expect(counted.payer).toEqual(counted.payer.toSorted((a, b) => b - a));
  expect(counted.winner[0]).toBe(25_000);
  expect(counted.winner.at(-1)).toBe(27_000);
  expect(counted.winner).toEqual(counted.winner.toSorted((a, b) => a - b));
  expect(counted.payer.length).toBeGreaterThan(4);
  expect(counted.ms).toBeGreaterThan(800);
  expect(counted.ms).toBeLessThan(1_600);
  expect(counted.times).toBe(1);
  // Nothing moves for whoever wants it so.
  expect(still).toEqual({ payer: [23_000], winner: [27_000], ms: 0, times: 0 });
  expect(await pursesOn(pages[0]!)).toEqual({ 0: '23,000 20', 1: '27,000 20' });
});

test('the counting ends at the exact values at once after a click, a key, a reload or a look at something else', async ({ table }) => {
  const pages = (await table.open([RON])) as [Page, Page, Page, Page];
  await ron(table);
  await Promise.all(
    pages.map(async (page, seat) => {
      await page.waitForFunction(() => document.querySelector('.jumping') !== null, null, { polling: 'raf' });
      if (seat === 0) await page.getByTestId('result').getByRole('heading', { level: 2 }).click();
      if (seat === 1) await page.keyboard.press('Enter');
      if (seat === 2) {
        // The server's clock stands at 4 seconds: in the middle of the jump.
        table.time.advance(4_000);
        await page.reload();
      }
      if (seat === 3) await glanceAway(page);
      await expect(next(page)).toBeVisible();
      expect(await page.locator('.jumping').count()).toBe(0);
      expect(await pursesOn(page)).toEqual({ 0: '23,000 20', 1: '27,000 20' });
      expect(await page.locator('.amount').evaluate((amount) => amount.getAnimations().length)).toBe(0);
    }),
  );
  for (const page of pages) await expect(page.getByText('Waiting for the other players')).toHaveCount(0);
});

test('the button works while the points still count', async ({ table }) => {
  const pages = await table.open([RON]);
  await ron(table);
  await pages[0]!.waitForFunction(() => document.querySelector<HTMLElement>('.jumping') && (document.querySelector<HTMLElement>('.next button')!.click(), true), null, { polling: 'raf' });
  await expect(pages[0]!.getByText('Waiting for the other players')).toBeVisible();
  expect(await pursesOn(pages[0]!)).toEqual({ 0: '23,000 20', 1: '27,000 20' });
});

test('three winners: one hand after the other, and everything within ten seconds', async ({ table }) => {
  const pages = await table.open([THREE]);
  const watching = pages.map(watch);
  await threeWinners(table);
  for (const { order, at, moved } of await Promise.all(watching)) {
    expect(order).toEqual(['hand', 'value', 'hand 2', 'value 2', 'hand 3', 'value 3', 'changes', 'button']);
    expect(at['hand 2']).toBeGreaterThan(at['value']! + 1_000);
    expect(at['hand 3']).toBeGreaterThan(at['value 2']! + 1_000);
    // 9.5 seconds, and a little for a busy machine.
    expect(at.button).toBeLessThan(10_200);
    expect(moved).toEqual([]);
  }
});

test('the ura come with the first winner who had a riichi, and the dora stay where they are', async ({ page, origin }) => {
  const room = roomOf(RESULTS['three winners']!(), { elapsed: 0 });
  room.table!.result!.wins[0]!.uraIndicators = [];
  await show(page, origin, room);
  const [ura, dora] = [page.locator('.result .ura'), page.locator('.result header > .indicators')];
  await expect(value(page).first()).toHaveCSS('opacity', '1');
  await expect(ura).toHaveCSS('opacity', '0');
  const before = await dora.boundingBox();
  await expect(page.getByTestId('win-2')).not.toHaveClass(/later/);
  await expect(ura).toHaveCSS('opacity', '1');
  await expect(page.getByTestId('win-3')).toHaveClass(/later/);
  expect(await dora.boundingBox()).toEqual(before);
});

test('an aborted hand shows the hand first, and then that nothing changes', async ({ table }) => {
  const pages = await table.open([NINE]);
  const watching = watch(pages[0]!);
  await table.press(0, 'Ryuukyoku');
  await expect(pages[0]!.getByTestId('shown-0')).toBeVisible();
  await expect(pages[0]!.getByTestId('carried')).toHaveCSS('opacity', '0');
  await expect(aside(pages[0]!)).toHaveCSS('opacity', '0');
  const { at, moved } = await watching;
  expect(at.changes).toBeGreaterThan(2_200);
  expect(moved).toEqual([]);
  await expect(aside(pages[0]!)).toHaveText('No points or chips change hands.');
  await expect(aside(pages[0]!)).toHaveCSS('opacity', '1');
  await expect(pages[0]!.getByTestId('carried')).toHaveCSS('opacity', '1');
});

test('a draw without payments: nobody is tenpai', async ({ table }) => {
  test.setTimeout(60_000);
  await table.open([{ hands: [...JUNK] as Deal['hands'] }]);
  await table.runOutUntil(table.page(0).getByTestId('result'));
  for (const page of table.pages) {
    await expect(next(page)).toBeHidden();
    await showAll(page);
    await expect(page.getByText('Nobody is tenpai.')).toBeVisible();
    await expect(aside(page)).toHaveText('No points or chips change hands.');
    await expect(page.locator('[data-testid^="purse"]')).toHaveCount(0);
    expect(await fits(page)).toEqual(FITS);
  }
});

test('a click, Enter or Space shows the rest and does not continue, and the countdown stays', async ({ table }) => {
  const pages = await table.open([RON]);
  await ron(table);
  const [east, south, west, north] = pages as [Page, Page, Page, Page];
  // Where the button is going to be.
  const spot = async (page: Page) => {
    const { x, y, width, height } = (await page.locator('.next button').boundingBox())!;
    return [x + width / 2, y + height / 2] as const;
  };
  for (const page of pages) await expect(next(page)).toBeHidden();
  await east.mouse.click(...(await spot(east)));
  // The second click of a double click hits the button, which has just come.
  await south.mouse.dblclick(...(await spot(south)));
  await west.keyboard.press('Enter');
  await north.keyboard.press('Space');
  for (const page of pages) {
    await expect(next(page)).toBeVisible();
    await expect(aside(page)).toHaveCSS('opacity', '1');
    await expect(page.getByText('Waiting for the other players')).toHaveCount(0);
  }
  // Now the button works, and whoever has pressed it still sees how long the others have.
  await east.mouse.click(...(await spot(east)));
  await expect(east.getByText('Waiting for the other players')).toBeVisible();
  await expect(east.getByRole('timer', { name: 'Time left' })).toHaveText(/^Continues in \d+ s$/);
  for (const page of [south, west, north]) await expect(next(page)).toBeVisible();
});

test('a window that is loaded again goes on where the time is, and one from the background has everything', async ({ table }) => {
  const [east, south, west] = (await table.open([RON])) as [Page, Page, Page, Page];
  await ron(table);
  await expect(next(west)).toBeHidden();
  // West looks at something else for a moment.
  await glanceAway(west);
  await expect(next(west)).toBeVisible({ timeout: 1_000 });
  await expect(west.locator('.jumping')).toHaveCount(0);

  table.time.advance(1_800);
  await east.reload();
  const { at } = await watch(east);
  expect(at.value).toBeLessThan(300);
  expect(at.changes).toBeGreaterThan(1_000);
  expect(at.changes).toBeLessThan(3_000);

  table.time.advance(2_000);
  await south.reload();
  expect((await watch(south)).at.button).toBeLessThan(300);
  await expect(south.getByRole('timer', { name: 'Time left' })).toHaveText(/^Continues in 7[01] s$/);
});

/** The hardest result that the screen can get: what the server sent, with long names, large amounts and every reason. */
function harder(room: RoomView): void {
  room.players = ['Maximiliana Wolfgang', 'WWWWWWWWWWWWWWWWWWWW', 'Bartholomew Longname', 'Wilhelmina Moonwater'];
  const result = room.table!.result as HandResult;
  const yaku = ['riichi', 'double-riichi', 'ippatsu', 'pinfu', 'all-simples', 'mixed-triple-sequence', 'pure-double-sequence', 'big-all-stars'];
  for (const [i, win] of result.wins.entries()) {
    const to = (n: number) => [-n, ...[1, 2, 3].map((seat) => (seat === win.seat ? n : 0))];
    win.result.yaku = yaku.map((id) => ({ id, han: 2, yakuman: 0 }));
    win.result.dora = ['dora', 'ura-dora', 'red', 'prismatic'].map((id) => ({ id, han: 4 }));
    win.result.chips = ['red', 'prismatic', 'ippatsu', 'ura-dora'].map((id) => ({ id, deltas: to(12) }));
    win.result.pointDeltas = to(144_000);
    win.uraIndicators = ['1za', '2za', '3za', '4za', '5za'];
    result.chips = [...(i ? result.chips : []), ...win.result.chips];
  }
  room.table!.doraIndicators = ['1za', '2za', '3za', '4za', '5za'];
  result.pointLines = [
    { id: 'hand', deltas: [-432_000, 144_000, 144_000, 144_000] },
    { id: 'honba', deltas: [-63_000, 21_000, 21_000, 21_000] },
    { id: 'riichi', deltas: [0, 115_000, 1_000, 1_000] },
  ];
  // The Golden Pei was called as a pon, and became a kan.
  result.chips.push({ id: 'golden-pei', deltas: [0, 0, 1, -1] }, { id: 'golden-pei-kan', deltas: [-1, -1, 3, -1] });
  const sum = (lines: { deltas: number[] }[]) => [0, 1, 2, 3].map((seat) => lines.reduce((total, { deltas }) => total + deltas[seat]!, 0));
  Object.assign(result, { honba: 14, bets: 117, pointDeltas: sum(result.pointLines), chipDeltas: sum(result.chips), points: [-470_000, 304_000, 189_000, 190_000], chipTotals: [-125, 67, 71, 66] });
}

test('the longest names, the largest amounts and every reason fit next to three winners', async ({ table, context }) => {
  await context.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((text) => {
      const message = JSON.parse(text.toString()) as ServerMessage;
      if (message.type === 'room' && message.room.table?.result) harder(message.room);
      socket.send(JSON.stringify(message));
    });
  });
  const pages = await table.open([THREE]);
  await threeWinners(table);
  for (const page of pages) {
    await showAll(page);
    expect(await paymentsOn(page)).toEqual(['0>1 165000 48', '0>2 165000 48', '0>3 165000 48']);
    expect((await pursesOn(page))[0]).toBe('−470,000 −125');
    await expect(page.getByTestId('earlier')).toHaveCount(3);
    await expect(page.getByTestId('notes')).toContainText('Includes 21,000 to each winner for 14 honba. From the table: 115,000 to 南, 1,000 to 西, 1,000 to 北 for 117 sticks.');
    expect(await fits(page)).toEqual(FITS);
  }
});
