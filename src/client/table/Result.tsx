import { useContext, useEffect, useRef, useState } from 'react';
import { meldFu } from '../../engine/scoring/fu';
import { RULES } from '../../engine/scoring/config';
import type { HandResult } from '../../engine/types';
import { kindOf } from '../../engine/tiles';
import { SEATS, type Seat } from '../../shared/seats';
import { kindLabel, roundLabel, tileLabel } from '../../shared/names';
import { nameOf } from '../../shared/protocol';
import { Indicators, Melds, River, ShuffleId, type TableProps } from './Table';
import { Tile, Tiles, tileSize } from './Tile';
import { CALLS, ENDINGS, bonusLabel, change, count, limitLabel, points, yakuLabel } from './labels';
import { PhoneContext, resultWidths } from './phone';
import { discarded } from './river';
import { stepTimes, useSteps } from './steps';

type Props = TableProps & { result: HandResult };
type Win = HandResult['wins'][number];

/** Hidden until its step begins. Its room is kept, so nothing moves, and screen readers have the whole result from the start. */
const step = (shown: number, index: number, name = ''): string => `${name} step${shown > index ? '' : ' later'}`.trim();

/** The settlement of one hand. It covers the table until all four players continue, or the server moves on. */
export function ResultScreen(props: Props) {
  const { session, state, table, result } = props;
  const waiting = table.decision === null;
  const crowded = result.wins.length > 1;
  // Whoever continues has no clock any more, but the others still have this time.
  const [deadline] = useState(table.clock?.deadline ?? null);
  const times = stepTimes(result);
  const [shown, showAll] = useSteps(times, deadline, state.clockOffset);
  const done = shown === times.length;
  useSkipKey(done, showAll);
  return (
    <section
      className="overlay result"
      role="dialog"
      aria-label="Result of the hand"
      data-testid="result"
      data-reason={result.reason}
      onClick={done ? undefined : showAll}
    >
      <header>
        <div>
          <h2>{ENDINGS[result.reason]}</h2>
          <p>
            {roundLabel(table.round, table.dealer)} · {count(result.honba, 'honba', 'honba')} · {count(result.bets, 'riichi stick')} ·{' '}
            <ShuffleId table={table} />
          </p>
        </div>
        <Indicators tiles={table.doraIndicators} label="Dora indicators" />
      </header>
      <div className={`wins${crowded ? ' crowded' : ''}`}>
        {result.wins.map((win, i) => (
          <WinDetails key={win.seat} {...props} win={win} crowded={crowded} shown={shown - 2 * i} />
        ))}
        {result.wins.length === 0 && <NoWin {...props} shown={shown} />}
      </div>
      <aside className={step(shown, times.length - 1)}>
        <Changes {...props} />
        <Reasons {...props} />
      </aside>
      <footer>
        {deadline !== null && <Countdown deadline={deadline} offset={state.clockOffset} />}
        <div className={`next${done ? '' : ' unseen'}`}>
          {waiting ? (
            <p role="status">Waiting for the other players</p>
          ) : (
            <button
              type="button"
              disabled={!state.online}
              // The second click of a double click was meant for the panel, before the button was there.
              onClick={({ detail }) => detail < 2 && session.answer({ type: 'continue' })}
            >
              {result.last ? 'Final standings' : 'Next hand'}
            </button>
          )}
        </div>
      </footer>
    </section>
  );
}

/** Enter and Space show the rest, unless they are meant for a button that has the focus. */
function useSkipKey(done: boolean, showAll: () => void): void {
  useEffect(() => {
    if (done) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
      if (event.target instanceof Element && event.target.closest('button, a, input')) return;
      event.preventDefault();
      showAll();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });
}

