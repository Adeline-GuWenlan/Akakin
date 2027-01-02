/**
 * Tiles side by side: each is in full view. All tiles of a meld stand on its lower edge, the called one too, and so does a winning tile beside
 * its hand. Only the tile that makes a pon a kan lies on top of another one, the called tile, and covers nothing of it. The sideways tile of a
 * riichi has its middle on the middle line of its river.
 */
import type { Page } from '@playwright/test';
import type { MatchState } from '../../src/engine/types';
import type { RoomView } from '../../src/shared/protocol';
import { SEATS } from '../../src/shared/seats';
import { expect, test } from './fixtures';
import { LONG, POSITIONS, paint, paintedRoom, show, type Painted } from './painted';
import { RESULTS, roomOf } from './screens';

const WINDOWS = [[1280, 720], [844, 390], [667, 331]] as const;

/**
 * Each row with its side, its tiles from the player's left to right, and how far their middles and their lower edges are from a common line.
 * The lower edge is the one towards the player. The tile of an added kan that lies on top is not one of them: `onTop` says how far its ends are
 * from those of the called tile, and how much room is between the two.
 */
const rowsOf = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((rows) =>
    rows.map((row) => {
      const side = row.closest<HTMLElement>('.seat-area')?.dataset.position ?? 'bottom';
      const [x, y] = { bottom: [1, 0], left: [0, 1], top: [-1, 0], right: [0, -1] }[side]!;
      const all = [...row.querySelectorAll('.tile')].map((tile) => {
        const { left, right, top, bottom, width, height } = tile.getBoundingClientRect();
        const spots = [0.12, 0.5, 0.88].flatMap((a) => [0.12, 0.5, 0.88].map((b) => [left + a * width, top + b * height] as const));
        const ends = [x! * left + y! * top, x! * right + y! * bottom].sort((a, b) => a - b) as [number, number];
        return {
          added: tile.classList.contains('added'), sideways: tile.classList.contains('sideways'), back: tile.classList.contains('back'), ends, long: ends[1] - ends[0], across: x ? height : width,
          line: x ? (top + bottom) / 2 : (left + right) / 2, foot: { bottom, left: -left, top: -top, right }[side]!,
          hidden: spots.filter(([a, b]) => document.elementFromPoint(a, b)?.closest('.tile') !== tile).length,
        };
      }).sort((a, b) => a.ends[0] - b.ends[0]);
      const tiles = all.filter(({ added }) => !added);
      const called = tiles.find(({ sideways }) => sideways)!;
      const onTop = all.filter(({ added }) => added).map(({ sideways, ends, across, foot }) => ({
        sideways, off: Math.max(...ends.map((end, i) => Math.abs(end - called.ends[i]!)), Math.abs(across - called.across)), gap: called.foot - called.across - foot,
      }));
      return {
        side, type: row.getAttribute('data-meld'), tiles, onTop, hidden: all.reduce((sum, { hidden }) => sum + hidden, 0),
        off: Math.max(...tiles.map(({ line }) => Math.abs(line - tiles[0]!.line))),
        foot: tiles[0]!.foot, uneven: Math.max(...tiles.map(({ foot }) => Math.abs(foot - tiles[0]!.foot))),
        overlap: Math.max(0, ...tiles.slice(1).map((tile, i) => tiles[i]!.ends[1] - tile.ends[0])),
      };
    }),
  );

/** An added kan has one tile on top of the called one: as long, as high, and directly above it. No other meld has one. */
const expectOnTop = ({ type, onTop }: Awaited<ReturnType<typeof rowsOf>>[number], what: string) => {
  expect(onTop, what).toHaveLength(type === 'kakan' ? 1 : 0);
  for (const { sideways, off, gap } of onTop) {
    expect(sideways, what).toBe(true);
    expect(off, what).toBeLessThan(0.1);
    expect(gap, what).toBeGreaterThan(0);
    expect(gap, what).toBeLessThan(2);
  }
};

for (const [width, height] of WINDOWS)
  test(`every tile of every meld is in full view, and stands on one line: ${width}×${height}`, async ({ page, origin }) => {
    await page.setViewportSize({ width, height });
    const seen = new Set<string>();
    for (const [name, position] of Object.entries(POSITIONS).filter(([, { kans, melds }]) => kans || melds)) {
      await paint(page, origin, position);
      for (const row of await rowsOf(page, '.meld')) {
        const { side, type, tiles, hidden, uneven, overlap } = row;
        const what = `${name}: ${type} ${side}`;
        seen.add(`${type} ${side}`);
        expect(tiles, what).toHaveLength(type === 'ankan' || type === 'daiminkan' ? 4 : 3);
        expectOnTop(row, what);
        expect(tiles.filter(({ sideways }) => sideways), what).toHaveLength(type === 'ankan' ? 0 : 1);
        expect(tiles.map(({ back }) => back), what).toEqual(tiles.map((_, i) => type === 'ankan' && (i === 0 || i === 3)));
        for (const { sideways, long, across } of tiles) expect(long / across, what).toBeCloseTo(sideways ? 4 / 3 : 3 / 4, 1);
        expect(hidden, what).toBe(0);
        expect(uneven, what).toBeLessThan(0.1);
        expect(overlap, what).toBeLessThan(0.1);
      }
    }
    for (const type of ['chi', 'pon', 'ankan', 'daiminkan', 'kakan']) for (const side of ['bottom', 'left', 'top', 'right']) if (type !== 'daiminkan' || side !== 'bottom') expect(seen).toContain(`${type} ${side}`);
  });

