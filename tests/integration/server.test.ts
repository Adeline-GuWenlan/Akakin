import { request } from 'node:http';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { DEFAULT_TIME } from '../../src/shared/protocol';
import { Server } from './harness';

let server: Server;
beforeAll(async () => {
  server = await Server.start();
});
afterAll(() => server.stop());

function get(path: string, host = `localhost:${server.app.port}`): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    // `request` sends the path as it is, while `fetch` would resolve "..".
    const req = request({ host: '127.0.0.1', port: server.app.port, path, headers: { host } }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode!, body }));
    });
    req.on('error', reject).end();
  });
}

test('serves the page on the start page and on join links', async () => {
  for (const path of ['/', '/r/abcdefghijkm']) expect(await get(path)).toMatchObject({ status: 200 });
});

test('serves nothing outside the client folder', async () => {
  for (const path of ['/../../etc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/missing.js', '/%00', '/%zz']) {
    expect([400, 404]).toContain((await get(path)).status);
  }
});

test('refuses other host names and other origins', async () => {
  expect((await get('/', 'evil.example')).status).toBe(403);
  await expect(server.open({ origin: 'http://evil.example' })).rejects.toThrow('403');
  await server.open({ origin: `http://127.0.0.1:${server.app.port}` });
});

test('bad input gets a reason, and the connection and the server live on', async () => {
  const window = await server.open();
  for (const input of ['not json', '[]', 'null', '{"v":1,"type":"nope"}']) {
    window.send(input);
    expect((await window.next('rejected')).code).toBe('bad_message');
  }
  window.send({ v: 99, type: 'create_room', name: 'A', seat: 0, extraRound: true, timeLimit: DEFAULT_TIME });
  expect((await window.next('rejected')).code).toBe('bad_version');
  window.send({ v: 1, type: 'create_room', name: 'A', seat: 0, extraRound: true, timeLimit: DEFAULT_TIME });
  await window.next('seated');

  const flood = await server.open();
  flood.send('x'.repeat(20_000));
  await flood.until(() => flood.closeCode !== null, 'the close');
  await window.ready();
});
