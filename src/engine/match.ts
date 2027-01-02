/** The match lifecycle: pure transitions from one state to the next. Nothing here knows about time or connections. */
import { SEATS, type Seat } from '../shared/seats';
import {
  claimOptions,
  completesHand,
  copiedPlayer,
  heldTiles,
  isPending,
  remaining,
  sameAction,
  scoreRon,
  scoreTsumo,
  swapKinds,
  turnOptions,
  without,
  isFirstTurn,
} from './legal';
import { RULES } from './scoring/config';
import { addDeltas, chipPayment, honbaPayment, noDeltas, pointPayment } from './scoring/payments';
import type { Meld, WinResult } from './scoring/types';
import { shownTiles, waits } from './shape';
import { GOLDEN_PEI, isTerminalOrHonor, isWind, kindOf, plainCopy, sortTiles, type Kind, type TileId } from './tiles';
import type { Action, Discard, FinalResult, HandResult, MatchState, PublicEvent, SeatHand, Step } from './types';
import { FIRST_DRAW, HAND_SIZE, doraIndicators, replacementTile, shuffledWall, uraIndicators } from './wall';

export class IllegalAction extends Error {}

const nobody = (): Action[][] => [[], [], [], []];
const next = (seat: Seat): Seat => ((seat + 1) % 4) as Seat;
/** The other seats in turn order, starting after `seat`. */
const after = (seat: Seat): Seat[] => [1, 2, 3].map((n) => ((seat + n) % 4) as Seat);

export interface MatchOptions {
  seed: string;
  /** For tests: the exact wall of the first deal. */
  firstWall?: TileId[];
  /** For training: special tiles to replace by ordinary copies in every shuffle, such as `PLAIN_IN_TRAINING`. */
  plain?: readonly TileId[];
  /** Whether an extra round follows if nobody has `RULES.returnPoints` after the last one. It does unless this is false. */
  extraRound?: boolean;
}

export function createMatch({ seed, firstWall, plain = [], extraRound = true }: MatchOptions): MatchState {
  const state: MatchState = {
    seed,
    plain,
    extraRound,
    deal: 0,
    round: 0,
    dealer: 0,
    honba: 0,
    bets: 0,
    points: SEATS.map(() => RULES.startingPoints),
    chips: SEATS.map(() => RULES.startingChips),
    wall: [],
    drawIndex: 0,
    kans: 0,
    interrupted: false,
    seats: [],
    handChips: [],
    step: { type: 'over', options: nobody() },
    decisions: SEATS.map(() => 0),
    events: { no: 0, list: [] },
    result: null,
    next: null,
    final: null,
  };
  deal(state, firstWall ?? nextShuffle(state));
  return state;
}

/**
 * The state after a legal action. The given state is not changed. Anything not offered to the seat throws. For replays:
 * `nextWall` is dealt instead of a new shuffle if this action starts the next hand.
 */
export function applyAction(state: MatchState, seat: Seat, action: Action, nextWall?: TileId[]): MatchState {
  if (!isPending(state.step, seat)) throw new IllegalAction('Nothing is asked of this seat.');
  const legal = state.step.options[seat]!.find((option) => sameAction(option, action));
  if (!legal) throw new IllegalAction('That action is not available.');

  const draft = structuredClone(state);
  const { step } = draft;
  switch (step.type) {
    case 'turn':
      announceNew(draft);
      takeTurn(draft, step, legal);
      break;
    case 'claim':
      step.replies[seat] = legal;
      resolveClaims(draft, step);
      break;
    case 'result':
      step.options[seat] = [];
      if (SEATS.every((s) => !isPending(step, s))) proceed(draft, nextWall);
      break;
    case 'over':
      throw new IllegalAction('The match is over.');
  }
  return draft;
}

/** Claims a Maneman for the player who has just finished it: nobody is asked. A Ron on the same discard still goes first. */
export function claimManeman(state: MatchState): MatchState {
  const { step } = state;
  if (step.type !== 'claim' || !isPending(step, step.from)) return state;
  return applyAction(state, step.from, { type: 'maneman' });
}

/** Start a new list of public events. A reply that others must not notice does not get this far. */
function announceNew(state: MatchState): void {
  state.events = { no: state.events.no + 1, list: [] };
}
const announce = (state: MatchState, event: PublicEvent) => void state.events.list.push(event);

function ask(state: MatchState, step: Step): void {
  state.step = step;
  for (const seat of SEATS) if (step.options[seat]!.length > 0) state.decisions[seat]! += 1;
}

// --- Dealing and turns ---

