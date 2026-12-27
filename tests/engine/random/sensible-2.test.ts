import { test } from 'vitest';
import { sensible } from '../../support/players';
import { survey } from '../../support/survey';

test('60 sensible matches end, and nothing is lost or leaked', { timeout: 60_000 }, () => {
  survey(sensible, { from: 1000, matches: 60 }, ['win', 'exhaustive', 'riichi', 'chi', 'pon', 'ankan', 'kakan', 'daiminkan']);
});
