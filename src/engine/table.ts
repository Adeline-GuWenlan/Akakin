/**
 * PLACEHOLDER for the rules engine.
 *
 * Everything in `src/engine` is pure: state in, state out, with no sockets, timers, randomness or I/O. The server holds
 * a `TableState` and sends each seat the result of `viewTable`, which builds a new object field by field. It must never
 * be produced by removing fields from the state.
 */
import type { Seat } from '../shared/seats';

export interface TableState {
  kind: 'placeholder';
  dealer: Seat;
}

export interface TableView {
  kind: 'placeholder';
  dealer: Seat;
  you: Seat;
}

export function createTable(): TableState {
  return { kind: 'placeholder', dealer: 0 };
}

export function viewTable(state: TableState, you: Seat): TableView {
  return { kind: 'placeholder', dealer: state.dealer, you };
}