function WinDetails({ room, win, crowded, shown }: Props & { win: Win; crowded: boolean; shown: number }) {
  const { result } = win;
  const phone = useContext(PhoneContext);
  const width = phone ? tileWidth(win, 36, resultWidths(phone.sizes).hands - 16) : tileWidth(win, crowded ? 30 : 46, 660);
  const small = phone ? 22 : crowded ? 20 : 26;
  const ownChips = result.chips.filter(({ deltas }) => deltas[win.seat] !== 0);
  return (
    <article className={step(shown, 0, 'win')} data-testid={`win-${win.seat}`} ref={useTurn(phone !== null && shown === 1)}>
      <h3>
        <span className="who">{nameOf(room, win.seat)}</span>
        <span className="method">{win.from === null ? 'Tsumo' : `Ron from ${nameOf(room, win.from)}`}</span>
      </h3>
      <div className="win-hand" style={tileSize(width)}>
        <Tiles tiles={win.concealed} label="Concealed tiles" />
        <Melds player={win} width={width} label="Melds" />
        <span className="winning" role="group" aria-label="Winning tile">
          <Tile tile={win.winningTile} />
        </span>
      </div>
      {win.uraIndicators.length > 0 && (
        <p className="ura" style={tileSize(small)}>
          Ura indicators <Tiles tiles={win.uraIndicators} label="Ura dora indicators" />
        </p>
      )}
      <strong className={step(shown, 1, 'value')} data-testid="value">
        {valueOf(win)}
      </strong>
      <Kans win={win} className={step(shown, 1, 'kans')} />
      {result.wilds.length > 0 && (
        <p className={step(shown, 1, 'wilds')} data-testid="wilds" style={tileSize(small)}>
          {result.wilds.map(({ tile, as }) => (
            <span key={tile}>
              <Tile tile={tile} /> {tileLabel(tile)} counts as {kindLabel(as)} <Tile kind={as} />
            </span>
          ))}
        </p>
      )}
      <div className={step(shown, 1, 'lines')}>
        <dl aria-label="Yaku" data-testid="yaku">
          {result.yaku.map(({ id, han, yakuman }, i) => (
            <Line key={i} name={yakuLabel(id)} value={yakuman > 0 ? 'Yakuman' : `${han} han`} />
          ))}
        </dl>
        <dl aria-label="Dora" data-testid="dora">
          {result.dora.map(({ id, han }) => (
            <Line key={id} name={bonusLabel(id)} value={`${han} han`} />
          ))}
          {result.yakuman === 0 && result.dora.length === 0 && <Line name="No dora" value="0 han" />}
        </dl>
        <dl aria-label="Chips" data-testid="win-chips">
          {ownChips.map(({ id, deltas }) => (
            <Line key={id} name={bonusLabel(id)} value={count(deltas[win.seat]!, 'chip')} />
          ))}
          {ownChips.length === 0 && <Line name="No chips" value="0" />}
        </dl>
      </div>
      {result.liable !== null && <p className={step(shown, 1)}>{nameOf(room, result.liable)} is liable for feeding the last set.</p>}
    </article>
  );
}

/** Whether each kan is closed or open, and the fu that it adds, in the order of the melds above. A yakuman counts no fu. */
function Kans({ win: { melds, result }, className }: { win: Win; className: string }) {
  const kans = melds.filter((meld) => meld.tiles.length === 4).toReversed();
  if (kans.length === 0) return null;
  return (
    <p className={className} data-testid="kans">
      {kans.map((meld) => (
        <span key={meld.tiles[0]} data-kan={meld.type === 'ankan' ? 'closed' : 'open'}>
          <strong>{CALLS[meld.type]}</strong> {kindLabel(kindOf(meld.tiles[0]!))}
          {result.yakuman === 0 && `: ${meldFu(meld)} fu`}
        </span>
      ))}
    </p>
  );
}

/** On a phone several winners stand below each other in a part that scrolls. Each of them comes into sight with its first step. */
function useTurn(now: boolean) {
  const win = useRef<HTMLElement>(null);
  useEffect(() => {
    const wins = win.current!.parentElement!;
    if (now) wins.scrollTo({ top: win.current!.offsetTop - wins.offsetTop, behavior: 'smooth' });
  }, [now]);
  return win;
}

/** As large as the row allows: four kans have 18 tiles, and called ones lie sideways. */
function tileWidth({ concealed, melds }: Win, most: number, room: number): number {
  const tiles = concealed.length + 1 + melds.reduce((sum, meld) => sum + meld.tiles.length + (meld.called ? 0.34 : 0), 0);
  return Math.floor(Math.min(most, (room - tiles - 5 * melds.length) / tiles));
}

