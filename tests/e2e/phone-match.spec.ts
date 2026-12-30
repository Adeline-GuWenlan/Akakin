/** A friend on a phone among three windows on a desk: a whole match by touch, and a phone that was in the background. */
import type { Browser, BrowserContext, Page } from '@playwright/test';
import type { ClientMessage } from '../../src/shared/protocol';
import type { Seat } from '../../src/shared/seats';
import { caller } from '../support/players';
import { checkTraffic } from '../support/traffic';
import { startWire, type Wire } from '../support/wire';
import { seatCard } from './fixtures';
import { ClickedMatch } from './play';
import { expect, sourceOf, test, tilesIn } from './rigged';

const PHONE = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, reducedMotion: 'reduce' } as const;
const FRIEND: Seat = 1;

/** The host and two others sit at a desk. The friend opens the link on a phone, and touches everything. */
const withPhone = (phone: Page, throughWire?: (port: number) => Promise<number>) => async (context: BrowserContext, port: number) => {
  const host = await context.newPage();
  await host.goto(`http://localhost:${port}`);
  await host.getByLabel('Your name').fill('Player 0');
  await host.getByRole('button', { name: 'Create room' }).click();
  const link = new URL(await host.getByLabel('Join link').inputValue());
  if (throughWire) link.port = String(await throughWire(port));

  await phone.goto(link.href);
  await phone.getByLabel('Your name').tap();
  await phone.keyboard.type('Player 1');
  await phone.getByRole('button', { name: 'Sit 南' }).tap();
  await expect(seatCard(phone, FRIEND)).toContainText('You');
  const others = await Promise.all([2, 3].map(async (seat) => {
    const page = await context.newPage();
    await page.goto(host.url());
    await page.getByLabel('Your name').fill(`Player ${seat}`);
    await page.getByRole('button', { name: `Sit ${'东南西北'[seat]}` }).click();
    return page;
  }));
  const pages = [host, phone, ...others];
  for (const page of pages) await page.getByRole('button', { name: 'Ready', exact: true })[page === phone ? 'tap' : 'click']();
  await host.getByRole('button', { name: 'Start match' }).click();
  for (const page of pages) await expect(page.getByTestId('table')).toBeVisible();
  return pages;
};

const phoneOf = async (browser: Browser) => (await browser.newContext(PHONE)).newPage();

/** In this short match the friend calls two pon and a kan, wins by Tsumo, declares a riichi and wins by Ron. Other rules may need another number. */
const MATCH = 1077;

test('a friend plays a whole match on a phone, from the link to the rematch, and sees only what the seat may see', async ({ table, context, browser }) => {
  test.setTimeout(120_000);
  const received = new Map<Page, string[]>();
  const listen = (page: Page) => {
    const texts: string[] = [];
    received.set(page, texts);
    page.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => void texts.push(payload.toString())));
  };
  context.on('page', listen);
  const phone = await phoneOf(browser);
  listen(phone);
  // Nothing on the phone may need a mouse.
  await phone.addInitScript(() => addEventListener('pointerdown', (event) => event.pointerType === 'touch' || Object.assign(window, { mouse: true }), true));

  const seed = `phone-${MATCH}`;
  const pages = await table.open([{ seed }, { seed: 'rematch' }], { seating: withPhone(phone) });
  const match = new ClickedMatch(pages, seed, table.time, FRIEND);
  const did = new Set<string>();
  await match.play(caller, MATCH, undefined, async (_, action) => {
    if (action !== 40) return;
    // Upright and back, with a look at the table each time
    for (const size of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
      await phone.setViewportSize(size);
      await match.check();
    }
  });
  for (const [i, state] of match.states.entries()) {
    const before = match.states[i - 1];
    if (state.result && !before!.result) for (const win of state.result.wins) if (win.seat === FRIEND) did.add(win.from === null ? 'tsumo' : 'ron');
    for (const meld of state.seats[FRIEND]!.melds) did.add(meld.type);
    if (state.seats[FRIEND]!.riichi) did.add('riichi');
  }
  expect([...did]).toEqual(expect.arrayContaining(['pon', 'tsumo', 'riichi', 'ron']));

  await expect(phone.getByTestId('final')).toBeVisible();
  await phone.getByRole('button', { name: 'Rematch', exact: true }).tap();
  for (const page of pages.filter((page) => page !== phone)) await page.getByRole('button', { name: 'Rematch', exact: true }).click();
  await pages[0]!.getByRole('button', { name: 'Start rematch' }).click();
  await expect(phone.getByTestId('final')).toHaveCount(0);
  const rematch = new ClickedMatch(pages, 'rematch', table.time, FRIEND);
  await rematch.check();

  checkTraffic(pages.map((page) => received.get(page)!), [...match.states, ...rematch.states]);
  // Not in the page either: the tiles that the others hold now.
  const source = await sourceOf(phone);
  for (const seat of [0, 2, 3]) for (const tile of rematch.truth.seats[seat]!.concealed) expect(source).not.toContain(tile);
  expect(await phone.evaluate(() => 'mouse' in window)).toBe(false);
});

