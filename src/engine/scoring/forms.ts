/** Every way to read a complete hand as sets and a pair, seven pairs or thirteen orphans. */
import { isSevenPairs, isThirteenOrphans, type Counts } from '../shape';
import { EAST, KINDS, kindOf, type Kind } from '../tiles';
import type { Meld } from './types';

export interface Group {
  type: 'sequence' | 'triplet';
  /** The kind of a triplet, or the lowest kind of a sequence. */
  kind: Kind;
  /** Called, or a triplet completed by a Ron. This matters for fu and concealed triplets, not for a closed hand. */
  melded: boolean;
  kan: boolean;
}

export type Wait = 'two-sided' | 'closed' | 'edge' | 'triplet' | 'pair';

export type Form =
  | { type: 'sets'; groups: Group[]; pair: Kind; wait: Wait }
  | { type: 'seven-pairs' }
  | { type: 'thirteen-orphans' };

/** `counts` is the concealed part of the hand including the winning tile, which has the face `winAs`. */
export function formsOf(counts: Counts, melds: readonly Meld[], winAs: Kind, method: 'tsumo' | 'ron'): Form[] {
  const forms: Form[] = [];
  const called = melds.map(meldGroup);
  for (let pair = 0; pair < KINDS; pair++) {
    if (counts[pair]! < 2) continue;
    const rest = [...counts];
    rest[pair]! -= 2;
    for (const groups of splits(rest)) {
      if (pair === winAs) forms.push({ type: 'sets', groups: [...groups, ...called], pair, wait: 'pair' });
      // The winning tile may complete any one of the sets that contain it.
      groups.forEach((group, i) => {
        const same = (other: Group) => other.type === group.type && other.kind === group.kind;
        const wait = waitIn(group, winAs);
        if (!wait || groups.findIndex(same) !== i) return;
        const completed = { ...group, melded: group.type === 'triplet' && method === 'ron' };
        forms.push({ type: 'sets', groups: [...groups.with(i, completed), ...called], pair, wait });
      });
    }
  }
  if (melds.length === 0 && isSevenPairs(counts)) forms.push({ type: 'seven-pairs' });
  if (melds.length === 0 && isThirteenOrphans(counts)) forms.push({ type: 'thirteen-orphans' });
  return forms;
}

export function meldGroup({ type, tiles }: Meld): Group {
  return {
    type: type === 'chi' ? 'sequence' : 'triplet',
    kind: Math.min(...tiles.map(kindOf)),
    melded: type !== 'ankan',
    kan: tiles.length === 4,
  };
}

/** Every split into sets only. The lowest tile always goes first, so no split is found twice. */
function splits(counts: Counts): Group[][] {
  const kind = counts.findIndex((n) => n > 0);
  if (kind < 0) return [[]];
  const found: Group[][] = [];
  const take = (type: Group['type'], kinds: readonly Kind[]) => {
    const rest = [...counts];
    for (const k of kinds) rest[k]! -= 1;
    if (kinds.some((k) => rest[k]! < 0)) return;
    for (const others of splits(rest)) found.push([{ type, kind, melded: false, kan: false }, ...others]);
  };
  take('triplet', [kind, kind, kind]);
  if (kind < EAST && kind % 9 <= 6) take('sequence', [kind, kind + 1, kind + 2]);
  return found;
}

/** How the hand waited if `winAs` completed this group, or null if the group does not contain it. */
function waitIn({ type, kind }: Group, winAs: Kind): Wait | null {
  if (type === 'triplet') return winAs === kind ? 'triplet' : null;
  switch (winAs - kind) {
    case 0:
      return kind % 9 === 6 ? 'edge' : 'two-sided';
    case 1:
      return 'closed';
    case 2:
      return kind % 9 === 0 ? 'edge' : 'two-sided';
    default:
      return null;
  }
}
