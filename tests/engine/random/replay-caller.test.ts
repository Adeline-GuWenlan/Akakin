import { test } from 'vitest';
import { caller } from '../../support/players';
import { recordAndReplay } from '../../support/replays';

test('40 caller matches end in the same way when they are played again', { timeout: 60_000 }, () => {
  recordAndReplay(caller, { from: 5100, matches: 40 });
});
