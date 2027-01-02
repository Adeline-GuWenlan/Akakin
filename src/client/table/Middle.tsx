/** The middle of the table: which hand it is, how many tiles are left, and everybody's numbers. The sticks that are left over are only said to screen readers. And the words next to each player's side. */
import { handName, kindLabel } from '../../shared/names';
import { nameOf, type RoomView, type TableView } from '../../shared/protocol';
import { SEATS, positionOf, type Seat } from '../../shared/seats';
import { NewLinkButton } from '../ShareLink';
import { Brush } from './Brush';
import { Look } from './Look';
import type { TableProps } from './Table';
import { count, points } from './labels';

export function Middle({ room, table }: { room: RoomView; table: TableView }) {
  return (
    <section className="middle" aria-label="Round and wall">
      <Look active={table.active === null ? null : positionOf(table.you, table.active)} dealer={positionOf(table.you, table.dealer)} />
      {SEATS.map((seat) => (
        <span key={seat} className={`slot ${positionOf(table.you, seat)}`}>
          {table.players[seat]!.stick && (
            <i className="stick" role="img" aria-label={`Riichi stick of ${nameOf(room, seat)}`} data-testid={`stick-${seat}`} />
          )}
        </span>
      ))}
      <div className="round">
        <p className="hand-name" data-testid="hand-name">
          {handName(table.round, table.dealer)}
        </p>
        <p className="remaining">
          <strong data-testid="remaining">{table.remaining}</strong>
          <span className="spoken"> tiles left</span>
        </p>
        <p className="spoken">
          <span data-testid="bets">{count(table.bets, 'riichi stick')}</span>
        </p>
      </div>
    </section>
  );
}

/** One player for screen readers. On the screen, the numbers are in the middle, and the words next to the player's tiles. */
export function Player({ session, state, room, table, seat }: TableProps & { seat: Seat }) {
  const player = table.players[seat]!;
  const { connected, newLinks } = room.seats[seat]!;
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
        {player.riichi && <p className="spoken">{player.riichi === 'open' ? 'Open Riichi' : 'Riichi'}</p>}
        {newLinks > 0 && <p className="link-tag">New link by the host</p>}
        <NewLinkButton session={session} state={state} room={room} seat={seat} />
      </div>
      <p className={`wind-tag ${position}${table.dealer === seat ? ' dealer' : ''}`} data-testid={`wind-${seat}`} data-active={active}>
        <Brush text={kindLabel(player.wind)} />
      </p>
      <p className={`numbers ${position}${`${points(player.points)}${points(player.chips)}`.length > 9 ? ' long' : ''}`}>
        <strong className="points">{points(player.points)}</strong>
        <span className="chips">
          <i className="chip" aria-hidden />
          {points(player.chips)}
          <span className="spoken"> {player.chips === 1 ? 'chip' : 'chips'}</span>
        </span>
      </p>
    </article>
  );
}
