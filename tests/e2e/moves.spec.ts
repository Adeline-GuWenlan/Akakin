/** Tiles that move (T20): the right tile from the right place to the right place, in nobody's way, and with nothing left behind. */
import type { Browser, Page } from '@playwright/test';
import type { TileId } from '../../src/engine/tiles';
import { SEATS, positionOf, type Position } from '../../src/shared/seats';
import type { Game } from '../support/deal';
import { expect, seatFour, startMatch, test } from './fixtures';
import { PLAYS, Table, start } from './moving';

const WINDOWS = { computer: { width: 1280, height: 720 }, phone: { width: 844, height: 390 } };
const COPIES = '.moves > *';

interface Box { x: number; y: number; w: number; h: number }
const near = (a: Box | undefined, b: Box | undefined, what: string, within = 0.75) => {
  expect(a && b, what).toBeTruthy();
  for (const k of ['x', 'y', 'w', 'h'] as const) expect(Math.abs(a![k] - b![k]), `${what}: ${k} of ${JSON.stringify([a, b])}`).toBeLessThan(within);
};

/** The middle and the size of everything that a selector finds, as it is seen now. The shadow, the name and the picture tell what it is. */
const boxes = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((all) =>
    all.map((el) => {
      const { x, y, width: w, height: h } = el.getBoundingClientRect();
      const { opacity } = getComputedStyle(el);
      return {
        x: x + w / 2, y: y + h / 2, w, h, tile: (el as HTMLElement).dataset.tile, picture: el.querySelector('img')?.src, back: el.classList.contains('back'),
        shade: el.classList.contains('shade'), stick: el.classList.contains('stick'), opacity: Number(opacity),
      };
    }),
  );
const area = (position: Position) => `.seat-area.${position}`;
const meldsOf = (position: Position) => (position === 'bottom' ? '.own-melds' : area(position));

/** No copy, no move, no style and no transparent tile */
const left = (page: Page) =>
  page.evaluate(() => ({
    copies: document.querySelectorAll('.moves > *').length,
    moves: document.querySelector('.stage')!.getAnimations({ subtree: true }).filter((one) => !(one instanceof CSSAnimation) && !(one instanceof CSSTransition)).length,
    changed: [...document.querySelectorAll<HTMLElement>('.stage .tile, .own-tile, .stick')].filter((tile) => {
      const { opacity, transform } = getComputedStyle(tile);
      return opacity !== '1' || (transform !== 'none' && !tile.matches(':hover, .selected, .selected *')) || ['opacity', 'transform', 'z-index', 'visibility'].some((name) => tile.style.getPropertyValue(name));
    }).length,
  }));
const NOTHING = { copies: 0, moves: 0, changed: 0 };
const ended = (page: Page) => expect.poll(() => left(page), { timeout: 5_000 }).toEqual(NOTHING);

/** A second window that shows the same without any move */
async function still(browser: Browser, origin: string, viewport: { width: number; height: number }, game: Game): Promise<Table> {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  return new Table(await context.newPage(), game, 0).open(origin);
}
const picture = async (page: Page) => {
  // Without the light on the dora, which passes at another moment in each window.
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('.shine { display: none; }');
    document.adoptedStyleSheets = [sheet];
  });
  // The browser paints only what has changed. Painted from the start, a picture shows no trace of what was there before.
  await page.evaluate(async () => {
    const { style } = document.documentElement;
    for (const change of ['none', '']) {
      style.display = change;
      document.getAnimations().forEach((one) => one.finish());
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    }
    document.getAnimations().forEach((one) => one.finish());
  });
  const shot = await page.screenshot();
  await page.evaluate(() => void (document.adoptedStyleSheets = []));
  return shot;
};

