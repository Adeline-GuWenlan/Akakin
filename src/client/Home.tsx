import { useState } from 'react';
import { NAME_MAX } from '../shared/protocol';
import { SEATS, STARTING_WINDS, type Seat } from '../shared/seats';
import { cleanName } from './name';
import type { Session } from './session';

export function Home({ session }: { session: Session }) {
  const [name, setName] = useState('');
  const [seat, setSeat] = useState<Seat>(0);
  return (
    <section className="panel">
      <h2>Create a room</h2>
      <p>You host the room and share its link with three other players.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (cleanName(name)) session.createRoom(cleanName(name), seat);
        }}
      >
        <label>
          Your name
          <input value={name} maxLength={NAME_MAX} autoFocus required onChange={(e) => setName(e.target.value)} />
        </label>
        <fieldset>
          <legend>Your starting seat</legend>
          {SEATS.map((s) => (
            <label key={s} className="choice">
              <input type="radio" name="seat" checked={seat === s} onChange={() => setSeat(s)} />
              {STARTING_WINDS[s]}
            </label>
          ))}
        </fieldset>
        <button disabled={!cleanName(name)}>Create room</button>
      </form>
    </section>
  );
}
