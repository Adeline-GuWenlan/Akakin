import type { Page, WebSocketRoute } from '@playwright/test';
import { JUNK, type Deal } from '../support/deal';
import { seatFour, startMatch } from './fixtures';
import type { RoomView } from '../../src/shared/protocol';
import { LONG, POSITIONS, paintedRoom, show, type Painted } from './painted';
import { expect, test, tilesIn } from './rigged';
import { RON, watch } from './settlement';

const QUIET: Deal = { hands: [...JUNK] as Deal['hands'], draws: '9pa 9p 9s 9s' };

test('the server plays for a frozen window in the background after 1 + 5 + 20 + 2 real seconds', async ({ table, context }) => {
  test.setTimeout(60_000);
  const started = Date.now();
  const pages = await table.open([QUIET], { realTime: true });
  const before = await tilesIn(pages[0]!.getByTestId('hand'));
  await pages[1]!.bringToFront();
  // Stronger than a hidden tab: the browser runs no script in this window at all.
  const devtools = await context.newCDPSession(pages[0]!);
  await devtools.send('Page.setWebLifecycleState', { state: 'frozen' });
  await expect(table.river(1, 0).locator('[data-tile]')).toHaveCount(0);

  await expect(table.river(1, 0).locator('[data-tile]')).toHaveCount(1, { timeout: 38_000 });
  expect(Date.now() - started).toBeGreaterThan(28_000);
  expect(await tilesIn(table.river(1, 0))).toEqual(['9pa']);
  await devtools.send('Page.setWebLifecycleState', { state: 'active' });
  await expect(table.river(0, 0).locator('[data-tile]')).toHaveCount(1);
  expect(await tilesIn(pages[0]!.getByTestId('hand'))).toEqual(before.filter((tile) => tile !== '9pa'));
});

test('a refresh during a decision keeps the decision and its deadline', async ({ table }) => {
  const [page] = await table.open([QUIET]);
  const clock = page!.getByRole('timer', { name: 'Time left' });
  const deadline = await clock.getAttribute('data-deadline');
  const hand = await tilesIn(page!.getByTestId('hand'));
  table.time.advance(9_000);
  await page!.reload();
  await expect(clock).toHaveAttribute('data-deadline', deadline!);
  // 9 seconds are gone: the one before the clock starts, the free ones, and 3 of the reserve.
  await expect(clock).toHaveText(/^0 \+ 1[67]$/);
  expect(await tilesIn(page!.getByTestId('hand'))).toEqual(hand);

  table.time.advance(18_999);
  await expect(table.river(1, 0).locator('[data-tile]')).toHaveCount(0);
  table.time.advance(1);
  await expect(table.river(1, 0).locator('[data-tile]')).toHaveCount(1);
});

test('a refresh during a call decision keeps it too', async ({ table }) => {
  const pages = await table.open([
    { hands: ['5p147m369p47s1234z', JUNK[1], '5pr5pg5px19m147s11447z', JUNK[3]], draws: '9p' },
  ]);
  await table.discard(0, '5pa');
  const clock = pages[2]!.getByRole('timer', { name: 'Time left' });
  const deadline = await clock.getAttribute('data-deadline');
  table.time.advance(3_000);
  await pages[2]!.reload();
  await expect(clock).toHaveAttribute('data-deadline', deadline!);
  await expect(table.action(2, 'Pon')).toBeVisible();
  await expect(table.action(2, 'Kan')).toBeVisible();
});

test('a click that arrives after the timeout does not discard again', async ({ table, context }) => {
  let holding = false;
  const held: (() => void)[] = [];
  await context.routeWebSocket(/\/ws$/, (page: WebSocketRoute) => {
    const server = page.connectToServer();
    page.onMessage((message) => (holding ? void held.push(() => server.send(message)) : server.send(message)));
  });
  const [page] = await table.open([QUIET]);
  const before = await tilesIn(page!.getByTestId('hand'));

  // The click is on its way while the time runs out.
  holding = true;
  await table.own(0, '1ma').click();
  await table.own(0, '1ma').click();
  // The controls are locked until the server has answered, so impatient clicks send nothing.
  await expect(table.own(0, '1ma')).toBeDisabled();
  await table.own(0, '1ma').click({ force: true });
  await expect.poll(() => held.length).toBe(1);
  table.time.advance(28_000);
  await expect(table.river(0, 0).locator('[data-tile]')).toHaveCount(1);
  holding = false;
  for (const release of held) release();

  await expect(page!.getByRole('alert')).toHaveText('Too late: your time was up, so 9 pin was discarded for you.');
  for (const viewer of [0, 1, 2, 3]) expect(await tilesIn(table.river(viewer, 0))).toEqual(['9pa']);
  expect(await tilesIn(page!.getByTestId('hand'))).toEqual(before.filter((tile) => tile !== '9pa'));
  await expect(page!.getByTestId('wind-1')).toHaveAttribute('data-active', 'true');
});

