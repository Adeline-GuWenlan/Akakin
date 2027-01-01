import { useContext } from 'react';
import { kindName, type Kind } from '../../engine/tiles';
import { kindLabel } from '../../shared/names';
import { image, tileSize } from './Tile';
import { PhoneContext } from './phone';

interface Place {
  width: number;
  height: number;
  /** The largest tile */
  most: number;
}

/** Under the switches, on the left of your hand */
const DESK: Place = { width: 238, height: 82, most: 34 };
const GAP = 1;
/** The height of the word on a phone */
const WORD = 13;

/** As few rows as give the largest tiles. Thirteen Orphans can wait for 13 kinds, and no hand for more. */
function rowsOf(kinds: number, { width, height, most }: Place): { columns: number; tile: number } {
  let best = { columns: kinds, tile: 0 };
  for (const rows of [1, 2, 3]) {
    const columns = Math.ceil(kinds / rows);
    const tile = Math.min(most, (width + GAP) / columns - GAP, (((height + GAP) / rows - GAP) * 3) / 4);
    if (tile > best.tile) best = { columns, tile };
  }
  return best;
}

/**
 * What you wait for while you are furiten, in dim grey beside your hand. These are faces and no tiles of the table: they have no id,
 * nobody can press them, and they neither shine nor light up with the tile under the pointer, which shows the copies that are out.
 */
export function Furiten({ kinds }: { kinds: readonly Kind[] }) {
  const phone = useContext(PhoneContext)?.sizes;
  // On a phone, the only free place is below your name. More than four kinds need the height of the word for a second row.
  const word = !phone || kinds.length <= 4;
  const place = phone ? { width: phone.handLeft - 12, height: phone.height - phone.handTop - 24 - (word ? WORD : 0), most: phone.river } : DESK;
  const { columns, tile } = rowsOf(kinds.length, place);
  return (
    <div className="furiten" role="img" aria-label={`Furiten: ${kinds.map(kindLabel).join(', ')}`} data-testid="furiten" style={tileSize(tile)}>
      {word && <span className="caption">Furiten</span>}
      <span className="waits" style={{ gridTemplateColumns: `repeat(${columns}, auto)`, gap: GAP }}>
        {kinds.map((kind) => (
          <span key={kind} className="tile">
            <img src={image(kindName(kind))} alt="" draggable={false} />
          </span>
        ))}
      </span>
    </div>
  );
}
