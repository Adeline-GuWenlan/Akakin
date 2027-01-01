import { Fragment, useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { Action } from '../../engine/types';
import { sortTiles, type TileId } from '../../engine/tiles';
import { defaultAction } from '../../engine/timeout';
import { tileLabel } from '../../shared/names';
import type { ClockView, TimeLimit } from '../../shared/protocol';
import { decisionKey } from '../session';
import { Furiten } from './Furiten';
import { Melds, type TableProps } from './Table';
import { SWITCHES, automatic, inPlace, loadAuto, offered, saveAuto, type Auto } from './auto';
import { PhoneContext, buttonRows } from './phone';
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

interface Button {
  look: string;
  text: string;
  onClick: () => void;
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

  useTouch(key, () => {
    if (selected !== null) change({ selected: null });
  });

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
  const simple = (type: Of<'tsumo' | 'ron' | 'nine-terminals' | 'pass'>['type'], text: string): Button[] =>
    of(type).length > 0 ? [{ look: type, text, onClick: () => session.answer({ type }) }] : [];
  const declare = (kind: Riichi, text: string): Button[] =>
    of('riichi').some((action) => action.open === (kind === 'open'))
      ? [{ look: kind === 'open' ? 'open-riichi' : 'riichi', text, onClick: () => change({ riichi: kind, selected: null, choosing: null }) }]
      : [];
  const buttons: Button[] =
    riichi || choosing
      ? [{ look: 'cancel', text: 'Cancel', onClick: () => change(EMPTY) }]
      : [
          ...simple('tsumo', 'Tsumo'),
          ...simple('ron', 'Ron'),
          ...declare('riichi', 'Riichi'),
          ...declare('open', 'Open Riichi'),
          ...calls
            .filter(([, options]) => options.length > 0)
            .map(([name, options]) => ({
              look: name.toLowerCase(),
              text: name,
              onClick: () => (options.length === 1 ? session.answer(options[0]!) : change({ choosing: name, selected: null })),
            })),
          ...simple('nine-terminals', 'Ryuukyoku'),
          ...simple('pass', 'Pass'),
          ...(passing ? [{ look: 'pass', text: 'Pass', onClick: () => session.answer(passing) }] : []),
        ];
  const phone = useContext(PhoneContext);
  const rows = phone && buttonRows(buttons.map(({ look }) => look), phone.rows.lowest, phone.rows.others);

  return (
    <>
      <div className="own-hand" role="group" aria-label="Your hand" data-testid="hand" style={tileSize(phone?.sizes.own ?? 52)}>
        {hand.map((tile) => button(tile))}
        {table.drawn && button(table.drawn, true)}
      </div>
      <div className="own-melds">
        <Melds player={table.players[table.you]!} width={phone ? phone.sizes.own * 0.66 : 36} label="Your melds" />
      </div>
      {table.furiten && <Furiten size={phone?.sizes.own ?? 52} />}
      <div className="switches" role="group" aria-label="Automatic play">
        {SWITCHES.map(([name, text, title]) => (
          <button key={name} type="button" role="switch" aria-checked={auto[name]} title={title} onClick={() => toggle(name)}>
            {text}
          </button>
        ))}
      </div>
      <div className="turn-status">
        {table.clock && table.decision && !answering && (
          <Clock clock={table.clock} limit={room.timeLimit} offset={state.clockOffset} timeUp={asked ? timeUp() : null} />
        )}
        {asked && <p className="prompt">{prompt()}</p>}
      </div>
      {variants.length > 0 && (
        <div className="chooser" role="group" aria-label={`Tiles for ${choosing}`} style={tileSize(phone ? 26 : 38)}>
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
        {buttons.map(({ look, text, onClick }, i) => (
          <Fragment key={text}>
            {rows?.breaks.includes(i) && <i className="next-row" />}
            <ActionButton look={look} text={text} width={rows?.widths[i]} onClick={onClick} />
          </Fragment>
        ))}
      </div>
    </>
  );

  function timeUp(): string {
    const next = defaultAction(table.decision!.actions, table.drawn);
    return `Time is up: about to ${next?.type === 'discard' ? `discard ${tileLabel(next.tile)}` : 'pass'}`;
  }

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

/** What answers a decision */
const CONTROLS = '.own-hand, .actions, .chooser, .switches';

/**
 * Two quick taps are how everybody zooms in on a phone, so they must not end a turn. After a tap that lifts a tile, the next one
 * discards it only if it begins this many milliseconds later. After a tap on a button it is the same for what has appeared
 * there: the tiles to choose from, or the buttons of the next decision.
 */
const APART = 300;

/**
 * Three rules for fingers. A tap that began before the decision changed does nothing: the player has not seen what is under the
 * finger now. The second of two quick taps does not answer. And a tap on the felt puts a tile down again, because a phone has no
 * Escape key, but not if a second finger comes: then somebody wants to look closer (zoom.ts).
 */
function useTouch(key: string | null, putDown: () => void): void {
  const now = useRef(key);
  useLayoutEffect(() => void (now.current = key));
  const onFelt = useEffectEvent(putDown);
  useEffect(() => {
    let began: { key: string | null; time: number; felt: boolean } | null = null;
    let ended = 0;
    /** The last tap that lifted a tile or pressed a button, and where a quick one after it does nothing */
    let last = { ended: -Infinity, not: '' };
    const down = (event: PointerEvent) => {
      if (!event.isPrimary) {
        if (began) began.felt = false;
        return;
      }
      const target = event.target as Element;
      const felt = target.closest('.viewport') !== null && !target.closest('button, .chooser, .tile[data-face], .seat-link');
      began = event.pointerType === 'touch' ? { key: now.current, time: event.timeStamp, felt } : null;
    };
    const up = (event: PointerEvent) => {
      if (!began || !event.isPrimary) return;
      ended = event.timeStamp;
      if (began.felt) onFelt();
    };
    const click = (event: MouseEvent) => {
      if (!began) return;
      const target = event.target as Element;
      const quick = began.time - last.ended < APART && target.closest(last.not);
      if (quick || (began.key !== now.current && target.closest(CONTROLS))) return event.stopPropagation();
      if (target.closest('.own-tile:not(.selected)')) last = { ended, not: '.own-tile.selected' };
      else if (target.closest('.actions button, .variant')) last = { ended, not: '.actions, .chooser' };
    };
    const type = () => void (began = null);
    addEventListener('pointerdown', down, true);
    addEventListener('pointerup', up, true);
    addEventListener('click', click, true);
    addEventListener('keydown', type, true);
    return () => {
      removeEventListener('pointerdown', down, true);
      removeEventListener('pointerup', up, true);
      removeEventListener('click', click, true);
      removeEventListener('keydown', type, true);
    };
  }, []);
}

/** Your tiles from left to right. Without sorting, they stay where they are while the switch is off. */
function useOrder(hand: readonly TileId[], sort: boolean): readonly TileId[] {
  const lying = useRef(hand);
  const order = sort ? hand : inPlace(lying.current, hand);
  useEffect(() => void (lying.current = order));
  return order;
}

/** A picture from `src/client/buttons`, with the name of the action for tests and screen readers. */
const ActionButton = ({ look, text, width, onClick }: Button & { width: number | undefined }) => (
  <button type="button" style={{ width }} onClick={onClick}>
    <img src={BUTTONS[`../buttons/${look}.svg`]} alt={text} draggable={false} />
  </button>
);

/** A number whose digits are all equally wide, so that nothing beside them moves as they count. */
const Digits = ({ of }: { of: number }) => [...String(of)].map((digit, i) => <i key={i}>{digit}</i>);

/**
 * Free seconds and the reserve, as the server counts them. It decides; this only shows, and the seconds that run are the large ones.
 * At first both stand still for a moment. When both are used up, `timeUp` says what is about to happen, while the server still takes
 * an answer.
 */
function Clock({ clock, limit, offset, timeUp }: { clock: ClockView; limit: TimeLimit; offset: number; timeUp: string | null }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(timer);
  }, []);
  const now = Date.now() + offset;
  const seconds = (until: number, most: number) => Math.ceil(Math.min(most, Math.max(0, until - now)) / 1000);
  const free = seconds(clock.freeUntil, limit.action * 1000);
  const reserve = seconds(clock.deadline, clock.reserve);
  // How many large digits the clock is wide at most, with the small ones as halves. One size holds for the whole decision.
  const [a, b] = [limit.action, Math.ceil(clock.reserve / 1000)].map((number) => String(number).length) as [number, number];
  const style = { '--digits-wide': Math.max(a + b / 2, b + 0.5) } as CSSProperties;
  return (
    <>
      <p className={`clock ${free > 0 ? 'free' : 'reserve'}${free + reserve <= 5 ? ' low' : ''}`} style={style} role="timer" aria-label="Time left" data-deadline={clock.deadline}>
        <span>
          <Digits of={free} />
        </span>{' '}
        +{' '}
        <span>
          <Digits of={reserve} />
        </span>
      </p>
      {timeUp && free + reserve === 0 && (
        <p className="time-up" role="alert">
          {timeUp}
        </p>
      )}
    </>
  );
}
