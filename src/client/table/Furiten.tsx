import { tileSize } from './Tile';

/** Loaded with the page, so that the sign has its characters from the first moment. */
void document.fonts.load("16px 'Akakin Furiten'", '振聴');

/**
 * The sign beside your own hand while you are furiten: 振聴, from top to bottom. It is the same for a discard of your own, for a missed
 * win and for one after a riichi, and it names no tile. `size` is the width of a tile in your hand.
 */
export const Furiten = ({ size }: { size: number }) => (
  <div className="furiten" role="img" aria-label="Furiten" data-testid="furiten" style={tileSize(size)}>
    <span aria-hidden>振</span>
    <span aria-hidden>聴</span>
  </div>
);
