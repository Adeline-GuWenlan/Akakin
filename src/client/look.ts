/** What the middle of the table looks like. Each player chooses it for their own window, and nobody else sees it. */
import { useSyncExternalStore } from 'react';

const PICTURES = import.meta.glob<string>('./table/looks/*.webp', { eager: true, query: '?url', import: 'default' });

/** `scripts/looks.mjs` draws the pictures: each pattern in each blue. The first of each is what everybody starts with. */
export const PATTERNS = { 'pine-bough': 'Pine bough', inden: 'Dragonflies', kumiko: 'Basket weave' };
export const BLUES = { kachi: 'Grey blue', sea: 'Night sea', ink: 'Ink' };
export interface Look {
  pattern: keyof typeof PATTERNS;
  blue: keyof typeof BLUES;
}

const KEY = 'akakin:look';
const listeners = new Set<() => void>();
let look = stored();

/** Local storage, so that the choice is still there in the next match. It may be missing or hold anything. */
function stored(): Look {
  const start: Look = { pattern: 'pine-bough', blue: 'kachi' };
  try {
    const { pattern, blue } = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Look>;
    return { pattern: pattern && Object.hasOwn(PATTERNS, pattern) ? pattern : start.pattern, blue: blue && Object.hasOwn(BLUES, blue) ? blue : start.blue };
  } catch {
    return start;
  }
}

export function chooseLook(change: Partial<Look>): void {
  look = { ...look, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(look));
  } catch {
    // The choice then holds until the window closes.
  }
  for (const listener of listeners) listener();
}

export const useLook = (): Look =>
  useSyncExternalStore(
    (listener) => (listeners.add(listener), () => listeners.delete(listener)),
    () => look,
  );

export const pictureOf = ({ pattern, blue }: Look): string => PICTURES[`./table/looks/${pattern}-${blue}.webp`]!;
