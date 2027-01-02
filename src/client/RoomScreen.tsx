import { useState } from 'react';
import { RULES } from '../engine/scoring/config';
import { NAME_MAX, type RoomView, type SeatSummary } from '../shared/protocol';
import { SEATS, STARTING_WINDS } from '../shared/seats';
import { AiButton, AiSetup, AiStopped, aiStopped } from './Ai';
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
 * Four boxes, the same for everybody: the host, whoever has joined, and free places. It is used before a match, and after one
 * for windows that did not play in it. Nobody has a wind then. Visitors see it during a match too, with the winds.
 */
export function RoomScreen({ session, state, room }: Props) {
  const playing = room.phase === 'table';
  const full = room.seats.every((seat) => seat.name !== null);
  return (
    <section className="room" data-testid={room.phase} data-you={room.you ?? 'visitor'}>
      {playing ? (
        <div className="progress">
          <p role="status">The match is in progress. All four seats are taken.</p>
          {!room.mayRenew && <p>If one of them is yours, ask the host for a new link for your seat.</p>}
          <SeatLinkPanel session={session} state={state} room={room} />
        </div>
      ) : room.you !== null ? (
        <ShareLink origin={state.publicOrigin} />
      ) : full ? (
        <p role="status">The room is full.</p>
      ) : (
        <JoinForm session={session} state={state} />
      )}
      <div className="boxes">
        {(playing ? SEATS : room.boxes).map((seat) => (
          <Box key={seat} seat={room.seats[seat]!} session={session} state={state} room={room} />
        ))}
      </div>
      {!playing && (
        <>
          <Start session={session} state={state} room={room} />
          <div className="recorded">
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
            {room.recorded && <p>The host's computer records every match: names, tiles, actions, times and results.</p>}
          </div>
        </>
      )}
    </section>
  );
}

function JoinForm({ session, state }: Omit<Props, 'room'>) {
  const [typed, setTyped] = useState('');
  const name = cleanName(typed);
  return (
    <form
      className="join"
      onSubmit={(event) => {
        event.preventDefault();
        if (name) session.join(name);
      }}
    >
      <label>
        Your name
        <input value={typed} maxLength={NAME_MAX} enterKeyHint="go" required onChange={(e) => setTyped(e.target.value)} />
      </label>
      <button disabled={!state.online || !name}>Join</button>
    </form>
  );
}

function Box({ seat, session, state, room }: Props & { seat: SeatSummary }) {
  const you = room.you === seat.seat;
  const lobby = room.phase !== 'table';
  const ready = lobby && seat.ready && seat.connected;
  return (
    <article className={`box${seat.name === null ? ' free' : ''}${ready ? ' ready' : ''}${you ? ' you' : ''}`} data-testid={`seat-${seat.seat}`}>
      {!lobby && <p className="wind">{STARTING_WINDS[seat.seat]}</p>}
      <h3>{seat.name ?? 'Free seat'}</h3>
      {seat.name !== null && (
        <ul className="tags">
          {seat.host && <li>Host</li>}
          {you && <li>You</li>}
          {seat.ai && <li>Computer player</li>}
          {!seat.connected && <li className="offline">Offline</li>}
          {seat.newLinks > 0 && <li>New link by the host</li>}
        </ul>
      )}
      {lobby && seat.name !== null && <p className="readiness">{seat.ready ? 'Ready' : 'Not ready'}</p>}
      {room.boxes.find((place) => room.seats[place]!.name === null) === seat.seat && <AiSetup room={room} />}
      <div className="does">
        <NewLinkButton session={session} state={state} room={room} seat={seat.seat} />
        <AiButton session={session} state={state} room={room} seat={seat} />
        {lobby && you && (
          <>
            <button className={seat.ready ? 'quiet' : ''} disabled={!state.online} onClick={() => session.act({ type: 'set_ready', ready: !seat.ready })}>
              {seat.ready ? 'Not ready' : 'Ready'}
            </button>
            <button className="quiet" disabled={!state.online} onClick={() => session.act({ type: 'leave_seat' })}>
              Leave
            </button>
          </>
        )}
        {lobby && room.you !== null && seat.name !== null && !seat.connected && (
          <button className="quiet" onClick={() => session.act({ type: 'free_seat', target: seat.seat })}>
            Free this seat
          </button>
        )}
      </div>
    </article>
  );
}

/** How far everybody is, and the host's button. */
function Start({ session, state, room }: Props) {
  const ready = room.seats.filter((s) => s.ready && s.connected).length;
  const host = room.seats.find((s) => s.host);
  return (
    <div className="begin">
      <p role="status">
        {ready} of 4 players ready
        {room.you !== null && host?.seat !== room.you && (ready === 4 ? `. Waiting for ${host?.name ?? 'the host'} to start.` : '. The host starts when all are.')}
      </p>
      {room.you !== null && host?.seat === room.you && (
        <button disabled={ready < 4 || !state.online} onClick={() => session.act({ type: 'start_match' })}>
          Start match
        </button>
      )}
      {aiStopped(room) ? <AiStopped /> : <p>Seats are drawn when the match starts.</p>}
    </div>
  );
}
