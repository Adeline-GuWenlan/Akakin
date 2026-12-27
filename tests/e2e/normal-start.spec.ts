import { expect, seatFour, startMatch, test } from './fixtures';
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
