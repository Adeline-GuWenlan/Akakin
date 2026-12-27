import { test } from 'vitest';
import { crossCheck, expectSeen } from './cross-check';

test('15,000 random hands with special and wild tiles score as in the reference', () => {
  const seen = crossCheck(3, 15_000, { special: true });
  expectSeen(seen, ['open-riichi', 'all-stars', 'big-all-stars', 'yakuman-all-stars', 'prismatic-5p', 'wild', 'yonbaiman'], 10);
}, 60_000);
