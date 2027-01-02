import { Brush } from './Brush';
import { tileSize } from './Tile';

/**
 * The sign beside your own hand while you are furiten: 振聴, from top to bottom. It is the same for a discard of your own, for a missed
 * win and for one after a riichi, and it names no tile. `size` is the width of a tile in your hand.
 */
export const Furiten = ({ size }: { size: number }) => (
  <div className="furiten" role="img" aria-label="Furiten" data-testid="furiten" style={tileSize(size)}>
    <Brush text="振聴" />
  </div>
);
