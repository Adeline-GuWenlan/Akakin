import type { Position } from '../../shared/seats';

const PICTURES = import.meta.glob<string>('./looks/*.webp', { eager: true, query: '?url', import: 'default' });
/** `scripts/looks.mjs` draws the pictures. */
const LOOK = 'pine-bough';

/** The ground of the middle, and the lit side of the player whose turn it is. */
export function Look({ active }: { active: Position | null }) {
  return (
    <>
      <img className="look" src={PICTURES[`./looks/${LOOK}.webp`]} alt="" draggable={false} />
      {active && <i className={`lit side ${active}`} />}
    </>
  );
}
