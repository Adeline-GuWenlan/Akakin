/**
 * The release check: one server start, four windows of one browser profile, a full hanchan by clicking with every
 * settlement opened, and a rematch. Everything the server sent to each window is recorded and checked afterwards.
 */
import type { Page } from '@playwright/test';
import { DEFAULT_TIME } from '../../src/shared/protocol';
import type { Seat } from '../../src/shared/seats';
import { caller } from '../support/players';
import { checkTraffic } from '../support/traffic';
import { ClickedMatch } from './play';
import { expect, test } from './rigged';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

/**
 * This match reaches the last dealer without a bust and has an Open Riichi, wild tiles, wins by Ron and Tsumo and a drawn
 * hand. It is one of the shortest such matches. A change of the rules or the scoring may need another number.
 */
const MATCH = 2746;

/** Messages that a hostile window could send over the connection that controls `seat`. */
const hostile = (seat: Seat, epoch: number, seq: number, decision: number): [string, unknown][] => {
  const play = { v: 1, type: 'play', seat, epoch, seq, decision, action: { type: 'pass' } };
  return [
    ['wrong_seat', { ...play, seat: (seat + 1) % 4 }],
    ['duplicate_or_stale_seq', { ...play, seq: 1 }],
    ['seq_gap', { ...play, seq: seq + 5 }],
    ['bad_message', { ...play, action: { type: 'show-wall' } }],
    ['bad_message', '{"v":1,'],
    ['already_seated', { v: 1, type: 'create_room', name: 'Again', seat: 0, extraRound: true, timeLimit: DEFAULT_TIME }],
    // These two are in the right order, so each uses up a number.
    ['stale_decision', { ...play, decision: decision + 1 }],
    ['illegal_action', { ...play, seq: seq + 1, action: { type: 'maneman' } }],
  ];
};

test('four windows play a full hanchan and a rematch, and every message holds only what its seat may see', async ({ table, context }) => {
  test.setTimeout(600_000);
  const received = new Map<Page, string[]>();
  context.on('page', (page) => {
    const texts: string[] = [];
    received.set(page, texts);
    page.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => void texts.push(payload.toString())));
  });
  // Lets the test send through the page's own connection, as a changed client could.
  await context.addInitScript(() => {
    const Native = WebSocket;
    window.WebSocket = class extends Native {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        Object.assign(window, { connection: this });
      }
    };
  });

  const seed = `random-${MATCH}`;
  const pages = await table.open([{ seed }, { seed: 'rematch' }]);
  const match = new ClickedMatch(pages, seed, table.time);
  const refused: string[] = [];
  const reloaded = new Set<Seat>();

  const disturb = async (seat: Seat, action: number) => {
    const page = pages[seat]!;
    if (action % 60 === 30) {
      // A refresh in the middle of the decision: same seat, same decision, same deadline.
      const deadline = await page.getByRole('timer').first().getAttribute('data-deadline');
      await page.reload();
      await expect(page.getByRole('timer').first()).toBeVisible();
      expect(await page.getByRole('timer').first().getAttribute('data-deadline')).toBe(deadline);
      reloaded.add(seat);
      await match.check();
    }
    if (action % 60 === 50) {
      const texts = received.get(page)!;
      const last = JSON.parse(texts.findLast((text) => text.includes('"type":"room"'))!) as { room: { epoch: number } };
      const answers = () => texts.map((text) => JSON.parse(text) as { type: string; code: string; nextSeq: number }).filter((m) => m.type === 'rejected');
      const send = async (message: unknown) => {
        const before = answers().length;
        await page.evaluate(
          (text) => (window as unknown as { connection: WebSocket }).connection.send(text),
          typeof message === 'string' ? message : JSON.stringify(message),
        );
        await expect.poll(() => answers().length).toBe(before + 1);
        return answers().at(-1)!;
      };
      const { nextSeq } = await send('?');
      refused.push('bad_message');
      for (const [code, message] of hostile(seat, last.room.epoch, nextSeq, match.truth.decisions[seat]!)) {
        expect((await send(message)).code).toBe(code);
        refused.push(code);
      }
      await match.check();
    }
  };

  await match.play(caller, MATCH, undefined, disturb);
  expect(match.truth).toMatchObject({ round: 1, dealer: 3, step: { type: 'over' } });
  expect(match.truth.points.every((points) => points >= 0)).toBe(true);
  const results = match.states.filter((state, i) => state.result && !match.states[i - 1]!.result);
  expect(results.length).toBeGreaterThanOrEqual(8);
  expect(new Set(results.map(({ result }) => (result!.reason === 'win' ? (result!.wins[0]!.from === null ? 'tsumo' : 'ron') : result!.reason)))).toEqual(
    new Set(['tsumo', 'ron', 'exhaustive']),
  );
  expect(results.some(({ result }) => result!.wins.some((win) => win.result.wilds.length > 0))).toBe(true);
  expect(match.clicked['open riichi']).toBeGreaterThan(0);
  expect(match.clicked.automatic).toBeGreaterThan(0);
  expect(reloaded.size).toBeGreaterThan(1);

  for (const page of pages) await page.getByRole('button', { name: 'Rematch', exact: true }).click();
  await pages[0]!.getByRole('button', { name: 'Start rematch' }).click();
  for (const page of pages) await expect(page.getByTestId('final')).toHaveCount(0);
  const rematch = new ClickedMatch(pages, 'rematch', table.time);
  await rematch.play(caller, 1, (state) => state.deal === 1);
  expect(rematch.truth.deal).toBe(1);

  const summary = checkTraffic(pages.map((page) => received.get(page)!), [...match.states, ...rematch.states]);
  expect(summary.refused.toSorted()).toEqual(refused.toSorted());
  expect(summary.byType.seated).toBeGreaterThan(4);
  console.log(`${match.states.length + rematch.states.length} states, ${JSON.stringify(summary.byType)}`);
});
