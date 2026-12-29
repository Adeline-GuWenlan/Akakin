import { test } from 'vitest';
import { chaotic } from '../../support/players';
import { recordAndReplay } from '../../support/replays';

test('30 chaotic matches end in the same way when they are played again', { timeout: 60_000 }, () => {
  recordAndReplay(chaotic, { from: 5200, matches: 30 });
});
