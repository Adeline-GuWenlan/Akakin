import { useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Meld } from '../../engine/scoring/types';
import { doraFrom, isSpecial, sortTiles, type Kind, type TileId } from '../../engine/tiles';
import type { PlayerView } from '../../engine/view';
import { roundLabel } from '../../shared/names';
import { nameOf, type RoomView, type TableView } from '../../shared/protocol';
import { SEATS, positionOf, type Seat } from '../../shared/seats';
import { useLook } from '../look';
import { AiStopped, aiStopped } from '../Ai';
import type { Session, SessionState } from '../session';
import { SeatLinkPanel } from '../ShareLink';
import { FinalScreen } from './Final';
import { Hand } from './Hand';
import { Middle, Player } from './Middle';
import { ResultScreen } from './Result';
import { Back, PointedKind, ShinyKinds, Tile, kindAt, tileSize } from './Tile';
import { Moves } from './Moves';
import { CALLS, count } from './labels';
import { PhoneContext, arrange, meldLength, phoneStyle, riverTile, useFit, type Fit, type Laid, type Phone } from './phone';
import { lying, type RiverTile } from './river';
import { useBrowserZoom, useZoom } from './zoom';

export interface TableProps {
  session: Session;
  state: SessionState;
  room: RoomView;
  table: TableView;
}

/**
 * The whole table is laid out for 1280×720 and scaled as one piece, so nothing can overlap in a larger window. A phone has
 * other sizes and places for the same things, in phone.ts and phone.css.
 */
export function Table(props: TableProps) {
  const { session, state, room, table } = props;
  const zoomed = useBrowserZoom();
  const { fit, safe } = useFit();
  const viewport = useRef<HTMLDivElement>(null);
  useZoom(viewport, fit.phone !== null && !zoomed);
  const phone = fit.phone && phoneOf(fit.phone, table);
  useTitle(room, table);
  const [pointed, setPointed] = useState<Kind | null>(null);
  const latest = table.events.list.findLast((event) => event.type === 'discard');
  const { shiny } = useLook();
  const dora = shiny === 'on' ? table.doraIndicators.map(doraFrom) : [];
  return (
    <div
      ref={viewport}
      className={`viewport${fit.phone ? ' small' : ''}${zoomed ? ' zoomed' : ''}`}
      onContextMenu={noMenu}
      // A second finger comes to look closer (zoom.ts), and lights nothing.
      onPointerOver={(event) => (event.pointerType !== 'touch' || event.isPrimary) && setPointed(kindAt(event.target))}
      // A finger leaves with every tap. The light stays until the next one.
      onPointerLeave={(event) => event.pointerType !== 'touch' && setPointed(null)}
    >
      <div className="safe" ref={safe}>
        <section
          className={`stage${phone ? ' phone' : ''}`}
          style={{ ...(phone && phoneStyle(phone)), transform: `translate(-50%, -50%) scale(${fit.scale})` }}
          data-testid={room.phase}
          data-you={table.you}
          aria-label="Mahjong table"
        >
          <PhoneContext value={phone}>
            <PointedKind value={pointed}>
              <HandInfo table={table} />
              <Middle room={room} table={table} />
              <ShinyKinds value={dora}>
                {SEATS.map((seat) => (
                  <SeatArea key={seat} room={room} table={table} seat={seat} latest={latest?.type === 'discard' ? latest.tile : null} />
                ))}
                {SEATS.map((seat) => (
                  <Player key={seat} {...props} seat={seat} />
                ))}
                {!table.result && <Hand key={table.shuffleId} session={session} state={state} room={room} table={table} />}
              </ShinyKinds>
              <Banners table={table} />
              <Moves table={table} online={state.online} phone={phone !== null} />
              {table.result && !table.final && <ResultScreen key={table.shuffleId} {...props} result={table.result} />}
              {table.final && <FinalScreen {...props} final={table.final} />}
              <SeatLinkPanel session={session} state={state} room={room} />
              <Messages session={session} state={state} room={room} />
            </PointedKind>
          </PhoneContext>
        </section>
      </div>
    </div>
  );
}

function phoneOf(size: NonNullable<Fit['phone']>, table: TableView): Phone {
  const at = (position: string) => table.players.find(({ seat }) => positionOf(table.you, seat) === position)!;
  return arrange(size, { left: at('left'), top: at('top'), right: at('right') });
}

/** A long press is no wish for a menu. With a mouse, the right button works as everywhere. */
const noMenu = (event: { nativeEvent: MouseEvent; preventDefault: () => void }) => {
  if ((event.nativeEvent as globalThis.PointerEvent).pointerType === 'touch') event.preventDefault();
};

