import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { Meld } from '../../engine/scoring/types';
import { isSpecial, sortTiles, type Kind, type TileId } from '../../engine/tiles';
import type { PlayerView } from '../../engine/view';
import { kindLabel, roundLabel } from '../../shared/names';
import { nameOf, type RoomView, type TableView } from '../../shared/protocol';
import { SEATS, positionOf, type Seat } from '../../shared/seats';
import type { Session, SessionState } from '../session';
import { NewLinkButton, SeatLinkPanel } from '../ShareLink';
import { FinalScreen } from './Final';
import { Hand } from './Hand';
import { ResultScreen } from './Result';
import { Back, PointedKind, Tile, kindAt, tileSize } from './Tile';
import { CALLS, count, points } from './labels';
import { lying, type RiverTile } from './river';

const WIDTH = 1280;
const HEIGHT = 720;

export interface TableProps {
  session: Session;
  state: SessionState;
  room: RoomView;
  table: TableView;
}

/** The whole table is laid out for 1280×720 and scaled as one piece, so nothing can overlap in a larger window. */
export function Table(props: TableProps) {
  const { session, state, room, table } = props;
  const scale = useScale();
  useTitle(room, table);
  const [pointed, setPointed] = useState<Kind | null>(null);
  const latest = table.events.list.findLast((event) => event.type === 'discard');
  return (
    <div className="viewport">
      <section
        className="stage"
        style={{ transform: `translate(-50%, -50%) scale(${scale})` }}
        data-testid={room.phase}
        data-you={table.you}
        aria-label="Mahjong table"
        onPointerOver={(event) => setPointed(kindAt(event.target))}
        onPointerLeave={() => setPointed(null)}
      >
        <PointedKind value={pointed}>
          <HandInfo table={table} />
          <Centre room={room} table={table} />
          {SEATS.map((seat) => (
            <SeatArea key={seat} room={room} table={table} seat={seat} latest={latest?.type === 'discard' ? latest.tile : null} />
          ))}
          {SEATS.map((seat) => (
            <Plate key={seat} {...props} seat={seat} />
          ))}
          {!table.result && <Hand key={table.shuffleId} session={session} state={state} room={room} table={table} />}
          <Banners table={table} />
          {table.result && !table.final && <ResultScreen key={table.shuffleId} {...props} result={table.result} />}
          {table.final && <FinalScreen {...props} final={table.final} />}
          <SeatLinkPanel session={session} state={state} room={room} />
          <Messages session={session} state={state} />
        </PointedKind>
      </section>
    </div>
  );
}

function useScale(): number {
  const measure = () => Math.min(innerWidth / WIDTH, innerHeight / HEIGHT);
  const [scale, setScale] = useState(measure);
  useEffect(() => {
    const update = () => setScale(measure());
    addEventListener('resize', update);
    return () => removeEventListener('resize', update);
  }, []);
  return scale;
}

/** Four windows look alike in a task bar, so each title names its player, and marks an open decision. */
function useTitle(room: RoomView, table: TableView): void {
  const title = `${table.decision ? '● ' : ''}${nameOf(room, table.you)} – Akakin Mahjong`;
  useEffect(() => {
    document.title = title;
    return () => void (document.title = 'Akakin Mahjong');
  }, [title]);
}

function HandInfo({ table }: { table: TableView }) {
  return (
    <section className="hand-info" aria-label="Hand">
      <h2>{roundLabel(table.round, table.dealer)}</h2>
      <p>
        <span data-testid="honba">{count(table.honba, 'honba', 'honba')}</span>
        <span className="sticks" data-testid="bets">
          <i className="stick" aria-hidden /> {count(table.bets, 'riichi stick')}
        </span>
      </p>
      <ShuffleId table={table} />
      <Indicators tiles={table.doraIndicators} label="Dora indicators" />
    </section>
  );
}

/** Names the order of this hand's tiles. `npm run shuffles -- <id>` prints that order once the hand is over. */
export const ShuffleId = ({ table }: { table: TableView }) => (
  <span className="shuffle-id" title="npm run shuffles -- <id> prints the order of these tiles after the hand">
    Shuffle <code data-testid="shuffle-id">{table.shuffleId}</code>
  </span>
);

/** Five places, as in the dead wall. The ones not turned over yet stay face down. */
export function Indicators({ tiles, label }: { tiles: readonly TileId[]; label: string }) {
  return (
    <div className="indicators" role="group" aria-label={label} style={tileSize(34)}>
      <span className="caption">{label}</span>
      <span className="tiles">
        {Array.from({ length: 5 }, (_, i) => (tiles[i] ? <Tile key={i} tile={tiles[i]} /> : <Back key={i} />))}
      </span>
    </div>
  );
}

