import { test } from 'vitest';
import { sensible } from '../../support/players';
import { recordAndReplay } from '../../support/replays';

test('40 sensible matches end in the same way when they are played again', { timeout: 60_000 }, () => {
  recordAndReplay(sensible, { from: 5000, matches: 40 });
});
