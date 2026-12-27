import { test } from 'vitest';
import { caller } from '../../support/players';
import { survey } from '../../support/survey';

test('60 caller matches end, and nothing is lost or leaked', { timeout: 60_000 }, () => {
  survey(caller, { from: 3000, matches: 60 }, ['win', 'exhaustive', 'chi', 'pon', 'ankan', 'kakan', 'daiminkan']);
});