const clockOf = (page: Page) => page.getByRole('timer', { name: 'Time left' });
const first = (page: Page) => page.getByLabel('Seconds for each action');
const second = (page: Page) => page.getByLabel('Seconds in reserve for a whole hand');

test('whoever creates the room types the time, and everybody sees it before they sit down', async ({ table }) => {
  const [page] = await table.open([QUIET], {
    seating: async (context, port) => {
      const pages = await seatFour(context, `http://localhost:${port}`, undefined, async (host) => {
        await expect(first(host)).toHaveValue('5');
        await expect(second(host)).toHaveValue('20');
        const create = host.getByRole('button', { name: 'Create room' });
        for (const [field, wrong] of [[first(host), ['', '0', '601', '-5', '2.5', 'ten']], [second(host), ['', '3601', '-1']]] as const) {
          for (const text of wrong) {
            await field.fill(text);
            await expect(host.getByText('Whole numbers, please: 1 to 600 for each action, 0 to 3600 in reserve')).toBeVisible();
            await expect(field).toHaveAttribute('aria-invalid', 'true');
            await expect(create).toBeDisabled();
          }
          await field.fill('20');
        }
        // A click into a field marks what is in it, so that one can type at once.
        await first(host).click();
        await host.keyboard.type('60');
        await second(host).click();
        await host.keyboard.type('100');
        await expect(host.getByText('Whole numbers, please')).toHaveCount(0);
      });
      const visitor = await context.newPage();
      await visitor.goto(pages[0]!.url());
      for (const page of [...pages, visitor]) await expect(page.getByText('Time: 60 + 100 seconds')).toBeVisible();
      await visitor.close();
      await startMatch(pages);
      return pages;
    },
  });
  await expect(clockOf(page!)).toHaveText(/^60 \+ 100$/);
});

test('a room with 60 + 100 seconds: the same buffers, and a result with the usual steps and 75 seconds', async ({ table }) => {
  const pages = await table.open([RON], {
    seating: async (context, port) => {
      const pages = await seatFour(context, `http://localhost:${port}`, undefined, async (host) => {
        await first(host).fill('60');
        await second(host).fill('100');
      });
      await startMatch(pages);
      return pages;
    },
  });
  const [east, south] = pages as [Page, Page];
  // One second before the clock starts, 60 free ones, and 10 of the reserve
  table.time.advance(71_000);
  await east.reload();
  await expect(clockOf(east)).toHaveText(/^0 \+ (90|8[89])$/);
  await table.discard(0, '4sa');
  await expect(clockOf(south)).toHaveText('60 + 100');
  table.time.advance(161_000);
  await south.reload();
  await expect(clockOf(south)).toHaveText('0 + 0');
  await expect(south.locator('.time-up')).toHaveText('Time is up: about to pass');
  table.time.advance(1_999);

  const watching = pages.map(watch);
  await table.press(1, 'Ron');
  for (const page of pages) await expect(page.getByTestId('result').getByRole('timer')).toHaveAttribute('data-deadline', `${table.time.now() + 75_000}`);
  for (const { order, at } of await Promise.all(watching)) {
    expect(order).toEqual(['hand', 'value', 'changes', 'button']);
    expect(at.value).toBeGreaterThan(1_200);
    expect(at.changes).toBeGreaterThan(3_200);
    expect(at.button).toBeLessThan(6_000);
  }
  table.time.advance(74_999);
  await south.reload();
  await expect(south.getByTestId('result')).toBeVisible();
  table.time.advance(1);
  for (const page of pages) await expect(page.getByTestId('result')).toHaveCount(0);
  // The next hand begins with all of the reserve again.
  await expect(clockOf(south)).toHaveText('60 + 100');
});

