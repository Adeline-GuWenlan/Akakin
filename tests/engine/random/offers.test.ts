/**
 * Are Ron, Riichi and Open Riichi offered exactly when they should be? The waits are found again by brute force on text,
 * and furiten is tracked from the public events alone. Nothing here uses `shape.ts` or the furiten flags of the state. What the
 * players are told about their own furiten has to agree with both.
 */
import { expect, test } from 'vitest';
import type { MatchState } from '../../../src/engine/types';
import { viewFor } from '../../../src/engine/view';
import { SEATS } from '../../../src/shared/seats';
import { caller, sensible, type Style } from '../../support/players';
import { face, waitsOf } from '../../support/plain-waits';
import { playMatch } from '../../support/survey';

const nameOf = (kind: number) => `${(kind % 9) + 1}${'mpsz'[Math.floor(kind / 9)]}`;

test.each<[string, Style]>([
  ['sensible', sensible],
  ['caller', caller],
])('%s players are offered Ron and Riichi exactly when the rules allow it', { timeout: 90_000 }, (_, style) => {
  const seen = { ron: 0, furiten: 0, noYaku: 0, riichi: 0, openWaits: 0, told: 0, untilDraw: 0, afterRiichi: 0, ownDiscard: 0 };
  for (let seed = 9_000; seed < 9_016; seed++) {
    let missed = [false, false, false, false];
    /** As long as somebody thinks about a tile, nobody has missed it yet. */
    let closed = missed;
    /** What each player was told last, and the rest of their view */
    let told: (string | null)[] = [null, null, null, null];
    let rest = ['', '', '', ''];
    let list = -1;
    let kans = new Set<string>();

    /** A tile that others could win on. `from` is the player who gave it. */
    const offer = (state: MatchState, from: number, tile: string) => {
      const { step } = state;
      closed = [...missed];
      for (const seat of SEATS) {
        if (seat === from) continue;
        const { concealed, melds, discards, riichi } = state.seats[seat]!;
        const waits = waitsOf(concealed, melds);
        const hit = waits.has(face(tile));
        const furiten = missed[seat] || discards.some((discard) => waits.has(face(discard.tile)));
        const offered = step.type === 'claim' && step.tile === tile && step.options[seat]!.some((action) => action.type === 'ron');
        if (offered && (!hit || furiten)) throw new Error(`Seat ${seat} may not win on ${tile}: ${concealed.join(' ')}`);
        // Riichi is a yaku, so such a hand can always win.
        if (!offered && hit && !furiten && riichi) throw new Error(`Seat ${seat} is not offered ${tile}: ${concealed.join(' ')}`);
        // A Ron that is missing because of furiten, and what the player knew when the tile came, say the same.
        if (hit && (told[seat] !== null) !== furiten) throw new Error(`Seat ${seat} was told ${told[seat]} before ${tile}: ${concealed.join(' ')}`);
        if (offered) seen.ron += 1;
        else if (hit) seen[furiten ? 'furiten' : 'noYaku'] += 1;
        if (hit) missed[seat] = true;
      }
    };

    playMatch(seed, style, (state) => {
      if (state.events.no !== list) {
        list = state.events.no;
        for (const event of state.events.list) {
          if (event.type === 'deal') {
            missed = [false, false, false, false];
            kans = new Set();
          } else if (event.type === 'draw') {
            if (!state.seats[event.seat]!.riichi) missed[event.seat] = false;
          } else if (event.type === 'discard') offer(state, event.seat, event.tile);
          else if (event.type === 'kakan') {
            const added = state.seats[event.seat]!.melds.filter((meld) => meld.type === 'kakan').map((meld) => meld.tiles.at(-1)!);
            const tile = added.find((t) => !kans.has(t))!;
            kans.add(tile);
            offer(state, event.seat, tile);
          } else if (event.type === 'chi' || event.type === 'pon' || event.type === 'daiminkan') missed[event.seat] = false;
          else if (event.type === 'riichi') {
            const { riichi, concealed, melds } = state.seats[event.seat]!;
            if (event.open && riichi) {
              expect(riichi.waits.map(nameOf).sort()).toEqual([...waitsOf(concealed, melds)].sort());
              seen.openWaits += 1;
            }
          }
        }
      }
      const { step } = state;
      const known = step.type === 'claim' ? closed : missed;
      const views = SEATS.map((seat) => viewFor(state, seat));
      const now = views.map(({ furiten }) => furiten && furiten.map(nameOf).sort().join());
      for (const seat of SEATS) {
        const { concealed, melds, discards, riichi } = state.seats[seat]!;
        const waits = waitsOf(concealed, melds);
        const own = discards.some((discard) => waits.has(face(discard.tile)));
        const furiten = !state.result && waits.size > 0 && (known[seat]! || own);
        expect(now[seat], `seat ${seat}`).toBe(furiten ? [...waits].sort().join() : null);
        if (furiten) seen[own ? 'ownDiscard' : riichi ? 'afterRiichi' : 'untilDraw'] += 1;
      }
      // The news of it never comes alone, so nobody gets a message that they would not get without it.
      const others = views.map(({ furiten: _, ...view }) => JSON.stringify(view));
      for (const seat of SEATS) {
        if (now[seat] === told[seat]) continue;
        expect(others[seat]).not.toBe(rest[seat]);
        seen.told += 1;
      }
      [told, rest] = [now, others];
      if (step.type !== 'turn') return;
      const { concealed, drawn, melds, riichi } = state.seats[step.seat]!;
      const offered = step.options[step.seat]!.flatMap((a) => (a.type === 'riichi' ? [`${a.tile} ${a.open ? 'open' : 'closed'}`] : []));
      const held = drawn ? [...concealed, drawn] : [];
      const left = 122 - state.kans - state.drawIndex;
      const allowed = !riichi && left >= 1 && melds.every((meld) => meld.type === 'ankan');
      const ready = allowed ? held.filter((tile) => waitsOf(held.filter((t) => t !== tile), melds).size > 0) : [];
      const kinds = state.points[step.seat]! >= 1_000 ? ['open', 'closed'] : ['open'];
      expect(offered.sort()).toEqual(ready.flatMap((tile) => kinds.map((kind) => `${tile} ${kind}`)).sort());
      seen.riichi += ready.length > 0 ? 1 : 0;
    });
  }
  // Not one of these may be so rare that the comparison proves nothing.
  for (const [what, times] of Object.entries(seen)) expect(times, what).toBeGreaterThan(10);
});
