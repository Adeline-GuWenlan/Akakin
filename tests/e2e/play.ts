/** Plays a seeded match by clicking, next to a copy of the engine that says what every window has to show. */
import { expect, type Page } from '@playwright/test';
import { forcedDiscard, pendingSeats } from '../../src/engine/legal';
import { applyAction, claimManeman, createMatch } from '../../src/engine/match';
import { sortTiles } from '../../src/engine/tiles';
import type { Action, HandResult, MatchState } from '../../src/engine/types';
import { viewFor } from '../../src/engine/view';
import { bonusLabel, limitLabel, yakuLabel } from '../../src/client/table/labels';
import { paymentsOf } from '../../src/client/table/settlement';
import { RIICHI_DISCARD_MS } from '../../src/shared/protocol';
import { SEATS, type Seat } from '../../src/shared/seats';
import { seededRandom, type Style } from '../support/players';
import type { FakeTime } from '../support/time';
import { showAll } from './rigged';

const SIMPLE: Partial<Record<Action['type'], string>> = {
  tsumo: 'Tsumo',
  ron: 'Ron',
  'nine-terminals': 'Ryuukyoku',
  pass: 'Pass',
};
const CALLS: Partial<Record<Action['type'], string>> = { chi: 'Chi', pon: 'Pon', kan: 'Kan', ankan: 'Kan', kakan: 'Kan' };

export class ClickedMatch {
  truth: MatchState;
  /** How often each kind of action was clicked. */
  readonly clicked: Record<string, number> = {};
  /** Every state of the match so far, for checking what was sent to the windows. */
  readonly states: MatchState[];

  constructor(
    private readonly pages: Page[],
    seed: string,
    private readonly time: FakeTime,
    /** This seat plays with a finger. */
    private readonly finger: Seat | null = null,
  ) {
    this.truth = createMatch({ seed });
    this.states = [this.truth];
  }

  /** `before` runs ahead of every click, with the seat that is about to act. */
  async play(
    style: Style,
    seed: number,
    stop: (state: MatchState) => boolean = () => false,
    before: (seat: Seat, action: number) => Promise<void> = async () => {},
  ): Promise<void> {
    const random = seededRandom(seed);
    await this.check();
    while (this.truth.step.type !== 'over' && !stop(this.truth)) {
      const seats = pendingSeats(this.truth);
      const seat = seats[Math.floor(random() * seats.length)]!;
      const forced = forcedDiscard(this.truth, seat);
      const action = forced ?? style(viewFor(this.truth, seat), random);
      if (forced) {
        // Nobody clicks: the server discards what a riichi hand has drawn.
        this.clicked.automatic = (this.clicked.automatic ?? 0) + 1;
        this.time.advance(RIICHI_DISCARD_MS);
      } else {
        await before(seat, this.states.length);
        await this.click(seat, action);
      }
      const settled = this.truth.result;
      this.truth = claimManeman(applyAction(this.truth, seat, action));
      this.states.push(this.truth);
      await this.check();
      if (this.truth.result && !settled) await this.checkSettlement(this.truth.result);
    }
  }

  private async click(seat: Seat, action: Action): Promise<void> {
    const press = seat === this.finger ? 'tap' : 'click';
    const page = this.pages[seat]!;
    // The second of two quick taps does nothing. This player has looked at what the first one did.
    const look = () => (press === 'tap' ? page.waitForTimeout(310) : undefined);
    await look();
    const button = (name: string) => page.getByRole('group', { name: 'Actions' }).getByRole('button', { name, exact: true });
    const own = (tile: string) => page.getByTestId('hand').locator(`button:has([data-tile="${tile}"])`);
    const key = 'open' in action && action.open ? 'open riichi' : action.type;
    this.clicked[key] = (this.clicked[key] ?? 0) + 1;

    if (action.type === 'continue') return page.getByTestId('result').getByRole('button')[press]();
    if (SIMPLE[action.type]) return button(SIMPLE[action.type]!)[press]();
    // A riichi hand is locked. If it could win or make a kan, passing discards the drawn tile.
    if (action.type === 'discard' && this.truth.seats[seat]!.riichi) return button('Pass')[press]();
    if (action.type === 'riichi') await button(action.open ? 'Open Riichi' : 'Riichi')[press]();
    if (action.type === 'riichi' || action.type === 'discard') {
      await own(action.tile)[press]();
      await look();
      return own(action.tile)[press]();
    }
    const name = CALLS[action.type]!;
    await button(name)[press]();
    const variants = this.truth.step.options[seat]!.filter((option) => CALLS[option.type] === name);
    if (variants.length === 1) return;
    await look();
    const wanted = 'tiles' in action ? sortTiles(action.tiles) : [(action as { tile: string }).tile];
    await page
      .getByRole('group', { name: `Tiles for ${name}` })
      .locator('button' + wanted.map((tile) => `:has([data-tile="${tile}"])`).join(''))
      [press]();
  }