test('a room has 5 + 20 seconds if nothing is typed', async ({ page, origin }) => {
  await page.goto(origin);
  await page.getByLabel('Your name').fill('Host');
  await page.getByLabel('Your name').press('Enter');
  await expect(page.getByText('Time: 5 + 20 seconds')).toBeVisible();
});

test('the clock stands for a second and then runs', async ({ table }) => {
  const [page] = await table.open([QUIET], { realTime: true });
  // When each text of the clock was seen first, from the first one on.
  const seen = await clockOf(page!).evaluate(
    (clock) =>
      new Promise<[string, number][]>((resolve) => {
        const list: [string, number][] = [];
        const look = () => {
          const text = clock.textContent!;
          if (list.at(-1)?.[0] !== text) list.push([text, performance.now()]);
          if (list.length === 4) resolve(list);
          else requestAnimationFrame(look);
        };
        look();
      }),
  );
  const texts = seen.map(([text]) => text);
  expect(texts).toEqual(['5 + 20', '4 + 20', '3 + 20', '2 + 20']);
  const times = seen.map(([, at]) => at);
  // The window looks at the clock five times a second. The first number has the second before the start on top of its own.
  expect(times[1]! - times[0]!).toBeGreaterThan(1_200);
  expect(times[1]! - times[0]!).toBeLessThan(2_400);
  for (const i of [2, 3]) expect(Math.abs(times[i]! - times[i - 1]! - 1_000)).toBeLessThan(400);
});

test('when the time is up, the window says what is about to happen, and a click still counts', async ({ table }) => {
  const [page] = await table.open([QUIET]);
  await expect(page!.locator('.time-up')).toHaveCount(0);
  table.time.advance(26_000);
  // The time of the test stands still for the window until it hears from the server again.
  await page!.reload();
  await expect(clockOf(page!)).toHaveText('0 + 0');
  await expect(page!.locator('.time-up')).toHaveText('Time is up: about to discard 9 pin');
  table.time.advance(1_999);
  await table.discard(0, '1ma');
  for (const viewer of [0, 1, 2, 3]) expect(await tilesIn(table.river(viewer, 0))).toEqual(['1ma']);
  await expect(page!.locator('.time-up')).toHaveCount(0);
  await expect(page!.getByRole('alert')).toHaveCount(0);
});

/** South can take the 5p with a chi, and West with a pon. */
const CLAIMED: Deal = { hands: ['5p147m369p47s1234z', '46p258m369s12357z', '5pr5pg2m8ma19m147s1144z', JUNK[3]], draws: '9p' };

test('the same for a call: it is about to be passed, and a click still takes the tile', async ({ table }) => {
  const pages = await table.open([CLAIMED]);
  await table.discard(0, '5pa');
  table.time.advance(27_000);
  await pages[2]!.reload();
  await expect(pages[2]!.locator('.time-up')).toHaveText('Time is up: about to pass');
  await table.press(2, 'Pon');
  await expect(pages[0]!.getByTestId('area-2').locator('.meld')).toHaveCount(1);
});