const Line = ({ name, value }: { name: string; value: string }) => (
  <div>
    <dt>{name}</dt>
    <dd>{value}</dd>
  </div>
);

function valueOf({ result }: Win): string {
  if (result.yakuman > 0) return result.yakuman === 1 ? 'Yakuman' : `${result.yakuman} yakuman`;
  const value = `${result.han} han, ${result.fu} fu`;
  return result.limit ? `${limitLabel(result.limit)}: ${value}` : value;
}

function NoWin(props: Props & { shown: number }) {
  const { room, table, result, shown } = props;
  const width = useContext(PhoneContext) ? 23 : 34;
  const player = (seat: Seat) => table.players[seat]!;
  if (result.special.length > 0) {
    return result.special.map(({ seat, from, limit }) => (
      <article key={seat} className="win" data-testid={`special-${seat}`}>
        <h3>
          <span className="who">{nameOf(room, seat)}</span>
        </h3>
        {from === null ? (
          <>
            <p>Only terminals and honors in the discards, and none was called. It is paid like a Tsumo.</p>
            <Rows {...{ room, table }} seat={seat} most={24} />
          </>
        ) : (
          <>
            <p>
              The first {limit === 'mangan' ? 6 : 12} discards are the same as {nameOf(room, from)}’s. {nameOf(room, from)} pays.
            </p>
            <Rows {...{ room, table }} seat={seat} most={limit === 'mangan' ? 6 : 12} />
            <Rows {...{ room, table }} seat={from} most={limit === 'mangan' ? 6 : 12} />
          </>
        )}
        <strong className={step(shown, 1, 'value')}>{limitLabel(limit)}</strong>
      </article>
    ));
  }
  if (result.reason === 'four-winds') {
    return (
      <article className="win">
        <p>All four players discarded the same wind in the first go-around.</p>
        {SEATS.map((seat) => (
          <Rows key={seat} {...{ room, table }} seat={seat} most={1} />
        ))}
        <CarriedOver {...props} />
      </article>
    );
  }
  const ready = result.reason === 'exhaustive';
  return (
    <article className="win">
      {ready && (
        <p>
          {result.shown.length === 0 ? 'Nobody is tenpai.' : result.shown.length === 4 ? 'All four players are tenpai.' : 'The other players pay the tenpai hands.'}
        </p>
      )}
      {result.shown.map(({ seat, tiles }) => (
        <div key={seat} className="shown" data-testid={`shown-${seat}`}>
          <h3>
            <span className="who">{nameOf(room, seat)}</span>
            {ready && <span className="method">Tenpai</span>}
          </h3>
          <div className="win-hand" style={tileSize(width)}>
            <Tiles tiles={tiles} label="Concealed tiles" />
            <Melds player={player(seat)} width={width} label="Melds" />
          </div>
        </div>
      ))}
      <CarriedOver {...props} />
    </article>
  );
}

const Rows = ({ room, table, seat, most }: Pick<TableProps, 'room' | 'table'> & { seat: Seat; most: number }) => (
  <div className="row-of-discards">
    <h4>{nameOf(room, seat)}</h4>
    <River tiles={discarded(table.players[seat]!.discards.slice(0, most))} latest={null} label={`${nameOf(room, seat)}: discards`} />
  </div>
);

/** One line for each reason. Several winners are often paid for the same ones, and each hand lists its own chips. */
function chipLines(chips: HandResult['chips']): HandResult['chips'] {
  return [...new Set(chips.map((line) => line.id))].map((id) => {
    const same = chips.filter((line) => line.id === id);
    return { id, deltas: SEATS.map((seat) => same.reduce((sum, line) => sum + line.deltas[seat]!, 0)) };
  });
}

/** What comes on top of the hands: 1,500 for each honba, and every riichi stick on the table. */
function pointLabel(id: HandResult['pointLines'][number]['id'], { honba, bets }: HandResult): string {
  if (id === 'honba') return `${count(honba, 'honba', 'honba')} × ${points(RULES.honba)}`;
  if (id === 'riichi') return `${count(bets, 'stick')} × ${points(RULES.riichiBet)}`;
  return id === 'hand' ? 'Hand' : 'Noten';
}

