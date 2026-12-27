/**
 * A second scoring calculator, written separately to check the first. It shares no code with `src/engine/scoring`:
 * - It works on text such as `5p`, not on numbered kinds.
 * - It replaces wild tiles by plain ones first and then scores each plain hand.
 * - It marks the winning tile with `!` and forms every possible group, so the wait follows from the group it lands in.
 * - Payments below a mangan come from the published table, not from the formula.
 */
import type { WinContext } from '../../src/engine/scoring/types';

/**
 * Wikipedia, "Japanese mahjong scoring rules", revision 1389310185. For each fu, 1 to 4 han:
 * child Ron, paid by children / by the dealer on a child's Tsumo, dealer Ron, paid by each on a dealer's Tsumo.
 * 0 marks what cannot occur, and M is a mangan. (It agrees with the 2025 EMA table wherever both have a value, except
 * that EMA rounds 4 han 30 fu and 3 han 60 fu up to a mangan.)
 */
const M = [8000, 2000, 4000, 12000, 4000];
const TABLE: Record<number, number[][]> = {
  20: [[], [0, 400, 700, 0, 700], [0, 700, 1300, 0, 1300], [0, 1300, 2600, 0, 2600]],
  25: [[], [1600, 0, 0, 2400, 0], [3200, 800, 1600, 4800, 1600], [6400, 1600, 3200, 9600, 3200]],
  30: [[1000, 300, 500, 1500, 500], [2000, 500, 1000, 2900, 1000], [3900, 1000, 2000, 5800, 2000], [7700, 2000, 3900, 11600, 3900]],
  40: [[1300, 400, 700, 2000, 700], [2600, 700, 1300, 3900, 1300], [5200, 1300, 2600, 7700, 2600], M],
  50: [[1600, 400, 800, 2400, 800], [3200, 800, 1600, 4800, 1600], [6400, 1600, 3200, 9600, 3200], M],
  60: [[2000, 500, 1000, 2900, 1000], [3900, 1000, 2000, 5800, 2000], [7700, 2000, 3900, 11600, 3900], M],
  70: [[2300, 600, 1200, 3400, 1200], [4500, 1200, 2300, 6800, 2300], M, M],
  80: [[2600, 700, 1300, 3900, 1300], [5200, 1300, 2600, 7700, 2600], M, M],
  90: [[2900, 800, 1500, 4400, 1500], [5800, 1500, 2900, 8700, 2900], M, M],
  100: [[3200, 800, 1600, 4800, 1600], [6400, 1600, 3200, 9600, 3200], M, M],
  110: [[3600, 900, 1800, 5300, 1800], [7100, 1800, 3600, 10600, 3600], M, M],
};
/** From 5 han on, as multiples of a mangan. 13 han and more are a Yonbaiman (Akakin ruleset). */
const LIMITS: [number, number][] = [[13, 4], [11, 3], [8, 2], [6, 1.5], [5, 1]];

export interface Reference {
  points: number[];
  chips: number[];
  han: number;
  fu: number;
  yaku: string[];
}

const HONORS = ['1z', '2z', '3z', '4z', '5z', '6z', '7z'];
const TERMINALS = ['1m', '9m', '1p', '9p', '1s', '9s'];
const ORPHANS = [...TERMINALS, ...HONORS];
const NUMBERS = ['m', 'p', 's'].flatMap((suit) => [...'123456789'].map((rank) => rank + suit));
const ALL = [...NUMBERS, ...HONORS];
const text = (kind: number) => `${(kind % 9) + 1}${'mpsz'[Math.floor(kind / 9)]}`;
const face = (tile: string) => tile.slice(0, 2);
const count = <T>(items: readonly T[], wanted: T) => items.filter((item) => item === wanted).length;
const everyTile = (tiles: readonly string[], allowed: readonly string[]) => tiles.every((t) => allowed.includes(t));

interface Block {
  tiles: string[];
  /** Laid on the table, or completed by another player's tile. */
  exposed: boolean;
  /** The winning tile, if it is in this block. */
  won: string | null;
}

