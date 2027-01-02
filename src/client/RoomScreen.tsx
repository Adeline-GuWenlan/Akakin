import { useState, type KeyboardEvent } from 'react';
import { RULES } from '../engine/scoring/config';
import { NAME_MAX, type RoomView, type SeatSummary } from '../shared/protocol';
import { STARTING_WINDS, positionOf } from '../shared/seats';
import { cleanName } from './name';
import { NewLinkButton, SeatLinkPanel, ShareLink } from './ShareLink';
import type { Session, SessionState } from './session';
import { points } from './table/labels';

interface Props {
  session: Session;
  state: SessionState;
  room: RoomView;
}

/**
 * Four seats around a table, with this window's player at the bottom. It is used before a match, and after one for windows that
 * did not play in it. Then the seats are only places: who gets which wind is drawn when the match starts.
 */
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
          <>
            <p role="status">The match is in progress. All four seats are taken.</p>
            {!room.mayRenew && <p>If one of them is yours, ask the host for a new link for your seat.</p>}
            <SeatLinkPanel session={session} state={state} room={room} />
          </>
        ) : (
          <>
            {visitor && (
              <label>
                Your name
                <input value={name} maxLength={NAME_MAX} enterKeyHint="done" onChange={(e) => setName(e.target.value)} onKeyDown={toSeats} />
              </label>
            )}
            <LobbyStatus session={session} state={state} room={room} />
            <p>Seats are drawn when the match starts.</p>
            <ShareLink origin={state.publicOrigin} />
            <div className="recorded chosen">
              <p>
                Time:{' '}
                <strong>
                  {room.timeLimit.action} + {room.timeLimit.reserve}
                </strong>{' '}
                seconds
              </p>
              <p>
                Extra round if nobody has {points(RULES.returnPoints)} points at the end: <strong>{room.extraRound ? 'on' : 'off'}</strong>
              </p>
            </div>
            {room.recorded && <p className="recorded">The host's computer records every match: names, tiles, actions, times and results.</p>}
          </>
        )}
      </div>
    </section>
  );
}

/** Enter goes on to the first free seat. It takes none, but the keyboard of a phone makes room for the four of them. */
function toSeats({ key, nativeEvent, currentTarget }: KeyboardEvent<HTMLInputElement>): void {
  // The Enter that ends a word in Chinese or Japanese belongs to the word.
  if (key !== 'Enter' || nativeEvent.isComposing) return;
  const seat = currentTarget.closest('.table')!.querySelector<HTMLElement>('.sit:enabled');
  if (seat) seat.focus();
  else currentTarget.blur();
}

function SeatCard({ seat, session, state, room, name }: Props & { seat: SeatSummary; name: string }) {
  const you = room.you === seat.seat;
  const lobby = room.phase !== 'table';
  return (
    <article
      className={`seat ${positionOf(room.you ?? 0, seat.seat)}${you ? ' you' : ''}`}
      data-testid={`seat-${seat.seat}`}
      data-position={positionOf(room.you ?? 0, seat.seat)}
    >
      {!lobby && <p className="wind">{STARTING_WINDS[seat.seat]}</p>}
      <h3>{seat.name ?? 'Free seat'}</h3>
      {seat.name !== null && (
        <ul className="tags">
          {you && <li>You</li>}
          {seat.host && <li>Host</li>}
          {!seat.connected && <li className="offline">Offline</li>}
          {seat.newLinks > 0 && <li>New link by the host</li>}
          {lobby && <li className={seat.ready ? 'ready' : ''}>{seat.ready ? 'Ready' : 'Not ready'}</li>}
        </ul>
      )}
      <NewLinkButton session={session} state={state} room={room} seat={seat.seat} />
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
        <button className="sit" disabled={!state.online || !name} onClick={() => session.claimSeat(seat.seat, name)}>
          Sit here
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