test('a click that lost against another claim, or that came twice, gets no message', async ({ table, context }) => {
  let holding = false;
  let twice = false;
  const held: (() => void)[] = [];
  const refused: string[] = [];
  await context.routeWebSocket(/\/ws$/, (page: WebSocketRoute) => {
    const server = page.connectToServer();
    page.onMessage((message) => {
      if (holding) return void held.push(() => server.send(message));
      server.send(message);
      // As a window would that does not lock its controls after the first click.
      if (twice) server.send(JSON.stringify({ ...JSON.parse(String(message)), seq: JSON.parse(String(message)).seq + 1 }));
    });
    server.onMessage((message) => {
      const { type, code } = JSON.parse(String(message));
      if (type === 'rejected') refused.push(code);
      page.send(message);
    });
  });
  const pages = await table.open([CLAIMED]);
  await table.discard(0, '5pa');
  holding = true;
  await table.press(1, 'Chi');
  await expect.poll(() => held.length).toBe(1);
  holding = false;
  await table.press(2, 'Pon');
  await expect(pages[1]!.getByTestId('area-2').locator('.meld')).toHaveCount(1);
  for (const release of held) release();
  await expect.poll(() => refused).toEqual(['stale_decision']);

  twice = true;
  await table.discard(2, '8ma');
  await expect.poll(() => refused).toEqual(['stale_decision', 'stale_decision']);
  twice = false;
  for (const page of pages) await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the notice covers nothing that can be pressed, on a computer and on a phone', async ({ page, origin }) => {
  for (const [width, height] of [[1280, 720], [844, 340], [667, 331]] as const)
    for (const name of ['your turn', 'open hands', 'your own four kans']) {
      await page.setViewportSize({ width, height });
      const room = paintedRoom(POSITIONS[name]!);
      // The tile with the longest name
      room.table!.drawn = '5px';
      room.table!.decision!.actions = [{ type: 'discard', tile: '5px' }, ...room.table!.decision!.actions.filter(({ type }) => type !== 'discard')];
      room.table!.clock = { freeUntil: Date.now() - 1, deadline: Date.now() - 1, reserve: 0 };
      await show(page, origin, room);
      const notice = page.locator('.time-up');
      await expect(notice).toHaveText('Time is up: about to discard Prismatic 5 pin');
      await expect(page.locator('.prompt')).toBeHidden();
      const covered = await notice.evaluate((element) => {
        const at = element.getBoundingClientRect();
        if (at.left < 0 || at.right > innerWidth || at.top < 0) return ['the edge'];
        return [...document.querySelectorAll('.own-tile, .actions button, .switches button, .clock, .gear')]
          .filter((other) => {
            const box = other.getBoundingClientRect();
            return at.left < box.right && box.left < at.right && at.top < box.bottom && box.top < at.bottom;
          })
          .map((other) => other.textContent || other.className);
      });
      expect(covered, `${name}, ${width}×${height}`).toEqual([]);
    }
});

test('the notice touches neither the own name at its longest, nor the buttons, nor the choice of tiles', async ({ page, origin }) => {
  for (const [width, height] of [[1280, 720], [844, 390], [667, 331]] as const)
    for (const asked of ['a turn', 'a claim'] as const)
      for (const renewed of [[], [0]] as const) {
        const what = `${asked}, ${width}×${height}`;
        await page.setViewportSize({ width, height });
        const room = paintedRoom({ ...POSITIONS['your own long name']!, riichi: [null, 'riichi', 'riichi', 'riichi'], names: [LONG[3]!, LONG[2]!, LONG[1]!, LONG[0]!], renewed: [...renewed] });
        const { hand, decision } = room.table!;
        const three = [0, 1, 2].map((i) => hand.slice(i, i + 2));
        decision!.actions = asked === 'a turn'
          ? [...decision!.actions, ...[0, 4, 8].map((i) => ({ type: 'ankan' as const, tiles: hand.slice(i, i + 4) }))]
          : [{ type: 'ron' }, ...three.map((tiles) => ({ type: 'chi' as const, tiles })), ...three.map((tiles) => ({ type: 'pon' as const, tiles })), { type: 'kan', tiles: hand.slice(0, 3) }, { type: 'pass' }];
        if (asked === 'a claim') room.table!.drawn = null;
        room.table!.clock = { freeUntil: Date.now() - 1, deadline: Date.now() - 1, reserve: 0 };
        await show(page, origin, room);
        const touching = () =>
          page.evaluate((everything) => {
            const at = document.querySelector('.time-up')!.getBoundingClientRect();
            return [...document.querySelectorAll(`.bottom .words > *:not(.spoken), .actions button, .chooser, .switches button, .own-tile, .clock${everything ? ', .river .tile, .middle' : ''}`)]
              .filter((other) => {
                const box = other.getBoundingClientRect();
                return at.left < box.right && box.left < at.right && at.top < box.bottom && box.top < at.bottom;
              })
              .map((other) => other.className || other.textContent);
            // On a small phone the notice may lie over the tiles on the left for its two seconds.
          }, width === 1280);
        const actions = page.getByRole('group', { name: 'Actions' }).getByRole('button');
        await expect(page.locator('.time-up')).toHaveText(asked === 'a turn' ? /^Time is up: about to discard/ : 'Time is up: about to pass');
        // The most that a real hand can have
        await expect(actions).toHaveCount(asked === 'a turn' ? 4 : 5);
        expect(await touching(), what).toEqual([]);
        await actions.filter({ has: page.getByAltText(asked === 'a turn' ? 'Kan' : 'Chi', { exact: true }) }).click();
        await expect(page.locator('.chooser button')).toHaveCount(3);
        await expect(page.locator('.time-up')).toBeVisible();
        expect(await touching(), `${what}, with a choice of tiles`).toEqual([]);
      }
});

