import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Action } from '../../engine/types';
import { sortTiles, type TileId } from '../../engine/tiles';
import { tileLabel } from '../../shared/names';
import { FREE_MS, type ClockView } from '../../shared/protocol';
import { decisionKey } from '../session';
import { Melds, type TableProps } from './Table';
import { SWITCHES, automatic, inPlace, loadAuto, offered, saveAuto, type Auto } from './auto';
import { Tile, Tiles, tileSize } from './Tile';

type Of<T extends Action['type']> = Extract<Action, { type: T }>;
type Meldable = Of<'chi' | 'pon' | 'kan' | 'ankan' | 'kakan'>;
type Riichi = 'riichi' | 'open';

/** What the player has started but not committed. It belongs to one decision and vanishes with it. */
interface Draft {
  key: string | null;
  selected: TileId | null;
  riichi: Riichi | null;
  choosing: 'Chi' | 'Pon' | 'Kan' | null;
}
/** Loaded with the page, so that the first offer does not wait for its pictures. */
const BUTTONS = import.meta.glob<string>('../buttons/*.svg', { eager: true, query: '?url', import: 'default' });
for (const url of Object.values(BUTTONS)) new Image().src = url;

const EMPTY = { selected: null, riichi: null, choosing: null };
/** Long enough to see the tile that is drawn and discarded, or won with. */
const AUTO_MS = 600;

/** Your own tiles and everything you can do now. It offers what the server listed and knows no other rules. */
export function Hand({ session, state, room, table }: TableProps) {
  const key = decisionKey(room);
  const open = state.online && key !== null && key !== state.answered;
  const [auto, setAuto] = useState(() => loadAuto(table.shuffleId));
  const answering = useAnswer(open ? automatic(auto, table.decision!.actions, table.drawn) : null, key, session);
  const asked = open && !answering;
  const actions = asked ? offered(auto, table.decision!.actions) : [];
  const [draft, setDraft] = useState<Draft>({ key, ...EMPTY });
  const { selected, riichi, choosing } = draft.key === key ? draft : EMPTY;
  const change = (next: Partial<Draft>) => setDraft({ key, selected, riichi, choosing, ...next });

  const cancellable = riichi !== null || choosing !== null || selected !== null;
  useEffect(() => {
    if (!cancellable) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDraft({ key, ...EMPTY });
    };
    addEventListener('keydown', cancel);
    return () => removeEventListener('keydown', cancel);
  }, [cancellable, key]);

  const toggle = (name: keyof Auto) => {
    const next = { ...auto, [name]: !auto[name] };
    saveAuto(table.shuffleId, next);
    setAuto(next);
  };
  const hand = useOrder(table.hand, auto.sort);

  const of = <T extends Action['type']>(...types: T[]) =>
    actions.filter((action): action is Of<T> => (types as string[]).includes(action.type));
  // After a riichi the hand is locked: the server discards what is drawn. Only a win or a closed kan is still a choice.
  const locked = table.players[table.you]!.riichi !== null;
  const passing = locked ? of('discard')[0] : undefined;
  const discardOf = (tile: TileId): Action | undefined => {
    if (locked) return undefined;
    if (!riichi) return of('discard').find((action) => action.tile === tile);
    return of('riichi').find((action) => action.tile === tile && action.open === (riichi === 'open'));
  };

  const click = (tile: TileId) => {
    const action = discardOf(tile);
    if (!action) return;
    if (selected === tile) session.answer(action);
    else change({ selected: tile, choosing: null });
  };

  const discarding = !locked && of('discard').length > 0;
  // Dim what cannot be chosen, but only where the player has a real choice among the rest.
  const restricted = discarding && (riichi !== null || !table.drawn);
  const shown = table.players[table.you]!.shown ?? [];
  const button = (tile: TileId, drawn = false) => {
    const open = shown.includes(tile);
    const legal = discardOf(tile) !== undefined;
    return (
      <button
        key={tile}
        type="button"
        className={`own-tile${drawn ? ' drawn' : ''}${selected === tile ? ' selected' : ''}${restricted && !legal ? ' barred' : ''}${open ? ' open' : ''}`}
        data-testid={drawn ? 'drawn' : undefined}
        // Not `disabled`: some browsers send no pointer events from there, and these tiles light up at any time.
        aria-disabled={!legal}
        tabIndex={legal ? undefined : -1}
        aria-pressed={selected === tile}
        aria-label={open ? `${tileLabel(tile)}, open to the others` : tileLabel(tile)}
        onClick={() => click(tile)}
      >
        <Tile tile={tile} />
      </button>
    );
  };

  const calls: [NonNullable<Draft['choosing']>, Meldable[]][] = [
    ['Chi', of('chi')],
    ['Pon', of('pon')],
    ['Kan', of('ankan', 'kakan', 'kan')],
  ];
  const variants = calls.find(([name]) => name === choosing)?.[1] ?? [];
  const simple = (type: Of<'tsumo' | 'ron' | 'nine-terminals' | 'pass'>['type'], text: string) =>
    of(type).length > 0 && <ActionButton look={type} text={text} onClick={() => session.answer({ type })} />;
  const declare = (kind: Riichi, text: string) =>
    of('riichi').some((action) => action.open === (kind === 'open')) && (
      <ActionButton look={kind === 'open' ? 'open-riichi' : 'riichi'} text={text} onClick={() => change({ riichi: kind, selected: null, choosing: null })} />
    );

  return (
    <>
      <div className="own-hand" role="group" aria-label="Your hand" data-testid="hand" style={tileSize(52)}>
        {hand.map((tile) => button(tile))}
        {table.drawn && button(table.drawn, true)}
      </div>
      <div className="own-melds">
        <Melds player={table.players[table.you]!} width={36} label="Your melds" />
      </div>
      <div className="switches" role="group" aria-label="Automatic play">
        {SWITCHES.map(([name, text, title]) => (
          <button key={name} type="button" role="switch" aria-checked={auto[name]} title={title} onClick={() => toggle(name)}>
            {text}
          </button>
        ))}
      </div>
      <div className="turn-status">
        {table.clock && table.decision && !answering && <Clock clock={table.clock} offset={state.clockOffset} />}
        {asked && <p className="prompt">{prompt()}</p>}
      </div>
      {variants.length > 0 && (
        <div className="chooser" role="group" aria-label={`Tiles for ${choosing}`} style={tileSize(38)}>
          <p>Which tiles do you use?</p>
          {variants.map((action) => {
            const tiles = action.type === 'kakan' ? [action.tile] : sortTiles(action.tiles);
            return (
              <button
                key={`${action.type}${tiles.join()}`}
                type="button"
                className="variant"
                aria-label={`${choosing} with ${tiles.map(tileLabel).join(', ')}`}
                onClick={() => session.answer(action)}
              >
                <Tiles tiles={tiles} />
              </button>
            );
          })}
        </div>
      )}
      <div className="actions" role="group" aria-label="Actions">
        {riichi || choosing ? (
          <ActionButton look="cancel" text="Cancel" onClick={() => change(EMPTY)} />
        ) : (
          <>
            {simple('tsumo', 'Tsumo')}
            {simple('ron', 'Ron')}
            {declare('riichi', 'Riichi')}
            {declare('open', 'Open Riichi')}
            {calls.map(
              ([name, options]) =>
                options.length > 0 && (
                  <ActionButton
                    key={name}
                    look={name.toLowerCase()}
                    text={name}
                    onClick={() => (options.length === 1 ? session.answer(options[0]!) : change({ choosing: name, selected: null }))}
                  />
                ),
            )}
            {simple('nine-terminals', 'Ryuukyoku')}
            {simple('pass', 'Pass')}
            {passing && <ActionButton look="pass" text="Pass" onClick={() => session.answer(passing)} />}
          </>
        )}
      </div>
    </>
  );

  function prompt(): string {
    if (choosing) return `${choosing}: choose the exact tiles`;
    if (riichi) return `${riichi === 'open' ? 'Open Riichi' : 'Riichi'}: ${selected ? 'click again to declare' : 'choose a discard'}`;
    if (selected) return 'Click again to discard';
    return discarding ? 'Your turn' : 'Your choice';
  }
}

