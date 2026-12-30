import type { Position } from '../../shared/seats';
import { pictureOf, useLook } from '../look';

// All in pixels of the middle, which is 206 wide. From the edge inwards: a frame of 18 for the sticks, with a corner of 42 for each
// wind, then a ring of 28 for the numbers, then the panel in the centre.
const RING = 'M42 18H164L188 42V164L164 188H42L18 164V42Z';
const CORNER = 'M0 164V199A7 7 0 0 0 7 206H42V188L18 164Z';
const SIDE = 'M46 160H160L176 176L164 188H42L30 176Z';

/** The ground of the middle with its parts, the lit side of the player whose turn it is, and the red corner of the dealer. */
export function Look({ active, dealer }: { active: Position | null; dealer: Position }) {
  const look = useLook();
  return (
    <>
      <img className="look" src={pictureOf(look)} alt="" draggable={false} />
      <svg className="parts" viewBox="0 0 206 206" aria-hidden>
        <path className="ring" d={RING} />
        {(['bottom', 'right', 'top', 'left'] as const).map((side) => (
          <path key={side} className={`corner ${side}${side === dealer ? ' dealer' : ''}`} d={CORNER} />
        ))}
        {active && <path className={`lit ${active}`} d={SIDE} />}
        <rect className="panel" x="46" y="46" width="114" height="114" rx="5" />
      </svg>
    </>
  );
}
