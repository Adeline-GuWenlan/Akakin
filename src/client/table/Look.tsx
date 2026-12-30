import type { Position } from '../../shared/seats';
import { pictureOf, useLook } from '../look';

// In pixels of the middle, which is 224 wide. Four sides, each 52 deep, meet at an angle in the corners like the parts of a frame.
const SIDE = 'M52 172L2.05 221.95A7 7 0 0 0 7 224H217A7 7 0 0 0 221.95 221.95L172 172Z';

/** The ground of the middle, the lines between its four sides, and the lit side of the player whose turn it is. */
export function Look({ active }: { active: Position | null }) {
  const look = useLook();
  return (
    <>
      <img className="look" src={pictureOf(look)} alt="" draggable={false} />
      <span className={`middle-ground ${look.centre}`} />
      <svg className="parts" viewBox="0 0 224 224" aria-hidden>
        <defs>
          <radialGradient id="seam" gradientUnits="userSpaceOnUse" cx="112" cy="112" r="158">
            <stop offset="0.54" stopColor="#c9a258" stopOpacity="0" />
            <stop offset="0.8" stopColor="#c9a258" stopOpacity="0.6" />
          </radialGradient>
        </defs>
        <rect className="shade" width="224" height="224" rx="7" />
        <path className="seams" d="M3 3L52 52M221 3L172 52M3 221L52 172M221 221L172 172" />
        {active && <path className={`lit ${active}`} d={SIDE} />}
      </svg>
    </>
  );
}
