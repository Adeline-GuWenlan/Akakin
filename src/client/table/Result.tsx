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
import { Payments } from './Payments';
import { PhoneContext, resultHand } from './phone';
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
  // All winners with a riichi have the same ura indicators. They come with the first of these winners.
  const withUra = result.wins.findIndex((win) => win.uraIndicators.length > 0);
  // Whoever continues has no clock any more, but the others still have this time.
  const [deadline] = useState(table.clock?.deadline ?? null);
  const times = stepTimes(result);
  const { shown, jumping, showAll } = useSteps(times, deadline, state.clockOffset);
  const done = shown === times.length;
  const ended = done && !jumping;
  useSkipKey(ended, showAll);
  return (
    <section
      className="overlay result"
      role="dialog"
      aria-label="Result of the hand"
      data-testid="result"
      data-reason={result.reason}
      onClick={ended ? undefined : showAll}
    >
      <header>
        <div>
          <h2>{ENDINGS[result.reason]}</h2>
          <p>
            {roundLabel(table.round, table.dealer)} · {count(result.honba, 'honba', 'honba')} · {count(result.bets, 'riichi stick')} ·{' '}
            <ShuffleId table={table} />
          </p>
        </div>
        <Indicators tiles={table.doraIndicators} label="Dora indicators" width={38} />
        {withUra >= 0 && (
          <div className={step(shown, 2 * withUra, 'ura')}>
            <Indicators tiles={result.wins[withUra]!.uraIndicators} label="Ura indicators" width={38} />
          </div>
        )}
      </header>
      <div className={`wins${result.wins.length > 1 ? ' several' : ''}${result.special.length > 0 ? ' special' : ''}`}>
        {result.wins.map((win, i) => (
          <WinDetails key={win.seat} {...props} win={win} winners={result.wins.length} shown={shown - 2 * i} />
        ))}
        {result.wins.length === 0 && <NoWin {...props} shown={shown} />}
      </div>
      <aside className={step(shown, times.length - 1)}>
        <Payments {...props} jumping={jumping} />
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
function useSkipKey(ended: boolean, showAll: () => void): void {
  useEffect(() => {
    if (ended) return;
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

/** The largest tile of a winning hand, and the room that the hand has, for one, two and three winners. What several hands are worth stands beside them. */
const HANDS = [{ most: 76, room: 1140 }, { most: 41, room: 600 }, { most: 34, room: 506 }] as const;
/** The same for the hands of a draw. Two of them stand next to each other. */
const DRAWN = { one: { most: 64, room: 1160 }, more: { most: 40, room: 560 } } as const;

function WinDetails({ room, win, winners, shown }: Props & { win: Win; winners: number; shown: number }) {
  const { result } = win;
  const phone = useContext(PhoneContext);
  const width = tileWidth(win.concealed.length + 1, win.melds, phone ? resultHand(phone.sizes, winners) : HANDS[winners - 1]!);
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
      <strong className={step(shown, 1, 'value')} data-testid="value">
        {valueOf(win)}
      </strong>
      <div className={step(shown, 1, 'worth')}>
        <Kans win={win} />
        {result.wilds.length > 0 && (
          <p className="wilds" data-testid="wilds" style={tileSize(winners === 1 && !phone ? 26 : 20)}>
            {result.wilds.map(({ tile, as }) => (
              <span key={tile}>
                <Tile tile={tile} /> {tileLabel(tile)} counts as {kindLabel(as)} <Tile kind={as} />
              </span>
            ))}
          </p>
        )}
        {result.liable !== null && <p>{nameOf(room, result.liable)} is liable for feeding the last set.</p>}
        <div className="lines">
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
      </div>
    </article>
  );
}

/** Whether each kan is closed or open, and the fu that it adds, in the order of the melds above. A yakuman counts no fu. */
function Kans({ win: { melds, result } }: { win: Win }) {
  const kans = melds.filter((meld) => meld.tiles.length === 4).toReversed();
  if (kans.length === 0) return null;
  return (
    <p className="kans" data-testid="kans">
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

/** As large as the row allows: four kans have 18 tiles, and called ones lie sideways. An added one lies on top of another and takes no width. */
function tileWidth(concealed: number, melds: Win['melds'], { most, room }: { most: number; room: number }): number {
  const tiles = concealed + melds.reduce((sum, meld) => sum + meld.tiles.length - (meld.type === 'kakan' ? 1 : 0) + (meld.called ? 0.34 : 0), 0);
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
  const phone = useContext(PhoneContext);
  const size = phone ? resultHand(phone.sizes, 0, result.shown.length) : result.shown.length === 1 ? DRAWN.one : DRAWN.more;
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
            <River tiles={discarded(player(seat).discards)} latest={null} label={`${nameOf(room, seat)}: discards`} />
          </>
        ) : (
          <>
            <p>
              The first {limit === 'mangan' ? 6 : 12} discards are the same as those of {nameOf(room, from)}, who pays.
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
      <article className="win four-winds">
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
    <article className={`win drawn-hands${result.shown.length > 1 ? ' pairs' : ''}`}>
      {ready && (
        <p>
          {result.shown.length === 0 ? 'Nobody is tenpai.' : result.shown.length === 4 ? 'All four players are tenpai.' : 'Tenpai payments'}
        </p>
      )}
      {result.shown.map(({ seat, tiles }) => {
        const width = tileWidth(tiles.length, player(seat).melds, size);
        return (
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
        );
      })}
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

export const Change = ({ value }: { value: number }) => <td className={value > 0 ? 'gain' : value < 0 ? 'loss' : 'even'}>{change(value)}</td>;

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