for (const [size, viewport] of Object.entries(WINDOWS))
  for (const [kind, play] of Object.entries(PLAYS))
    test(`${kind}, seen from all four sides: ${size}`, async ({ page, browser, origin }) => {
      const errors: string[] = [];
      page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
      page.on('pageerror', (error) => errors.push(error.message));
      await page.setViewportSize(viewport);
      const table = await new Table(page, start(play), 0).open(origin);
      const other = await still(browser, origin, viewport, start(play));
      for (const you of SEATS) {
        const position = positionOf(you, 0), what = `${kind} ${position}`;
        const game = start(play);
        await table.hold(false);
        await table.set(game, you);
        const before = {
          own: await boxes(page, '.own-hand .tile'), rows: await boxes(page, `${area(position)} :is(.backs > .tile, .row-of-backs > .tile)`),
          rivers: await boxes(page, '.river .tile'), melds: await boxes(page, `${meldsOf(position)} .meld .tile`),
        };
        const held = game.state.seats[0]!, had = held.concealed.length;
        play.act(game);
        await table.hold();
        await table.send();

        // What moves, by the rules of the game: the discard, or the tiles that are new in a meld
        const { discards, melds, riichi } = game.state.seats[0]!;
        const event = game.state.events.list.find(({ type }) => type !== 'riichi')!.type;
        const meld = melds.at(-1);
        const moving: TileId[] = event === 'discard' ? [discards.at(-1)!.tile] : event === 'kakan' ? [meld!.tiles.at(-1)!] : meld!.tiles;
        const target = event === 'discard' ? `${area(position)} .river .tile[data-tile="${moving[0]}"]` : `${meldsOf(position)} .meld:first-child .tile`;
        const targets = (await boxes(page, target)).filter(({ tile }) => event !== 'kakan' || tile === moving[0]);
        expect(targets, what).toHaveLength(moving.length);
        for (const { opacity } of targets) expect(opacity, what).toBe(0);

        // At first: each lies where it was
        const first = (await boxes(page, COPIES)).filter(({ shade, stick, opacity }) => !shade && !stick && opacity > 0);
        expect(first, what).toHaveLength(moving.length);
        const own = position === 'bottom';
        const called = event === 'ankan' ? null : meld?.called;
        const hidden = event !== 'discard' ? moving.filter((tile) => tile !== called) : moving;
        const backs = before.rows.slice(0, had);
        const middle = Math.floor((had - hidden.length) / 2);
        const from =
          own ? moving.map((tile) => [...before.own, ...before.rivers].find((box) => box.tile === tile)!)
          : event === 'discard' && discards.at(-1)!.drawn ? [before.rows.at(-1)!]
          : [...(event !== 'discard' && event !== 'kakan' && called ? [before.rivers.find(({ tile }) => tile === called)!] : []), ...backs.slice(middle, middle + hidden.length)];
        for (const box of from) near(first.find(({ x, y }) => Math.hypot(x - box.x, y - box.y) < 1), box, `${what} leaves`, 1);
        if (own) for (const box of from) expect(first.find(({ x, y }) => Math.hypot(x - box.x, y - box.y) < 1)!.picture, what).toBe(box.picture);
        else expect(first.filter(({ back }) => back), what).toHaveLength(hidden.length);

        // The others have not moved yet, and a drawn tile is not there yet.
        const row = (await boxes(page, own ? '.own-hand .tile' : `${area(position)} :is(.backs > .tile, .row-of-backs > .tile)`)).filter(({ opacity }) => opacity === 1);
        const rest = (own ? before.own : before.rows).filter((box) => !from.includes(box));
        // On a phone, the tiles that an Open Riichi shows lie beside the row.
        if (own || !riichi?.open) expect(row, what).toHaveLength(rest.length);
        if (own) for (const box of row) near(box, rest.find(({ tile }) => tile === box.tile), `${what}: the hand`);
        else if (!riichi?.open) row.forEach((box, i) => near(box, rest[i], `${what}: the row`));

        // The stick of a riichi comes from its player.
        if (riichi && !riichi.open) {
          await table.seek(360);
          const [stick, slot] = [(await boxes(page, COPIES)).find(({ stick }) => stick)!, (await boxes(page, `.slot.${position} .stick`))[0]!];
          const [dx, dy] = { bottom: [0, 1], top: [0, -1], left: [-1, 0], right: [1, 0] }[position]!;
          expect((stick.x - slot.x) * dx! + (stick.y - slot.y) * dy!, what).toBeGreaterThan(60);
        }

        // At the end: each lies where it belongs, as large as the real one and with the same picture
        await table.last();
        const last = (await boxes(page, COPIES)).filter(({ shade, stick, opacity }) => !shade && !stick && opacity > 0);
        expect(last, what).toHaveLength(moving.length);
        for (const box of last) {
          const real = targets.find(({ x, y }) => Math.hypot(x - box.x, y - box.y) < 1);
          near(box, real, `${what} lands`);
          expect([box.picture, box.back], what).toEqual([real!.picture, real!.back]);
        }
        await table.seek(5_000);
        expect(await left(page), what).toEqual(NOTHING);
        expect(errors, what).toEqual([]);
        await other.set(game, you);
        expect((await picture(page)).equals(await picture(other.page)), `${what}: the same picture as without a move`).toBe(true);
        // The look of the middle complains when the whole page is hidden, as it was for the picture.
        errors.length = 0;
      }
      await other.page.context().close();
    });

