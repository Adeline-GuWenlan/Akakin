import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['tests/{unit,engine,integration}/**/*.test.ts'], testTimeout: 10_000 },
});