function nextShuffle({ seed, deal, plain }: MatchState): TileId[] {
  const wall = shuffledWall(seed, deal);
  return plain.length === 0 ? wall : wall.map((tile) => (plain.includes(tile) ? plainCopy(tile) : tile));
}

function deal(state: MatchState, wall: TileId[]): void {
  state.wall = wall;
  state.drawIndex = FIRST_DRAW;
  state.kans = 0;
  state.interrupted = false;
  state.handChips = [];
  state.result = null;
  state.next = null;
  state.seats = SEATS.map((seat): SeatHand => {
    const start = ((seat - state.dealer + 4) % 4) * HAND_SIZE;
    return {
      concealed: sortTiles(wall.slice(start, start + HAND_SIZE)),
      drawn: null,
      melds: [],
      discards: [],
      riichi: null,
      ippatsu: false,
      missedWin: false,
    };
  });
  announceNew(state);
  announce(state, { type: 'deal' });
  draw(state, state.dealer, 'wall');
}

function draw(state: MatchState, seat: Seat, source: 'wall' | 'rinshan'): void {
  const hand = state.seats[seat]!;
  // A riichi hand that missed a win can never win by Ron again.
  if (!hand.riichi) hand.missedWin = false;
  hand.drawn = source === 'wall' ? state.wall[state.drawIndex++]! : replacementTile(state.wall, state.kans - 1);
  announce(state, { type: 'draw', seat });
  ask(state, turnStep(state, seat, source, []));
}

function turnStep(state: MatchState, seat: Seat, source: 'wall' | 'rinshan' | null, banned: Kind[]): Step {
  const options = nobody();
  options[seat] = turnOptions(state, seat, source, banned);
  return { type: 'turn', seat, draw: source, options };
}

function takeTurn(state: MatchState, step: Extract<Step, { type: 'turn' }>, action: Action): void {
  const { seat } = step;
  const hand = state.seats[seat]!;
  switch (action.type) {
    case 'discard':
      return discard(state, seat, action.tile, false);
    case 'riichi': {
      const rest = without(heldTiles(hand), [action.tile]);
      hand.riichi = {
        open: action.open,
        double: isFirstTurn(state, seat),
        established: false,
        paid: false,
        waits: waits(rest, hand.melds),
        shown: action.open ? shownTiles(rest, hand.melds) : null,
      };
      announce(state, { type: 'riichi', seat, open: action.open });
      return discard(state, seat, action.tile, true);
    }
    case 'tsumo':
      return settleWins(state, [{ seat, from: null, tile: hand.drawn!, result: scoreTsumo(state, seat, step.draw)! }]);
    case 'nine-terminals':
      return abort(state, 'nine-terminals', [{ seat, tiles: sortTiles(heldTiles(hand)) }]);
    case 'ankan': {
      hand.concealed = sortTiles(without(heldTiles(hand), action.tiles));
      hand.drawn = null;
      hand.melds.push({ type: 'ankan', tiles: action.tiles, called: null, from: null });
      // The kan shows them now.
      if (hand.riichi?.shown) hand.riichi.shown = without(hand.riichi.shown, action.tiles.filter((tile) => hand.riichi!.shown!.includes(tile)));
      announce(state, { type: 'ankan', seat });
      return openClaims(state, seat, action.tiles.at(-1)!, 'ankan');
    }
    case 'kakan': {
      const pon = hand.melds.find((m) => m.type === 'pon' && kindOf(m.tiles[0]!) === kindOf(action.tile))!;
      hand.concealed = sortTiles(without(heldTiles(hand), [action.tile]));
      hand.drawn = null;
      pon.type = 'kakan';
      pon.tiles.push(action.tile);
      announce(state, { type: 'kakan', seat });
      return openClaims(state, seat, action.tile, 'kakan');
    }
    default:
      throw new IllegalAction('That is not possible on a turn.');
  }
}

function discard(state: MatchState, seat: Seat, tile: TileId, riichi: boolean): void {
  const hand = state.seats[seat]!;
  const entry: Discard = { tile, drawn: tile === hand.drawn, riichi, calledBy: null };
  hand.concealed = sortTiles(without(heldTiles(hand), [tile]));
  hand.drawn = null;
  hand.ippatsu = false;
  hand.discards.push(entry);
  announce(state, { type: 'discard', seat, tile });
  openClaims(state, seat, tile, 'discard');
}

// --- Claims on a tile ---

type Claim = Extract<Step, { type: 'claim' }>;

function openClaims(state: MatchState, from: Seat, tile: TileId, source: Claim['source']): void {
  const options = SEATS.map((seat) => claimOptions(state, seat, { from, tile, source }));
  const step: Claim = { type: 'claim', from, tile, source, options, replies: [null, null, null, null] };
  if (options.every((o) => o.length === 0)) return unclaimed(state, step);
  ask(state, step);
}

