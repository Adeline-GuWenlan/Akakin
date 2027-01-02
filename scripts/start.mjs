// The single startup command: offer a newer version, build when the sources changed, then serve. With the word `host`
// (`npm run host`), src/server/main.ts also opens a public link.
import { existsSync } from 'node:fs';
import { AI, update } from './update.mjs';

try {
  await update();
  if (process.env.AKAKIN_AI && existsSync(process.env.AKAKIN_AI)) await update({ root: process.env.AKAKIN_AI, program: AI });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
// Not before the update, which may have changed this file.
const { build, isBuilt } = await import('./build.mjs');
if (!isBuilt()) {
  console.log('Building…');
  await build();
}
await import('../dist/server/main.js');
