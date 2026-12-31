/** What people from the internet may do, and what they may not. */
import { request } from 'node:http';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { visitorOf } from '../../src/server/http';
import { DEFAULT_TIME } from '../../src/shared/protocol';
import { cloudflareHeaders, startEdge } from '../support/edge';
import { PUBLIC_HOST, Server, type Window } from './harness';

let server: Server;
beforeEach(async () => {
  server = await Server.start();
});
afterEach(() => server.stop());

const local = () => `localhost:${server.app.port}`;

function get(path: string, headers: Record<string, string>, port = server.app.port) {
  return new Promise<{ status: number; body: string; policy: string }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, headers }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode!, body, policy: String(res.headers['content-security-policy']) }));
    });
    req.on('error', reject).end();
  });
}

/** A visitor with an address of their own, as the server sees them behind the tunnel. */
const visitor = (address: string) => ({ headers: { host: PUBLIC_HOST, ...cloudflareHeaders(address) }, origin: `https://${PUBLIC_HOST}` });

test('without a tunnel nothing but localhost is accepted', async () => {
  const edge = await startEdge(server.app.port);
  expect((await get('/', { host: PUBLIC_HOST }, edge.port)).status).toBe(403);
  expect((await get('/', { host: PUBLIC_HOST })).status).toBe(403);
  await expect(server.open(visitor('203.0.113.1'))).rejects.toThrow('403');
  expect((await get('/', { host: local() })).status).toBe(200);
  await edge.close();
});

test('the public name opens rooms, and without a room it says what to ask for', async () => {
  await server.goPublic();
  const page = await get('/r/abcdefghijkm', visitor('203.0.113.1').headers);
  expect(page).toMatchObject({ status: 200, body: expect.stringContaining('<title>page</title>') });
  expect(page.policy).toContain(`connect-src 'self' wss://${PUBLIC_HOST};`);
  expect((await get('/', visitor('203.0.113.1').headers)).body).toContain('ask the host for the link of the room');
  expect((await get('/', { host: local() })).body).toContain('<title>page</title>');
});

test('only the current name works, and only over https', async () => {
  await server.goPublic();
  const { headers, origin } = visitor('203.0.113.1');
  await server.open({ headers, origin });
  for (const wrong of [`http://${PUBLIC_HOST}`, 'https://evil.example', `http://${local()}`, 'null']) {
    await expect(server.open({ headers, origin: wrong })).rejects.toThrow('403');
  }
  for (const host of ['evil.example', `x.${PUBLIC_HOST}`, `${PUBLIC_HOST}:443`, `${PUBLIC_HOST}.evil.example`]) {
    expect((await get('/r/abcdefghijkm', { ...headers, host })).status).toBe(403);
  }

  server.app.setPublicHost('the-next-one.trycloudflare.com');
  expect((await get('/r/abcdefghijkm', headers)).status).toBe(403);
  await expect(server.open({ headers, origin })).rejects.toThrow('403');
  expect((await get('/r/abcdefghijkm', { ...headers, host: 'the-next-one.trycloudflare.com' })).status).toBe(200);
  server.app.setPublicHost(null);
  expect((await get('/r/abcdefghijkm', { ...headers, host: 'the-next-one.trycloudflare.com' })).status).toBe(403);
});

test('whoever comes through the tunnel is never taken for local, whatever Host they send', async () => {
  await server.goPublic();
  // One of the headers is enough to give a request away.
  for (const [name, value] of Object.entries(cloudflareHeaders())) {
    expect((await get('/', { host: local(), [name]: value })).status).toBe(403);
    await expect(server.open({ headers: { host: local(), [name]: value }, origin: `http://${local()}` })).rejects.toThrow('403');
  }
  await expect(server.open({ tunnel: true, headers: { host: 'localhost' }, origin: 'http://localhost' })).rejects.toThrow('403');
});

test('a visitor joins a room but cannot create one, and only local windows hear of the public address', async () => {
  await server.goPublic();
  const stranger = await server.open({ tunnel: true });
  stranger.send({ v: 1, type: 'create_room', name: 'Eve', seat: 0, extraRound: true, timeLimit: DEFAULT_TIME });
  expect((await stranger.next('rejected')).code).toBe('not_local');
  expect(server.app.openRooms()).toEqual([]);

  const host = await server.create(0);
  expect(host.log[0]).toEqual({ v: 1, type: 'public_address', origin: `https://${PUBLIC_HOST}` });
  const friend = await server.join(host.seated!.roomId, 1, { tunnel: true });
  await friend.ready();
  expect(server.app.openRooms()).toEqual([host.seated!.roomId]);
  server.app.setPublicHost(null);
  await host.until(() => host.log.at(-1)?.type === 'public_address', 'the news');
  expect(host.log.at(-1)).toMatchObject({ origin: null });
  expect(friend.log.some((message) => message.type === 'public_address')).toBe(false);
});