const CLAIM_ORDER: readonly Action['type'][][] = [['ron'], ['maneman'], ['pon', 'kan'], ['chi']];

/** Act as soon as no missing reply could change the outcome. Until then, nobody learns who was asked. */
function resolveClaims(state: MatchState, step: Claim): void {
  for (const types of CLAIM_ORDER) {
    const able = after(step.from)
      .concat(step.from)
      .filter((seat) => step.options[seat]!.some((action) => types.includes(action.type)));
    if (able.some((seat) => !step.replies[seat])) return;
    const claimants = able.filter((seat) => types.includes(step.replies[seat]!.type));
    if (claimants.length === 0) continue;

    announceNew(state);
    if (types[0] === 'ron') {
      const { from, tile } = step;
      return settleWins(
        state,
        claimants.map((seat) => ({ seat, from, tile, result: scoreRon(state, seat, step)! })),
      );
    }
    missWins(state, step);
    if (types[0] === 'maneman') return settleManeman(state, step.from);
    establishRiichi(state, step.from);
    return call(state, claimants[0]!, step, step.replies[claimants[0]!]!);
  }
  announceNew(state);
  unclaimed(state, step);
}

/** Nobody took the tile. */
function unclaimed(state: MatchState, step: Claim): void {
  missWins(state, step);
  if (step.source !== 'discard') return completeKan(state, step.from);
  establishRiichi(state, step.from);
  if (isFourWinds(state)) return abort(state, 'four-winds', []);
  if (remaining(state) === 0) return exhaustiveDraw(state);
  draw(state, next(step.from), 'wall');
}

/** Everyone whose hand the tile would have completed, with or without a yaku, is now furiten. */
function missWins(state: MatchState, step: Claim): void {
  for (const seat of after(step.from)) if (completesHand(state, seat, step)) state.seats[seat]!.missedWin = true;
}

function establishRiichi(state: MatchState, seat: Seat): void {
  const hand = state.seats[seat]!;
  if (!hand.riichi || hand.riichi.established) return;
  hand.riichi.established = true;
  hand.ippatsu = true;
  if (hand.riichi.open) return;
  hand.riichi.paid = true;
  state.points[seat]! -= RULES.riichiBet;
  state.bets += 1;
}

function interrupt(state: MatchState): void {
  state.interrupted = true;
  for (const hand of state.seats) hand.ippatsu = false;
}

function call(state: MatchState, seat: Seat, { from, tile }: Claim, action: Action): void {
  if (action.type !== 'chi' && action.type !== 'pon' && action.type !== 'kan') throw new IllegalAction('Not a call.');
  const hand = state.seats[seat]!;
  const type = action.type === 'kan' ? 'daiminkan' : action.type;
  const meld: Meld = { type, tiles: sortTiles([...action.tiles, tile]), called: tile, from };
  state.seats[from]!.discards.at(-1)!.calledBy = seat;
  hand.concealed = without(hand.concealed, action.tiles);
  hand.melds.push(meld);
  hand.missedWin = false;
  announce(state, { type, seat });
  if (type === 'daiminkan') return completeKan(state, seat);

  interrupt(state);
  if (type === 'pon' && meld.tiles.includes(GOLDEN_PEI)) {
    payChips(state, 'golden-pei', chipPayment({ seat, from }, RULES.chips.goldenPeiPon));
  }
  ask(state, turnStep(state, seat, null, swapKinds(action.type as 'chi' | 'pon', kindOf(tile), action.tiles)));
}

/** The kan was not robbed: reveal the new dora indicator, then draw the replacement tile. */
function completeKan(state: MatchState, seat: Seat): void {
  interrupt(state);
  state.kans += 1;
  announce(state, { type: 'dora', indicator: doraIndicators(state.wall, state.kans).at(-1)! });
  const kan = state.seats[seat]!.melds.find((meld) => meld.tiles.includes(GOLDEN_PEI));
  // Another kan by the same player must not pay for the Golden Pei again.
  if (kan && kan.tiles.length === 4 && !state.handChips.some((line) => line.id === 'golden-pei-kan')) {
    payChips(state, 'golden-pei-kan', chipPayment({ seat, from: null }, RULES.chips.goldenPeiKanEach));
  }
  draw(state, seat, 'rinshan');
}

function payChips(state: MatchState, id: string, deltas: number[]): void {
  state.handChips.push({ id, deltas });
  addDeltas(state.chips, deltas);
}

// --- Ends of a hand ---