export function reference(win: WinContext): Reference | null {
  const menzen = win.melds.every((meld) => meld.from === null);
  const tsumo = win.from === null;
  const melded = win.melds.flatMap((meld) => meld.tiles.map(face));
  const own = [...win.concealed.map(face), ...melded];

  // Every plain hand that the wild tiles allow.
  const heldAka = win.concealed.includes('7zr');
  const others = win.concealed.filter((tile) => tile !== '7zr').map(face);
  const heldChoices = heldAka ? ['7z', '5m', '5p', '5s'].map((five) => [...others, five]) : [others];
  let winChoices = [face(win.winningTile)];
  if (tsumo && win.winningTile === '7zr') winChoices = ['7z', '5m', '5p', '5s'];
  if (tsumo && win.winningTile === '5zr' && menzen) winChoices = ALL;
  if (tsumo && win.winningTile === '6zg' && !menzen) winChoices = ALL;

  let best: Reference | null = null;
  const consider = (found: Reference | null) => {
    if (!found) return;
    const rank = ({ points, chips, han, fu }: Reference) => [points[win.seat]!, chips[win.seat]!, han, fu];
    const difference = best ? rank(found).map((n, i) => n - rank(best!)[i]!).find((n) => n !== 0) ?? 0 : 1;
    if (difference > 0) best = found;
  };
  for (const held of heldChoices) {
    for (const tile of winChoices) {
      const hand = [...held, tile];
      if ([...new Set(hand)].some((t) => count([...hand, ...melded], t) > 4) || count(own, tile) === 4) continue;
      const pairs = new Set(hand).size <= 7 && [...new Set(hand)].every((t) => count(hand, t) % 2 === 0);
      if (win.melds.length === 0) {
        if (pairs) consider(score(win, 'pairs', [], [...hand]));
        if (ORPHANS.every((t) => hand.includes(t)) && everyTile(hand, ORPHANS)) consider(score(win, 'orphans', [], hand));
      }
      const called = win.melds.map((meld): Block => ({ tiles: meld.tiles.map(face).sort(), exposed: meld.from !== null, won: null }));
      for (const blocks of arrange([...held, `${tile}!`].sort(), false)) {
        const closed = blocks.map((tiles): Block => {
          const won = tiles.find((t) => t.endsWith('!'))?.slice(0, 2) ?? null;
          const plain = tiles.map(face).sort();
          return { tiles: plain, won, exposed: won !== null && !tsumo && plain.length === 3 && plain[0] === plain[2] };
        });
        consider(score(win, 'sets', [...closed, ...called], [...hand, ...melded]));
      }
    }
  }
  return best;
}

/** Every way to split the tiles into sets and exactly one pair. The marked tile counts as a tile of its own. */
function arrange(tiles: string[], hasPair: boolean): string[][][] {
  const [first, ...rest] = tiles;
  if (!first) return hasPair ? [[]] : [];
  const found: string[][][] = [];
  const use = (partners: string[], pair: boolean) => {
    const left = [...rest];
    for (const partner of partners) {
      const at = left.indexOf(partner);
      if (at < 0) return;
      left.splice(at, 1);
    }
    for (const others of arrange(left, hasPair || pair)) found.push([[first, ...partners], ...others]);
  };
  const same = face(first);
  const marks = (names: string[]): string[][] =>
    names.reduce<string[][]>((all, name) => all.flatMap((list) => [[...list, name], [...list, `${name}!`]]), [[]]);
  if (!hasPair) for (const partners of marks([same])) use(partners, true);
  for (const partners of marks([same, same])) use(partners, false);
  // Sorted text puts low numbers first, so a sequence starts here.
  const rank = Number(same[0]);
  if (!same.endsWith('z') && rank <= 7) {
    for (const partners of marks([rank + 1, rank + 2].map((n) => `${n}${same[1]}`))) use(partners, false);
  }
  return found;
}