/** What is on the screen beside the clock. A lifted tile, a chooser, the notice and the sign for furiten come in some of the positions. */
const BESIDE = '.own-tile .tile, .actions button, .chooser, .switches button, .prompt, .time-up, .words > *:not(.spoken), .river .tile, .strip .tile, .furiten, .middle, .hand-info > *:not(.spoken), .gear';
const touching = (page: Page) =>
  page.evaluate(async (others) => {
    await Promise.allSettled(document.getAnimations().filter((one) => one.effect!.getComputedTiming().endTime !== Infinity).map((one) => one.finished));
    const clock = document.querySelector('.clock')!, at = clock.getBoundingClientRect();
    // The digits must not stand out of their box either.
    const out = [...clock.querySelectorAll('i')].filter((digit) => digit.getBoundingClientRect().left < at.left + 2 || digit.getBoundingClientRect().right > at.right - 2).map(() => 'a digit');
    return [...out, ...(at.left < 0 || at.top < 0 ? ['the edge'] : []), ...[...document.querySelectorAll(others)]
      .filter((other) => {
        const box = other.getBoundingClientRect();
        return box.width > 0 && at.left < box.right && box.left < at.right && at.top < box.bottom && box.top < at.bottom;
      })
      .map((other) => `${other.className} ${other.textContent}`)];
  }, BESIDE);

/** A table whose clock shows these two numbers */
const counting = (room: RoomView, free: number, reserve: number, most: [number, number] = [5, 20]): RoomView => {
  const now = Date.now();
  // Half a second more or less than a whole one, so that the numbers stand still while the test looks.
  room.timeLimit = { action: most[0], reserve: most[1] };
  room.table!.clock = { freeUntil: now + free * 1000 - (free ? 1 : 500), deadline: now + (free + reserve) * 1000 - (free + reserve ? 1 : 500), reserve: most[1] * 1000 };
  return room;
};

for (const [width, height] of [[1280, 720], [844, 390], [667, 331]] as const)
  test(`the seconds that run are large, and the longest numbers touch nothing in the fullest positions: ${width}×${height}`, async ({ page, origin }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    const full = { ...POSITIONS['your own long name']!, renewed: [0, 3], offline: [3], melds: [[], ['kakan', 'kakan'], ['ankan', 'pon'], ['chi', 'pon', 'kakan']], rivers: [18, 18, 18, 18], riichi: [null, null, null, null], furiten: true } satisfies Painted;
    const positions: [string, Painted][] = [['full', full], ...Object.entries(POSITIONS).filter(([, { asked }]) => asked).map(([name, position]): [string, Painted] => [name, { ...position, furiten: true }])];
    const { next } = await show(page, origin, paintedRoom(full));
    const clock = clockOf(page);
    let id = 1;
    for (const [name, position] of positions)
      for (const [free, reserve, most] of [[600, 3600, [600, 3600]], [0, 3600, [600, 3600]], [60, 100, [60, 100]], [5, 20, [5, 20]], [0, 20, [5, 20]], [0, 0, [5, 20]]] as const) {
        const what = `${name}, ${free} + ${reserve}`;
        const room = counting(paintedRoom({ ...position, asked: true }), free, reserve, [...most]);
        const table = room.table!;
        table.decision!.id = id += 1;
        // The widest turn that the rules allow. A riichi locks the hand.
        if (!table.players[0]!.riichi) table.decision!.actions.push({ type: 'nine-terminals' });
        next(room);
        await expect(clock, what).toHaveText(`${free} + ${reserve}`);
        await expect(page.locator('.time-up')).toHaveCount(free + reserve ? 0 : 1);
        expect(await touching(page), what).toEqual([]);
        const sizes = await clock.locator('span').evaluateAll((all) => all.map((one) => parseFloat(getComputedStyle(one).fontSize)));
        const [runs, waits] = free ? sizes : sizes.toReversed();
        expect(runs, what).toBeCloseTo(2 * waits!, 1);
        // It was 18 pixels on a computer and 15 on a phone. Only the longest numbers on a small phone are less than about twice as large.
        expect(runs, what).toBeGreaterThanOrEqual(most[1] === 3600 ? (width === 1280 ? 32 : 21) : width === 1280 ? 42 : 28);
        const free14 = page.locator('.own-tile[aria-disabled="false"]').first();
        if (!(await free14.count())) continue;
        await free14.click();
        expect(await touching(page), `${what}, with a lifted tile`).toEqual([]);
        await page.keyboard.press('Escape');
        await page.mouse.move(width / 2, 2);
      }
    // A claim with every button, and the tiles to choose from
    const room = counting(paintedRoom({ ...full, asked: true }), 600, 3600, [600, 3600]);
    const { hand, decision } = room.table!;
    decision!.id = id += 1;
    decision!.actions = [{ type: 'ron' }, ...[0, 1, 2].map((i) => ({ type: 'chi' as const, tiles: hand.slice(i, i + 2) })), { type: 'pon', tiles: hand.slice(0, 2) }, { type: 'kan', tiles: hand.slice(0, 3) }, { type: 'pass' }];
    room.table!.drawn = null;
    next(room);
    await expect(page.getByRole('group', { name: 'Actions' }).getByRole('button')).toHaveCount(5);
    expect(await touching(page)).toEqual([]);
    await page.getByRole('button', { name: 'Chi', exact: true }).click();
    await expect(page.locator('.chooser button')).toHaveCount(3);
    expect(await touching(page)).toEqual([]);
  });

