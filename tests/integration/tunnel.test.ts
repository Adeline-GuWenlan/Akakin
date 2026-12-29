/** The program `cloudflared` is a fake one here (tests/support/bin). Tests never open a real tunnel. */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { installCommand, openTunnel, tunnelProblem } from '../../src/server/tunnel';
import { fakeCloudflared, runs } from '../support/edge';

// Programs start slowly on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

let fake: ReturnType<typeof fakeCloudflared>;
let tunnel: ReturnType<typeof openTunnel> | null = null;
let hosts: (string | null)[] = [];
let lines: string[] = [];
beforeEach(() => {
  fake = fakeCloudflared();
  for (const [name, value] of Object.entries(fake.env)) vi.stubEnv(name, value);
  hosts = [];
  lines = [];
});
afterEach(async () => {
  await tunnel?.stop();
  tunnel = null;
  vi.unstubAllEnvs();
  fake.remove();
});

const open = (firstRetryMs = 20) =>
  (tunnel = openTunnel({ port: 5170, onHost: (host) => hosts.push(host), log: (line) => lines.push(line), firstRetryMs }));
const wait = (check: () => void) => vi.waitFor(check, { timeout: 20_000, interval: 10 });

test('the address appears when the tunnel is connected, and stopping ends the program', async () => {
  open();
  await wait(() => expect(hosts).toEqual(['fake-tunnel-1.trycloudflare.com']));
  const [start] = fake.starts();
  expect(start!.args).toBe('tunnel --no-autoupdate --url http://localhost:5170');
  await tunnel!.stop();
  expect(runs(start!.pid)).toBe(false);
  expect(hosts).toHaveLength(1);
  expect(fake.starts()).toHaveLength(1);
});

test('after a crash there is a new tunnel with a new address, and in between there is none', async () => {
  open();
  await wait(() => expect(hosts).toHaveLength(1));
  process.kill(fake.starts()[0]!.pid, 'SIGKILL');
  await wait(() => expect(hosts).toEqual(['fake-tunnel-1.trycloudflare.com', null, 'fake-tunnel-2.trycloudflare.com']));
  expect(lines).toEqual(['The tunnel has ended. Opening a new one…']);
});

test('without a network it says why, waits longer each time, and works as soon as it can', async () => {
  writeFileSync(join(fake.folder, 'fail'), '');
  open(100);
  await wait(() => expect(fake.starts().length).toBeGreaterThanOrEqual(3));
  // The address of Cloudflare's service in the error message is not the address of a tunnel.
  expect(hosts).toEqual([]);
  expect(lines[0]).toContain('no such host');
  rmSync(join(fake.folder, 'fail'));
  await wait(() => expect(hosts.at(-1)).toMatch(/^fake-tunnel-\d+\.trycloudflare\.com$/));
});

test('stopping while it waits for the next try starts nothing any more', async () => {
  writeFileSync(join(fake.folder, 'fail'), '');
  open(200);
  await wait(() => expect(lines).toContain('Trying again in 1 s…'));
  await tunnel!.stop();
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(fake.starts()).toHaveLength(1);
});

test('a missing program is reported with the command that installs it', async () => {
  vi.stubEnv('PATH', fake.folder);
  expect(await tunnelProblem(fake.folder)).toContain(installCommand());
  expect(fake.starts()).toEqual([]);
});

test('each system gets its own command', () => {
  expect(installCommand('darwin', '')).toBe('brew install cloudflared');
  expect(installCommand('win32', '')).toBe('winget install --id Cloudflare.cloudflared');
  expect(installCommand('linux', 'NAME="Linux Mint"\nID=linuxmint\nID_LIKE="ubuntu debian"\n')).toContain('apt-get install cloudflared');
  expect(installCommand('linux', 'ID=fedora\n')).toContain('yum install cloudflared');
  expect(installCommand('linux', 'ID=arch\n')).toContain('pacman');
  expect(installCommand('linux', '')).toContain('https://developers.cloudflare.com/tunnel/downloads/');
});

test('a configuration file of another tunnel is reported and left alone', async () => {
  expect(await tunnelProblem(fake.folder)).toBeNull();
  mkdirSync(join(fake.folder, '.cloudflared'));
  const file = join(fake.folder, '.cloudflared', 'config.yaml');
  writeFileSync(file, 'tunnel: mine\n');
  expect(await tunnelProblem(fake.folder)).toContain(`mv "${file}" "${file}.off"`);
  expect(readFileSync(file, 'utf8')).toBe('tunnel: mine\n');
});
