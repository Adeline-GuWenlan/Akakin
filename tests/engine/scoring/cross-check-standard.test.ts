import { test } from 'vitest';
import { YAKU_HAN } from '../../../src/engine/scoring/config';
import { crossCheck, expectSeen } from './cross-check';

const YAKUMAN = [
  ...['heavenly-hand', 'earthly-hand', 'thirteen-orphans', 'nine-gates', 'four-concealed-triplets', 'four-kans'],
  ...['big-three-dragons', 'little-four-winds', 'big-four-winds', 'all-honors', 'all-terminals', 'all-green'],
];
const VARIANT = ['open-riichi', 'all-stars', 'big-all-stars', 'prismatic-5p'];

test('30,000 random hands without special tiles score as in the reference', () => {
  const seen = crossCheck(1, 30_000, { special: false });
  const standard = Object.keys(YAKU_HAN).filter((id) => !VARIANT.includes(id));
  expectSeen(seen, [...standard, 'double-riichi', ...YAKUMAN, 'no yaku', 'several yakuman'], 20);
  expectSeen(seen, ['liable'], 5);
  expectSeen(seen, ['mangan', 'haneman', 'baiman', 'sanbaiman', 'yonbaiman', 'yakuman'], 20);
}, 60_000);
