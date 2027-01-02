export interface Program {
  name: string;
  needs: string[];
  install: (root: string) => Promise<boolean>;
  byHand: string;
}
export const AI: Program;
export interface UpdateOptions {
  root?: string;
  env?: Record<string, string | undefined>;
  log?: (line: string) => void;
  /** Null when there is nobody to ask. */
  ask?: ((question: string) => Promise<string>) | null;
  /** What is in `root`, if it is not the game */
  program?: Program;
  /** Installs the packages, and says whether that worked. */
  install?: (root: string) => Promise<boolean>;
}
export function update(options?: UpdateOptions): Promise<void>;