type Special = HandResult['special'][number];
type Ending = Pick<HandResult, 'reason'> & Partial<Pick<HandResult, 'wins' | 'special' | 'shown'>>;

type PointLines = HandResult['pointLines'];

/**
 * Add honba and riichi bets to what the hands of the winners are worth. Each winner gets the honba in full and their own
 * bet back. All other bets, also those of earlier hands, go to the first winner. `winners` must be in turn order after the
 * player who paid.
 */
function settleTable(
  state: MatchState,
  winners: { seat: Seat; from: Seat | null; liable?: Seat | null }[],
  hand: number[],
): PointLines {
  const honba = noDeltas();
  for (const winner of winners) addDeltas(honba, honbaPayment(winner, state.honba * RULES.honba));
  const riichi = noDeltas();
  let bets = state.bets;
  for (const { seat } of winners) {
    if (!state.seats[seat]!.riichi?.paid) continue;
    riichi[seat]! += RULES.riichiBet;
    bets -= 1;
  }
  riichi[winners[0]!.seat]! += bets * RULES.riichiBet;
  return [
    { id: 'hand', deltas: hand },
    { id: 'honba', deltas: honba },
    { id: 'riichi', deltas: riichi },
  ];
}

function settleWins(
  state: MatchState,
  winners: { seat: Seat; from: Seat | null; tile: TileId; result: WinResult }[],
): void {
  const deltas = noDeltas();
  const wins: HandResult['wins'] = winners.map(({ seat, from, tile, result }) => {
    const { concealed, melds, riichi } = state.seats[seat]!;
    addDeltas(deltas, result.pointDeltas);
    for (const line of result.chips) payChips(state, line.id, line.deltas);
    return {
      seat,
      from,
      concealed: [...concealed],
      melds: structuredClone(melds),
      winningTile: tile,
      result,
      uraIndicators: riichi ? uraIndicators(state.wall, state.kans) : [],
    };
  });
  const lines = settleTable(state, winners.map(({ seat, from, result }) => ({ seat, from, liable: result.liable })), deltas);
  const bets = state.bets;
  state.bets = 0;
  endHand(state, { reason: 'win', wins }, lines, bets, afterWin(state, winners));
}

/** The dealer stays after winning. Otherwise the deal moves on and the honba are cleared. */
const afterWin = (state: MatchState, winners: { seat: Seat }[]) => {
  const stays = winners.some(({ seat }) => seat === state.dealer);
  return { stays, honba: stays ? state.honba + 1 : 0 };
};

/** Maneman and Nagashi Mangan: a limit payment without a winning hand, and without any chips. */
function settleSpecial(state: MatchState, reason: 'maneman' | 'nagashi-mangan', special: Special[]): void {
  const deltas = noDeltas();
  for (const win of special) addDeltas(deltas, pointPayment(win, state.dealer, RULES.limits[win.limit]));
  const lines = settleTable(state, special, deltas);
  const bets = state.bets;
  state.bets = 0;
  endHand(state, { reason, special }, lines, bets, afterWin(state, special));
}

function settleManeman(state: MatchState, seat: Seat): void {
  establishRiichi(state, seat);
  settleSpecial(state, 'maneman', [{ seat, ...copiedPlayer(state, seat)! }]);
}

function exhaustiveDraw(state: MatchState): void {
  const nagashi = [state.dealer, ...after(state.dealer)].filter((seat) =>
    state.seats[seat]!.discards.length > 0 &&
    state.seats[seat]!.discards.every((d) => d.calledBy === null && isTerminalOrHonor(kindOf(d.tile))),
  );
  if (nagashi.length > 0) {
    const special = nagashi.map((seat): Special => ({ seat, from: null, limit: 'mangan' }));
    return settleSpecial(state, 'nagashi-mangan', special);
  }

  const tenpai = SEATS.filter((seat) => {
    const { concealed, melds } = state.seats[seat]!;
    return waits(concealed, melds).length > 0;
  });
  const deltas = noDeltas();
  if (tenpai.length > 0 && tenpai.length < 4) {
    for (const seat of SEATS) {
      deltas[seat] = tenpai.includes(seat)
        ? RULES.notenPayment / tenpai.length
        : -RULES.notenPayment / (4 - tenpai.length);
    }
  }
  const shown = tenpai.map((seat) => ({ seat, tiles: state.seats[seat]!.concealed }));
  const stays = tenpai.includes(state.dealer);
  endHand(state, { reason: 'exhaustive', shown }, [{ id: 'noten', deltas }], state.bets, { stays, honba: state.honba + 1 });
}

