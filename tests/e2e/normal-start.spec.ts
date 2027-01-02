import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, seatFour, startMatch, startServer, test } from './fixtures';
import { tilesIn } from './rigged';

test('a normal start deals at random, and nothing a window or the environment says changes that', async ({ browser, origin }) => {
  const deal = async (query: string) => {
    const context = await browser.newContext();
    // Whatever a window adds to its messages is refused by the schema (tests/unit/schema.test.ts); the address is ignored.
    const pages = await seatFour(context, origin + query);
    const hands = await Promise.all((await startMatch(pages)).map((page) => tilesIn(page.getByTestId('hand'))));
    await context.close();
    return hands.flat().join();
  };
  const [first, second] = await Promise.all([deal('/?seed=rigged'), deal('/?seed=rigged')]);
  expect(first).not.toBe(second);
});

test('a normal start logs each shuffle under the id on the screen, but not while the hand is played', async ({ context }) => {
  const server = await startServer();
  try {
    const pages = await seatFour(context, server.origin);
    const seated = await startMatch(pages);
    const id = (await pages[0]!.getByTestId('shuffle-id').textContent())!;
    expect(id).toMatch(/^[0-9a-f]{4}(-[0-9a-f]{4}){2}$/);
    for (const page of pages) await expect(page.getByTestId('shuffle-id')).toHaveText(id);
    const hands = await Promise.all(seated.map((page) => tilesIn(page.getByTestId('hand'))));
    expect(existsSync(server.env.SHUFFLE_LOG)).toBe(false);

    await server.stop();
    const line = JSON.parse(readFileSync(server.env.SHUFFLE_LOG, 'utf8').trimEnd()) as { id: string; tiles: string[] };
    expect(line.id).toBe(id);
    // The dealer has drawn the first tile of the live wall.
    expect([...line.tiles.slice(0, 13), line.tiles[52]].sort()).toEqual([...hands[0]!].sort());
    expect(line.tiles.slice(39, 52).sort()).toEqual([...hands[3]!].sort());

    const report = (...words: string[]) => execFileSync(process.execPath, ['scripts/shuffles.mjs', ...words], { env: server.env, encoding: 'utf8' });
    expect(report(id)).toContain('The order matches its id.');
    expect(report()).toContain('Deals: 1.');
  } finally {
    await server.stop();
    server.remove();
  }
});

test('a normal start records the match and says so in the room, and the command reads the record', async ({ context }) => {
  const server = await startServer();
  const folder = server.env.MATCH_LOG;
  const matches = (...words: string[]) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, ['scripts/matches.mjs', ...words], { env: server.env, encoding: 'utf8' });
    return { status, output: stdout + stderr };
  };
  try {
    expect(matches()).toMatchObject({ status: 1, output: expect.stringContaining('There is no recorded match yet') });
    const pages = await seatFour(context, server.origin);
    for (const page of pages) await expect(page.getByText("The host's computer records every match")).toBeVisible();
    // The record has the players in the order of the winds that they drew.
    const names = (await startMatch(pages)).map((page) => `Player ${pages.indexOf(page)}`);
    const [name, ...others] = readdirSync(folder);
    expect(others).toEqual([]);
    const path = join(folder, name!);
    // While the first hand is played, only the players are known.
    const { digest: _, rules: __, ...header } = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    expect(header).toMatchObject({ type: 'match', names });
    expect(JSON.stringify(header)).not.toMatch(/"\d[mpsz][rgxabcd]"/);

    await server.stop();
    expect(readFileSync(path, 'utf8').trimEnd().split('\n')).toHaveLength(2);
    expect(matches()).toMatchObject({ status: 0, output: expect.stringContaining(`1 hands  ${names.join(', ')}: not finished`) });
    expect(matches('--check')).toMatchObject({ status: 0, output: expect.stringContaining('1 of 1 matches played again, 1 hands: every result is the same.') });
    const target = join(folder, '..', 'export');
    expect(matches('--export', target)).toMatchObject({ status: 0, output: expect.stringContaining('1 matches with 0 decisions') });
    expect(readdirSync(target)).toEqual(['match-0001.jsonl']);
    expect(readFileSync(join(target, 'match-0001.jsonl'), 'utf8')).not.toContain('Player');
    expect(matches('--export', target)).toMatchObject({ status: 1, output: expect.stringContaining('is not empty') });
    expect(matches('--export').status).toBe(1);

    writeFileSync(path, readFileSync(path, 'utf8').replace('"honba":0', '"honba":1'));
    expect(matches('--check')).toMatchObject({ status: 1, output: expect.stringContaining('line 2 was changed or is damaged') });
  } finally {
    await server.stop();
    server.remove();
  }
});

test('MATCH_LOG=off records nothing, and the room does not say that it does', async ({ context }) => {
  const server = await startServer([], { MATCH_LOG: 'off' });
  try {
    const pages = await seatFour(context, server.origin);
    await expect(pages[0]!.getByText('of 4 players ready')).toBeVisible();
    await expect(pages[0]!.getByText('records every match')).toHaveCount(0);
    await startMatch(pages);
    await server.stop();
    expect(existsSync(server.env.SHUFFLE_LOG)).toBe(true);
    expect(existsSync(join(server.env.SHUFFLE_LOG, '..', 'matches'))).toBe(false);
    expect(existsSync('off')).toBe(false);
  } finally {
    await server.stop();
    server.remove();
  }
});