function Centre({ room, table }: { room: RoomView; table: TableView }) {
  return (
    <section className="centre-box" aria-label="Wall and winds">
      {table.players.map(
        ({ seat, stick }) =>
          stick && (
            <i
              key={seat}
              className={`stick bet ${positionOf(table.you, seat)}`}
              role="img"
              aria-label={`Riichi stick of ${nameOf(room, seat)}`}
              data-testid={`stick-${seat}`}
            />
          ),
      )}
      {table.players.map(({ seat, wind }) => (
        <span
          key={seat}
          className={`edge ${positionOf(table.you, seat)}${table.active === seat ? ' active' : ''}`}
          data-testid={`wind-${seat}`}
          data-active={table.active === seat}
        >
          {kindLabel(wind)}
        </span>
      ))}
      <p className="remaining">
        <strong data-testid="remaining">{table.remaining}</strong>
        <span>tiles left</span>
      </p>
    </section>
  );
}

// --- One seat's side of the table, turned towards its player ---

function SeatArea({ room, table, seat, latest }: { room: RoomView; table: TableView; seat: Seat; latest: TileId | null }) {
  const player = table.players[seat]!;
  const position = positionOf(table.you, seat);
  return (
    <div className={`seat-area ${position}`} data-testid={`area-${seat}`} data-position={position}>
      <River tiles={lying(player.discards)} latest={latest} label={`${nameOf(room, seat)}: discards`} />
      {position !== 'bottom' && (
        <div className="strip">
          <Concealed player={player} label={`${nameOf(room, seat)}: hand`} />
          <Melds player={player} width={30} label={`${nameOf(room, seat)}: melds`} />
        </div>
      )}
    </div>
  );
}

/** What an Open Riichi shows lies in the middle, wherever it is in the real hand. An odd back more lies on the right. */
function Concealed({ player, label }: { player: PlayerView; label: string }) {
  const shown = player.shown ?? [];
  const backs = Array.from({ length: player.concealedCount - shown.length }, (_, i) => <Back key={i} />);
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

/** The called tile lies sideways, on the side of the player who discarded it. */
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
    const called = (
      <span key="called" className="called-stack">
        {added && <Tile tile={added} className="sideways" />}
        <Tile tile={meld.called!} className="sideways" />
      </span>
    );
    const source = (meld.from! - seat + 4) % 4;
    const at = source === 3 ? 0 : source === 2 ? 1 : own.length;
    tiles = sortTiles(own).map((tile) => <Tile key={tile} tile={tile} />);
    tiles.splice(at, 0, called);
  }
  return (
    <span className="meld" data-meld={meld.type}>
      {tiles}
    </span>
  );
}

/** Name, points and chips. Always upright, whatever side of the table the player sits on. */
function Plate({ session, state, room, table, seat }: TableProps & { seat: Seat }) {
  const player = table.players[seat]!;
  const { connected, newLinks } = room.seats[seat]!;
  return (
    <article
      className={`plate ${positionOf(table.you, seat)}${table.active === seat ? ' active' : ''}`}
      data-testid={`plate-${seat}`}
    >
      <h3>
        <span className="wind-tag">{kindLabel(player.wind)}</span>
        <span className="player-name">{nameOf(room, seat)}</span>
        {!connected && <span className="offline-tag">Offline</span>}
      </h3>
      <p>
        <strong className="points">{points(player.points)}</strong>
        <span className="chips">
          <i className="chip" aria-hidden /> {count(player.chips, 'chip')}
        </span>
      </p>
      {newLinks > 0 && <p className="link-tag">New link by the host</p>}
      <NewLinkButton session={session} state={state} room={room} seat={seat} />
      {player.riichi && (
        <p className={`riichi-tag ${player.riichi}`}>{player.riichi === 'open' ? 'Open Riichi' : 'Riichi'}</p>
      )}
    </article>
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

function Messages({ session, state }: { session: Session; state: SessionState }) {
  const { notice, online } = state;
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => session.dismissNotice(), 4000);
    return () => clearTimeout(timer);
  }, [notice, session]);
  return (
    <div className="messages">
      {!online && <p role="status">Reconnecting… The clock goes on. If it takes long, ask the host for a new link.</p>}
      {notice && <p role="alert">{notice}</p>}
    </div>
  );
}