const open = (page: Page, origin: string, kind: string, you: 0 | 1 | 2 | 3 = 0) => new Table(page, start(PLAYS[kind]!), you).open(origin);
const own = (page: Page, tile: string) => page.locator(`.own-tile:has([data-tile="${tile}"])`);
const pressed = (page: Page) => page.locator('.own-tile[aria-pressed="true"] .tile').evaluateAll((all) => all.map((tile) => (tile as HTMLElement).dataset.tile));

for (const press of ['mouse', 'touch'] as const)
  test(`a tile can be chosen and discarded in the first frame of a move: ${press}`, async ({ browser, origin }) => {
    const context = await browser.newContext(press === 'touch' ? { viewport: WINDOWS.phone, hasTouch: true, isMobile: true } : { viewport: WINDOWS.computer });
    const page = await context.newPage();
    // East discards, and South draws: that tile is not to be seen yet. Then East calls, and its hand closes up.
    for (const [kind, you, tiles] of [['a tile of the hand', 1, ['9s', '2m', '5z']], ['a closed kan', 0, ['1m', '2z']], ['pon', 0, ['1m', '4z']]] as const) {
      for (const name of tiles) {
        const table = await open(page, origin, kind, you);
        await table.hold();
        PLAYS[kind]!.act(table.game);
        await table.send();
        expect((await left(page)).copies, kind).toBeGreaterThan(0);
        const tile = table.game.held(you).find((tile) => tile.startsWith(name))!;
        for (let i = 0; i < 2; i++) {
          // The second of two quick taps would do nothing. The moves stand still in the meantime.
          if (press === 'touch' && i === 1) await page.waitForTimeout(300);
          // Where the tile is seen. The one that comes is touched where it will lie.
          const { x, y, width, height } = (await own(page, tile).boundingBox())!;
          if (press === 'mouse') await page.mouse.click(x + width / 2, y + height * 0.6);
          else await page.touchscreen.tap(x + width / 2, y + height * 0.6);
          if (i === 0) await expect.poll(() => pressed(page), { message: `${kind}: ${tile}` }).toEqual([tile]);
        }
        await expect.poll(() => table.shown.answers, { message: `${kind}: ${tile}` }).toEqual([{ type: 'discard', tile }]);
      }
    }
    await context.close();
  });

test('a tile stays under the pointer for as long as it is pressed, and closes up after that', async ({ page, origin }) => {
  // The first two tiles leave, so that all others move.
  const chi = await open(page, origin, 'chi');
  PLAYS.chi!.act(chi.game);
  await chi.hold();
  await chi.send();
  await chi.seek(300);
  await chi.play();
  const tile = chi.game.held(0).find((tile) => tile.startsWith('6p'))!;
  const at = async () => (await own(page, tile).boundingBox())!;
  const { x, y, width, height } = await at();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  const down = (await at()).x;
  await page.waitForTimeout(150);
  expect((await at()).x).toBeCloseTo(down, 1);
  await page.mouse.up();
  expect(await pressed(page)).toEqual([tile]);
  await ended(page);
  expect((await at()).x).toBeLessThan(down - 1);
});

test('the drawn tile that passes below the pointer lights up nothing, until it lies there', async ({ page, origin }) => {
  const lit = () => page.locator('.tile.alike').evaluateAll((all) => [...new Set(all.map((tile) => (tile as HTMLElement).dataset.face))]);
  const face = (tile: string) => page.locator(`.own-hand [data-tile="${tile}"]`).getAttribute('data-face');
  // It comes to the place of the 7m. In the second round the pointer lies there, and in the first one further to the right.
  for (const under of ['3p', '7m']) {
    const table = await open(page, origin, 'the drawn tile');
    const tile = table.game.held(0).find((tile) => tile.startsWith(under))!;
    const drawn = table.game.state.seats[0]!.drawn!;
    const { x, y, width, height } = (await own(page, tile).boundingBox())!;
    await page.mouse.move(x + width * 0.4, y + height / 2);
    table.game.do(0, 'discard', '4m').pass();
    await table.hold();
    await table.send();
    const lights = new Set<string | undefined>();
    for (let time = 0; time <= 580; time += 20) {
      await table.seek(time);
      for (const one of await lit()) lights.add(one);
    }
    expect([...lights], under).not.toContain(await face(drawn));
    await table.seek(5_000);
    const below = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)!.closest('.own-tile')!.querySelector<HTMLElement>('.tile')!.dataset, [x + width * 0.4, y + height / 2]);
    if (under === '7m') expect(below.tile).toBe(drawn);
    await expect.poll(lit, { message: under }).toEqual([below.face]);
  }
});