for (const [width, height] of [[1920, 1080], ...WINDOWS])
  test(`the kans of a winning hand are as large as its other tiles, in full view and on one line: ${width}×${height}`, async ({ page, origin }) => {
    await page.setViewportSize({ width, height });
    const seen = new Set<string>();
    for (const name of ['a win with two kans', 'a win with four kans', 'a win with an added, an open and a closed kan']) {
      await show(page, origin, roomOf(RESULTS[name]!()));
      const [concealed] = await rowsOf(page, '.win-hand > [aria-label="Concealed tiles"]');
      const melds = await rowsOf(page, '.win-hand .meld');
      for (const row of melds) {
        const { type, tiles, hidden, foot, uneven, overlap } = row;
        const what = `${name}: ${type}`;
        seen.add(type!);
        expectOnTop(row, what);
        expect(tiles.map(({ back }) => back), what).toEqual((type === 'kakan' ? [0, 1, 2] : [0, 1, 2, 3]).map((i) => type === 'ankan' && (i === 0 || i === 3)));
        expect(tiles.filter(({ sideways }) => sideways), what).toHaveLength(type === 'ankan' ? 0 : 1);
        for (const { sideways, long, across } of tiles) expect(sideways ? across : long, what).toBeCloseTo(concealed!.tiles[0]!.long, 0);
        expect(hidden, what).toBe(0);
        expect(uneven, what).toBeLessThan(0.1);
        expect(foot, what).toBeCloseTo(concealed!.foot, 1);
        expect(overlap, what).toBeLessThan(0.1);
      }
      const { left, right } = await page.locator('.win-hand').evaluate((hand) => hand.getBoundingClientRect());
      const ends = melds.flatMap(({ tiles }) => tiles.flatMap(({ ends }) => ends));
      expect(Math.min(...ends), name).toBeGreaterThanOrEqual(left);
      expect(Math.max(...ends), name).toBeLessThanOrEqual(right);
    }
    expect([...seen].sort()).toEqual(['ankan', 'daiminkan', 'kakan']);
  });

test('your own melds stay at the same height, whichever of them was called last', async ({ page, origin }) => {
  for (const [width, height] of WINDOWS) {
    await page.setViewportSize({ width, height });
    const feet = new Set<number>();
    for (const last of ['chi', 'pon', 'ankan', 'kakan'] as const) {
      await paint(page, origin, { melds: [['pon', last]], asked: true });
      for (const { foot, uneven } of await rowsOf(page, '.own-melds .meld')) {
        expect(uneven, last).toBeLessThan(0.1);
        feet.add(Math.round(foot * 10));
      }
    }
    expect(feet.size, `${width}×${height}`).toBe(1);
  }
});

/** The same result, in which every hand has an added, an open and a closed kan. Only the picture counts, not the rules. */
const withMelds = (state: MatchState): RoomView => {
  const room = roomOf(state);
  const { melds } = roomOf(RESULTS['a win with an added, an open and a closed kan']!()).table!.result!.wins[0]!;
  const { players, result } = room.table!;
  for (const win of result!.wins) Object.assign(win, { concealed: win.concealed.slice(0, 4), melds: melds.slice(0, 3) });
  for (const hand of result!.shown) {
    hand.tiles = hand.tiles.slice(0, 4);
    Object.assign(players[hand.seat]!, { melds: melds.slice(0, 3) });
  }
  return room;
};

for (const [width, height] of WINDOWS)
  test(`the winning tile stands on one line with its hand, and so do the hands of a draw: ${width}×${height}`, async ({ page, origin }) => {
    await page.setViewportSize({ width, height });
    const cases = { 'a win with everything': 1, 'a Ron without a riichi': 1, 'a win with two kans': 1, 'a liable player shares a Ron': 1, 'two winners': 2, 'three winners': 3, 'one hand in tenpai': 1, 'four hands in tenpai': 4 };
    for (const [name, hands] of Object.entries(cases))
      for (const room of [roomOf(RESULTS[name]!()), withMelds(RESULTS[name]!())]) {
        await show(page, origin, room);
        const shown = await page.locator('.win-hand').evaluateAll((all) =>
          all.map((hand) =>
            [...hand.querySelectorAll('.tile:not(.added)')].map((tile) => {
              const { left, right, top, bottom } = tile.getBoundingClientRect();
              const { outlineStyle, outlineWidth } = getComputedStyle(tile);
              return { left, right, top, bottom, sideways: bottom - top < right - left, outline: outlineStyle === 'none' ? 0 : parseFloat(outlineWidth) };
            }),
          ),
        );
        expect(shown, name).toHaveLength(hands);
        for (const tiles of shown) {
          const [first] = tiles, last = tiles.at(-1)!;
          for (const { top, bottom, sideways } of tiles) {
            expect(bottom, name).toBeCloseTo(first!.bottom, 1);
            if (!sideways) expect(top, name).toBeCloseTo(first!.top, 1);
          }
          if (room.table!.result!.wins.length === 0) continue;
          expect(last.outline, name).toBeGreaterThan(0);
          expect(last.left - tiles.at(-2)!.right, name).toBeGreaterThanOrEqual(width < 1000 ? 7 : 13);
        }
      }
  });

