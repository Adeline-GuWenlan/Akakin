/**
 * The HTTP side: serves the built client and upgrades `/ws`, for this machine and, with `npm run host`, for whoever comes
 * through the tunnel.
 */
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { isIPv6, type AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { WebSocketServer } from 'ws';
import { WS_PATH } from '../shared/protocol';
import { Hub, type HubOptions, type Source } from './hub';

export interface AppOptions extends HubOptions {
  clientDir: string;
  /** 0 picks a free port. */
  port: number;
}

export interface App {
  port: number;
  /** Let visitors in under this host name and no other. Null while there is no tunnel. */
  setPublicHost(host: string | null): void;
  /** The ids of the rooms that somebody has open. */
  openRooms(): string[];
  close(): Promise<void>;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

const QUICK_TUNNEL = '.trycloudflare.com';

/** Headers that Cloudflare and Tailscale add to what they forward. Both connect from this computer, so the address says nothing. */
const FORWARDED = /^(cf-|cdn-loop$|x-forwarded-)/;

/**
 * Who is asking: a window on this computer, a visitor who came through the tunnel, or null for a request to refuse.
 * Refusing foreign Host and Origin headers stops other websites from reaching this server through the browser.
 */
function sourceOf(request: IncomingMessage, publicHost: string | null): Source | null {
  const { host, origin } = request.headers;
  if (!host) return null;
  if (LOCAL_HOST.test(host)) {
    if (Object.keys(request.headers).some((name) => FORWARDED.test(name))) return null;
    return origin === undefined || origin === `http://${host}` ? { visitor: null } : null;
  }
  if (host !== publicHost || (origin !== undefined && origin !== `https://${host}`)) return null;
  // Each service sets one header itself, whatever the visitor sent under that name. Only that one can be believed.
  const header = host.endsWith(QUICK_TUNNEL) ? 'cf-connecting-ip' : 'x-forwarded-for';
  return { visitor: visitorOf(String(request.headers[header] ?? '')) };
}

/** One visitor is one address. With IPv6 it is the first half, because the other half is free to choose. */
export function visitorOf(address: string): string {
  if (!isIPv6(address)) return address;
  const [head = '', tail] = address.split('::');
  const groups = head.split(':');
  const missing = tail === undefined ? 0 : 8 - groups.length - tail.split(':').length;
  const all = [...groups, ...Array<string>(Math.max(0, missing)).fill('0'), ...(tail ?? '').split(':')];
  return all.slice(0, 4).map((group) => Number.parseInt(group || '0', 16)).join(':');
}

const NO_ROOM_PAGE = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Akakin Mahjong</title>
<h1>Akakin Mahjong</h1>
<p>Please ask the host for the link of the room. It looks like this address with <code>/r/…</code> at the end.</p>
</html>
`;

export async function startApp(options: AppOptions): Promise<App> {
  const hub = new Hub(options);
  let publicHost: string | null = null;
  const server = createServer((request, response) => {
    serve(options.clientDir, sourceOf(request, publicHost), request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    const source = sourceOf(request, publicHost);
    const refuse = (status: string) => void socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    if (!source || request.url !== WS_PATH) return refuse('403 Forbidden');
    if (!hub.admits(source)) return refuse('429 Too Many Requests');
    sockets.handleUpgrade(request, socket, head, (ws) => hub.accept(ws, source));
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });

  return {
    port: (server.address() as AddressInfo).port,
    setPublicHost: (host) => {
      publicHost = host;
      hub.announce(host && `https://${host}`);
    },
    openRooms: () => hub.openRooms(),
    close: () =>
      new Promise((resolve) => {
        hub.close();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

async function serve(
  clientDir: string,
  source: Source | null,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  if (!source) return void response.writeHead(403).end();
  if (request.method !== 'GET' && request.method !== 'HEAD') return void response.writeHead(405).end();

  let path: string;
  try {
    path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  } catch {
    return void response.writeHead(400).end();
  }
  // Visitors cannot create rooms, so the start page has nothing for them.
  if (path === '/' && source.visitor !== null) {
    response.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'" });
    return void response.end(request.method === 'HEAD' ? undefined : NO_ROOM_PAGE);
  }
  const isPage = path === '/' || /^\/r\/[a-z0-9]+$/.test(path);
  const file = normalize(join(clientDir, isPage ? 'index.html' : path));
  if (!file.startsWith(clientDir + sep) || path.includes('\0')) return void response.writeHead(404).end();

  let body: Buffer;
  try {
    body = await readFile(file);
  } catch {
    return void response.writeHead(404).end();
  }
  response.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    // Built assets have a content hash in their name. The page itself must always be current.
    'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-store',
    'Content-Security-Policy': `default-src 'self'; connect-src 'self' ${source.visitor === null ? 'ws:' : `wss://${request.headers.host}`}; frame-ancestors 'none'; base-uri 'none'`,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  response.end(request.method === 'HEAD' ? undefined : body);
}
