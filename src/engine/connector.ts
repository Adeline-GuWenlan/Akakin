/**
 * The connector for a future Akakin AI. See `docs/AI_CONNECTOR.md`. Nothing in the application calls this module.
 */
import { sameAction } from './legal';
import type { Action } from './types';
import type { SeatView } from './view';

export interface SeatAgent {
  /**
   * Choose one of `legalActions` for the seat `seatView.you`.
   * @param seatView exactly what a human in this seat sees
   * @param legalActions never empty
   * @param deadline milliseconds since the epoch. A later answer is ignored
   */
  decide(seatView: SeatView, legalActions: readonly Action[], deadline: number): Action | Promise<Action>;
}

export type AgentAnswer = { ok: true; action: Action } | { ok: false; reason: 'late' | 'illegal' | 'failed' };

/**
 * Ask an agent for one decision and check its answer. The caller handles a refusal like a player who did not answer.
 * The agent gets copies, so it cannot change what the caller holds.
 */
export async function consult(
  agent: SeatAgent,
  seatView: SeatView,
  deadline: number,
  now: () => number,
): Promise<AgentAnswer> {
  const legal = seatView.decision?.actions;
  if (!legal) throw new Error('This seat has nothing to decide.');
  let answer: Action;
  try {
    answer = await agent.decide(structuredClone(seatView), structuredClone(legal), deadline);
  } catch {
    return { ok: false, reason: 'failed' };
  }
  if (now() >= deadline) return { ok: false, reason: 'late' };
  const action = findOption(legal, answer);
  return action ? { ok: true, action } : { ok: false, reason: 'illegal' };
}

/** An agent may answer with anything at all, so an answer that cannot even be compared is simply not an option. */
function findOption(legal: readonly Action[], answer: Action): Action | undefined {
  try {
    return legal.find((option) => sameAction(option, answer));
  } catch {
    return undefined;
  }
}