/**
 * Gives the answer of the switches, once for each decision: if the server refuses it, the player decides. Returns whether
 * it is about to, so that nothing is offered in the meantime. A pass goes at once, because everybody waits for it.
 */
function useAnswer(action: Action | null, key: string | null, session: TableProps['session']): boolean {
  const given = useRef<string | null>(null);
  const due = action !== null && key !== given.current;
  const answer = useEffectEvent(() => {
    given.current = key;
    session.answer(action!);
  });
  const delay = action?.type === 'pass' ? 0 : AUTO_MS;
  useEffect(() => {
    if (!due) return;
    const timer = setTimeout(answer, delay);
    return () => clearTimeout(timer);
  }, [due, key, delay]);
  return due;
}

/** Your tiles from left to right. Without sorting, they stay where they are while the switch is off. */
function useOrder(hand: readonly TileId[], sort: boolean): readonly TileId[] {
  const lying = useRef(hand);
  const order = sort ? hand : inPlace(lying.current, hand);
  useEffect(() => void (lying.current = order));
  return order;
}

/** A picture from `src/client/buttons`, with the name of the action for tests and screen readers. */
const ActionButton = ({ look, text, onClick }: { look: string; text: string; onClick: () => void }) => (
  <button type="button" onClick={onClick}>
    <img src={BUTTONS[`../buttons/${look}.svg`]} alt={text} draggable={false} />
  </button>
);

/** Free seconds and the reserve, as the server counts them. It decides; this only shows. */
function Clock({ clock, offset }: { clock: ClockView; offset: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(timer);
  }, []);
  const now = Date.now() + offset;
  const seconds = (until: number, most: number) => Math.ceil(Math.min(most, Math.max(0, until - now)) / 1000);
  const free = seconds(clock.freeUntil, FREE_MS);
  const reserve = seconds(clock.deadline, clock.reserve);
  return (
    <p className={`clock${free + reserve <= 5 ? ' low' : ''}`} role="timer" aria-label="Time left" data-deadline={clock.deadline}>
      <strong>{free}</strong> + {reserve}
    </p>
  );
}