/** What the next winner gets on top. A draw always adds a honba, unless it ends the match. */
function CarriedOver({ result, shown }: Props & { shown: number }) {
  const sticks = result.bets > 0 && `${count(result.bets, 'riichi stick')} (${points(result.bets * RULES.riichiBet)} points)`;
  if (result.last) return sticks && <p className={step(shown, 1)} data-testid="carried">First place gets {sticks}.</p>;
  const honba = `${count(result.honba + 1, 'honba', 'honba')} (${points((result.honba + 1) * RULES.honba)} points)`;
  return (
    <p className={step(shown, 1)} data-testid="carried">
      The next winner also gets {honba}
      {sticks && ` and ${sticks}`}.
    </p>
  );
}

/** The players whose points or chips changed, in the order of the seats. The final standings have the totals and places. */
function Changes({ room, table, result }: Props) {
  const changed = SEATS.filter((seat) => result.pointDeltas[seat] !== 0 || result.chipDeltas[seat] !== 0);
  if (changed.length === 0) return <p className="changes" data-testid="no-changes">No points or chips change hands.</p>;
  return (
    <table className="changes" data-testid="settlement">
      <thead>
        <tr>
          <th>Player</th>
          <th>Points</th>
          <th>Chips</th>
        </tr>
      </thead>
      <tbody>
        {changed.map((seat) => (
          <tr key={seat} data-testid={`settlement-${seat}`} className={seat === table.you ? 'you' : ''}>
            <th>
              <span className="wind-tag">{kindLabel(table.players[seat]!.wind)}</span> {nameOf(room, seat)}
            </th>
            <Change value={result.pointDeltas[seat]!} />
            <Change value={result.chipDeltas[seat]!} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What the changes are made of, in small type: points only if there is more than the hands, and chips. */
function Reasons({ room, table, result }: Props) {
  const more = result.pointLines.some(({ id, deltas }) => (id === 'honba' || id === 'riichi') && deltas.some((delta) => delta !== 0));
  return (
    <>
      {more && (
        <Amounts
          {...{ room, table }}
          id="point-lines"
          title="Points for"
          lines={result.pointLines.map(({ id, deltas }) => ({ name: pointLabel(id, result), deltas }))}
          note={result.bets > 0 ? 'Each riichi paid its stick when it was declared.' : null}
        />
      )}
      <Amounts
        {...{ room, table }}
        id="chip-lines"
        title="Chips for"
        lines={chipLines(result.chips).map(({ id, deltas }) => ({ name: bonusLabel(id), deltas }))}
        note="Chips turn into points at the end of the match."
      />
    </>
  );
}

type AmountsProps = Pick<TableProps, 'room' | 'table'> & { id: string; title: string; lines: { name: string; deltas: number[] }[]; note: string | null };

/** One row for each reason and one column for each player, but only those with an amount. The winds stand for the names. */
function Amounts({ room, table, id, title, lines, note }: AmountsProps) {
  const rows = lines.filter(({ deltas }) => deltas.some((delta) => delta !== 0));
  const seats = SEATS.filter((seat) => rows.some(({ deltas }) => deltas[seat] !== 0));
  if (rows.length === 0) return null;
  return (
    <table className={`reasons ${id}`} data-testid={id}>
      <thead>
        <tr>
          <th>{title}</th>
          {seats.map((seat) => (
            <th key={seat} title={nameOf(room, seat)} aria-label={nameOf(room, seat)}>
              {kindLabel(table.players[seat]!.wind)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ name, deltas }) => (
          <tr key={name}>
            <th>{name}</th>
            {seats.map((seat) => (deltas[seat] === 0 ? <td key={seat} /> : <Change key={seat} value={deltas[seat]!} seat={seat} />))}
          </tr>
        ))}
      </tbody>
      {note && <caption>{note}</caption>}
    </table>
  );
}

export const Change = ({ value, seat }: { value: number; seat?: Seat }) => (
  <td className={value > 0 ? 'gain' : value < 0 ? 'loss' : 'even'} data-seat={seat}>
    {change(value)}
  </td>
);

function Countdown({ deadline, offset }: { deadline: number; offset: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((deadline - Date.now() - offset) / 1000));
  return (
    <p role="timer" aria-label="Time left" data-deadline={deadline}>
      Continues in {left} s
    </p>
  );
}
