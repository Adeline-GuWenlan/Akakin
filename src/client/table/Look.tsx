import type { Position } from '../../shared/seats';
import { pictureOf, useLook } from '../look';

// All in pixels of the middle, which is 224 wide. From the edge inwards: a frame of 21 for the sticks, with a corner of 46 for each
// wind, then a ring of 31 for the numbers, then the panel in the centre, which is in look.css.
const RING = 'M46 21H178L203 46V178L178 203H46L21 178V46Z';
const CORNER = 'M0 178V217A7 7 0 0 0 7 224H46V203L21 178Z';
// A trapezoid with its long side at the frame, between the corners
const SIDE = 'M58 172H166L178 203H46Z';

/** The ground of the middle with its parts, the lit side of the player whose turn it is, and the red corner of the dealer. */
export function Look({ active, dealer }: { active: Position | null; dealer: Position }) {
  const look = useLook();
  return (
    <>
      <img className="look" src={pictureOf(look)} alt="" draggable={false} />
      <span className={`middle-ground ${look.centre}`} />
      <svg className="parts" viewBox="0 0 224 224" aria-hidden>
        <path className="ring" d={RING} />
        {(['bottom', 'right', 'top', 'left'] as const).map((side) => (
          <path key={side} className={`corner ${side}${side === dealer ? ' dealer' : ''}`} d={CORNER} />
        ))}
        {active && <path className={`lit ${active}`} d={SIDE} />}
      </svg>
    </>
  );
}
