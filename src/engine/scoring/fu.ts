import { isTerminalOrHonor } from '../tiles';
import { RULES } from './config';
import { meldGroup, type Form, type Group } from './forms';
import type { Meld, WinContext } from './types';
import { isPinfu, isValuePair } from './yaku';

/** The fu of a hand, rounded up to tens. */
export function fuOf(context: WinContext, form: Form, closed: boolean): number {
  const { fu } = RULES;
  if (form.type === 'seven-pairs') return fu.sevenPairs;
  if (form.type === 'thirteen-orphans') return fu.base;

  const { seatWind, roundWinds, method } = context;
  const { groups, pair, wait } = form;
  let total = groups.reduce((sum, group) => sum + groupFu(group), 0);
  if (pair === seatWind && roundWinds.includes(pair)) total += fu.doubleWindPair;
  else if (isValuePair(context, pair)) total += fu.valuePair;
  if (wait === 'edge' || wait === 'closed' || wait === 'pair') total += fu.wait;
  if (method === 'tsumo' && !(closed && isPinfu(context, form))) total += fu.tsumo;
  if (method === 'ron' && closed) total += fu.closedRon;
  if (total === 0 && !closed) total += fu.openPinfu;
  return Math.ceil((fu.base + total) / 10) * 10;
}

/** What one meld adds to the fu. A closed kan (ankan) is worth twice an open one (daiminkan or kakan). */
export const meldFu = (meld: Meld): number => groupFu(meldGroup(meld));

function groupFu({ type, kind, melded, kan }: Group): number {
  if (type === 'sequence') return 0;
  return RULES.fu.triplet * (isTerminalOrHonor(kind) ? 2 : 1) * (melded ? 1 : 2) * (kan ? 4 : 1);
}
