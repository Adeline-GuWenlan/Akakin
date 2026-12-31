/** Everything on a phone that is not the table: the start page, the room, the result of a hand and the final standings. */
import type { Page } from '@playwright/test';
import type { RoomView } from '../../src/shared/protocol';
import { expect, test } from './fixtures';
import { LONG, show } from './painted';
import { RESULTS, ROOMS, roomOf, standings } from './screens';
import { paymentsOn, pursesOn } from './settlement';

test.use({ viewport: { width: 844, height: 340 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

const WINDOWS = [[844, 390], [844, 340], [667, 331]] as const;
const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const NOTCH = { top: 0, right: 59, bottom: 21, left: 59 };
/** With these insets. The smallest phone has a button below its screen and no notch. */
const VIEWS = [...WINDOWS.map(([width, height]) => ({ width, height, insets: NONE })), { width: 844, height: 390, insets: NOTCH }];

const missing = (ready: boolean) => () => {
  const room = roomOf(standings());
  room.seats[1]!.ready = ready;
  room.seats[2]!.connected = false;
  return room;
};
const AFTER: Record<string, () => RoomView> = {
  ...Object.fromEntries(Object.entries(RESULTS).map(([name, state]) => [name, () => roomOf(state())])),
  'final standings': () => roomOf(standings()),
  'final standings without one player': missing(true),
};

async function setView(page: Page, { width, height, insets }: (typeof VIEWS)[number]): Promise<void> {
  await page.setViewportSize({ width, height });
  await (await page.context().newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets });
}

/** What is wrong with a screen as a finger and an eye find it. `inside` may scroll, and everything else is in sight at once. */
const faults = (page: Page, insets = NONE) =>
  page.evaluate((insets) => {
    const less = 0.6;
    const root = document.querySelector('.overlay') ?? document.querySelector('main')!;
    const seen = (element: Element) => {
      const { width, height } = element.getBoundingClientRect();
      // Words for screen readers only are one pixel large.
      return width > 1 && height > 1 && getComputedStyle(element).visibility !== 'hidden' && !element.closest('.spoken');
    };
    const scroller = (element: Element) => element.closest('.several, .wins:not(:has(.worth)), .wins:not(.several) .worth, aside, .final');
    type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;
    const cut = (box: Box, by: Box): Box => ({ left: Math.max(box.left, by.left), right: Math.min(box.right, by.right), top: Math.max(box.top, by.top), bottom: Math.min(box.bottom, by.bottom) });
    const problems: string[] = [];

    const buttons = [...root.querySelectorAll<HTMLElement>('button, a, input:not([type]), label:has([type])'), document.querySelector<HTMLElement>('.gear')!].filter(seen);
    const texts: { name: string; element: Element; box: Box }[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node.parentElement!;
      if (!node.textContent!.trim() || !seen(element)) continue;
      const size = parseFloat(getComputedStyle(element).fontSize);
      if (size < 12) problems.push(`"${node.textContent}" has ${size} px`);
      const range = document.createRange();
      range.selectNodeContents(node);
      // A name that is too long is cut short in its own box.
      texts.push({ name: node.textContent!, element, box: cut(range.getBoundingClientRect(), { ...element.getBoundingClientRect().toJSON(), top: -Infinity, bottom: Infinity }) });
    }
    for (const button of buttons) {
      const { width, height } = button.getBoundingClientRect();
      if (Math.min(width, height) < 44 - less) problems.push(`the target "${button.textContent}" is ${width}×${height}`);
      if (button instanceof HTMLInputElement && parseFloat(getComputedStyle(button).fontSize) < 16) problems.push('a field makes Safari zoom in');
    }

    const things = [
      ...texts,
      ...buttons.map((element) => ({ name: `<${element.textContent || element.tagName}>`, element: element as Element, box: element.getBoundingClientRect() as Box })),
      ...[...root.querySelectorAll('.tile')].filter(seen).map((element) => ({ name: 'a tile', element, box: element.getBoundingClientRect() as Box })),
    ].map(({ name, element, box }) => {
      const around = scroller(element);
      if (!around) {
        if (box.left < insets.left - less || box.top < insets.top - less || box.right > innerWidth - insets.right + less || box.bottom > innerHeight - insets.bottom + less) problems.push(`${name} is cut off`);
        return { name, element, box };
      }
      const edge = around.getBoundingClientRect();
      if (box.left < edge.left - less || box.right > edge.right + less) problems.push(`${name} goes beyond the side`);
      return { name, element, box: cut(box, edge) };
    }).filter(({ box }) => box.right > box.left && box.bottom > box.top);
    // The sticky line of the final standings lies on what scrolls below it.
    const lies = (element: Element) => element.closest('.rematch > .row, .rematch > p') !== null;
    things.forEach((a, i) => {
      for (const b of things.slice(i + 1)) {
        if (a.element.contains(b.element) || b.element.contains(a.element) || lies(a.element) !== lies(b.element)) continue;
        if (a.box.left < b.box.right - less && b.box.left < a.box.right - less && a.box.top < b.box.bottom - less - 1 && b.box.top < a.box.bottom - less - 1) problems.push(`${a.name} covers ${b.name}`);
      }
    });
    if (document.documentElement.scrollWidth > innerWidth) problems.push('the page scrolls sideways');
    for (const part of root.parentElement!.querySelectorAll('.wins, .worth, aside, .final')) if (part.scrollWidth > part.clientWidth) problems.push(`${part.className || part.tagName} scrolls sideways`);
    return problems;
  }, insets);

const fitsHeight = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight);

for (const view of VIEWS) {
  const size = `${view.width}×${view.height}${view.insets === NONE ? '' : ' with a notch'}`;
  test(`before the match, everything is on one screen: ${size}`, async ({ page, origin }) => {
    await setView(page, view);
    for (const [name, room] of Object.entries(ROOMS)) {
      await show(page, origin, room());
      expect(await faults(page, view.insets), name).toEqual([]);
      expect(await fitsHeight(page), `${name}: no scrolling`).toBe(true);
    }

    const { say } = await show(page, origin, ROOMS['a player gets ready']!());
    say({ v: 1, type: 'rejected', code: 'seat_in_use', message: 'Another window controls this seat.' });
    await expect(page.getByRole('heading', { name: 'Another window controls this seat' })).toBeVisible();
    expect(await faults(page, view.insets), 'elsewhere').toEqual([]);
    say({ v: 1, type: 'rejected', code: 'no_such_room', message: 'This room does not exist. Rooms end when the server stops.' });
    await expect(page.getByRole('heading', { name: 'This room does not exist' })).toBeVisible();
    expect(await faults(page, view.insets), 'no such room').toEqual([]);

    const opened = await show(page, origin, ROOMS['a visitor during a match']!());
    opened.say({ v: 1, type: 'rejected', code: 'bad_link', message: 'This link for a seat does not work any more. Ask the host for a new one.' });
    await expect(page.getByRole('alert')).toBeVisible();
    expect(await faults(page, view.insets), 'an old link for a seat').toEqual([]);

    // The panel with a new link may need the finger to scroll, but only down.
    const host = await show(page, origin, ROOMS['the host without a window']!());
    host.say({ v: 1, type: 'seat_link', seat: 1, secret: 'x'.repeat(43), local: false });
    await page.getByRole('region', { name: 'New link for a seat' }).getByRole('button', { name: 'Close' }).scrollIntoViewIfNeeded();
    expect((await faults(page)).filter((fault) => !fault.endsWith('is cut off')), 'a new link for a seat').toEqual([]);

    await page.unrouteAll();
    await page.goto(origin);
    await expect(page.getByRole('checkbox', { name: /extra round/ })).toBeChecked();
    expect(await faults(page, view.insets), 'start page').toEqual([]);
    expect(await fitsHeight(page), 'start page: no scrolling').toBe(true);
    await page.getByLabel('Seconds for each action').fill('');
    await expect(page.getByText('Whole numbers, please')).toBeVisible();
    expect(await faults(page, view.insets), 'start page with a hint').toEqual([]);
    expect(await fitsHeight(page), 'start page with a hint: no scrolling').toBe(true);
    await page.getByRole('button', { name: 'Table settings' }).tap();
    const settings = page.getByRole('region', { name: 'Table settings' });
    expect(await settings.evaluate((panel) => panel.scrollHeight <= panel.clientHeight), 'all settings are in sight').toBe(true);
    for (const name of ['Pattern', 'Centre']) {
      const tops = await settings.getByRole('group', { name }).locator('label > :not(input)').evaluateAll((all) => all.filter((one) => one.matches('img, .preview')).map((one) => one.getBoundingClientRect().top));
      expect(new Set(tops).size, `${name} is one row`).toBe(1);
    }
  });

  test(`the result and the standings fill the screen, and the button is in sight: ${size}`, async ({ page, origin }) => {
    test.setTimeout(60_000);
    await setView(page, view);
    for (const [name, room] of Object.entries(AFTER)) {
      const shown = room();
      await show(page, origin, shown);
      const button = page.locator(shown.table!.final ? '.rematch > .row button' : '.next button').first();
      await expect(page.locator('.later')).toHaveCount(0);
      expect(await faults(page, view.insets), name).toEqual([]);
      const box = (await button.boundingBox())!;
      expect(box.y + box.height, `${name}: button`).toBeLessThanOrEqual(view.height - view.insets.bottom);
      // The last line of each part can be scrolled into sight, clear of the edge.
      const hidden = await page.locator('.wins, .wins:not(.several) .worth, aside, .final').evaluateAll((parts) =>
        parts.flatMap((part) => {
          // One winning hand has a line of its own, and only the list below it scrolls.
          if (getComputedStyle(part).display === 'contents') return [];
          part.scrollTo({ top: part.scrollHeight, behavior: 'instant' });
          const lines = [...part.querySelectorAll('*')].map((line) => line.getBoundingClientRect().bottom);
          return Math.max(0, ...lines) > part.getBoundingClientRect().bottom + 0.6 ? [part.className || part.tagName] : [];
        }));
      expect(hidden, name).toEqual([]);
      expect(await faults(page, view.insets), `${name}, scrolled down`).toEqual([]);
    }
  });
}

test('the result of a hand has all numbers of the settlement on a phone too', async ({ page, origin }) => {
  await show(page, origin, AFTER['three winners']!());
  for (const seat of [1, 2, 3]) {
    const win = page.getByTestId(`win-${seat}`);
    await win.scrollIntoViewIfNeeded();
    await expect(win.getByTestId('value')).toHaveText(/\d+ han, \d+ fu$/);
    for (const list of ['yaku', 'dora', 'win-chips']) await expect(win.getByTestId(list)).toBeVisible();
  }
  await expect(page.getByRole('group', { name: 'Ura indicators' })).toBeInViewport({ ratio: 1 });
  expect(await paymentsOn(page)).toEqual(['0>1 36500 8', '0>2 16500 2', '0>3 12500 1']);
  expect(await pursesOn(page)).toEqual({ 0: '−41,500 9', 1: '64,500 28', 2: '41,500 22', 3: '37,500 21' });
  await expect(page.getByTestId('notes')).toHaveText('Includes 4,500 to each winner for 3 honba. From the table: 4,000 to 南, 1,000 to 西, 1,000 to 北 for 6 sticks.');
});

test('each of three winners comes into sight with its step, and a finger can scroll without skipping the rest', async ({ page, origin }) => {
  const room = roomOf(RESULTS['three winners']!(), { elapsed: 0 });
  await show(page, origin, room);
  const top = (seat: number) => page.getByTestId(`win-${seat}`).evaluate((win) => win.getBoundingClientRect().top - win.parentElement!.getBoundingClientRect().top);
  await expect(page.locator('.next')).toHaveClass(/unseen/);
  const browser = await page.context().newCDPSession(page);
  await browser.send('Input.synthesizeScrollGesture', { x: 200, y: 200, yDistance: -60, gestureSourceType: 'touch' });
  await expect(page.locator('.later')).not.toHaveCount(0);
  await expect(page.getByTestId('win-2')).not.toHaveClass(/later/, { timeout: 5_000 });
  await expect.poll(() => top(2)).toBeCloseTo(0, 0);
  // A tap shows everything at once, and the button with it.
  await page.getByTestId('result').getByRole('heading', { level: 2 }).tap();
  await expect(page.locator('.later')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Final standings' })).toBeInViewport({ ratio: 1 });
});

test('a single winning hand takes the width of the phone, and all payments are in sight beside its list', async ({ page, origin }) => {
  for (const view of VIEWS) {
    await setView(page, view);
    await show(page, origin, AFTER['a win with everything']!());
    const at = async (selector: string) => (await page.locator(selector).last().boundingBox())!;
    const [ura, dora] = [await at('.result .ura .indicators'), await at('.result header > .indicators')];
    expect([ura.y, ura.height]).toEqual([dora.y, dora.height]);
    expect(dora.x - ura.x - ura.width).toBeLessThan(20);
    expect((await at('.win-hand .tile')).width).toBeGreaterThanOrEqual(38);
    const [hand, list, payments, next] = [await at('.win-hand'), await at('.worth'), await at('.payments'), await at('.next button')];
    expect(payments.y).toBeGreaterThanOrEqual(hand.y + hand.height);
    expect(payments.x).toBeGreaterThanOrEqual(list.x + list.width);
    expect(payments.y + payments.height).toBeLessThanOrEqual(next.y);
    expect(await page.locator('.result aside').evaluate((aside) => aside.scrollHeight - aside.clientHeight)).toBeLessThanOrEqual(0);
  }
});

test('the panel for a new link leaves the hand, the payments and the button of the result free', async ({ page, origin }) => {
  for (const view of VIEWS) {
    await setView(page, view);
    const room = AFTER['a win with everything']!();
    room.seats[1]!.connected = false;
    const { say } = await show(page, origin, room);
    say({ v: 1, type: 'seat_link', seat: 1, secret: 'x'.repeat(43), local: false });
    const panel = page.getByRole('region', { name: 'New link for a seat' });
    const link = (await panel.boundingBox())!;
    for (const part of ['.result .indicators', '.win-hand', '.payments', '.next button']) {
      const { x, y, height } = (await page.locator(part).first().boundingBox())!;
      expect(link.y >= y + height || link.x + link.width <= x, part).toBe(true);
    }
    expect(link.y + link.height).toBeLessThanOrEqual(view.height - view.insets.bottom);
    await expect(panel.getByRole('button', { name: 'Copy link' })).toBeInViewport({ ratio: 1 });
    expect(link.x).toBeGreaterThanOrEqual(view.insets.left);
    expect(link.x + link.width).toBeLessThanOrEqual(view.width - view.insets.right);
    await panel.getByRole('button', { name: 'Close' }).tap();
    await expect(panel).toBeHidden();
  }
});

test('your own melds lie on a phone as at a table: the first one at the far right', async ({ page, origin }) => {
  const room = roomOf(RESULTS['a win with two kans']!());
  room.table!.result = null;
  await show(page, origin, room);
  const kans = await page.locator('.own-melds .meld').evaluateAll((melds) => melds.sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map((meld) => (meld as HTMLElement).dataset.meld));
  expect(kans).toEqual(['daiminkan', 'ankan']);
});

// --- The keyboard of the phone takes more than half of the height ---

for (const width of [844, 667]) {
  test(`the start page with a keyboard: the field and its button stay in sight (${width} px)`, async ({ page, origin }) => {
    await page.setViewportSize({ width, height: 340 });
    await page.goto(origin);
    const [field, button] = [page.getByLabel('Your name'), page.getByRole('button', { name: 'Create room' })];
    await field.tap();
    // Most keyboards lie over the page and leave its size alone, so both have to be in the upper part already.
    for (const part of [field, button]) expect(await part.evaluate((element) => element.getBoundingClientRect().bottom)).toBeLessThanOrEqual(160);
    await page.setViewportSize({ width, height: 160 });
    await field.pressSequentially('A friend');
    await expect(field).toBeInViewport({ ratio: 1 });
    await expect(button).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('lobby')).toBeVisible();
  });

  test(`the time with a keyboard: its fields and the button stay in sight (${width} px)`, async ({ page, origin }) => {
    await page.setViewportSize({ width, height: 340 });
    await page.goto(origin);
    await page.getByLabel('Your name').fill('A friend');
    const button = page.getByRole('button', { name: 'Create room' });
    const fields = [page.getByLabel('Seconds for each action'), page.getByLabel('Seconds in reserve for a whole hand')];
    // The keyboard with digits only
    for (const field of fields) await expect(field).toHaveAttribute('inputmode', 'numeric');
    await fields[0]!.tap();
    await page.setViewportSize({ width, height: 160 });
    for (const [i, text] of ['60', '100'].entries()) {
      // The first tap marks what is there. Another one would put the cursor into it.
      if (i > 0) await fields[i]!.tap();
      await page.keyboard.type(text);
      await expect(fields[i]!).toHaveValue(text);
      // A phone does this when its keyboard opens. What matters is that all three fit above it together.
      await fields[i]!.scrollIntoViewIfNeeded();
      for (const part of [...fields, button]) await expect(part).toBeInViewport({ ratio: 1 });
    }
    await button.tap();
    await expect(page.getByText('Time: 60 + 100 seconds')).toBeVisible();
  });

  test(`a friend's name with a keyboard: Enter leads to the free seats (${width} px)`, async ({ page, origin }) => {
    await page.setViewportSize({ width, height: 340 });
    await show(page, origin, ROOMS['a visitor chooses a seat']!());
    const field = page.getByLabel('Your name');
    await field.tap();
    expect(await field.evaluate((element) => element.getBoundingClientRect().bottom)).toBeLessThanOrEqual(160);
    await page.setViewportSize({ width, height: 160 });
    await field.pressSequentially('A friend');
    await expect(field).toBeInViewport({ ratio: 1 });
    for (const wind of ['南', '西', '北']) await expect(page.getByRole('button', { name: `Sit ${wind}` })).toBeInViewport({ ratio: 0.9 });
    // It takes no seat by itself.
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Sit 南' })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Sit 南' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('lobby')).toHaveAttribute('data-you', 'visitor');
  });
}

test('without a name, Enter only closes the keyboard', async ({ page, origin }) => {
  await show(page, origin, ROOMS['a visitor chooses a seat']!());
  const field = page.getByLabel('Your name');
  await field.tap();
  await page.keyboard.press('Enter');
  await expect(field).not.toBeFocused();
});

test('a phone held upright shows the result as in landscape, smaller', async ({ page, origin }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await show(page, origin, roomOf(RESULTS['a win with everything']!(), { names: LONG }));
  const box = (await page.getByTestId('result').boundingBox())!;
  expect(box.width).toBeCloseTo(390, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Next hand' }).tap();
});
