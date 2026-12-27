import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { expect, seatFour, startMatch, startServer, test } from './fixtures';
import { tilesIn } from './rigged';

test('a normal start deals at random, and nothing a window or the environment says changes that', async ({ browser, origin }) => {
  const deal = async (query: string) => {
    const context = await browser.newContext();
    // Whatever a window adds to its messages is refused by the schema (tests/unit/schema.test.ts); the address is ignored.
    const pages = await seatFour(context, origin + query);
    await startMatch(pages);
    const hands = await Promise.all(pages.map((page) => tilesIn(page.getByTestId('hand'))));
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
    await startMatch(pages);
    const id = (await pages[0]!.getByTestId('shuffle-id').textContent())!;
    expect(id).toMatch(/^[0-9a-f]{4}(-[0-9a-f]{4}){2}$/);
    for (const page of pages) await expect(page.getByTestId('shuffle-id')).toHaveText(id);
    const hands = await Promise.all(pages.map((page) => tilesIn(page.getByTestId('hand'))));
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
