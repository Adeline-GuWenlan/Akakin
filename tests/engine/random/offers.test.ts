/**
 * Are Ron, Riichi and Open Riichi offered exactly when they should be? The waits are found again by brute force on text,
 * and furiten is tracked from the public events alone. Nothing here uses `shape.ts` or the furiten flags of the state.
 */
import { expect, test } from 'vitest';
import { TILES } from '../../../src/engine/tiles';
import type { MatchState, SeatHand } from '../../../src/engine/types';
import { SEATS } from '../../../src/shared/seats';
import { caller, sensible, type Style } from '../../support/players';
import { playMatch } from '../../support/survey';

const face = (tile: string) => tile.slice(0, 2);
const FACES = [...new Set(TILES.map(face))];
const ORPHANS = FACES.filter((name) => /[19][mps]|z/.test(name));
const count = (names: readonly string[], name: string) => names.filter((n) => n === name).length;

const known = new Map<string, boolean>();
/** Take the first tile away as part of a pair, a triplet or a sequence, and go on with the rest. */
function splits(names: string[], paired: boolean): boolean {
  if (names.length === 0) return paired;
  const key = names.join('') + paired;
  const before = known.get(key);
  if (before !== undefined) return before;
  const [first] = names as [string];
  const rank = Number(first[0]);
  const next = (n: number) => `${rank + n}${first[1]}`;
  const without = (parts: string[]) => {
    const rest = [...names];
    for (const part of parts) {
      if (!rest.includes(part)) return null;
      rest.splice(rest.indexOf(part), 1);
    }
    return rest;
  };
  const triplet = without([first, first, first]);
  const pair = paired ? null : without([first, first]);
  const run = first[1] === 'z' || rank > 7 ? null : without([first, next(1), next(2)]);
  const answer = (!!triplet && splits(triplet, paired)) || (!!pair && splits(pair, true)) || (!!run && splits(run, paired));
  known.set(key, answer);
  return answer;
}

function complete(names: string[], melds: number): boolean {
  const sorted = [...names].sort((a, b) => (a[1]! + a[0]! < b[1]! + b[0]! ? -1 : 1));
  if (splits(sorted, false)) return true;
  if (melds > 0) return false;
  return names.every((n) => count(names, n) % 2 === 0) || (ORPHANS.every((n) => names.includes(n)) && names.every((n) => ORPHANS.includes(n)));
}

function waitsOf(concealed: readonly string[], melds: SeatHand['melds']): Set<string> {
  const melded = melds.flatMap((meld) => meld.tiles.map(face));
  const own = [...concealed.map(face), ...melded];
  const chun = concealed.includes('7zr') ? ['7z', '5m', '5p', '5s'] : ['7z'];
  const found = new Set<string>();
  for (const as of chun) {
    const hand = concealed.map((tile) => (tile === '7zr' ? as : face(tile)));
    const all = [...hand, ...melded];
    if (count(all, as) > 4) continue;
    for (const name of FACES) {
      if (count(all, name) < 4 && count(own, name) < 4 && complete([...hand, name], melds.length)) found.add(name);
    }
  }
  return found;
}

const nameOf = (kind: number) => `${(kind % 9) + 1}${'mpsz'[Math.floor(kind / 9)]}`;

test.each<[string, Style]>([
  ['sensible', sensible],
  ['caller', caller],
])('%s players are offered Ron and Riichi exactly when the rules allow it', { timeout: 90_000 }, (_, style) => {
  const seen = { ron: 0, furiten: 0, noYaku: 0, riichi: 0, openWaits: 0 };
  for (let seed = 9_000; seed < 9_016; seed++) {
    let missed = [false, false, false, false];
    let list = -1;
    let kans = new Set<string>();

    /** A tile that others could win on. `from` is the player who gave it. */
    const offer = (state: MatchState, from: number, tile: string) => {
      const { step } = state;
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