test('events in quick succession overlap, never wait for each other and leave nothing behind', async ({ page, origin }) => {
  const table = await open(page, origin, 'an added kan');
  const { game } = table;
  // Seen by East: its added kan and the tile that replaces it, a discard and a draw of South, and so on, one every 90 ms
  await table.hold();
  PLAYS['an added kan']!.act(game);
  await table.send();
  await table.seek(90);
  for (let i = 0; i < 9; i++) {
    const { seat } = game.state.step as { seat: 0 };
    game.do(seat, 'discard', i % 3 === 1 ? game.held(seat)[4]! : game.state.seats[seat]!.drawn!).pass();
    await table.send();
    await table.seek(90, true);
  }
  const { copies } = await left(page);
  // Those of the last half second are in the air: for each event, a discard with two sides and its shadow, and the shadow of a drawn tile.
  expect(copies).toBeGreaterThan(8);
  expect(copies).toBeLessThanOrEqual(4 * 7);
  // Nothing begins later than half a move after its event.
  const waits = await page.evaluate(() => [...(window as unknown as { holding: { held: Set<Animation> } }).holding.held].map((one) => Number(one.effect!.getComputedTiming().endTime) - Number(one.currentTime)));
  expect(Math.max(...waits)).toBeLessThan(700);
  await table.seek(5_000);
  expect(await left(page)).toEqual(NOTHING);
});

test('a discard goes on its way when the next player draws before it has landed', async ({ page, origin }) => {
  const table = await open(page, origin, 'the drawn tile', 2);
  // South discards, and East could take the tile. After it has passed, West draws.
  await table.set(start({ deal: PLAYS.pon!.deal, before: (game) => game.discard(0, '9m'), act: () => {} }), 2);
  await table.hold();
  table.game.do(1, 'discard', '5z');
  await table.send();
  await table.seek(150);
  const flying = async () => (await boxes(page, COPIES)).filter(({ shade, opacity }) => !shade && opacity > 0);
  const [before] = await flying();
  await expect(page.locator('.moves .gold')).toHaveCount(1);
  table.game.do(0, 'pass');
  await table.send();
  const [after, ...more] = await flying();
  expect(more).toEqual([]);
  near(after, before, 'the discard', 0.01);
  // The gold line marks a tile only until the next event, as it always did.
  await expect(page.locator('.river .latest, .moves .gold')).toHaveCount(0);
  await expect(page.getByTestId('drawn').locator('.tile')).toHaveCSS('opacity', '0');
  await table.seek(5_000);
  expect(await left(page)).toEqual(NOTHING);
});

test('a kan before the drawn tile has come: the next one comes in its place, and only one is on its way', async ({ page, origin }) => {
  const table = await open(page, origin, 'a closed kan', 1);
  await table.set(start({ deal: { ...PLAYS['a closed kan']!.deal, draws: '9m9s9p1m4zg' }, before: (game) => game.discards(0, '9m9s9p'), act: () => {} }), 1);
  await table.hold();
  table.game.discard(3, '1m');
  await table.send();
  await table.seek(300);
  table.game.do(0, 'ankan').pass();
  await table.send();
  await expect(page.locator('.moves.under > *')).toHaveCount(1);
  await table.seek(5_000);
  expect(await left(page)).toEqual(NOTHING);
});

