/**
 * Does on this computer what Cloudflare and its tunnel do: takes requests for a public host name and passes them on to
 * `localhost`, with that name as Host and with Cloudflare's headers. Nothing of it can be reached from elsewhere.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, request, type IncomingMessage, type RequestListener } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { delimiter, join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Duplex } from 'node:stream';
import { fileURLToPath } from 'node:url';

/** What Cloudflare adds. Whatever a visitor sends under these names is thrown away, as there. */
export const cloudflareHeaders = (visitor = '203.0.113.7') => ({
  'cf-connecting-ip': visitor,
  'cf-ray': '8f0000000000abcd-EWR',
  'cf-visitor': '{"scheme":"https"}',
  'cf-ipcountry': 'US',
  'cdn-loop': 'cloudflare; loops=1',
  'x-forwarded-for': visitor,
  'x-forwarded-proto': 'https',
});

export interface Edge {
  port: number;
  /** Break all connections, as when a tunnel ends. New ones are possible. */
  cut(): void;
  close(): Promise<void>;
}

export async function startEdge(target: number, { tls = false } = {}): Promise<Edge> {
  const forward = (incoming: IncomingMessage) =>
    request({
      host: 'localhost',
      port: target,
      method: incoming.method,
      path: incoming.url,
      headers: { ...incoming.headers, ...cloudflareHeaders() },
    });
  const pass: RequestListener = (incoming, response) => {
    const outgoing = forward(incoming);
    outgoing.on('response', (answer) => {
      response.writeHead(answer.statusCode!, answer.headers);
      answer.pipe(response);
    });
    outgoing.on('error', () => response.writeHead(502).end());
    incoming.pipe(outgoing);
  };
  const server = tls ? createSecureServer(throwawayCertificate(), pass) : createServer(pass);
  const open = new Set<Duplex>();
  server.on('connection', (socket: Duplex) => {
    open.add(socket);
    socket.on('close', () => open.delete(socket));
  });
  server.on('upgrade', (incoming: IncomingMessage, client: Duplex, head: Buffer) => {
    const outgoing = forward(incoming);
    const answer = (from: IncomingMessage) => {
      client.write(`HTTP/1.1 ${from.statusCode} ${from.statusMessage}\r\n`);
      for (let i = 0; i < from.rawHeaders.length; i += 2) client.write(`${from.rawHeaders[i]}: ${from.rawHeaders[i + 1]}\r\n`);
      client.write('\r\n');
    };
    outgoing.on('upgrade', (from, socket, first) => {
      answer(from);
      client.write(first);
      socket.write(head);
      socket.pipe(client).pipe(socket);
      for (const [one, other] of [[client, socket], [socket, client]] as const) {
        one.on('error', () => other.destroy());
        one.on('close', () => other.destroy());
      }
    });
    outgoing.on('response', (from) => (answer(from), client.end()));
    outgoing.on('error', () => client.destroy());
    client.on('error', () => outgoing.destroy());
    outgoing.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const cut = () => {
    for (const socket of open) socket.destroy();
  };
  return {
    port: (server.address() as AddressInfo).port,
    cut,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        cut();
      }),
  };
}

function throwawayCertificate(): { key: Buffer; cert: Buffer } {
  const folder = mkdtempSync(join(tmpdir(), 'akakin-cert-'));
  try {
    const [key, cert] = [join(folder, 'key.pem'), join(folder, 'cert.pem')];
    const words = 'req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=*.trycloudflare.com -keyout'.split(' ');
    execFileSync('openssl', [...words, key, '-out', cert], { stdio: 'ignore' });
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally {
    rmSync(folder, { recursive: true });
  }
}

/** Puts the fake `cloudflared` of tests/support/bin first in the PATH, with a folder where it notes its starts. */
export function fakeCloudflared() {
  const folder = mkdtempSync(join(tmpdir(), 'akakin-tunnel-'));
  const bin = fileURLToPath(new URL('./bin', import.meta.url));
  const starts = () => {
    try {
      const lines = readFileSync(join(folder, 'starts'), 'utf8').trim().split('\n');
      return lines.map((line) => ({ pid: Number(line.split(' ')[0]), args: line.slice(line.indexOf(' ') + 1) }));
    } catch {
      return [];
    }
  };
  return {
    folder,
    env: { PATH: `${bin}${delimiter}${process.env.PATH}`, FAKE_CLOUDFLARED: folder, HOME: folder },
    starts,
    remove: () => rmSync(folder, { recursive: true, force: true }),
  };
}

/** Whether a program still runs. */
export function runs(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
