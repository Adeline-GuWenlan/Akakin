// The single startup command: build when the sources changed, then serve.
import { build, isBuilt } from './build.mjs';

if (!isBuilt()) {
  console.log('Building…');
  await build();
}
await import('../dist/server/main.js');
