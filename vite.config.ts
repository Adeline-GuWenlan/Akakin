import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `--ssr`-style build for the server, plain build for the client. See scripts/build.mjs.
export default defineConfig(({ isSsrBuild }) => ({
  plugins: isSsrBuild ? [] : [react()],
  publicDir: isSsrBuild ? false : 'public',
  build: {
    outDir: isSsrBuild ? 'dist/server' : 'dist/client',
    emptyOutDir: true,
    // The page's content policy refuses images in data: addresses.
    assetsInlineLimit: 0,
    target: isSsrBuild ? 'node22' : 'baseline-widely-available',
  },
}));
