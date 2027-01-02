import type { RoomView, SeatSummary } from '../shared/protocol';
import type { Session, SessionState } from './session';

const SETUP = 'https://github.com/Adeline-GuWenlan/Akakin#playing-with-an-ai';

interface Props {
  session: Session;
  state: SessionState;
  room: RoomView;
  seat: SeatSummary;
}

/** For the host: an AI for a free seat, or the seat of an AI free again. */
export function AiButton({ session, state, room, seat }: Props) {
  if (room.ai === null || room.phase === 'table') return null;
  if (seat.name === null) {
    return (
      <button type="button" className="quiet" disabled={!state.online || room.ai === 'missing'} onClick={() => session.act({ type: 'add_ai' })}>
        Add AI
      </button>
    );
  }
  if (!seat.ai) return null;
  return (
    <button type="button" className="quiet" disabled={!state.online} onClick={() => session.act({ type: 'remove_ai', target: seat.seat })}>
      Remove
    </button>
  );
}

/** Why the host cannot add an AI. */
export function AiSetup({ room }: Pick<Props, 'room'>) {
  if (room.ai !== 'missing' || room.seats.every((seat) => seat.name !== null)) return null;
  return (
    <p className="ai-setup">
      To add an AI, first set it up on the computer that runs the game:{' '}
      <a href={SETUP} target="_blank" rel="noreferrer">
        how to do it
      </a>
    </p>
  );
}

/** An AI that only discards what it draws must not go unnoticed. */
export function AiStopped({ room }: Pick<Props, 'room'>) {
  if (room.ai !== 'stopped' || !room.seats.some((seat) => seat.ai)) return null;
  return <p role="status">The AI does not answer and is being restarted. Until then it passes and discards what it draws.</p>;
}
