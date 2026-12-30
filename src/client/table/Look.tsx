import type { Position } from '../../shared/seats';
import { pictureOf, useLook } from '../look';

/** The ground of the middle, and the lit side of the player whose turn it is. */
export function Look({ active }: { active: Position | null }) {
  const look = useLook();
  return (
    <>
      <img className="look" src={pictureOf(look)} alt="" draggable={false} />
      {active && (
        // One part of the frame: a trapezoid from the edge, with its round corners, to the centre
        <svg className={`lit ${active}`} viewBox="0 0 206 206" aria-hidden>
          <path d="M42 164L2.05 203.95A7 7 0 0 0 7 206H199A7 7 0 0 0 203.95 203.95L164 164Z" />
          <path className="arrow" d="M22 195h12l-6 7ZM172 195h12l-6 7Z" />
        </svg>
      )}
    </>
  );
}
