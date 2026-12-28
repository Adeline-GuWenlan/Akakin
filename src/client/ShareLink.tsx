import { useEffect, useState } from 'react';
import { nameOf, type RoomView } from '../shared/protocol';
import type { Seat } from '../shared/seats';
import { seatHash, type Session, type SessionState } from './session';

interface Props {
  /** The public address of the server, null while there is none, or undefined if this window's own will do. */
  origin?: string | null | undefined;
  label?: string;
  /** Makes it the link of one seat. Such a link is copied at once, as far as the browser allows that. */
  hash?: string;
}

export function ShareLink({ origin = location.origin, label = 'Join link', hash = '' }: Props) {
  const [copied, setCopied] = useState<string | null>(null);
  const link = `${origin}${location.pathname}${hash}`;
  const copy = () => navigator.clipboard.writeText(link).then(() => setCopied(link));
  useEffect(() => {
    if (hash && origin) copy().catch(() => {});
  }, [link]);
  if (origin === null) return <p role="status">Opening the public link…</p>;
  return (
    <div className="share">
      <label>
        {label}
        <input readOnly value={link} onFocus={(e) => e.target.select()} />
      </label>
      <button className="quiet" onClick={() => void copy()}>
        {copied === link ? 'Copied' : 'Copy link'}
      </button>
    </div>
  );
}

interface SeatLinkProps {
  session: Session;
  state: SessionState;
  room: RoomView;
}

/** For the host, next to a seat whose player has lost their window. */
export function NewLinkButton({ session, state, room, seat }: SeatLinkProps & { seat: Seat }) {
  if (!room.mayRenew || room.seats[seat]!.connected) return null;
  return (
    <button type="button" className="quiet" disabled={!state.online} onClick={() => session.renewSeat(seat)}>
      New link for this seat
    </button>
  );
}

/** The link that the host has just made. */
export function SeatLinkPanel({ session, state, room }: SeatLinkProps) {
  const { seatLink } = state;
  if (!seatLink) return null;
  const name = nameOf(room, seatLink.seat);
  return (
    <section className="seat-link" aria-label="New link for a seat">
      <p>
        {seatLink.local ? 'Open this link in a browser on the same computer as before' : `Send this link to ${name}, and to nobody else`}. It gives the
        seat of {name} to whoever opens it first, and works once, for 10 minutes.
      </p>
      <ShareLink origin={seatLink.local ? undefined : state.publicOrigin} label={`Link for the seat of ${name}`} hash={seatHash(seatLink)} />
      <button type="button" className="quiet" onClick={() => session.closeSeatLink()}>
        Close
      </button>
    </section>
  );
}
