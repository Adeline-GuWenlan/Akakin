/** The lower part of a result: who pays whom, and how the points of these players change. */
import { Fragment, type CSSProperties } from 'react';
import type { HandResult } from '../../engine/types';
import { RULES } from '../../engine/scoring/config';
import { kindLabel } from '../../shared/names';
import { nameOf } from '../../shared/protocol';
import type { Seat } from '../../shared/seats';
import type { TableProps } from './Table';
import { Brush } from './Brush';
import { count, points } from './labels';
import { paymentsOf, type Payment, type Settlement } from './settlement';
import { useJump } from './steps';

type Props = TableProps & { result: HandResult; jumping: boolean };

const smooth = (part: number) => part * part * (3 - 2 * part);
/** The payers count down while the amounts leave them, and the receivers count up when they land. */
const LEAVE = [0, 0.55] as const;
const LAND = [0.4, 1] as const;

export function Payments(props: Props) {
  const { result, jumping } = props;
  const settlement = paymentsOf(result);
  const { payments, earlier, sticks } = settlement;
  const part = useJump(jumping);
  const receivers = new Set(payments.flatMap(({ to }) => to));
  // One row for each payment. Two payers of two receivers fill two rows.
  const rows = payments.flatMap((payment) => payment.from.map((from, i) => ({ payment, from, to: payment.to[Math.min(i, payment.to.length - 1)]!, first: i === 0 })));
  const last = (at: number, side: 'from' | 'to') => {
    let end = at + 1;
    while (end < rows.length && rows[end]![side] === rows[at]![side]) end++;
    return end;
  };
  const place = (at: number, end: number) => ({ gridRow: `${at + 1} / ${end + 1}` });
  const purse = (at: number, side: 'from' | 'to') => {
    const seat = rows[at]![side];
    if (rows[at - 1]?.[side] === seat) return null;
    const [begin, end] = side === 'from' ? LEAVE : LAND;
    // Each player counts in one place. Whoever also gets something, or has paid somebody above, has only a name here.
    const again = side === 'from' && (receivers.has(seat) || rows.findIndex(({ from }) => from === seat) < at);
    return (
      <Purse {...props} seat={seat} side={side} again={again} large={rows.length === 1 || last(at, side) - at > 1} style={place(at, last(at, side))} earlier={earlier}
        part={smooth(Math.min(1, Math.max(0, (part - begin) / (end - begin))))} />
    );
  };
  if (rows.length === 0) {
    return (
      <>
        <p className="no-payments" data-testid="no-changes">
          {earlier.length + sticks.length > 0 ? 'No points change hands between the players.' : 'No points or chips change hands.'}
        </p>
        <Notes {...props} settlement={settlement} />
      </>
    );
  }
  return (
    <>
      <div className={`payments${jumping ? ' jumping' : ''}`} style={{ '--rows': rows.length } as CSSProperties} data-testid="payments">
        {rows.map(({ payment, first }, i) => (
          <Fragment key={i}>
            {purse(i, 'from')}
            {first && <Lane {...props} payment={payment} style={place(i, i + payment.from.length)} />}
            {purse(i, 'to')}
          </Fragment>
        ))}
      </div>
      <Notes {...props} settlement={settlement} />
    </>
  );
}

interface PurseProps extends Props {
  seat: Seat;
  side: 'from' | 'to';
  again: boolean;
  large: boolean;
  part: number;
  earlier: Payment[];
  style: CSSProperties;
}

/** A player with their points and chips. They count from what the table showed until now to the new values. */
function Purse({ room, table, result, seat, side, again, large, part, earlier, style }: PurseProps) {
  const you = seat === table.you;
  // The chips for the Golden Pei have been on the table since they were paid.
  const early = earlier.reduce((sum, { from, to, chips }) => sum + (to[0] === seat ? chips : from[0] === seat ? -chips : 0), 0);
  const between = (now: number, change: number, unit: number) => now - Math.round((change * (1 - part)) / unit) * unit;
  return (
    <div className={`purse ${side}${you ? ' you' : ''}${again ? ' again' : ''}${large ? ' large' : ''}`} style={style} data-testid={again ? undefined : `purse-${seat}`}>
      <span className="wind-tag">
        <Brush text={kindLabel(table.players[seat]!.wind)} />
      </span>
      <span className="who" title={nameOf(room, seat)}>
        {nameOf(room, seat)}
      </span>
      {you && <span className="you-tag">You</span>}
      {!again && (
        <p className="amounts">
          <strong className="points">{points(between(result.points[seat]!, result.pointDeltas[seat]!, 100))}</strong>{' '}
          <Chips n={between(result.chipTotals[seat]!, result.chipDeltas[seat]! - early, 1)} />
        </p>
      )}
    </div>
  );
}

const Chips = ({ n }: { n: number }) => (
  <span className="chips">
    <i className="chip" aria-hidden />
    {points(n)}
    <span className="spoken"> {Math.abs(n) === 1 ? 'chip' : 'chips'}</span>
  </span>
);

/** The amount on its way from one side to the other. */
function Lane({ room, payment, style }: Props & { payment: Payment; style: CSSProperties }) {
  const { from, to } = payment;
  const group = from.length > 1;
  const names = (seats: Seat[]) => seats.map((seat) => nameOf(room, seat)).join(' and ');
  return (
    <p className={`lane${group ? ' group' : ''}`} style={style} data-testid="payment" data-from={from.join()} data-to={to.join()}>
      <span className="spoken">
        {names(from)} {group ? `pay ${points(payment.points / from.length)} each, and` : 'pays'} {names(to)}
        {group && ' get'}{' '}
      </span>
      <span className="amount">
        <strong className="points">{points(payment.points / to.length)}</strong>
        {group && ' each'} {payment.chips > 0 && <Chips n={payment.chips} />}
      </span>
    </p>
  );
}

/** What the honba and the sticks add, and what was paid before the end. */
function Notes({ room, table, result, settlement: { earlier, sticks } }: Props & { settlement: Settlement }) {
  const honba = result.pointLines.some(({ id, deltas }) => id === 'honba' && deltas.some(Boolean));
  const winners = result.wins.length + result.special.length;
  const wind = (seat: Seat) => kindLabel(table.players[seat]!.wind);
  return (
    <div className="notes" data-testid="notes">
      {(honba || sticks.length > 0) && (
        <p>
          {honba && `Includes ${points(result.honba * RULES.honba)} ${winners > 1 ? 'to each winner ' : ''}for ${count(result.honba, 'honba', 'honba')}. `}
          {sticks.length > 0 && `From the table: ${sticks.map(({ to, points: more }) => `${points(more)}${winners > 1 ? ` to ${wind(to)}` : ''}`).join(', ')} for ${count(result.bets, 'stick')}.`}
        </p>
      )}
      {earlier.length > 0 && (
        <p className="earlier">
          Paid during the hand, for the Golden Pei:{' '}
          {earlier.map(({ from, to, chips }) => (
            <span key={`${from}-${to}`} data-testid="earlier" data-from={from.join()} data-to={to.join()}>
              {count(chips, 'chip')} from <span className="who">{nameOf(room, from[0]!)}</span> to <span className="who">{nameOf(room, to[0]!)}</span>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
