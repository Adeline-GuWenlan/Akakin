import { expect, test } from 'vitest';
import { SEATS, positionOf } from '../../src/shared/seats';

test('every viewer sees their own seat at the bottom and the next player on the right', () => {
  for (const viewer of SEATS) expect(positionOf(viewer, viewer)).toBe('bottom');
  // South (1) looks at West, North and East in turn order.
  expect(positionOf(1, 2)).toBe('right');
  expect(positionOf(1, 3)).toBe('top');
  expect(positionOf(1, 0)).toBe('left');
});
