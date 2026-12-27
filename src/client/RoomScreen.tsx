import { useState } from 'react';
import { NAME_MAX, type RoomView, type SeatSummary } from '../shared/protocol';
import { STARTING_WINDS, positionOf } from '../shared/seats';
import { cleanName } from './name';
import type { Session, SessionState } from './session';

interface Props {
  session: Session;
  state: SessionState;
  room: RoomView;
}

/** Four seats around a table, with this window's player at the bottom. Visitors see East at the bottom. */
export function RoomScreen({ session, state, room }: Props) {
  const [name, setName] = useState('');
  const visitor = room.you === null;
  return (
    <section className="table" data-testid={room.phase} data-you={room.you ?? 'visitor'}>
      {room.seats.map((seat) => (
        <SeatCard key={seat.seat} seat={seat} session={session} state={state} room={room} name={cleanName(name)} />
      ))}
      <div className="centre">
        {room.phase === 'table' ? (
          <TableCentre room={room} />
        ) : (
          <>
            {visitor && (
              <label>
                Your name
                <input value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} />
              </label>
            )}
            <LobbyStatus session={session} state={state} room={room} />
            <ShareLink />
          </>
        )}
      </div>
    </section>
  );
}

function SeatCard({ seat, session, state, room, name }: Props & { seat: SeatSummary; name: string }) {
  const you = room.you === seat.seat;
  const lobby = room.phase === 'lobby';
  return (
    <article
      className={`seat ${positionOf(room.you ?? 0, seat.seat)}${you ? ' you' : ''}`}
      data-testid={`seat-${seat.seat}`}
      data-position={positionOf(room.you ?? 0, seat.seat)}
    >
      <p className="wind">{STARTING_WINDS[seat.seat]}</p>
      <h3>{seat.name ?? 'Free seat'}</h3>
      {seat.name !== null && (
        <ul className="tags">
          {you && <li>You</li>}
          {seat.host && <li>Host</li>}
          {!seat.connected && <li className="offline">Offline</li>}
          {lobby && <li className={seat.ready ? 'ready' : ''}>{seat.ready ? 'Ready' : 'Not ready'}</li>}
        </ul>
      )}
      {lobby && you && (
        <div className="row">
          <button disabled={!state.online} onClick={() => session.act({ type: 'set_ready', ready: !seat.ready })}>
            {seat.ready ? 'Not ready' : 'Ready'}
          </button>
          <button className="quiet" disabled={!state.online} onClick={() => session.act({ type: 'leave_seat' })}>
            Leave seat
          </button>
        </div>
      )}
      {lobby && room.you === null && seat.name === null && (
        <button disabled={!state.online || !name} onClick={() => session.claimSeat(seat.seat, name)}>
          Sit {STARTING_WINDS[seat.seat]}
        </button>
      )}
      {lobby && room.you !== null && seat.name !== null && !seat.connected && (
        <button className="quiet" onClick={() => session.act({ type: 'free_seat', target: seat.seat })}>
          Free this seat
        </button>
      )}
    </article>
  );
}

function LobbyStatus({ session, state, room }: Props) {
  const ready = room.seats.filter((s) => s.ready && s.connected).length;
  const full = room.seats.every((s) => s.name !== null);
  const host = room.seats.find((s) => s.host);
  if (room.you === null) {
    return <p role="status">{full ? 'The room is full.' : 'Enter your name, then choose a free seat.'}</p>;
  }
  return (
    <>
      <p role="status">{ready} of 4 players ready</p>
      {host?.seat === room.you ? (
        <button disabled={ready < 4 || !state.online} onClick={() => session.act({ type: 'start_match' })}>
          Start match
        </button>
      ) : (
        <p>{ready === 4 ? `Waiting for ${host?.name ?? 'the host'} to start.` : 'The host starts when all are ready.'}</p>
      )}
    </>
  );
}

function ShareLink() {
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}${location.pathname}`;
  return (
    <div className="share">
      <label>
        Join link
        <input readOnly value={link} onFocus={(e) => e.target.select()} />
      </label>
      <button className="quiet" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}>
        {copied ? 'Copied' : 'Copy link'}
      </button>
    </div>
  );
}

function TableCentre({ room }: { room: RoomView }) {
  if (!room.table) return <p role="status">The match is in progress. All four seats are taken.</p>;
  return (
    <>
      <h2>The match has started</h2>
      <p className="placeholder">Placeholder table: the server is playing the match, but the table is not drawn yet.</p>
      <p>You are {STARTING_WINDS[room.table.you]}. {STARTING_WINDS[room.table.dealer]} deals first.</p>
    </>
  );
}
