/** The contract of the AI connector, tested with doubles. `tests/integration/ai.test.ts` has it in the server. */
import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { consult, type SeatAgent } from '../../src/engine/connector';
import { applyAction, createMatch } from '../../src/engine/match';
import { forcedDiscard, pendingSeats } from '../../src/engine/legal';
import type { Action } from '../../src/engine/types';
import { viewFor, type SeatView } from '../../src/engine/view';
import { checkText } from '../support/leaks';
import { seededRandom, sensible } from '../support/players';

const DEADLINE = 25_000;
const start = () => viewFor(createMatch({ seed: 'connector' }), 0);
const answering = (decide: SeatAgent['decide']): SeatAgent => ({ decide });

test('four agents can play a complete match through the connector', async () => {
  const random = seededRandom(7);
  const asked: Parameters<SeatAgent['decide']>[] = [];
  const agent: SeatAgent = {
    // One answers at once and the next with a promise: both are allowed.
    decide(view, legalActions, deadline) {
      asked.push([view, legalActions, deadline]);
      const action = sensible(view, random);
      return asked.length % 2 ? action : Promise.resolve(action);
    },
  };
  let state = createMatch({ seed: 'connector' });
  while (state.step.type !== 'over') {
    const seat = pendingSeats(state)[0]!;
    const forced = forcedDiscard(state, seat);
    if (forced) {
      // The server plays this one, and the view asks for nothing.
      expect(viewFor(state, seat).decision).toBeNull();
      state = applyAction(state, seat, forced);
      continue;
    }
    const answer = await consult(agent, viewFor(state, seat), DEADLINE, () => 0);
    if (!answer.ok) throw new Error(answer.reason);
    const [view, legalActions, deadline] = asked.at(-1)!;
    expect(view.you).toBe(seat);
    expect(legalActions).toEqual(state.step.options[seat]);
    expect(deadline).toBe(DEADLINE);
    if (asked.length % 10 === 0) checkText(JSON.stringify([view, legalActions]), state, seat);
    state = applyAction(state, seat, answer.action);
  }
  expect(asked.length).toBeGreaterThan(100);
});

test('an answer that was not offered, a late answer and a failure are all refused', async () => {
  const legal = (view: SeatView) => view.decision!.actions[0]!;
  const ask = (agent: SeatAgent, now = 0) => consult(agent, start(), DEADLINE, () => now);
  expect(await ask(answering(() => ({ type: 'ron' })))).toEqual({ ok: false, reason: 'illegal' });
  expect(await ask(answering(() => null as unknown as Action))).toEqual({ ok: false, reason: 'illegal' });
  expect(await ask(answering(() => ({ type: 'discard' }) as unknown as Action))).toEqual({ ok: false, reason: 'illegal' });
  expect(await ask(answering(legal), DEADLINE)).toEqual({ ok: false, reason: 'late' });
  expect(await ask(answering(() => Promise.reject(new Error('down'))))).toEqual({ ok: false, reason: 'failed' });
  expect(await ask(answering(legal))).toMatchObject({ ok: true });
});

test('an agent cannot change what the caller holds', async () => {
  const view = start();
  const before = JSON.stringify(view);
  const agent = answering((seatView, legalActions) => {
    seatView.hand.length = 0;
    return (legalActions as Action[]).pop()!;
  });
  expect(await consult(agent, view, DEADLINE, () => 0)).toMatchObject({ ok: true });
  expect(JSON.stringify(view)).toBe(before);
});

test('only the server uses the connector, and no window ever does', () => {
  const sources = readdirSync('src', { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  const users = sources.filter((f) => /from '.*\/connector'/.test(readFileSync(`${f.parentPath}/${f.name}`, 'utf8'))).map((f) => `${f.parentPath}/${f.name}`);
  expect(users.sort()).toEqual(['src/server/ai.ts', 'src/server/hub.ts']);
});
