import { useEffect, useState } from 'react';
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
import { discarded } from './river';

type Props = TableProps & { result: HandResult };
type Win = HandResult['wins'][number];

/** The settlement of one hand. It covers the table until all four players continue, or the server moves on. */
export function ResultScreen(props: Props) {
  const { session, state, table, result } = props;
  const waiting = table.decision === null;
  const crowded = result.wins.length > 1;
  return (
    <section className="overlay result" role="dialog" aria-label="Result of the hand" data-testid="result" data-reason={result.reason}>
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
        {result.wins.map((win) => (
          <WinDetails key={win.seat} {...props} win={win} crowded={crowded} />
        ))}
        {result.wins.length === 0 && <NoWin {...props} />}
      </div>
      <aside>
        <Settlement {...props} />
      </aside>
      <footer>
        {table.clock && <Countdown deadline={table.clock.deadline} offset={state.clockOffset} />}
        {waiting ? (
          <p role="status">Waiting for the other players</p>
        ) : (
          <button type="button" disabled={!state.online} onClick={() => session.answer({ type: 'continue' })}>
            {result.last ? 'Final standings' : 'Next hand'}
          </button>
        )}
      </footer>
    </section>
  );
}

function WinDetails({ room, win, crowded }: Props & { win: Win; crowded: boolean }) {
  const { result } = win;
  const width = tileWidth(win, crowded ? 30 : 46);
  const ownChips = result.chips.filter(({ deltas }) => deltas[win.seat] !== 0);
  return (
    <article className="win" data-testid={`win-${win.seat}`}>
      <h3>
        <span>{nameOf(room, win.seat)}</span>
        <span className="method">{win.from === null ? 'Tsumo' : `Ron from ${nameOf(room, win.from)}`}</span>
        <strong className="value" data-testid="value">
          {valueOf(win)}
        </strong>
      </h3>
      <div className="win-hand" style={tileSize(width)}>
        <Tiles tiles={win.concealed} label="Concealed tiles" />
        <Melds player={win} width={width} label="Melds" />
        <span className="winning" role="group" aria-label="Winning tile">
          <Tile tile={win.winningTile} />
        </span>
      </div>
      <Kans win={win} />
      {result.wilds.length > 0 && (
        <p className="wilds" data-testid="wilds" style={tileSize(crowded ? 20 : 26)}>
          {result.wilds.map(({ tile, as }) => (
            <span key={tile}>
              <Tile tile={tile} /> {tileLabel(tile)} counts as {kindLabel(as)} <Tile kind={as} />
            </span>
          ))}
        </p>
      )}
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
      {win.uraIndicators.length > 0 && (
        <p className="ura" style={tileSize(crowded ? 20 : 26)}>
          Ura indicators <Tiles tiles={win.uraIndicators} label="Ura dora indicators" />
        </p>
      )}
      {result.liable !== null && <p>{nameOf(room, result.liable)} is liable for feeding the last set.</p>}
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

/** As large as the row allows: four kans have 18 tiles, and called ones lie sideways. */
function tileWidth({ concealed, melds }: Win, most: number): number {
  const tiles = concealed.length + 1 + melds.reduce((sum, meld) => sum + meld.tiles.length + (meld.called ? 0.34 : 0), 0);
  return Math.floor(Math.min(most, (660 - tiles - 5 * melds.length) / tiles));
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

function NoWin(props: Props) {
  const { room, table, result } = props;
  const player = (seat: Seat) => table.players[seat]!;
  if (result.special.length > 0) {
    return result.special.map(({ seat, from, limit }) => (
      <article key={seat} className="win" data-testid={`special-${seat}`}>
        <h3>
          <span>{nameOf(room, seat)}</span>
          <strong className="value">{limitLabel(limit)}</strong>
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
      </article>
    ));
  }
  if (result.reason === 'four-winds') {
    return (
      <article className="win">
        <p>All four players discarded the same wind in the first go-around.</p>
        <CarriedOver {...props} />
        {SEATS.map((seat) => (
          <Rows key={seat} {...{ room, table }} seat={seat} most={1} />
        ))}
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
      <CarriedOver {...props} />
      {result.shown.map(({ seat, tiles }) => (
        <div key={seat} className="shown" data-testid={`shown-${seat}`}>
          <h3>
            <span>{nameOf(room, seat)}</span>
            {ready && <span className="method">Tenpai</span>}
          </h3>
          <div className="win-hand" style={tileSize(34)}>
            <Tiles tiles={tiles} label="Concealed tiles" />
            <Melds player={player(seat)} width={34} label="Melds" />
          </div>
        </div>
      ))}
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
function CarriedOver({ result }: Props) {
  const sticks = result.bets > 0 && `${count(result.bets, 'riichi stick')} (${points(result.bets * RULES.riichiBet)} points)`;
  if (result.last) return sticks && <p data-testid="carried">First place gets {sticks}.</p>;
  const honba = `${count(result.honba + 1, 'honba', 'honba')} (${points((result.honba + 1) * RULES.honba)} points)`;
  return (
    <p data-testid="carried">
      The next winner also gets {honba}
      {sticks && ` and ${sticks}`}.
    </p>
  );
}

function Settlement({ room, table, result }: Props) {
  const lines = result.pointLines.filter(({ deltas }) => deltas.some((delta) => delta !== 0));
  return (
    <>
      <table data-testid="settlement">
        <thead>
          <tr>
            <th>Player</th>
            <th>Points</th>
            <th>Total</th>
            <th>Chips</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {SEATS.map((seat) => (
            <tr key={seat} data-testid={`settlement-${seat}`} className={seat === table.you ? 'you' : ''}>
              <th>{nameOf(room, seat)}</th>
              <Change value={result.pointDeltas[seat]!} />
              <td>{points(result.points[seat]!)}</td>
              <Change value={result.chipDeltas[seat]!} />
              <td>{points(result.chipTotals[seat]!)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {lines.some(({ id }) => id === 'honba' || id === 'riichi') && (
        <table className="chip-lines" data-testid="point-lines">
          <thead>
            <tr>
              <th>Points for</th>
              {SEATS.map((seat) => (
                <th key={seat} title={nameOf(room, seat)}>
                  {nameOf(room, seat)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map(({ id, deltas }) => (
              <tr key={id}>
                <th>{pointLabel(id, result)}</th>
                {deltas.map((delta, seat) => (
                  <Change key={seat} value={delta} />
                ))}
              </tr>
            ))}
          </tbody>
          {result.bets > 0 && <caption>Each riichi paid its stick when it was declared.</caption>}
        </table>
      )}
      {result.chips.length > 0 && (
        <table className="chip-lines" data-testid="chip-lines">
          <thead>
            <tr>
              <th>Chips for</th>
              {SEATS.map((seat) => (
                <th key={seat} title={nameOf(room, seat)}>
                  {nameOf(room, seat)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {chipLines(result.chips).map(({ id, deltas }) => (
              <tr key={id}>
                <th>{bonusLabel(id)}</th>
                {deltas.map((delta, seat) => (
                  <Change key={seat} value={delta} />
                ))}
              </tr>
            ))}
          </tbody>
          <caption>Chips turn into points at the end of the match.</caption>
        </table>
      )}
    </>
  );
}

export const Change = ({ value }: { value: number }) => (
  <td className={value > 0 ? 'gain' : value < 0 ? 'loss' : 'even'}>{change(value)}</td>
);

function Countdown({ deadline, offset }: { deadline: number; offset: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((deadline - Date.now() - offset) / 1000));
  return (
    <p role="timer" aria-label="Time left">
      Continues in {left} s
    </p>
  );
}