/** Four windows look alike in a task bar, so each title names its player, and marks an open decision. */
function useTitle(room: RoomView, table: TableView): void {
  const title = `${table.decision ? '● ' : ''}${nameOf(room, table.you)} – Akakin Mahjong`;
  useEffect(() => {
    document.title = title;
    return () => void (document.title = 'Akakin Mahjong');
  }, [title]);
}

function HandInfo({ table }: { table: TableView }) {
  const phone = useContext(PhoneContext);
  return (
    <div className="hand-info">
      <Indicators tiles={table.doraIndicators} label="Dora indicators" width={phone?.sizes.dora ?? 44} spoken />
      <p className="honba" data-testid="honba">
        {count(table.honba, 'honba', 'honba')}
      </p>
      <h2 className="spoken">{roundLabel(table.round, table.dealer)}</h2>
      <p className="spoken">
        <ShuffleId table={table} />
      </p>
    </div>
  );
}

/** Names the order of this hand's tiles. `npm run shuffles -- <id>` prints that order once the hand is over. */
export const ShuffleId = ({ table }: { table: TableView }) => (
  <span className="shuffle-id" title="npm run shuffles -- <id> prints the order of these tiles after the hand">
    Shuffle <code data-testid="shuffle-id">{table.shuffleId}</code>
  </span>
);

/** Five places, as in the dead wall. The ones not turned over yet stay face down. */
export function Indicators({ tiles, label, width = 34, spoken = false }: { tiles: readonly TileId[]; label: string; width?: number; spoken?: boolean }) {
  return (
    <div className="indicators" role="group" aria-label={label} style={tileSize(width)}>
      {!spoken && <span className="caption">{label}</span>}
      <span className="tiles">
        {Array.from({ length: 5 }, (_, i) => (tiles[i] ? <Tile key={i} tile={tiles[i]} /> : <Back key={i} />))}
      </span>
    </div>
  );
}

// --- One seat's side of the table, turned towards its player ---

function SeatArea({ room, table, seat, latest }: { room: RoomView; table: TableView; seat: Seat; latest: TileId | null }) {
  const player = table.players[seat]!;
  const position = positionOf(table.you, seat);
  const phone = useContext(PhoneContext);
  const laid = phone && position !== 'bottom' ? phone.laid[position] : null;
  const river = lying(player.discards);
  return (
    <div className={`seat-area ${position}`} data-testid={`area-${seat}`} data-position={position} style={phone ? tileSize(riverTile(phone.sizes, river.length)) : undefined}>
      <River tiles={river} latest={latest} label={`${nameOf(room, seat)}: discards`} />
      {position !== 'bottom' && (
        <div className="strip" style={laid ? ({ left: laid.left, width: laid.length, '--strip-left': `${laid.left}px` } as CSSProperties) : undefined}>
          <Concealed player={player} laid={laid} label={`${nameOf(room, seat)}: hand`} />
          <Melds player={player} width={laid?.tile ?? (position === 'top' ? 30 : sideMelds(player))} label={`${nameOf(room, seat)}: melds`} />
        </div>
      )}
    </div>
  );
}

/** At the sides, a row with three or four kans has smaller ones, so that it ends above your prompt, also with a drawn tile. */
function sideMelds({ melds, concealedCount }: PlayerView): number {
  const length = (tile: number) => melds.reduce((sum, meld) => sum + 5 + meldLength(meld, tile), 0);
  const room = 540 - 25 * concealedCount - 39 - length(0);
  return Math.min(30, Math.floor(room / (length(1) - length(0))));
}

/** What an Open Riichi shows lies in the middle, wherever it is in the real hand. An odd back more lies on the right. */
function Concealed({ player, laid, label }: { player: PlayerView; laid: Laid | null; label: string }) {
  const shown = player.shown ?? [];
  const backs = Array.from({ length: player.concealedCount - shown.length }, (_, i) => <Back key={i} />);
  // On a phone the backs are too thin to have tiles between them. The shown ones lie beside the row, which says as little about their place.
  if (laid) {
    return (
      <span className="backs" role="group" aria-label={label} data-testid={`concealed-${player.seat}`}>
        <span className="row-of-backs">
          {backs}
          {player.hasDrawn && <Back className="drawn" />}
        </span>
        {shown.length > 0 && (
          <span className="laid" style={tileSize(laid.tile)}>
            {shown.map((tile) => (
              <Tile key={tile} tile={tile} className="open" />
            ))}
          </span>
        )}
      </span>
    );
  }
  const middle = Math.floor(backs.length / 2);
  // As large as a river's, unless the row with its closed kans would then reach the prompt of the player next to it.
  const kans = player.melds.length;
  const room = 455 - 25 * backs.length - (kans && 7 + 128 * kans);
  const width = Math.max(24, Math.min(32, Math.floor(room / shown.length) - 1));
  return (
    <span className="backs" role="group" aria-label={label} style={{ ...tileSize(24), '--open': `${width}px` } as CSSProperties} data-testid={`concealed-${player.seat}`}>
      {backs.slice(0, middle)}
      {shown.map((tile) => (
        <Tile key={tile} tile={tile} className="open" />
      ))}
      {backs.slice(middle)}
      {player.hasDrawn && <Back className="drawn" />}
    </span>
  );
}

