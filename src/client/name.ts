import { NAME_MAX } from '../shared/protocol';

/** Drop the invisible characters that the server refuses, so that pasted names just work. */
export function cleanName(input: string): string {
  return input
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '')
    .trim()
    .slice(0, NAME_MAX);
}