test('a tile that is taken in the air goes on from there', async ({ page, origin }) => {
  const table = await open(page, origin, 'pon');
  // Before the discard of South
  const { deal } = PLAYS.pon!;
  const game = start({ deal, before: (game) => game.discard(0, '9m'), act: () => {} });
  await table.set(game, 0);
  await table.hold();
  game.do(1, 'discard', '5z');
  await table.send();
  await table.seek(200);
  const inAir = (await boxes(page, COPIES)).find(({ shade, opacity }) => !shade && opacity > 0)!;
  const river = (await boxes(page, '.seat-area.right .river .tile'))[0]!;
  expect(Math.hypot(inAir.x - river.x, inAir.y - river.y)).toBeGreaterThan(5);
  game.do(0, 'pon');
  await table.send();
  const all = (await boxes(page, COPIES)).filter(({ shade, opacity }) => !shade && opacity > 0);
  expect(all).toHaveLength(3);
  const next = all.find(({ x, y }) => Math.hypot(x - inAir.x, y - inAir.y) < 1)!;
  // It has the size that it had, but it is on the table again for the first moment of its new way.
  expect(next.w / inAir.w).toBeGreaterThan(0.88);
  await table.seek(5_000);
  expect(await left(page)).toEqual(NOTHING);
});

test('a result, a new deal, a rematch, a missed view, another size and a hidden window end every move at once', async ({ page, origin }) => {
  const ends: Record<string, (table: Table) => Promise<unknown>> = {
    'a new deal': (table) => table.show({ ...table.room(), table: { ...table.room().table!, shuffleId: 'another' } }),
    // Its first view may have the very next number.
    'a rematch': (table) => {
      const room = table.room(), t = room.table!;
      return table.show({ ...room, epoch: 2, table: { ...t, shuffleId: 'another', events: { no: t.events.no + 1, list: [{ type: 'deal' }, { type: 'draw', seat: 0 }] } } });
    },
    'a missed view': (table) => table.show({ ...table.room(), table: { ...table.room().table!, events: { no: 99, list: [{ type: 'draw', seat: 1 }] } } }),
    'another size': async () => {
      await page.setViewportSize(WINDOWS.phone);
      await page.waitForFunction(() => document.querySelector('.stage.phone'));
    },
    'a hidden window': () =>
      page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
      }),
  };
  for (const [what, end] of Object.entries(ends)) {
    await page.setViewportSize(WINDOWS.computer);
    const table = await open(page, origin, 'riichi', 2);
    await table.hold();
    PLAYS.riichi!.act(table.game);
    await table.send();
    await table.seek(260);
    // The tile with both of its sides, the stick, the shadows of both, and that of the next drawn tile
    expect((await left(page)).copies, what).toBe(6);
    await end(table);
    expect(await left(page), what).toEqual(NOTHING);
    if (what !== 'a hidden window') continue;
    // What happens meanwhile is not played later either.
    table.game.discard(1, '9s');
    await table.send();
    expect(await left(page), what).toEqual(NOTHING);
    await page.evaluate(() => Reflect.deleteProperty(document, 'hidden'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(await left(page), what).toEqual(NOTHING);
    // And the next event moves again.
    table.game.drift(({ step }) => step.type === 'turn' && step.seat === 3);
    await table.send();
    expect((await left(page)).moves, what).toBeGreaterThan(0);
  }
  // A win in the middle of a discard
  const table = await open(page, origin, 'the drawn tile');
  await table.set(start({ deal: { hands: ['147m369p258s1234z', '23456m234678p99s', '369m28p147s12367z', '147m369p28s23677z'], draws: '1m9s' }, act: () => {} }), 0);
  await table.hold();
  table.game.do(0, 'discard', '1m');
  await table.send();
  expect((await left(page)).copies).toBe(2);
  table.game.do(1, 'ron');
  await table.send();
  await expect(page.getByTestId('result')).toBeVisible();
  expect(await left(page)).toEqual(NOTHING);
});

test('nothing moves after a load or a reconnect, even if one event was missed', async ({ page, origin }) => {
  const table = await open(page, origin, 'the drawn tile');
  expect(await left(page)).toEqual(NOTHING);
  await table.hold();
  PLAYS['the drawn tile']!.act(table.game);
  table.shown.drop(table.room());
  await expect(page.locator('.river [data-tile^="9m"]')).toBeVisible();
  expect(await left(page)).toEqual(NOTHING);
  table.game.discard(1, '9s');
  await table.send();
  expect((await left(page)).copies).toBe(4);
});

test('nothing moves for a player whose system asks for less motion, also if that begins in the middle of a move', async ({ page, origin }) => {
  const table = await open(page, origin, 'riichi');
  await table.hold();
  PLAYS.riichi!.act(table.game);
  await table.send();
  expect((await left(page)).copies).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => left(page)).toEqual(NOTHING);
  for (const [kind, play] of Object.entries(PLAYS)) {
    await table.set(start(play), 1);
    play.act(table.game);
    await table.send();
    expect(await left(page), kind).toEqual(NOTHING);
  }
});

