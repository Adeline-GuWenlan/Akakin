/** The HTTP side: serves the built client and upgrades `/ws`, for this machine only. */
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { WebSocketServer } from 'ws';
import { WS_PATH } from '../shared/protocol';
import { Hub, type HubOptions } from './hub';

export interface AppOptions extends HubOptions {
  clientDir: string;
  /** 0 picks a free port. */
  port: number;
}

export interface App {
  port: number;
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

/** Refusing foreign Host and Origin headers stops other websites from reaching this server through the browser. */
function isLocalRequest(request: IncomingMessage): boolean {
  const { host, origin } = request.headers;
  if (!host || !LOCAL_HOST.test(host)) return false;
  return origin === undefined || origin === `http://${host}`;
}

export async function startApp(options: AppOptions): Promise<App> {
  const hub = new Hub(options);
  const server = createServer((request, response) => {
    serve(options.clientDir, request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    if (!isLocalRequest(request) || request.url !== WS_PATH) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(request, socket, head, (ws) => hub.accept(ws));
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
    close: () =>
      new Promise((resolve) => {
        hub.close();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

async function serve(clientDir: string, request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (!isLocalRequest(request)) return void response.writeHead(403).end();
  if (request.method !== 'GET' && request.method !== 'HEAD') return void response.writeHead(405).end();

  let path: string;
  try {
    path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  } catch {
    return void response.writeHead(400).end();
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
    'Content-Security-Policy': "default-src 'self'; connect-src 'self' ws:; frame-ancestors 'none'; base-uri 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  response.end(request.method === 'HEAD' ? undefined : body);
}