export function River({ tiles, latest, label }: { tiles: readonly RiverTile[]; latest: TileId | null; label: string }) {
  const rows = Array.from({ length: Math.ceil(tiles.length / 6) }, (_, i) => tiles.slice(i * 6, i * 6 + 6));
  return (
    <ol className={`river${rows.length > 4 ? ' long' : ''}`} aria-label={label}>
      {rows.map((row, i) => (
        <li key={i} className="river-row">
          {row.map(({ tile, sideways }) => (
            <Tile key={tile} tile={tile} className={[sideways && 'sideways', tile === latest && 'latest'].filter(Boolean).join(' ')} />
          ))}
        </li>
      ))}
    </ol>
  );
}

/** The first meld lies at the far right, and each later one to the left of it, next to the hand. */
export function Melds({ player, width, label }: { player: Pick<PlayerView, 'seat' | 'melds'>; width: number; label: string }) {
  if (player.melds.length === 0) return null;
  return (
    <span className="melds" role="group" aria-label={label} style={tileSize(width)}>
      {player.melds.toReversed().map((meld) => (
        <MeldTiles key={meld.tiles[0]} meld={meld} seat={player.seat} />
      ))}
    </span>
  );
}

/** The called tile lies sideways, on the side of the player who discarded it. The one that makes a pon a kan lies on top of it, sideways too. */
function MeldTiles({ meld, seat }: { meld: Meld; seat: Seat }) {
  let tiles: ReactNode[];
  if (meld.type === 'ankan') {
    // Two ordinary tiles are turned over, as usual for a closed kan. Special ones always stay visible.
    const [first, last] = meld.tiles.filter((tile) => !isSpecial(tile)).slice(-2);
    const middle = meld.tiles.filter((tile) => tile !== first && tile !== last);
    tiles = [
      <Back key="first" />,
      ...middle.map((tile) => <Tile key={tile} tile={tile} />),
      ...(last ? [<Back key="last" />] : []),
    ];
  } else {
    const added = meld.type === 'kakan' ? meld.tiles.at(-1)! : null;
    const own = meld.tiles.filter((tile) => tile !== meld.called && tile !== added);
    const source = (meld.from! - seat + 4) % 4;
    const at = source === 3 ? 0 : source === 2 ? 1 : own.length;
    tiles = sortTiles(own).map((tile) => <Tile key={tile} tile={tile} />);
    tiles.splice(at, 0, <Tile key="called" tile={meld.called!} className="sideways" />, ...(added ? [<Tile key="added" tile={added} className="sideways added" />] : []));
  }
  return (
    <span className="meld" data-meld={meld.type}>
      {tiles}
    </span>
  );
}

/** Calls and declarations, shown for a moment next to the player who made them. */
function Banners({ table }: { table: TableView }) {
  return (
    <div className="banners" role="status">
      {table.events.list.map((event, i) => {
        const text =
          event.type === 'riichi' ? (event.open ? 'Open Riichi' : 'Riichi') : event.type in CALLS ? CALLS[event.type as keyof typeof CALLS] : null;
        if (!text || !('seat' in event)) return null;
        return (
          <strong key={`${table.events.no}-${i}`} className={`banner ${positionOf(table.you, event.seat)}`}>
            {text}
          </strong>
        );
      })}
    </div>
  );
}

function Messages({ session, state, room }: { session: Session; state: SessionState; room: RoomView }) {
  const { notice, online } = state;
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => session.dismissNotice(), 4000);
    return () => clearTimeout(timer);
  }, [notice, session]);
  return (
    <div className="messages">
      {!online && <p role="status">Reconnecting… The clock goes on. If it takes long, ask the host for a new link.</p>}
      {aiStopped(room) && <AiStopped />}
      {notice && <p role="alert">{notice}</p>}
    </div>
  );
}