test('the free seconds, the reserve and the last five seconds look different, and nothing flashes', async ({ page, origin }) => {
  const { next } = await show(page, origin, counting(paintedRoom(POSITIONS['your turn']!), 5, 20));
  const clock = clockOf(page);
  const look = () =>
    clock.evaluate((element) => {
      const [free, reserve] = [...element.querySelectorAll('span')].map((one) => ({ color: getComputedStyle(one).color, size: parseFloat(getComputedStyle(one).fontSize) }));
      return { ground: getComputedStyle(element).backgroundColor, free: free!, reserve: reserve!, moving: element.getAnimations({ subtree: true }).length };
    });
  const light = (color: string) => {
    const [r, g, b] = color.match(/\d+/g)!.map((part) => (Number(part) / 255 <= 0.04045 ? Number(part) / 255 / 12.92 : ((Number(part) / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  const seen = [];
  for (const [free, reserve] of [[5, 20], [0, 17], [0, 5], [0, 6]] as const) {
    next(counting(paintedRoom(POSITIONS['your turn']!), free, reserve));
    await expect(clock).toHaveText(`${free} + ${reserve}`);
    const now = await look();
    expect(now.moving).toBe(0);
    const [runs, waits] = free ? [now.free, now.reserve] : [now.reserve, now.free];
    expect(runs.size).toBeCloseTo(2 * waits.size, 1);
    expect(contrast(runs.color, now.ground), `${free} + ${reserve}`).toBeGreaterThan(reserve === 5 ? 6 : 10);
    expect(contrast(waits.color, now.ground), `${free} + ${reserve}`).toBeGreaterThan(4.5);
    seen.push({ ground: now.ground, color: runs.color });
  }
  const [first, reserve, last, before] = seen as [typeof seen[0], typeof seen[0], typeof seen[0], typeof seen[0]];
  expect(reserve!.ground).toBe(first!.ground);
  expect(reserve!.color).not.toBe(first!.color);
  // Red from five on, and not at six
  expect(before).toEqual(reserve);
  const [red, green, blue] = last!.ground.match(/\d+/g)!.map(Number);
  expect(red!).toBeGreaterThan(4 * Math.max(green!, blue!));
});

test('all digits are equally wide, so nothing moves as they count', async ({ page, origin }) => {
  const { next } = await show(page, origin, counting(paintedRoom(POSITIONS['your turn']!), 60, 100, [60, 100]));
  const clock = clockOf(page);
  const places = new Set<string>();
  for (const [free, reserve] of [[58, 100], [41, 100], [11, 100], [10, 100]] as const) {
    next(counting(paintedRoom(POSITIONS['your turn']!), free, reserve, [60, 100]));
    await expect(clock).toHaveText(`${free} + ${reserve}`);
    places.add(await clock.evaluate((element) => JSON.stringify([element, ...element.querySelectorAll('span, i')].map((one) => { const { x, y, width, height } = one.getBoundingClientRect(); return [x, y, width, height]; }))));
  }
  expect(places.size).toBe(1);
});