  /** Every window shows the whole settlement: hands, winning tiles, yaku, wild tiles, dora, values and all changes. */
  private async checkSettlement(result: HandResult): Promise<void> {
    await Promise.all(this.pages.map(async (page) => expect(await settlementOn(page)).toEqual(settlementOf(result))));
  }

  /** What the windows show is what the engine says each seat may see. */
  async check(): Promise<void> {
    // Nobody waits for the steps of a result here. A window that was loaded again starts with them once more.
    if (this.truth.result && !this.truth.final) await Promise.all(this.pages.map((page, seat) => showAll(page, seat === this.finger ? 'tap' : 'click')));
    await Promise.all(SEATS.map((seat) => expect.poll(() => shown(this.pages[seat]!), { intervals: [5, 10, 20, 50] }).toEqual(expected(this.truth, seat))));
  }
}

const sorted = (tiles: readonly string[]) => [...tiles].sort();

function expected(state: MatchState, seat: Seat) {
  const view = viewFor(state, seat);
  if (view.final) return { final: view.final.standings.map((s) => [s.points, s.chips, s.total]) };
  const own = view.drawn ? [...view.hand, view.drawn] : view.hand;
  return {
    result: view.result && { reason: view.result.reason, purses: pursesOf(view.result) },
    hand: view.result ? [] : own,
    asked: view.decision !== null,
    active: SEATS.filter((s) => s === view.active),
    remaining: view.remaining,
    honba: view.honba,
    points: view.players.map((p) => p.points),
    chips: view.players.map((p) => p.chips),
    shuffle: view.shuffleId,
    // A called tile has left the river.
    rivers: view.players.map((p) => p.discards.filter((d) => d.calledBy === null).map((d) => d.tile)),
    // Two ordinary tiles of a closed kan lie face down.
    melds: view.players.map((p) =>
      p.seat === seat && view.result
        ? []
        : sorted(p.melds.flatMap((m) => (m.type === 'ankan' ? [...m.tiles].filter((t) => !'abcd'.includes(t[2]!)) : m.tiles))),
    ),
    concealed: view.players.map((p) => (p.seat === seat ? 0 : p.concealedCount + (p.hasDrawn ? 1 : 0))),
  };
}

/** The same facts, read from the page. */
function shown(page: Page): Promise<unknown> {
  return page.evaluate(() => {
    const all = (selector: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(selector)];
    const number = (text: string | null | undefined) => Number((text ?? '').replace('−', '-').replace(/[^\d-]/g, ''));
    const id = (name: string) => document.querySelector<HTMLElement>(`[data-testid="${name}"]`);
    const tiles = (root: ParentNode | null) => (root ? all('[data-tile]', root).map((t) => t.dataset.tile!) : []);
    const seats = [0, 1, 2, 3];
    if (id('final')) {
      return { final: all('[data-testid^="standing-"]').map((row) => [1, 4, 6].map((n) => number(row.querySelectorAll('td')[n]!.textContent))) };
    }
    const result = id('result');
    const you = id('table')?.dataset.you;
    return {
      result: result && { reason: result.dataset.reason, purses: all('[data-testid^="purse-"]').map((purse) => `${purse.dataset.testid!.slice(6)}: ${number(purse.querySelector('.points')!.textContent)} ${number(purse.querySelector('.chips')!.textContent)}`).sort() },
      hand: tiles(id('hand')),
      asked: result ? result.querySelector('.next:not(.unseen) button') !== null : document.querySelector('.clock') !== null,
      active: seats.filter((s) => id(`wind-${s}`)?.dataset.active === 'true'),
      remaining: number(id('remaining')?.textContent),
      honba: number(id('honba')?.textContent),
      points: seats.map((s) => number(id(`plate-${s}`)?.querySelector('.points')?.textContent)),
      chips: seats.map((s) => number(id(`plate-${s}`)?.querySelector('.chips')?.textContent)),
      shuffle: id('shuffle-id')?.textContent,
      rivers: seats.map((s) => tiles(id(`area-${s}`)?.querySelector('.river') ?? null)),
      melds: seats.map((s) => {
        const melds = String(s) === you ? document.querySelector('.own-melds') : id(`area-${s}`)?.querySelector('.melds');
        const closed = melds ? all('[data-meld="ankan"] [data-tile]', melds).map((t) => t.dataset.tile!) : [];
        const hidden = closed.filter((t) => 'abcd'.includes(t[2]!));
        return tiles(melds ?? null).filter((t) => !hidden.includes(t)).sort();
      }),
      concealed: seats.map((s) => id(`concealed-${s}`)?.querySelectorAll('.back, .tile').length ?? 0),
    };
  });
}