test('the place that a tile of another player leaves from says nothing about where it stood', async ({ page, origin }) => {
  const table = await open(page, origin, 'a tile of the hand', 1);
  const from = new Set<string>();
  const { state } = table.game;
  const hand = state.seats[0]!.concealed;
  for (const tile of [...hand, state.seats[0]!.drawn!]) {
    await table.hold(false);
    const game = start(PLAYS['a tile of the hand']!);
    await table.set(game, 1);
    const row = await boxes(page, '.seat-area.left .backs > .tile');
    game.discard(0, tile);
    await table.hold();
    await table.send();
    const [copy] = (await boxes(page, COPIES)).filter(({ shade, opacity }) => !shade && opacity > 0);
    const at = row.findIndex(({ x, y }) => Math.hypot(x - copy!.x, y - copy!.y) < 1);
    // That a tile was drawn is something that everybody can see.
    if (tile === hand.at(0)) expect(at).toBe(6);
    from.add(`${game.state.seats[0]!.discards.at(-1)!.drawn}: ${at}`);
  }
  expect([...from].sort()).toEqual(['false: 6', 'true: 13']);
});

test('in a real match the tiles move in all four windows, and not with the first deal or after a reload', async ({ context, origin }) => {
  const pages = await seatFour(context, origin);
  await startMatch(pages);
  // The first deal: nothing has moved.
  for (const page of pages) expect((await left(page)).copies).toBe(0);
  const dealer = (await Promise.all(pages.map(async (page) => ((await page.getByTestId('drawn').count()) ? page : null)))).find(Boolean)!;
  const watch = (page: Page) => page.waitForFunction(() => document.querySelectorAll('.moves > *').length > 1, undefined, { polling: 'raf' });
  const seen = pages.map(watch);
  await dealer.getByTestId('drawn').click();
  await dealer.getByTestId('drawn').click();
  await Promise.all(seen);
  for (const page of pages) await ended(page);
  await pages[1]!.reload();
  await expect(pages[1]!.getByTestId('table')).toBeVisible();
  expect(await left(pages[1]!)).toEqual(NOTHING);
});

test('a dora that moves has one light at the most, and where it lands the light goes on with that of all others', async ({ page, origin }) => {
  for (const viewport of Object.values(WINDOWS)) {
    await page.setViewportSize(viewport);
    for (const [kind, dora, face] of [['the drawn tile', '8m', 8], ['a tile of the hand', '3m', 3], ['chi', '9m', 0]] as const) {
      const play = PLAYS[kind]!;
      const table = await new Table(page, start({ ...play, deal: { ...play.deal, dora } }), 0).open(origin);
      /** The lights that can be seen on tiles of this kind, and how far each has come */
      const lights = () =>
        page.evaluate((face) => {
          const now = Number(document.timeline.currentTime) % 3700;
          const shown = (element: Element | null): boolean => !element || (getComputedStyle(element).opacity !== '0' && shown(element.parentElement));
          return [...document.querySelectorAll('.stage .shine')].filter((light) => light.closest<HTMLElement>('.tile')!.dataset.face === String(face) && shown(light)).map((light) => {
            const [animation] = light.getAnimations({ subtree: true });
            return Math.abs((Number(animation!.currentTime) % 3700) - now) < 1;
          });
        }, face);
      const copies = () => page.evaluate(() => document.querySelectorAll('.moves .shine').length);
      const before = (await lights()).length;
      play.act(table.game);
      await table.hold();
      await table.send();
      expect(await page.locator(`.river .tile[data-face="${face}"], .own-melds .tile[data-face="${face}"]`).count(), kind).toBe(1);
      // A copy on its way has no light of its own, and its place has none yet.
      for (const time of [0, 150, 300]) {
        await table.seek(time);
        expect(await copies(), kind).toBe(0);
        expect((await lights()).length, kind).toBeLessThan(Math.max(before, 1));
      }
      await table.hold(false);
      await table.last();
      await table.play();
      await ended(page);
      await expect.poll(async () => (await lights()).filter(Boolean).length, { message: kind }).toBeGreaterThanOrEqual(1);
      expect(await lights(), kind).not.toContain(false);
    }
  }
});
