import { fileURLToPath } from 'node:url';
import { findAi } from './ai';
import { startApp } from './http';
import { isLogOff, matchFolder, matchLog } from './match-log';
import { logPath, shuffleLog } from './shuffle-log';
import { openTunnel, tunnelProblem } from './tunnel';

/**
 * `npm run host`: also open the game to friends on the internet. With an address behind it, somebody else runs the way in:
 * `tailscale funnel` (docs/PLAY_TOGETHER.md).
 */
const [, , word, address] = process.argv;
const hosting = word === 'host';
const funnel = address === undefined ? null : /^(?:https:\/\/)?((?:[a-z0-9-]+\.)+ts\.net)\/?$/.exec(address)?.[1];
const command = hosting ? 'npm run host' : 'npm start';

const port = Number(process.env.PORT ?? 5170);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`PORT must be a number from 0 to 65535, not "${process.env.PORT}".`);
  process.exit(1);
}
if (funnel === undefined) {
  console.error(`"${address}" is not an address of Tailscale Funnel. It looks like https://my-computer.tail1234.ts.net`);
  process.exit(1);
}
const problem = hosting && !funnel ? await tunnelProblem() : null;
if (problem) {
  console.error(problem);
  process.exit(1);
}

const { program: ai, missing } = findAi();
if (missing) console.error(`${missing}. The game runs without an AI.`);

try {
  // This file is built to dist/server/, next to dist/client/.
  const app = await startApp({
    port,
    clientDir: fileURLToPath(new URL('../client', import.meta.url)),
    ai,
    recordDeal: shuffleLog(logPath(import.meta.url)),
    ...(isLogOff() ? {} : { recordMatch: matchLog(matchFolder(import.meta.url)) }),
  });
  const local = `http://localhost:${app.port}`;
  console.log(`Akakin is running at ${local}`);

  let links = 0;
  const showLink = (host: string | null) => {
    app.setPublicHost(host);
    if (!host) return;
    links += 1;
    const rooms = app.openRooms();
    const line = '='.repeat(72);
    console.log(`\n${line}\n  Public link:  https://${host}\n`);
    if (rooms.length > 0) {
      console.log(`  ${links > 1 ? 'The old link is dead. ' : ''}Send your friends this link:`);
      for (const id of rooms) console.log(`  https://${host}/r/${id}`);
      console.log('\n  In a running match, press "New link for this seat" next to each friend who is offline,');
      console.log('  and send each of them their own link instead.');
    } else {
      console.log(`  1. Open ${local} on this computer and create a room.`);
      console.log('  2. Press "Copy link" in the room and send that link to your friends.');
    }
    console.log(`\n  Ctrl+C ends the game and closes the link.\n${line}`);
  };
  if (funnel) showLink(funnel);
  else if (hosting) {
    app.setPublicHost(null);
    console.log('Opening a public link…');
  }
  const tunnel = hosting && !funnel ? openTunnel({ port: app.port, onHost: showLink }) : null;

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void Promise.all([app.close(), tunnel?.stop()]).then(() => process.exit(0)));
  }
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
  console.error(`Port ${port} is already in use. Choose another one, for example: PORT=${port + 1} ${command}`);
  process.exit(1);
}
