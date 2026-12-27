import { test } from 'vitest';
import { chaotic } from '../../support/players';
import { survey } from '../../support/survey';

test('40 chaotic matches end, and nothing is lost or leaked', { timeout: 60_000 }, () => {
  survey(chaotic, { from: 2000, matches: 40 }, ['exhaustive', 'nine-terminals', 'chi', 'pon', 'daiminkan']);
});
