/** The middle of the table: how many tiles are left, the honba and everybody's numbers. The sticks that are left over are only said to screen readers. And the words next to each player's side. */
import { kindLabel } from '../../shared/names';
import type { RoomView, TableView } from '../../shared/protocol';
import { SEATS, positionOf, type Seat } from '../../shared/seats';
import { Look } from './Look';
import { nameOf } from './Table';
import { count, points } from './labels';

export function Middle({ room, table }: { room: RoomView; table: TableView }) {
  return (
    <section className="middle" aria-label="Round and wall">
      <Look active={table.active === null ? null : positionOf(table.you, table.active)} />
      {SEATS.map((seat) => (
        <span key={seat} className={`slot ${positionOf(table.you, seat)}`}>
          {table.players[seat]!.stick && (
            <i className="stick" role="img" aria-label={`Riichi stick of ${nameOf(room, seat)}`} data-testid={`stick-${seat}`} />
          )}
        </span>
      ))}
      <div className="round">
        <p className="remaining">
          <strong data-testid="remaining">{table.remaining}</strong>
          <span className="unseen"> tiles left</span>
        </p>
        <p className="unseen">
          <span data-testid="honba">{count(table.honba, 'honba', 'honba')}</span>, <span data-testid="bets">{count(table.bets, 'riichi stick')}</span>
        </p>
        <Lamps on={table.honba} />
      </div>
    </section>
  );
}

/** A smile of seven lamps under the number. One is lit for each honba, and from the eighth on they move closer together. */
function Lamps({ on }: { on: number }) {
  const all = Math.max(7, on);
  const step = 116 / (all - 1);
  const radius = Math.min(4, step * 0.33);
  return (
    <svg className="lamps" viewBox="0 0 134 134" aria-hidden>
      {Array.from({ length: all }, (_, i) => {
        const angle = ((i * step - 58) * Math.PI) / 180;
        const [cx, cy] = [67 + 50 * Math.sin(angle), 64 + 50 * Math.cos(angle)];
        return (
          <g key={i}>
            {i < on && <circle className="halo" cx={cx} cy={cy} r={radius * 1.9} />}
            <circle className={i < on ? 'lamp on' : 'lamp'} cx={cx} cy={cy} r={radius} />
          </g>
        );
      })}
    </svg>
  );
}

/** One player for screen readers. On the screen, the numbers are in the middle, and the words next to the player's tiles. */
export function Player({ room, table, seat }: { room: RoomView; table: TableView; seat: Seat }) {
  const player = table.players[seat]!;
  const { connected } = room.seats[seat]!;
  const position = positionOf(table.you, seat);
  const active = table.active === seat;
  const name = nameOf(room, seat);
  return (
    <article className={`player ${position}${active ? ' active' : ''}`} aria-current={active} data-testid={`plate-${seat}`}>
      <div className="words">
        <h3>
          <span className="player-name" title={name}>
            {name}
          </span>
          {!connected && <span className="offline-tag">Offline</span>}
        </h3>
        {player.riichi && <p className={`riichi-tag ${player.riichi}`}>{player.riichi === 'open' ? 'Open Riichi' : 'Riichi'}</p>}
      </div>
      <p className={`numbers ${position}${`${points(player.points)}${points(player.chips)}`.length > 9 ? ' long' : ''}`}>
        <span className="wind-tag" data-testid={`wind-${seat}`} data-active={active}>
          {kindLabel(player.wind)}
        </span>
        <span className="amounts">
          <strong className="points">{points(player.points)}</strong>
          <span className="chips">
            <i className="chip" aria-hidden />
            {points(player.chips)}
            <span className="unseen"> {player.chips === 1 ? 'chip' : 'chips'}</span>
          </span>
        </span>
      </p>
    </article>
  );
}
