import type { FinalResult } from '../../engine/types';
import { RULES } from '../../engine/scoring/config';
import { AiButton, AiSetup } from '../Ai';
import { ShareLink } from '../ShareLink';
import { Change } from './Result';
import { nameOf } from '../../shared/protocol';
import type { TableProps } from './Table';
import { change, points } from './labels';

/** The final placements, and the way into a rematch. Seats work as in the lobby now. */
export function FinalScreen({ session, state, room, table, final }: TableProps & { final: FinalResult }) {
  const me = room.seats[table.you]!;
  const host = room.seats.find((seat) => seat.host);
  const ready = room.seats.filter((seat) => seat.ready && seat.connected).length;
  const missing = room.seats.some((seat) => !seat.connected);
  return (
    <section className="overlay final" role="dialog" aria-label="Final standings" data-testid="final">
      <header>
        <div>
          <h2>Final standings</h2>
          <p>
            Scores count from {points(RULES.returnPoints)}. Each chip above {RULES.startingChips} adds {points(RULES.chipValue)} points, and
            each one below takes as many.
          </p>
        </div>
      </header>
      <table data-testid="standings">
        <thead>
          <tr>
            <th>Place</th>
            <th>Player</th>
            <th>Points</th>
            <th>From {points(RULES.returnPoints)}</th>
            <th>Uma and oka</th>
            <th>Chips</th>
            <th>Chip points</th>
            <th>Final score</th>
          </tr>
        </thead>
        <tbody>
          {final.standings.map((row) => (
            <tr key={row.seat} data-testid={`standing-${row.seat}`} className={row.seat === table.you ? 'you' : ''}>
              <td className="place">{row.place}</td>
              <th>{nameOf(room, row.seat)}</th>
              <td>{points(row.points)}</td>
              <Change value={row.overReturn} />
              <Change value={row.placeBonus} />
              <td>{points(row.chips)}</td>
              <Change value={row.chipPoints} />
              <td className="total">{change(row.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <section className="rematch">
        <h3>Rematch</h3>
        <ul>
          {room.boxes.map((seat) => {
            const summary = room.seats[seat]!;
            const { name, connected, ready: agreed } = summary;
            return (
              <li key={seat} data-testid={`rematch-${seat}`}>
                <span>{name ?? 'Free seat'}</span>
                <span className={agreed && connected ? 'ready' : 'not-ready'}>
                  {name === null ? 'Share the join link' : !connected ? 'Offline' : agreed ? 'Wants a rematch' : 'Not decided'}
                </span>
                {name !== null && !connected && (
                  <button type="button" className="quiet" onClick={() => session.act({ type: 'free_seat', target: seat })}>
                    Free this seat
                  </button>
                )}
                <AiButton session={session} state={state} room={room} seat={summary} />
              </li>
            );
          })}
        </ul>
        {missing && <ShareLink origin={state.publicOrigin} />}
        <AiSetup room={room} />
        <div className="row">
          <button type="button" className={me.ready ? 'quiet' : ''} disabled={!state.online} onClick={() => session.act({ type: 'set_ready', ready: !me.ready })}>
            {me.ready ? 'No rematch' : 'Rematch'}
          </button>
          {me.host && (
            <button type="button" disabled={ready < 4 || !state.online} onClick={() => session.act({ type: 'start_match' })}>
              Start rematch
            </button>
          )}
          <button type="button" className="quiet" disabled={!state.online} onClick={() => session.act({ type: 'leave_seat' })}>
            Leave the room
          </button>
        </div>
        <p role="status">
          {ready === 4 ? (me.host ? 'All four agree. Start when you like.' : `Waiting for ${host?.name ?? 'the host'} to start.`) : `${ready} of 4 players want a rematch.`}{' '}
          Seats are drawn again.
        </p>
      </section>
    </section>
  );
}