// --- In the background ---

const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
    Object.defineProperty(document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

for (const [name, away, comesBack] of [
  // The server first has to find out that the old connection is dead.
  ['a connection that looks open and is dead', async (wire: Wire) => wire.freeze(), 5_000],
  // So long that the page waits seconds between two attempts
  ['a connection that was cut', async (wire: Wire, phone: Page) => {
    wire.cut();
    await expect(phone.getByText('Reconnecting…')).toBeVisible();
    await phone.waitForTimeout(6_000);
    wire.mend();
  }, 1_000],
  ['a connection that still works', async () => {}, 1_000],
] as const)
  test(`a phone comes back from the background with ${name}: the same hand, and the decision can be answered`, async ({ table, browser }) => {
    test.setTimeout(60_000);
    const phone = await phoneOf(browser);
    const sent: ClientMessage[] = [];
    phone.on('websocket', (socket) => socket.on('framesent', ({ payload }) => void sent.push(JSON.parse(payload.toString()) as ClientMessage)));
    let wire!: Wire;
    const seating = withPhone(phone, async (port) => ((wire = await startWire(port)), wire.port));
    await table.open([{ hands: ['4z147m369p258s123z', '258m147p369s1za235z', '369m28p147s12367z', '147m369p28s23567z'], draws: '9ma 9pa' }], { seating });
    await table.discard(0, '9ma');
    await expect(table.own(FRIEND, '9pa')).toBeVisible();
    const hand = await tilesIn(phone.getByTestId('hand'));
    const deadline = await phone.getByRole('timer').getAttribute('data-deadline');
    // A tile was lifted already.
    await table.own(FRIEND, '1za').tap();

    await setHidden(phone, true);
    await away(wire, phone);
    const [connections, messages] = [wire.made(), sent.length];
    await setHidden(phone, false);
    if (name === 'a connection that still works') {
      // The answer to its question changes nothing.
      await expect.poll(() => sent.length).toBe(messages + 1);
      await phone.waitForTimeout(1_500);
      expect(wire.made()).toBe(connections);
      await expect(phone.getByRole('alert')).toHaveCount(0);
    } else {
      await expect.poll(() => sent.slice(messages).filter(({ type }) => type === 'resume_seat').length).toBeGreaterThan(0);
      // The seat is there again when the others see it, too.
      await expect.poll(() => wire.made(), { timeout: comesBack }).toBeGreaterThan(connections);
      await expect(phone.getByText('Reconnecting…')).toHaveCount(0, { timeout: comesBack });
      await expect(table.page(0).getByTestId(`plate-${FRIEND}`)).not.toContainText('Offline', { timeout: comesBack });
    }

    expect(await tilesIn(phone.getByTestId('hand'))).toEqual(hand);
    expect(await phone.getByRole('timer').getAttribute('data-deadline')).toBe(deadline);
    expect(sent.filter(({ type }) => type === 'play')).toEqual([]);
    // One more tap discards the lifted tile, once the seat is back.
    await expect(async () => {
      if ((await table.river(0, FRIEND).locator('[data-tile="1za"]').count()) === 0) await table.own(FRIEND, '1za').tap();
      await expect(table.river(0, FRIEND).locator('[data-tile="1za"]')).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: comesBack });
    const plays = sent.filter(({ type }) => type === 'play');
    expect(plays.filter((play) => JSON.stringify(play).includes('"1za"')).length).toBeGreaterThan(0);
    await expect(table.river(FRIEND, FRIEND).locator('[data-tile]')).toHaveCount(1);
    await wire.close();
  });
