import { test } from 'vitest';
import { PLAIN_IN_TRAINING } from '../../../src/engine/tiles';
import { sensible } from '../../support/players';
import { recordAndReplay } from '../../support/replays';

test('30 matches with the training deck end, and end in the same way when they are played again', { timeout: 60_000 }, () => {
  recordAndReplay(sensible, { from: 5300, matches: 30 }, { plain: PLAIN_IN_TRAINING });
});
