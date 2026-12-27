import { createContext, useContext, type CSSProperties } from 'react';
import { isSpecial, kindName, kindOf, type Kind, type TileId } from '../../engine/tiles';
import { kindLabel, tileLabel } from '../../shared/names';

/** One image per face. The special tiles have their own. `docs/ASSETS.md` says where they come from. */
const IMAGES = import.meta.glob<string>('../tiles/*.svg', { eager: true, query: '?url', import: 'default' });
const image = (name: string) => IMAGES[`../tiles/${name}.svg`]!;

/** The kind under the pointer, or null. All visible tiles of that kind light up, whatever their color. */
export const PointedKind = createContext<Kind | null>(null);

/** A tile's face. `kind` shows the ordinary face of a kind, for waits and for what a wild tile stands for. */
export function Tile({ tile, kind, className = '' }: { tile?: TileId; kind?: Kind; className?: string }) {
  const face = tile ? kindOf(tile) : kind!;
  const label = tile ? tileLabel(tile) : kindLabel(face);
  const name = tile && isSpecial(tile) ? tile : kindName(face);
  const alike = useContext(PointedKind) === face;
  return (
    <span className={`tile ${className}${alike ? ' alike' : ''}`} data-tile={tile} data-kind={tile ? undefined : name} data-face={face}>
      <img src={image(name)} alt={label} title={label} draggable={false} />
    </span>
  );
}

/** The kind of the face-up tile that an event happened on. */
export function kindAt(target: EventTarget): Kind | null {
  const face = target instanceof Element ? target.closest<HTMLElement>('.tile')?.dataset.face : undefined;
  return face === undefined ? null : Number(face);
}

export const Back = ({ className = '' }: { className?: string }) => <span className={`tile back ${className}`} aria-hidden />;

export function Tiles({ tiles, label }: { tiles: readonly TileId[]; label?: string }) {
  return (
    <span className="tiles" role={label ? 'group' : undefined} aria-label={label}>
      {tiles.map((tile) => (
        <Tile key={tile} tile={tile} />
      ))}
    </span>
  );
}

/** The width of all tiles inside. Everything else about a tile follows from it. */
export const tileSize = (width: number) => ({ '--w': `${width}px` }) as CSSProperties;
