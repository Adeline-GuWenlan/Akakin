import { Fragment, useState } from 'react';
import { RULES } from '../engine/scoring/config';
import { DEFAULT_TIME, NAME_MAX, TIME_RANGE, type TimeLimit } from '../shared/protocol';
import { SEATS, STARTING_WINDS, type Seat } from '../shared/seats';
import { cleanName } from './name';
import type { Session } from './session';
import { points } from './table/labels';

const TIMES = [
  ['action', 'Seconds for each action'],
  ['reserve', 'Seconds in reserve for a whole hand'],
] as const;
const HINT = `Whole numbers, please: ${TIME_RANGE.action.join(' to ')} for each action, ${TIME_RANGE.reserve.join(' to ')} in reserve`;

/** NaN for everything that is not a whole number. A Chinese or Japanese keyboard may write wide digits. */
const secondsIn = (text: string): number => (/^\d+$/.test(text.normalize('NFKC').trim()) ? Number(text.normalize('NFKC')) : NaN);
const inRange = (key: keyof TimeLimit, value: number): boolean => value >= TIME_RANGE[key][0] && value <= TIME_RANGE[key][1];

export function Home({ session }: { session: Session }) {
  const [name, setName] = useState('');
  const [seat, setSeat] = useState<Seat>(0);
  const [extraRound, setExtraRound] = useState(true);
  const [time, setTime] = useState({ action: `${DEFAULT_TIME.action}`, reserve: `${DEFAULT_TIME.reserve}` });
  const timeLimit: TimeLimit = { action: secondsIn(time.action), reserve: secondsIn(time.reserve) };
  const wrong = TIMES.filter(([key]) => !inRange(key, timeLimit[key])).map(([key]) => key);
  const ready = cleanName(name) !== '' && wrong.length === 0;
  return (
    <section className="panel">
      <h2>Create a room</h2>
      <p>You host the room and share its link with three other players.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) session.createRoom(cleanName(name), seat, extraRound, timeLimit);
        }}
      >
        <label>
          Your name
          <input value={name} maxLength={NAME_MAX} enterKeyHint="go" autoFocus required onChange={(e) => setName(e.target.value)} />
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
        <fieldset className="time">
          <legend>Time in seconds</legend>
          {TIMES.map(([key, label], i) => (
            <Fragment key={key}>
              {i > 0 && '+'}
              <input
                aria-label={label}
                aria-invalid={wrong.includes(key)}
                aria-describedby="time-hint"
                inputMode="numeric"
                enterKeyHint="go"
                autoComplete="off"
                value={time[key]}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setTime({ ...time, [key]: e.target.value })}
              />
            </Fragment>
          ))}
          <p id="time-hint" aria-live="polite">
            {wrong.length === 0 ? 'per action, and in reserve per hand' : HINT}
          </p>
        </fieldset>
        <label className="choice">
          <input type="checkbox" checked={extraRound} onChange={(e) => setExtraRound(e.target.checked)} />
          Play an extra round if nobody has {points(RULES.returnPoints)} points
        </label>
        <button disabled={!ready}>Create room</button>
      </form>
    </section>
  );
}