function score(win: WinContext, shape: 'pairs' | 'orphans' | 'sets', blocks: Block[], tiles: string[]): Reference | null {
  const menzen = win.melds.every((meld) => meld.from === null);
  const tsumo = win.from === null;
  const seatWind = text(win.seatWind);
  const roundWinds = win.roundWinds.map(text);

  const pair = blocks.find((block) => block.tiles.length === 2);
  const eye = pair?.tiles[0] ?? '';
  const sets = blocks.filter((block) => block.tiles.length > 2);
  const runs = sets.filter((block) => block.tiles[0] !== block.tiles[1]);
  const same = sets.filter((block) => block.tiles[0] === block.tiles[1]);
  const run = (name: string) => runs.filter((block) => block.tiles.join('') === name).length;
  const has = (tile: string) => same.some((block) => block.tiles[0] === tile);
  const hidden = same.filter((block) => !block.exposed).length;
  const kans = same.filter((block) => block.tiles.length === 4).length;
  const dragons = ['5z', '6z', '7z'].filter(has).length;
  const winds = ['1z', '2z', '3z', '4z'].filter(has).length;
  const special = [...win.concealed, win.winningTile, ...win.melds.flatMap((meld) => meld.tiles)] as string[];
  const holds = (list: string) => list.split(' ').every((tile) => special.includes(tile));

  const top: string[] = [];
  const yakuman = (name: string, applies: boolean) => applies && top.push(name);
  yakuman('open riichi', !!win.riichi?.open && !tsumo && !win.discarderInRiichi);
  yakuman('first draw', win.firstTurn);
  yakuman('orphans', shape === 'orphans');
  yakuman('gates', win.melds.length === 0 && ['m', 'p', 's'].some((suit) => {
    if (tiles.some((tile) => tile[1] !== suit)) return false;
    const left = tiles.map((tile) => tile[0]!);
    for (const rank of '1112345678999') {
      if (!left.includes(rank)) return false;
      left.splice(left.indexOf(rank), 1);
    }
    return true;
  }));
  yakuman('4 hidden', hidden === 4);
  yakuman('4 kans', kans === 4);
  yakuman('3 dragons', dragons === 3);
  yakuman('little winds', winds === 3 && /[1-4]z/.test(eye));
  yakuman('big winds', winds === 4);
  yakuman('honors', everyTile(tiles, HONORS));
  yakuman('terminals', everyTile(tiles, TERMINALS));
  yakuman('green', everyTile(tiles, ['2s', '3s', '4s', '6s', '8s', '6z']));
  yakuman('stars', holds(menzen ? '3mr 3pr 3sr 5mr 5pr 5sr 5zr 7zr' : '5mg 5pg 5sg 7mg 7pg 7sg 4zg 6zg'));

  const list: [string, number][] = [];
  const yaku = (name: string, applies: boolean, closed: number, open: number) => {
    const han = menzen ? closed : open;
    if (applies && han > 0) list.push([name, han]);
  };
  const outside = (block: Block, edge: string[]) => block.tiles.some((tile) => edge.includes(tile));
  const suits = new Set(tiles.map((tile) => tile[1]).filter((suit) => suit !== 'z'));
  const flat = eye !== '' && !['5z', '6z', '7z', seatWind, ...roundWinds].includes(eye);
  const landed = blocks.find((block) => block.won);
  const at = landed && landed.tiles.length === 3 && runs.includes(landed) ? landed.tiles.join('') : '';
  // `at` reads like 4s5s6s, so at[2] is the middle number.
  const rank = landed?.won?.[0];
  const twoSided = at !== '' && rank !== at[2] && !(at[0] === '1' && rank === '3') && !(at[0] === '7' && rank === '7');
  const pinfu = runs.length === 4 && flat && twoSided;

  yaku('riichi', !!win.riichi, win.riichi?.open ? 2 : 1, 0);
  yaku('first riichi', !!win.riichi?.double, 1, 0);
  yaku('ippatsu', !!win.riichi?.ippatsu, 1, 0);
  yaku('self-draw', tsumo, 1, 0);
  yaku('rinshan', win.rinshan, 1, 1);
  yaku('chankan', win.chankan, 1, 1);
  yaku('last tile', win.lastTile, 1, 1);
  yaku('pinfu', pinfu, 1, 0);
  yaku('simples', !tiles.some((tile) => ORPHANS.includes(tile)), 1, 1);
  for (const dragon of ['5z', '6z', '7z']) yaku(`dragon ${dragon}`, has(dragon), 1, 1);
  yaku('seat wind', has(seatWind), 1, 1);
  for (const wind of roundWinds) yaku(`round wind ${wind}`, has(wind), 1, 1);
  const names = [...new Set(runs.map((block) => block.tiles.join('')))];
  const twins = names.reduce((sum, name) => sum + (run(name) >= 4 ? 2 : run(name) >= 2 ? 1 : 0), 0);
  yaku('iipeikou', twins === 1, 1, 0);
  yaku('ryanpeikou', twins === 2, 3, 0);
  yaku('seven pairs', shape === 'pairs', 2, 0);
  yaku('sanshoku', [1, 2, 3, 4, 5, 6, 7].some((n) => ['m', 'p', 's'].every((s) => run(`${n}${s}${n + 1}${s}${n + 2}${s}`) > 0)), 2, 1);
  yaku('straight', ['m', 'p', 's'].some((s) => ['123', '456', '789'].every((r) => run([...r].map((n) => n + s).join('')) > 0)), 2, 1);
  yaku('doukou', [...'123456789'].some((n) => ['m', 'p', 's'].every((s) => has(n + s))), 2, 2);
  yaku('toitoi', same.length === 4, 2, 2);
  yaku('3 hidden', hidden === 3, 2, 2);
  yaku('3 kans', kans === 3, 2, 2);
  yaku('little dragons', dragons === 2 && ['5z', '6z', '7z'].includes(eye), 2, 2);
  yaku('honroutou', everyTile(tiles, ORPHANS), 2, 2);
  const allOutside = (edge: string[]) => shape === 'sets' && runs.length > 0 && blocks.every((block) => outside(block, edge));
  yaku('junchan', allOutside(TERMINALS), 3, 2);
  yaku('chanta', allOutside(ORPHANS) && !allOutside(TERMINALS), 2, 1);
  yaku('honitsu', suits.size === 1 && tiles.some((tile) => tile[1] === 'z'), 3, 2);
  yaku('chinitsu', suits.size === 1 && !tiles.some((tile) => tile[1] === 'z'), 6, 5);
  const threes = holds('3mr 3pr 3sr');
  const redFives = holds('5mr 5pr 5sr');
  const goldFives = holds('5mg 5pg 5sg');
  const sevens = holds('7mg 7pg 7sg');
  if (menzen) yaku('all stars', threes || redFives, threes && redFives ? 3 : 1, 0);
  else yaku('all stars', goldFives || sevens, 0, goldFives && sevens ? 3 : 1);
  yaku('prismatic', special.includes('5px') && list.length === 0, 0, 1);
  if (top.length === 0 && list.length === 0) return null;

  // Chips and dora.
  const next = (tile: string) => {
    const cycle = tile[1] !== 'z' ? '1234567891' : '1234'.includes(tile[0]!) ? '12341' : '5675';
    return cycle[cycle.indexOf(tile[0]!) + 1]! + tile[1];
  };
  const hits = (indicators: readonly string[]) => indicators.reduce((sum, i) => sum + count(tiles, next(face(i))), 0);
  const ura = hits(win.uraIndicators);
  const colored = special.filter((tile) => (menzen ? 'rx' : 'g').includes(tile[2]!)).length;
  const small = colored + ura + (win.riichi?.ippatsu ? 1 : 0);

  const dealer = win.seat === win.dealer;
  const points = [0, 0, 0, 0];
  const chips = [0, 0, 0, 0];
  const pay = (to: number[], payer: number, amount: number) => {
    to[payer]! -= amount;
    to[win.seat]! += amount;
  };
  const payRow = ([childRon, child, parent, dealerRon, each]: number[]) => {
    if (win.from !== null) return pay(points, win.from, dealer ? dealerRon! : childRon!);
    for (const p of [0, 1, 2, 3]) if (p !== win.seat) pay(points, p, dealer ? each! : p === win.dealer ? parent! : child!);
  };
  const payers = win.from !== null ? [win.from] : [0, 1, 2, 3].filter((p) => p !== win.seat);
  for (const p of payers) pay(chips, p, small);

  if (top.length > 0) {
    // The last of three dragon sets, or of four wind sets, that lie on the table was fed by somebody.
    const onTable = (list: string[], needed: number) => {
      const found = win.melds.filter((meld) => list.includes(face(meld.tiles[0]!)) && face(meld.tiles[1]!) === face(meld.tiles[0]!));
      return found.length === needed ? found[needed - 1]!.from : null;
    };
    const feeder = onTable(['5z', '6z', '7z'], 3) ?? onTable(['1z', '2z', '3z', '4z'], 4);
    top.forEach((name) => {
      if (feeder !== null && (name === '3 dragons' || name === 'big winds')) {
        const whole = dealer ? 48000 : 32000;
        const sharing = win.from === null || win.from === feeder ? [feeder] : [feeder, win.from];
        for (const p of sharing) {
          pay(points, p, whole / sharing.length);
          pay(chips, p, (win.from === null ? 15 : 10) / sharing.length);
        }
      } else {
        payRow([32000, 8000, 16000, 48000, 16000]);
        for (const p of payers) pay(chips, p, win.from === null ? 5 : 10);
      }
    });
    return { points, chips, han: 0, fu: 0, yaku: top.sort() };
  }

  const han = list.reduce((sum, [, n]) => sum + n, 0) + hits(win.doraIndicators) + ura + colored;
  let fu = 25;
  if (shape === 'sets') {
    fu = 20;
    for (const block of same) {
      const [exposed, concealed] = block.tiles.length === 3 ? [2, 4] : [8, 16];
      const plain = block.exposed ? exposed! : concealed!;
      fu += ORPHANS.includes(block.tiles[0]!) ? plain * 2 : plain;
    }
    if (['5z', '6z', '7z'].includes(eye)) fu += 2;
    if (eye === seatWind) fu += 2;
    if (roundWinds.includes(eye)) fu += 2;
    // Everything but a two-sided or a triplet wait.
    if (landed!.tiles.length === 2 || (at !== '' && !twoSided)) fu += 2;
    if (tsumo && !(menzen && pinfu)) fu += 2;
    if (!tsumo && menzen) fu += 10;
    if (fu === 20 && !menzen) fu += 2;
    while (fu % 10 !== 0) fu += 1;
  }
  const limit = LIMITS.find(([least]) => han >= least);
  // More than 110 fu takes three kans, which always come with at least 3 han and so with a mangan.
  const row = fu > 110 && han >= 3 ? M : TABLE[fu]![han - 1]!;
  payRow(limit ? M.map((amount) => amount * limit[1]) : row);
  return { points, chips, han, fu, yaku: list.map(([name]) => name).sort() };
}
