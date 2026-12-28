// Lets friends reach this computer's Akakin server through SSH, and nothing else on it. See docs/PLAY_TOGETHER.md.
//
//   npm run invite               add the public keys that you paste, then print what to send to your friends. Without a
//                                key it prints that again, with the address that this computer has now
//   npm run invite -- --remove   remove every key that was added here
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir, networkInterfaces, userInfo } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const MARK = 'akakin-guest';
const START = 'restrict,port-forwarding,permitopen=';
const NO_SHELL = 'echo This key only opens the Akakin table. Add -N to the ssh command.';

/**
 * `restrict` switches everything off, and `port-forwarding` allows forwarding again: to the game (`permitopen`) and from
 * nowhere, because no address can have the name in `permitlisten`. `command` takes the place of a shell, a command or
 * SFTP. An old sshd that does not know one of these options refuses the whole line.
 */
const optionsFor = (port) => `${START}"127.0.0.1:${port}",permitlisten="none.invalid:1",command="${NO_SHELL}"`;
const isGuest = (line) => line.startsWith(START) && line.trimEnd().endsWith(` ${MARK}`);

/** The parts of a key after its type: how many there are, and what the first or second has to be. */
const TYPES = {
  'ssh-ed25519': ([key, ...rest]) => key?.length === 32 && rest.length === 0,
  'ssh-rsa': ([, modulus, ...rest]) => modulus?.length >= 256 && rest.length === 0,
  'ecdsa-sha2-nistp256': (parts) => parts.length === 2 && String(parts[0]) === 'nistp256',
  'ecdsa-sha2-nistp384': (parts) => parts.length === 2 && String(parts[0]) === 'nistp384',
  'ecdsa-sha2-nistp521': (parts) => parts.length === 2 && String(parts[0]) === 'nistp521',
  'sk-ssh-ed25519@openssh.com': ([key, ...rest]) => key?.length === 32 && rest.length === 1,
  'sk-ecdsa-sha2-nistp256@openssh.com': (parts) => parts.length === 3 && String(parts[0]) === 'nistp256',
};

/** The key in a pasted line as `type base64`, or null. Options and comments around it are dropped. */
export function readKey(line) {
  const words = line.trim().split(/\s+/);
  const at = words.findIndex((word) => Object.hasOwn(TYPES, word));
  if (at < 0) return null;
  const [type, text = ''] = words.slice(at);
  const blob = Buffer.from(text, 'base64');
  if (text === '' || blob.toString('base64') !== text) return null;
  const parts = [];
  for (let rest = blob; rest.length > 0; ) {
    if (rest.length < 4 || rest.length < 4 + rest.readUInt32BE()) return null;
    parts.push(rest.subarray(4, 4 + rest.readUInt32BE()));
    rest = rest.subarray(4 + parts.at(-1).length);
  }
  return String(parts[0]) === type && TYPES[type](parts.slice(1)) ? `${type} ${text}` : null;
}

/** The file with this key for this port. Lines that were not made here are never changed. */
export function addGuest(text, key, port) {
  const line = `${optionsFor(port)} ${key} ${MARK}`;
  const lines = text.split('\n');
  const known = lines.findIndex((other) => !other.trimStart().startsWith('#') && readKey(other) === key);
  if (known < 0) return { status: 'added', text: `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${line}\n` };
  if (!isGuest(lines[known])) return { status: 'owner', text };
  if (lines[known] === line) return { status: 'known', text };
  return { status: 'updated', text: lines.with(known, line).join('\n') };
}

export function removeGuests(text) {
  const lines = text.split('\n');
  const kept = lines.filter((line) => !isGuest(line));
  return { removed: lines.length - kept.length, text: kept.join('\n') };
}

/** Where friends may reach this computer, best guess first. Tailscale gives out 100.64.0.0/10. */
export function addressesOf(interfaces) {
  const found = { wifi: [], tailscale: [], other: [] };
  for (const [name, entries] of Object.entries(interfaces)) {
    if (/^(docker|br-|veth|virbr|bridge|vmnet|podman|cni)/.test(name)) continue;
    for (const { family, internal, address } of entries ?? []) {
      if (family !== 'IPv4' || internal || address.startsWith('169.254.')) continue;
      const [a, b] = address.split('.').map(Number);
      if (a === 100 && b >= 64 && b < 128) found.tailscale.push(address);
      else if (a === 10 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168)) found.wifi.push(address);
      else found.other.push(address);
    }
  }
  return found;
}

