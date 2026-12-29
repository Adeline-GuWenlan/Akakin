import { useSyncExternalStore } from 'react';
import { Home } from './Home';
import { RoomScreen } from './RoomScreen';
import type { Session } from './session';
import { Table } from './table/Table';

/** Only windows on the host's own computer can create rooms. */
const ON_HOST = location.protocol === 'http:';

export function App({ session }: { session: Session }) {
  const state = useSyncExternalStore(session.subscribe, session.snapshot);
  // The table needs the whole window.
  if (state.room?.table && state.control === 'seated' && !state.missing) {
    return <Table session={session} state={state} room={state.room} table={state.room.table} />;
  }
  return (
    <main>
      <header>
        <h1>
          <span className="aka">Aka</span>
          <span className="kin">kin</span> Mahjong
        </h1>
        {state.roomId && !state.missing && (
          <p className={state.online ? 'link-state' : 'link-state offline'} role="status">
            {state.online ? 'Connected' : state.control === 'superseded' ? 'Not connected' : 'Reconnecting…'}
          </p>
        )}
      </header>
      {state.notice && (
        <p className="notice" role="alert">
          {state.notice}
        </p>
      )}
      <Screen session={session} />
    </main>
  );
}

function Screen({ session }: { session: Session }) {
  const state = session.snapshot();
  if (state.missing) {
    return (
      <section className="panel">
        <h2>This room does not exist</h2>
        <p>Rooms end when the server stops. Ask the host for a new link{ON_HOST ? ', or create a room' : ''}.</p>
        {ON_HOST && (
          <a className="button" href="/">
            Go to the start page
          </a>
        )}
      </section>
    );
  }
  if (!state.roomId) return <Home session={session} />;
  if (state.control === 'in_use' || state.control === 'superseded') {
    return <Elsewhere session={session} />;
  }
  if (!state.room) return <p>Joining the room…</p>;
  return <RoomScreen session={session} state={state} room={state.room} />;
}

/** This tab holds a credential, but another window controls the seat. */
function Elsewhere({ session }: { session: Session }) {
  const { control, room } = session.snapshot();
  return (
    <section className="panel" data-testid="elsewhere">
      <h2>{control === 'in_use' ? 'Another window controls this seat' : 'This seat moved to another window'}</h2>
      <p>One window plays one seat. Nothing you do here affects the game.</p>
      <div className="row">
        <button onClick={() => session.takeOver()}>Play this seat here</button>
        {room?.phase !== 'table' && (
          <button className="quiet" onClick={() => session.joinAsNewPlayer()}>
            Join as a new player
          </button>
        )}
      </div>
    </section>
  );
}
