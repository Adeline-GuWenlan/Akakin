// Reads the match log: build when the sources changed, then list, check or export the matches.
import { build, isBuilt } from './build.mjs';

if (!isBuilt()) await build();
await import('../dist/server/matches.js');