export const message = (user, address, port) => `\
1. Open a new terminal (Windows: PowerShell), paste this line, and leave the window open while we play.
   The first time, answer "yes". After that it prints nothing: that means it works.

cd ~; ssh -N -i akakin -o IdentitiesOnly=yes -L ${port}:127.0.0.1:${port} ${user}@${address}

2. Then open the join link that I send you. It starts with http://localhost:${port}`;

// --- The command ---

const folder = join(homedir(), '.ssh');
const file = join(folder, 'authorized_keys');
const readFile = () => (existsSync(file) ? readFileSync(file, 'utf8') : '');

/** Written next to the old file and then moved over it, so that a failure never leaves half a file. */
function writeFile(text) {
  if (!existsSync(folder)) mkdirSync(folder, { mode: 0o700 });
  if (!existsSync(file)) return writeFileSync(file, text, { mode: 0o600 });
  const target = realpathSync(file);
  const next = `${target}.akakin`;
  writeFileSync(next, text, { mode: 0o600 });
  chmodSync(next, 0o600);
  renameSync(next, target);
}

const SAID = {
  added: 'Added.',
  known: 'This key is here already.',
  updated: 'This key was here for another port. It now opens this one.',
  owner: 'This key can already log in to your account by a line that was not made here. Nothing was changed.',
};

async function invite(port) {
  const terminal = process.stdin.isTTY;
  const lines = createInterface({ input: process.stdin, output: terminal ? process.stdout : undefined });
  console.log('Paste the public key of a friend and press Enter. Press Enter on an empty line when you have them all.');
  let good = 0;
  let secret = false;
  lines.setPrompt('> ');
  if (terminal) lines.prompt();
  for await (const line of lines) {
    if (secret) secret = !line.includes('-----END');
    else if (line.includes('PRIVATE KEY')) {
      secret = !line.includes('-----END');
      console.log(
        'STOP: this is a PRIVATE key. It was not used. Nobody but its owner may have it, so it is spoiled now:\n' +
          'your friend should delete akakin and akakin.pub, make a new key, and send the line that starts with "ssh-ed25519".',
      );
    } else if (line.trim() === '') {
      if (terminal) break;
    } else {
      const key = readKey(line);
      const result = key && addGuest(readFile(), key, port);
      if (result) good += 1;
      if (result?.status === 'added' || result?.status === 'updated') writeFile(result.text);
      console.log(result ? SAID[result.status] : 'This is not a whole public key. It has to be one line that starts with "ssh-ed25519".');
    }
    if (terminal) lines.prompt();
  }
  lines.close();
  if (good === 0) {
    console.log('No key was added.');
    // Friends whose keys are here may still need the message again, because the address has changed.
    if (!readFile().split('\n').some(isGuest)) return;
  }

  if (!(await sshIsOn())) console.log('\nSSH does not answer on this computer yet. Switch it on first: docs/PLAY_TOGETHER.md, "SSH with keys".');
  const { wifi, tailscale, other } = addressesOf(networkInterfaces());
  const user = userInfo().username;
  const send = (who, address) => console.log(`\n=== Send this to ${who} ===\n\n${message(user, address, port)}`);
  for (const address of wifi) send('friends on the same Wi-Fi', address);
  for (const address of tailscale) send('friends who use Tailscale', address);
  if (wifi.length + tailscale.length === 0) send('your friends', other[0] ?? 'ADDRESS-OF-THIS-COMPUTER');
}

const sshIsOn = () =>
  new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port: 22, timeout: 2000 });
    const done = (on) => () => (socket.destroy(), resolve(on));
    socket.on('connect', done(true)).on('error', done(false)).on('timeout', done(false));
  });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 5170);
  const args = process.argv.slice(2);
  if (process.platform === 'win32') {
    console.error('This command works on macOS and Linux. Let a friend with one of them be the host.');
    process.exitCode = 1;
  } else if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`PORT must be a number from 1 to 65535, not "${process.env.PORT}".`);
    process.exitCode = 1;
  } else if (args.length === 0) await invite(port);
  else if (args.length === 1 && args[0] === '--remove') {
    const { removed, text } = removeGuests(readFile());
    if (removed > 0) writeFile(text);
    console.log(`Removed ${removed} ${removed === 1 ? 'key' : 'keys'}. A friend who is connected right now stays connected until you stop the server.`);
  } else {
    console.error('Use "npm run invite", or "npm run invite -- --remove".');
    process.exitCode = 1;
  }
}