test('a server that was not opened to the internet says nothing about it', async () => {
  const host = await server.create(0);
  expect(host.log.map((message) => message.type)).toEqual(['seated', 'room']);
});

test('after ten wrong room ids in a minute a visitor is shut out, even with the right one, and others are not', async () => {
  await server.goPublic();
  const { roomId } = (await server.create(0)).seated!;
  const guesser = visitor('203.0.113.1');
  const first = await server.open(guesser);
  const second = await server.open(guesser);
  for (let i = 0; i < 10; i++) {
    first.send({ v: 1, type: 'watch_room', roomId: `aaaaaaaaaaa${'bcdefghijk'[i]}` });
    expect((await first.next('rejected')).code).toBe('no_such_room');
  }
  for (const window of [first, second]) {
    window.send({ v: 1, type: 'watch_room', roomId });
    await window.until(() => window.closeCode !== null, 'the close');
    expect(window.room).toBeNull();
  }
  await expect(server.open(guesser)).rejects.toThrow('429');

  const friend = await server.open(visitor('203.0.113.2'));
  friend.send({ v: 1, type: 'watch_room', roomId });
  await friend.next('room');
});

test('behind Tailscale Funnel a visitor cannot take another address by sending the header of Cloudflare', async () => {
  const host = 'table.tail1234.ts.net';
  server.app.setPublicHost(host);
  const from = (claimed: string) => ({ origin: `https://${host}`, headers: { host, 'x-forwarded-for': '203.0.113.1', 'cf-connecting-ip': claimed } });
  const guesser = await server.open(from('198.51.100.1'));
  for (let i = 0; i < 10; i++) {
    guesser.send({ v: 1, type: 'watch_room', roomId: `aaaaaaaaaaa${'bcdefghijk'[i]}` });
    await guesser.next('rejected');
  }
  await expect(server.open(from('198.51.100.2'))).rejects.toThrow('429');
});

test('somebody who is in a room cannot guess the ids of others without end either', async () => {
  await server.goPublic();
  const { roomId } = (await server.create(0)).seated!;
  const guest = await server.open(visitor('203.0.113.1'));
  guest.send({ v: 1, type: 'watch_room', roomId });
  await guest.next('room');
  for (let i = 0; i < 11; i++) guest.send({ v: 1, type: 'watch_room', roomId: `aaaaaaaaaaa${'bcdefghijkm'[i]}` });
  await guest.until(() => guest.closeCode !== null, 'the close');
  expect(guest.log.filter((message) => message.type === 'rejected')).toHaveLength(10);
});

test('one visitor cannot open connections without end, and strangers cannot push anybody out of a room', async () => {
  await server.goPublic();
  const host = await server.create(0);
  const { roomId } = host.seated!;
  const friend = await server.join(roomId, 1, visitor('203.0.113.2'));

  const greedy = visitor('203.0.113.1');
  const many = await Promise.all(Array.from({ length: 16 }, () => server.open(greedy)));
  await expect(server.open(greedy)).rejects.toThrow('429');
  // Many addresses at once: the oldest idle connections make room for the new ones.
  const crowd: Window[] = [];
  for (let i = 0; i < 40; i++) crowd.push(await server.open(visitor(`198.51.100.${i}`)));
  await many[0]!.until(() => many[0]!.closeCode !== null, 'the close');
  await crowd[0]!.until(() => crowd[0]!.closeCode !== null, 'the close');
  expect(crowd.at(-1)!.closeCode).toBeNull();

  await friend.ready();
  await server.join(roomId, 2, visitor('203.0.113.3'));
  await host.until(() => host.room!.seats.filter((seat) => seat.connected).length === 3, 'three players');
  expect([host.closeCode, friend.closeCode]).toEqual([null, null]);
});

test('an IPv6 visitor counts as one, whichever address of their network they use', () => {
  expect(visitorOf('2001:db8:1:2:3:4:5:6')).toBe(visitorOf('2001:db8:1:2::9'));
  expect(visitorOf('2001:db8:1::')).toBe(visitorOf('2001:db8:1:0:1::'));
  expect(visitorOf('2001:db8:1:2::')).not.toBe(visitorOf('2001:db8:1:3::'));
  expect(visitorOf('::1')).toBe(visitorOf('0:0:0:0:0:0:0:2'));
  expect(visitorOf('203.0.113.1')).toBe('203.0.113.1');
});
