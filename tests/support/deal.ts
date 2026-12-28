/** Rigged deals. Tiles are written like `123m 5pr 77z`: digits, suit, and optionally the exact copy. */
import { applyAction, createMatch } from '../../src/engine/match';
import { heldTiles, pendingSeats } from '../../src/engine/legal';
import { TILES, isSpecial, type TileId } from '../../src/engine/tiles';
import type { Action, MatchState } from '../../src/engine/types';
import { DEAD_WALL, FIRST_DRAW, HAND_SIZE, shuffledWall } from '../../src/engine/wall';
import type { Seat } from '../../src/shared/seats';

/** `5pr` stays exact. `5p` is any ordinary copy, taken in order as the deal is built. */
export const tokens = (text: string): string[] =>
  [...text.matchAll(/([1-9]+)([mpsz])([rgxabcd]?)/g)].flatMap(([, ranks, suit, copy]) =>
    [...ranks!].map((rank) => rank + suit + copy),
  );

/** `123m 5pr`: a tile without a copy is any free one, ordinary copies first. */
export function tiles(text: string): TileId[] {
  const names = tokens(text);
  const free = new Set<TileId>([...TILES].sort((a, b) => Number(isSpecial(a)) - Number(isSpecial(b))));
  for (const name of names) free.delete(name as TileId);
  return names.map((name) => {
    if (name.length === 3) return name as TileId;
    const tile = [...free].find((t) => t.startsWith(name))!;
    free.delete(tile);
    return tile;
  });
}

/** What the four players have after these changes. Everybody starts with 20 chips. */
export const chips = (...changes: number[]): number[] => changes.map((change) => 20 + change);

export interface Deal {
  /** East first. Fewer than 13 tiles are filled up from the rest. */
  hands: [string, string, string, string];
  /** The live wall from the dealer's first draw on. */
  draws?: string;
  replacements?: string;
  dora?: string;
  ura?: string;
  /** Tiles that must not turn up by chance: they go to the end of the live wall. */
  bury?: string;
}

/** One quiet hand per seat: no pairs, no neighbours, and never close to a win. */
export const JUNK = ['147m369p258s1234z', '258m147p369s1235z', '369m28p147s12367z', '147m369p28s23567z'] as const;

/**
 * If everybody discards what they draw, West has copied the first six discards of East. South is ready for 5p 8p, and 8p is
 * the sixth: South can take it from East, and after its own turn also from West.
 */
export const COPIED: Deal = {
  hands: [JUNK[0], '234678m234s67p88s', JUNK[2], JUNK[3]],
  draws: '8m1z8m6s 9m5z9m7s 1p6z1p4s 4z7s4z3s 9p1s9p2s 8p9s8p',
};

export function rig(deal: Deal): TileId[] {
  const wall = new Array<string | null>(TILES.length).fill(null);
  const place = (text: string | undefined, at: (i: number) => number) =>
    tokens(text ?? '').forEach((token, i) => (wall[at(i)] = token));
  deal.hands.forEach((hand, seat) => place(hand, (i) => seat * HAND_SIZE + i));
  place(deal.draws, (i) => FIRST_DRAW + i);
  place(deal.replacements, (i) => DEAD_WALL + i);
  place(deal.dora, (i) => DEAD_WALL + 4 + 2 * i);
  place(deal.ura, (i) => DEAD_WALL + 5 + 2 * i);
  place(deal.bury, (i) => DEAD_WALL - 1 - i);

  const free = new Set<TileId>(shuffledWall('filler', 0));
  const take = (tile: TileId | undefined, token: string) => {
    if (!tile || !free.delete(tile)) throw new Error(`There is no ${token} left for this deal.`);
    return tile;
  };
  const exact = wall.map((token) => (token?.length === 3 ? take(token as TileId, token) : token));
  const named = exact.map((token) =>
    token?.length === 2 ? take(TILES.find((t) => free.has(t) && t.startsWith(token) && !isSpecial(t)), token) : token,
  );
  const rest = [...free];
  return named.map((token) => (token as TileId | null) ?? rest.pop()!);
}

/** Drives a match by naming actions. Everything goes through the legal options. */
export class Game {
  constructor(public state: MatchState) {}

  static deal(deal: Deal, change: (state: MatchState) => void = () => {}): Game {
    const state = createMatch({ seed: 'test', firstWall: rig(deal) });
    change(state);
    return new Game(state);
  }

  options(seat: Seat, type?: Action['type']): Action[] {
    if (!pendingSeats(this.state).includes(seat)) return [];
    return this.state.step.options[seat]!.filter((action) => !type || action.type === type);
  }

  /** Take the only option of this type, or the only one that uses exactly these tiles. */
  do(seat: Seat, type: Action['type'], tiles?: string, open?: boolean): this {
    // Longer tokens name exact copies, so they choose first.
    const wanted = tiles && tokens(tiles).sort((a, b) => b.length - a.length);
    const found = this.options(seat, type).filter((action) => {
      if (open !== undefined && 'open' in action && action.open !== open) return false;
      if (!wanted) return true;
      const used = 'tiles' in action ? action.tiles : 'tile' in action ? [action.tile] : [];
      const left = [...used];
      for (const token of wanted) {
        const at = left.findIndex((tile) => tile.startsWith(token));
        if (at < 0) return false;
        left.splice(at, 1);
      }
      return left.length === 0;
    });
    if (found.length === 0) throw new Error(`Seat ${seat} cannot ${type} ${tiles ?? ''}`);
    this.state = applyAction(this.state, seat, found[0]!);
    return this;
  }

  /** Discard, and let everybody pass unless `claims` is set. */
  discard(seat: Seat, tile: string, claims = false): this {
    this.do(seat, 'discard', tile);
    return claims ? this : this.pass();
  }

  /** The seats discard in turn order, each naming a tile. Everybody passes. */
  discards(first: Seat, text: string): this {
    tokens(text).forEach((tile, i) => this.discard(((first + i) % 4) as Seat, tile));
    return this;
  }

  pass(): this {
    for (let seats = this.passing(); seats.length > 0; seats = this.passing()) this.do(seats[0]!, 'pass');
    return this;
  }
  private passing() {
    return this.state.step.type === 'claim' ? pendingSeats(this.state) : [];
  }

  /** Make the next discard the last one: no tiles are left to draw. */
  emptyWall(): this {
    this.state = { ...this.state, drawIndex: DEAD_WALL - this.state.kans };
    return this;
  }

  /** Everybody discards what they draw and passes, until the hand ends or `stop` holds. */
  drift(stop: (state: MatchState) => boolean = () => false): this {
    while (this.state.step.type === 'turn' && !stop(this.state)) {
      const { seat } = this.state.step;
      this.do(seat, 'discard', this.state.seats[seat]!.drawn!).pass();
    }
    return this;
  }

  next(): this {
    for (const seat of [0, 1, 2, 3] as const) this.do(seat, 'continue');
    return this;
  }

  held(seat: Seat): TileId[] {
    return heldTiles(this.state.seats[seat]!);
  }
}