/** Suufuurenda: the first four discards are the same wind, with no call in between. */
function isFourWinds(state: MatchState): boolean {
  if (state.interrupted || state.seats.some((hand) => hand.discards.length !== 1)) return false;
  const kinds = new Set(state.seats.map((hand) => kindOf(hand.discards[0]!.tile)));
  return kinds.size === 1 && isWind([...kinds][0]!);
}

function abort(state: MatchState, reason: 'four-winds' | 'nine-terminals', shown: HandResult['shown']): void {
  endHand(state, { reason, shown }, [], state.bets, { stays: true, honba: state.honba + 1 });
}

function endHand(
  state: MatchState,
  ending: Ending,
  pointLines: PointLines,
  bets: number,
  { stays, honba }: { stays: boolean; honba: number },
): void {
  const pointDeltas = noDeltas();
  for (const line of pointLines) addDeltas(pointDeltas, line.deltas);
  addDeltas(state.points, pointDeltas);
  const chipDeltas = noDeltas();
  for (const line of state.handChips) addDeltas(chipDeltas, line.deltas);

  const aborted = ending.reason === 'four-winds' || ending.reason === 'nine-terminals';
  const lastDealer = state.dealer === 3;
  // Whoever has no points or no chips left ends the match, once the hand is settled.
  const broke = [...state.points, ...state.chips].some((left) => left <= 0);
  // From the last hand of the last round on, any hand can be the last one. A dealer who stays goes on in any case.
  const closing = state.round >= RULES.rounds || (lastDealer && state.round === RULES.rounds - 1);
  const rounds = state.extraRound ? RULES.roundWinds.length : RULES.rounds;
  const decided = state.points.some((points) => points >= RULES.returnPoints) || (lastDealer && state.round === rounds - 1);
  const over = broke || (closing && (stays ? !aborted && dealerLeads(state) : decided));
  state.next = over
    ? null
    : {
        round: !stays && lastDealer ? state.round + 1 : state.round,
        dealer: stays ? state.dealer : next(state.dealer),
        honba,
      };
  state.result = {
    wins: [],
    special: [],
    shown: [],
    ...ending,
    honba: state.honba,
    bets,
    pointDeltas,
    pointLines,
    chips: structuredClone(state.handChips),
    chipDeltas,
    points: [...state.points],
    chipTotals: [...state.chips],
    last: over,
  };
  announce(state, { type: 'end', reason: ending.reason });
  ask(state, { type: 'result', options: SEATS.map(() => [{ type: 'continue' }]) });
}

function dealerLeads({ points, dealer }: MatchState): boolean {
  const own = points[dealer]!;
  return RULES.leadingDealerEndsMatch && own >= RULES.returnPoints && after(dealer).every((s) => points[s]! < own);
}

/** Everyone has seen the result: deal the next hand, or finish the match. */
function proceed(state: MatchState, nextWall?: TileId[]): void {
  if (!state.next) {
    state.final = finalResult(state);
    announceNew(state);
    announce(state, { type: 'final' });
    ask(state, { type: 'over', options: nobody() });
    return;
  }
  Object.assign(state, state.next);
  state.deal += 1;
  deal(state, nextWall ?? nextShuffle(state));
}

/**
 * Convert points and chips. Chips count from the starting stack, so the final scores add up to zero. First place wins the
 * oka and any riichi bets still on the table. Tied players share their places' bonuses equally. If that does not divide,
 * the seat that started closer to East gets the odd points.
 */
export function finalResult({ points, chips, bets }: Pick<MatchState, 'points' | 'chips' | 'bets'>): FinalResult {
  const oka = 4 * (RULES.returnPoints - RULES.startingPoints);
  const bonuses: number[] = [...RULES.uma];
  bonuses[0]! += oka + bets * RULES.riichiBet;
  const order = [...SEATS].sort((a, b) => points[b]! - points[a]! || a - b);
  return {
    standings: order.map((seat, index) => {
      const first = order.findIndex((s) => points[s] === points[seat]);
      const tied = order.filter((s) => points[s] === points[seat]).length;
      const shared = bonuses.slice(first, first + tied).reduce((sum, bonus) => sum + bonus, 0);
      const even = Math.floor(shared / tied);
      const placeBonus = index === first ? shared - even * (tied - 1) : even;
      const overReturn = points[seat]! - RULES.returnPoints;
      const chipPoints = (chips[seat]! - RULES.startingChips) * RULES.chipValue;
      return {
        seat,
        place: first + 1,
        points: points[seat]!,
        overReturn,
        placeBonus,
        chips: chips[seat]!,
        chipPoints,
        total: overReturn + placeBonus + chipPoints,
      };
    }),
  };
}

