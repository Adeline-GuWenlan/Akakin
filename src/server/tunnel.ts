/**
 * Runs Cloudflare's program `cloudflared`, which gives this server a public https address for as long as it runs. No account
 * is needed (a "Quick Tunnel"). Nothing is ever installed or changed here: if something is missing, the host is told.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const DOWNLOADS = 'https://developers.cloudflare.com/tunnel/downloads/';
/** The program prints its address in a box. Its error messages have other addresses of the same service in them. */
const ADDRESS = /\|\s+https:\/\/([a-z0-9-]+\.trycloudflare\.com)\s+\|/;
const CONNECTED = 'Registered tunnel connection';
/** How long to wait for `CONNECTED` after the address is known. Another version might say it in other words. */
const CONNECT_MS = 15_000;
const FIRST_RETRY_MS = 1_000;
const LONGEST_RETRY_MS = 60_000;
/** The program can wait half a minute for open connections. Nobody wants that after Ctrl+C. */
const STOP_MS = 2_000;

/** Why no tunnel can be opened on this computer and what to do about it, or null if nothing is in the way. */
export async function tunnelProblem(home = homedir()): Promise<string | null> {
  if (!(await isInstalled())) {
    return [
      'To let friends join over the internet, install cloudflared, a free program by Cloudflare. No account is needed.',
      '',
      `  ${installCommand()}`,
      '',
      'Then open a new terminal and run "npm run host" again.',
      `Other ways to install it: ${DOWNLOADS}`,
    ].join('\n');
  }
  const config = configFile(home);
  if (!config) return null;
  const rename = process.platform === 'win32' ? 'ren' : config.startsWith(home) ? 'mv' : 'sudo mv';
  const target = process.platform === 'win32' ? 'config.off' : `"${config}.off"`;
  return [
    'cloudflared has a configuration file on this computer, and Quick Tunnels do not work next to one:',
    '',
    `  ${config}`,
    '',
    'It belongs to another tunnel of yours. Give it another name while you play, and its old name afterwards:',
    '',
    `  ${rename} "${config}" ${target}`,
  ].join('\n');
}

function isInstalled(): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn('cloudflared', ['--version'], { stdio: 'ignore' });
    child.on('error', () => resolve(false));
    child.on('close', () => resolve(true));
  });
}

/** The places where cloudflared looks for its settings, in its own order. */
function configFile(home: string): string | undefined {
  const folders = ['.cloudflared', '.cloudflare-warp', 'cloudflare-warp'].map((folder) => join(home, folder));
  if (process.platform !== 'win32') folders.push('/etc/cloudflared', '/usr/local/etc/cloudflared');
  return folders.flatMap((folder) => [join(folder, 'config.yml'), join(folder, 'config.yaml')]).find((file) => existsSync(file));
}

/** From Cloudflare's documentation. For Windows that has downloads only, and winget installs the same files. */
export function installCommand(platform: string = process.platform, release = linuxRelease()): string {
  if (platform === 'darwin') return 'brew install cloudflared';
  if (platform === 'win32') return 'winget install --id Cloudflare.cloudflared';
  const system = /^ID(_LIKE)?=.*$/gm;
  const names = (release.match(system) ?? []).join(' ');
  if (/debian|ubuntu/.test(names)) {
    return (
      'sudo mkdir -p --mode=0755 /usr/share/keyrings && ' +
      'curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null && ' +
      'echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" | ' +
      'sudo tee /etc/apt/sources.list.d/cloudflared.list && sudo apt-get update && sudo apt-get install cloudflared'
    );
  }
  if (/fedora|rhel|centos/.test(names)) {
    return 'curl -fsSl https://pkg.cloudflare.com/cloudflared.repo | sudo tee /etc/yum.repos.d/cloudflared.repo && sudo yum install cloudflared';
  }
  if (/arch/.test(names)) return 'sudo pacman -Syu cloudflared';
  return `Download it for your system from ${DOWNLOADS}`;
}

function linuxRelease(): string {
  try {
    return readFileSync('/etc/os-release', 'utf8');
  } catch {
    return '';
  }
}

export interface TunnelOptions {
  port: number;
  /** Gets the host name of each new tunnel when friends can use it, and null as soon as it has ended. */
  onHost: (host: string | null) => void;
  log?: (line: string) => void;
  firstRetryMs?: number;
}

/** Keeps a tunnel open until it is stopped. Every new tunnel has a new address. */
export function openTunnel({ port, onHost, log = console.log, firstRetryMs = FIRST_RETRY_MS }: TunnelOptions): { stop(): Promise<void> } {
  let child: ChildProcess | null = null;
  let retry: NodeJS.Timeout | undefined;
  let retryMs = firstRetryMs;
  let stopped = false;

  const start = () => {
    const startedAt = Date.now();
    // It would otherwise replace itself with a newer version now and then, and the address would change.
    const running = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    child = running;
    const said: string[] = [];
    let host: string | null = null;
    let open = false;
    let patience: NodeJS.Timeout | undefined;
    const ready = () => {
      if (!host || open || stopped || child !== running) return;
      open = true;
      onHost(host);
    };
    createInterface({ input: running.stderr! }).on('line', (line) => {
      said.push(line);
      if (said.length > 5) said.shift();
      const found = ADDRESS.exec(line)?.[1];
      if (found && !host) {
        host = found;
        patience = setTimeout(() => {
          log('cloudflared does not say that it is connected. If the link does not open, your network may block port 7844.');
          ready();
        }, CONNECT_MS);
      }
      if (line.includes(CONNECTED)) {
        clearTimeout(patience);
        ready();
      }
    });

    const ended = () => {
      if (child !== running) return;
      child = null;
      clearTimeout(patience);
      if (stopped) return;
      if (open) onHost(null);
      // A tunnel that was good for a while starts the waiting times again.
      if (Date.now() - startedAt > LONGEST_RETRY_MS) retryMs = firstRetryMs;
      log(open ? 'The tunnel has ended. Opening a new one…' : `The tunnel could not be opened. cloudflared says:\n${said.join('\n')}`);
      if (!open) log(`Trying again in ${Math.ceil(retryMs / 1000)} s…`);
      retry = setTimeout(start, retryMs);
      retryMs = Math.min(retryMs * 2, LONGEST_RETRY_MS);
    };
    running.on('error', (error) => (said.push(String(error)), ended()));
    running.on('close', ended);
  };
  start();

  // Whatever ends this program also ends the other one.
  const kill = () => void child?.kill();
  process.on('exit', kill);

  return {
    stop: async () => {
      stopped = true;
      clearTimeout(retry);
      process.off('exit', kill);
      const running = child;
      if (!running) return;
      await new Promise<void>((resolve) => {
        const force = setTimeout(() => running.kill('SIGKILL'), STOP_MS);
        running.once('close', () => (clearTimeout(force), resolve()));
        running.kill();
      });
    },
  };
}