test('the tile on top of an added kan covers nothing, also beside a long river and long names', async ({ page, origin }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const melds of [['kakan'], ['pon', 'kakan'], ['kakan', 'chi', 'pon']] as Painted['melds'] & {})
    for (const discards of [18, 19, 24, 25]) {
      await paint(page, origin, { melds: SEATS.map(() => melds), rivers: SEATS.map(() => discards), names: LONG, active: 0, asked: true, dora: 5, remaining: 1 });
      const covered = await page.evaluate(() => {
        const boxes = (selector: string) => [...document.querySelectorAll(selector)].map((element) => ({ name: `${selector} ${element.textContent}`, box: element.getBoundingClientRect() }));
        const others = ['.river .tile', '.words > *:not(.spoken)', '.hand-info > *', '.middle', '.prompt', '.clock', '.actions button', '.own-tile .tile', '.switches button', '.tile:not(.added)'].flatMap(boxes);
        return boxes('.tile.added').flatMap(({ box: a }) => [
          ...(a.left >= 0 && a.top >= 0 && a.right <= innerWidth && a.bottom <= innerHeight ? [] : ['cut off']),
          ...others.filter(({ box: b }) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom).map(({ name }) => name),
        ]);
      });
      expect(covered, `${melds} and ${discards} discards`).toEqual([]);
      await expect(page.locator('.tile.added')).toHaveCount(4);
    }
});

/** The riichi tile of everybody was called, so the next one that stays lies sideways. */
const called = (room: RoomView): RoomView => {
  for (const { discards } of room.table!.players) {
    const at = discards.findIndex(({ riichi }) => riichi);
    discards[at] = { ...discards[at]!, calledBy: 0 };
  }
  return room;
};

for (const [width, height] of WINDOWS)
  test(`the sideways tile of a riichi has the same middle line as its row: ${width}×${height}`, async ({ page, origin }) => {
    await page.setViewportSize({ width, height });
    for (const rivers of [[9, 10, 11, 12], [25, 25, 25, 25]])
      for (const change of [(room: RoomView) => room, called]) {
        await show(page, origin, change(paintedRoom({ rivers, riichi: ['riichi', 'riichi', 'riichi', 'riichi'], active: 1 })));
        const rows = (await rowsOf(page, '.seat-area .river-row')).filter(({ tiles }) => tiles.some(({ sideways }) => sideways));
        expect(rows.map(({ side }) => side).sort()).toEqual(['bottom', 'left', 'right', 'top']);
        for (const { side, tiles, off, overlap } of rows) {
          expect(tiles.length, side).toBeGreaterThan(1);
          expect(off, side).toBeLessThan(0.1);
          expect(overlap, side).toBeLessThan(0.1);
        }
      }
  });

test('the longest rows at the sides end above the prompt, the clock and the buttons, and a short one stays in the middle', async ({ page, origin }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const strips = () =>
    page.evaluate(() => {
      const boxes = (selector: string) => [...document.querySelectorAll(selector)].map((element) => element.getBoundingClientRect());
      const others = boxes('.prompt, .clock, .actions button, .words > *:not(.spoken), .river .tile');
      return ['left', 'right'].map((side) => {
        const tiles = boxes(`.${side} .strip .tile`);
        return {
          top: Math.min(...tiles.map((tile) => tile.top)), bottom: Math.max(...tiles.map((tile) => tile.bottom)),
          touching: tiles.filter((a) => others.some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)).length,
        };
      });
    });
  for (const type of ['kakan', 'daiminkan', 'ankan', 'pon'] as const)
    for (const count of [0, 1, 2, 3, 4]) {
      // Nobody has four kans on both sides, but each side has to have the room.
      const melds = SEATS.map((seat) => (seat % 2 === 1 && !(type !== 'pon' && count > 3 && seat === 1) ? Array<typeof type>(count).fill(type) : []));
      for (const drawn of [false, true]) {
        const room = paintedRoom({ melds, active: 0, asked: true, rivers: [12, 12, 12, 12] });
        for (const seat of [1, 3]) room.table!.players[seat]!.hasDrawn = drawn;
        await show(page, origin, room);
        for (const { top, bottom, touching } of await strips()) {
          expect(touching, `${count} ${type}`).toBe(0);
          expect(top, `${count} ${type}`).toBeGreaterThanOrEqual(0);
          if (count < 2) expect((top + bottom) / 2).toBeCloseTo(328, 0);
        }
      }
    }
});
