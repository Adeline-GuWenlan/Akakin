import { createContext, useContext, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { isSpecial, kindName, kindOf, type Kind, type TileId } from '../../engine/tiles';
import { kindLabel, tileLabel } from '../../shared/names';

/** One image per face. The special tiles have their own. `docs/ASSETS.md` says where they come from. */
const IMAGES = import.meta.glob<string>('../tiles/*.svg', { eager: true, query: '?url', import: 'default' });
/**
 * All of them are loaded and decoded with the page, long before the first hand, and are never let go. A picture that is asked
 * for only when its tile appears leaves the tile blank for as long as the way to the server takes.
 */
const PICTURES = new Map(
  Object.entries(IMAGES).map(([path, url]) => {
    const picture = new Image();
    picture.src = url;
    // One that fails is asked for again when its tile appears.
    picture.decode().catch(() => {});
    return [path, picture];
  }),
);
const image = (name: string) => PICTURES.get(`../tiles/${name}.svg`)!.src;

/** The kind under the pointer, or null. All visible tiles of that kind light up, whatever their color. */
export const PointedKind = createContext<Kind | null>(null);

/** The kinds that are dora, unless the player has switched their light off. */
export const ShinyKinds = createContext<readonly Kind[]>([]);

/** A tile's face. `kind` shows the ordinary face of a kind, for what a wild tile stands for. */
export function Tile({ tile, kind, className = '' }: { tile?: TileId; kind?: Kind; className?: string }) {
  const face = tile ? kindOf(tile) : kind!;
  const label = tile ? tileLabel(tile) : kindLabel(face);
  const name = tile && isSpecial(tile) ? tile : kindName(face);
  const alike = useContext(PointedKind) === face;
  const shiny = useContext(ShinyKinds).includes(face);
  return (
    <span className={`tile ${className}${alike ? ' alike' : ''}`} data-tile={tile} data-kind={tile ? undefined : name} data-face={face}>
      <img src={image(name)} alt={label} title={label} decoding="sync" draggable={false} />
      {shiny && <Shine />}
    </span>
  );
}

/** The light that passes over a dora. All of them count from the moment when the page opened, so that it passes over all at once. */
function Shine() {
  const light = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    for (const animation of light.current!.getAnimations({ subtree: true })) animation.startTime = 0;
  }, []);
  return <span ref={light} className="shine" aria-hidden />;
}

/** The kind of the face-up tile that an event happened on. A tile of your own hand takes a finger beside it too. */
export function kindAt(target: EventTarget): Kind | null {
  const element = target instanceof Element ? target : null;
  const face = (element?.closest<HTMLElement>('.tile') ?? element?.closest('.own-tile')?.querySelector<HTMLElement>('.tile'))?.dataset.face;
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
