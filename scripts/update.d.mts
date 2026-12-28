export interface UpdateOptions {
  root?: string;
  env?: Record<string, string | undefined>;
  log?: (line: string) => void;
  /** Null when there is nobody to ask. */
  ask?: ((question: string) => Promise<string>) | null;
  /** Installs the packages, and says whether that worked. */
  install?: (root: string) => Promise<boolean>;
}
export function update(options?: UpdateOptions): Promise<void>;