/** The new points and chips of everybody who pays or is paid. */
const pursesOf = (result: HandResult) =>
  [...new Set(paymentsOf(result).payments.flatMap(({ from, to }) => [...from, ...to]))].sort().map((seat) => `${seat}: ${result.points[seat]} ${result.chipTotals[seat]}`);

export function settlementOf(result: HandResult) {
  return {
    wins: result.wins.map(({ seat, concealed, melds, winningTile, result: win }) => ({
      seat,
      concealed,
      // The first meld lies at the far right.
      melds: melds.toReversed().map(({ type, tiles }) => `${type} ${sorted(tiles)[0]!.slice(0, 2)}`),
      winningTile,
      value:
        win.yakuman > 0
          ? win.yakuman === 1 ? 'Yakuman' : `${win.yakuman} yakuman`
          : `${win.limit ? `${limitLabel(win.limit)}: ` : ''}${win.han} han, ${win.fu} fu`,
      yaku: win.yaku.map(({ id, han, yakuman }) => `${yakuLabel(id)}: ${yakuman > 0 ? 'Yakuman' : `${han} han`}`),
      dora: win.dora.length > 0 || win.yakuman > 0 ? win.dora.map(({ id, han }) => `${bonusLabel(id)}: ${han} han`) : ['No dora: 0 han'],
      wilds: win.wilds.map(({ tile }) => tile),
    })),
    ura: result.wins.find(({ uraIndicators }) => uraIndicators.length > 0)?.uraIndicators ?? [],
    shown: result.reason === 'exhaustive' || result.reason === 'nine-terminals' ? result.shown.flatMap(({ tiles }) => tiles) : [],
    // Only players with a change. A payment has the same words for a screen reader.
    purses: pursesOf(result),
    payments: paymentsOf(result).payments.map(({ from, to, points, chips }) => `${from}>${to} ${points / to.length} ${chips}`),
    earlier: paymentsOf(result).earlier.map(({ from, to, chips }) => `${from}>${to} ${chips}`),
    honba: result.pointLines.some(({ id, deltas }) => id === 'honba' && deltas.some(Boolean)) ? result.honba * 1_500 : 0,
    sticks: paymentsOf(result).sticks.map(({ points }) => points),
    later: 0,
  };
}

export function settlementOn(page: Page): Promise<unknown> {
  return page.evaluate(() => {
    const all = (selector: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(selector)];
    const plain = (cell: Element | null) => (cell?.textContent ?? '').replaceAll('−', '-').replaceAll(',', '');
    const number = (cell: Element | null) => Number(plain(cell).replace(/[^\d-]/g, ''));
    const way = (row: HTMLElement) => `${row.dataset.from}>${row.dataset.to}`;
    const notes = plain(document.querySelector('[data-testid="notes"] p:not(.earlier)'));
    const tiles = (selector: string, root: ParentNode) => all(`${selector} [data-tile]`, root).map((t) => t.dataset.tile!);
    const lines = (name: string, root: ParentNode) =>
      all(`[data-testid="${name}"] > div`, root).map((row) => `${row.querySelector('dt')!.textContent}: ${row.querySelector('dd')!.textContent}`);
    return {
      wins: all('[data-testid^="win-"]:not([data-testid="win-chips"])').map((win) => ({
        seat: Number(win.dataset.testid!.slice(4)),
        concealed: tiles('[aria-label="Concealed tiles"]', win),
        melds: all('[data-meld]', win).map((meld) => `${meld.dataset.meld} ${all('[data-tile]', meld).map((t) => t.dataset.tile!).sort()[0]!.slice(0, 2)}`),
        winningTile: tiles('[aria-label="Winning tile"]', win)[0],
        value: win.querySelector('[data-testid="value"]')!.textContent,
        yaku: lines('yaku', win),
        dora: lines('dora', win),
        wilds: tiles('[data-testid="wilds"]', win),
      })),
      ura: tiles('.ura', document),
      shown: all('[data-testid^="shown-"]').flatMap((hand) => tiles('[aria-label="Concealed tiles"]', hand)),
      purses: all('[data-testid^="purse-"]').map((purse) => `${purse.dataset.testid!.slice(6)}: ${number(purse.querySelector('.points'))} ${number(purse.querySelector('.chips'))}`).sort(),
      payments: all('[data-testid="payment"]').map((row) => `${way(row)} ${number(row.querySelector('.points'))} ${number(row.querySelector('.chips'))}`),
      earlier: all('[data-testid="earlier"]').map((row) => `${way(row)} ${number(row.firstChild as Element)}`),
      honba: Number(/Includes (\d+)/.exec(notes)?.[1] ?? 0),
      sticks: [...(/From the table: (.*) for/.exec(notes)?.[1] ?? '').matchAll(/\d+/g)].map(([points]) => Number(points)),
      // Nothing of it is still hidden.
      later: all('[data-testid="result"] .later').length,
    };
  });
}
