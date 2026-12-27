/** Types for the tests. The start scripts are plain JavaScript, because Node runs them before anything is built. */
import type { networkInterfaces } from 'node:os';

export function readKey(line: string): string | null;
export function addGuest(text: string, key: string, port: number): { status: 'added' | 'known' | 'updated' | 'owner'; text: string };
export function removeGuests(text: string): { removed: number; text: string };
export function addressesOf(interfaces: ReturnType<typeof networkInterfaces>): Record<'wifi' | 'tailscale' | 'other', string[]>;
export function message(user: string, address: string, port: number): string;
