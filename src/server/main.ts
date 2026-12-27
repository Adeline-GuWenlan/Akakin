import { fileURLToPath } from 'node:url';
import { startApp } from './http';
import { logPath, shuffleLog } from './shuffle-log';

const port = Number(process.env.PORT ?? 5170);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`PORT must be a number from 0 to 65535, not "${process.env.PORT}".`);
  process.exit(1);
}

try {
  // This file is built to dist/server/, next to dist/client/.
  const app = await startApp({
    port,
    clientDir: fileURLToPath(new URL('../client', import.meta.url)),
    recordDeal: shuffleLog(logPath(import.meta.url)),
  });
  console.log(`Akakin is running at http://localhost:${app.port}`);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void app.close().then(() => process.exit(0)));
  }
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
  console.error(`Port ${port} is already in use. Choose another one, for example: PORT=${port + 1} npm start`);
  process.exit(1);
}
