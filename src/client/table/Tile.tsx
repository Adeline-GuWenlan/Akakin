import type { CSSProperties } from 'react';
import { isSpecial, kindName, kindOf, type Kind, type TileId } from '../../engine/tiles';

/** One image per face. The special tiles have their own. `docs/ASSETS.md` says where they come from. */
const IMAGES = import.meta.glob<string>('../tiles/*.svg', { eager: true, query: '?url', import: 'default' });
const image = (name: string) => IMAGES[`../tiles/${name}.svg`]!;

const SUITS: Record<string, string> = { m: 'man', p: 'pin', s: 'sou' };
const HONORS = ['East', 'South', 'West', 'North', 'Haku', 'Hatsu', 'Chun'];
const SPECIAL_HONORS: Record<string, string> = {
  '4zg': 'Golden Pei',
  '5zr': 'Shiro Pocchi',
  '6zg': 'Golden Hatsu',
  '7zr': 'Aka Chun',
};
const COLORS: Record<string, string> = { r: 'Red ', g: 'Gold ', x: 'Prismatic ' };

export function kindLabel(kind: Kind): string {
  const [rank, suit] = kindName(kind) as unknown as [string, string];
  return suit === 'z' ? HONORS[Number(rank) - 1]! : `${rank} ${SUITS[suit]}`;
}

export const tileLabel = (tile: TileId): string =>
  SPECIAL_HONORS[tile] ?? (COLORS[tile[2]!] ?? '') + kindLabel(kindOf(tile));

/** A tile's face. `kind` shows the ordinary face of a kind, for waits and for what a wild tile stands for. */
export function Tile({ tile, kind, className = '' }: { tile?: TileId; kind?: Kind; className?: string }) {
  const label = tile ? tileLabel(tile) : kindLabel(kind!);
  const name = tile && isSpecial(tile) ? tile : kindName(tile ? kindOf(tile) : kind!);
  return (
    <span className={`tile ${className}`} data-tile={tile} data-kind={tile ? undefined : name}>
      <img src={image(name)} alt={label} title={label} draggable={false} />
    </span>
  );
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
