// Reads the shuffle log: build when the sources changed, then run the report.
import { build, isBuilt } from './build.mjs';

if (!isBuilt()) await build();
await import('../dist/server/shuffles.js');
