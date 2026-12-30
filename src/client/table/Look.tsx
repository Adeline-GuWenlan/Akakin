import { useContext } from 'react';
import type { Position } from '../../shared/seats';
import { pictureOf, useLook } from '../look';
import { PhoneContext, middleLines, type PhoneSizes } from './phone';

// All in pixels of the middle, which is 224 wide. From the edge inwards: a frame of 21 for the sticks, with a corner of 46 for each
// wind, then a ring of 31 for the numbers, then the panel in the centre, which is in look.css.
const RING = 'M46 21H178L203 46V178L178 203H46L21 178V46Z';
const CORNER = 'M0 178V217A7 7 0 0 0 7 224H46V203L21 178Z';
const SIDE = 'M52 172H172L190.5 190.5L178 203H46L33.5 190.5Z';

/** The ground of the middle with its parts, the lit side of the player whose turn it is, and the red corner of the dealer. */
export function Look({ active, dealer }: { active: Position | null; dealer: Position }) {
  const look = useLook();
  const phone = useContext(PhoneContext);
  return (
    <>
      <img className="look" src={pictureOf(look)} alt="" draggable={false} />
      <span className={`middle-ground ${look.centre}`} />
      {phone ? (
        <WideParts sizes={phone.sizes} active={active} dealer={dealer} />
      ) : (
        <svg className="parts" viewBox="0 0 224 224" aria-hidden>
          <path className="ring" d={RING} />
          {(['bottom', 'right', 'top', 'left'] as const).map((side) => (
            <path key={side} className={`corner ${side}${side === dealer ? ' dealer' : ''}`} d={CORNER} />
          ))}
          {active && <path className={`lit ${active}`} d={SIDE} />}
        </svg>
      )}
    </>
  );
}

type Point = readonly [number, number];
const shape = (points: readonly Point[]) => `M${points.map(([x, y]) => `${x} ${y}`).join('L')}Z`;

/** The same parts for a phone, where the middle is wider than it is high. */
function WideParts({ sizes, active, dealer }: { sizes: PhoneSizes; active: Position | null; dealer: Position }) {
  const { width: w, height: h } = sizes.middle;
  const { frame: f, ring, sideRing, corner: c } = middleLines(sizes);
  // Each is drawn in the lower left quarter, or for the left and the lower side, and mirrored for the others.
  const left = (points: readonly Point[]) => points.map(([x, y]): Point => [w - x, y]);
  const up = (points: readonly Point[]) => points.map(([x, y]): Point => [x, h - y]);
  const slant: Point = [(f + c) / 2, h - (f + c) / 2];
  const wind: Point[] = [[0, h - c], [0, h], [c, h], [c, h - f], [f, h - c]];
  const low: Point[] = [[f + ring, h - f - ring], slant, [c, h - f]];
  const lower = [...low, ...left(low).reverse()];
  // A side starts lower on the slant, so that long numbers above and below it stay clear.
  const beside: Point[] = [[f + sideRing, h - f - ring - 1], [(3 * f + c) / 4, h - (f + 3 * c) / 4], [f, h - c]];
  const sideways = [...beside, ...up(beside).reverse()];
  const cut: Point[] = [[f, h - c], [c, h - f]];
  const corners = { bottom: wind, right: left(wind), top: left(up(wind)), left: up(wind) };
  const sides = { bottom: lower, right: left(sideways), top: up(lower), left: sideways };
  return (
    <svg className="parts" viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <path className="ring" d={shape([...cut, ...left(cut).reverse(), ...left(up(cut)), ...up(cut).reverse()])} />
      {(['bottom', 'right', 'top', 'left'] as const).map((side) => (
        <path key={side} className={`corner ${side}${side === dealer ? ' dealer' : ''}`} d={shape(corners[side])} />
      ))}
      {active && <path className={`lit ${active}`} d={shape(sides[active])} />}
    </svg>
  );
}
