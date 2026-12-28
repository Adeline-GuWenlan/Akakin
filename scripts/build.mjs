// Builds the client and the server side by side, and records what they were built from.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const stamp = join(root, 'dist/source-hash');

function sourceHash() {
  const files = ['index.html', 'package-lock.json', 'vite.config.ts', 'scripts/build.mjs'];
  for (const dir of ['src', 'public']) {
    for (const entry of readdirSync(join(root, dir), { recursive: true, withFileTypes: true })) {
      if (entry.isFile()) files.push(join(entry.parentPath, entry.name).slice(root.length));
    }
  }
  const hash = createHash('sha256');
  for (const file of files.sort()) hash.update(file).update('\0').update(readFileSync(join(root, file))).update('\0');
  return hash.digest('hex');
}

export function isBuilt() {
  try {
    return readFileSync(stamp, 'utf8') === sourceHash();
  } catch {
    return false;
  }
}

export async function build() {
  const { build: viteBuild } = await import('vite');
  const hash = sourceHash();
  rmSync(stamp, { force: true });
  await Promise.all([
    viteBuild({ root, logLevel: 'warn' }),
    // Three programs: the server, and the reports about its shuffles and its matches.
    viteBuild({ root, logLevel: 'warn', build: { ssr: true, rolldownOptions: { input: ['main', 'shuffles', 'matches'].map((name) => `src/server/${name}.ts`) } } }),
  ]);
  writeFileSync(stamp, hash);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await build();
