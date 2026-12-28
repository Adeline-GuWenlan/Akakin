/** The middle of the table: the round, the wall and everybody's numbers. And the words next to each player's side. */
import { kindLabel, roundLabel } from '../../shared/names';
import type { RoomView, TableView } from '../../shared/protocol';
import { SEATS, positionOf, type Seat } from '../../shared/seats';
import { Look } from './Look';
import { nameOf } from './Table';
import { count, points } from './labels';

export function Middle({ room, table }: { room: RoomView; table: TableView }) {
  return (
    <section className="middle" aria-label="Round and wall">
      <Look active={table.active === null ? null : positionOf(table.you, table.active)} />
      {SEATS.map(
        (seat) =>
          table.players[seat]!.stick && (
            <i
              key={seat}
              className={`stick ${positionOf(table.you, seat)}`}
              role="img"
              aria-label={`Riichi stick of ${nameOf(room, seat)}`}
              data-testid={`stick-${seat}`}
            />
          ),
      )}
      <div className="round">
        <h2>{roundLabel(table.round, table.dealer)}</h2>
        <p className="remaining">
          <strong data-testid="remaining">{table.remaining}</strong> tiles left
        </p>
        <p className="carried">
          <span data-testid="honba">{count(table.honba, 'honba', 'honba')}</span>
          <span data-testid="bets">{count(table.bets, 'riichi stick')}</span>
        </p>
      </div>
    </section>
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
      <p className={`numbers side ${position}`}>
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
