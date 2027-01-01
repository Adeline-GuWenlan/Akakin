/** Each player's own look of the table. */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { POSITIONS, paint } from './painted';
import { showAll, test as rigged } from './rigged';
import { RON } from './settlement';

const picture = /pine-bough-kachi/;

test('the look is there to change on every screen, and nobody is asked for it', async ({ page, origin }) => {
  await page.goto(origin);
  await expect(page.getByRole('heading', { name: 'Create a room' })).toBeVisible();
  const settings = page.getByRole('region', { name: 'Table settings' });
  await expect(settings).toBeHidden();
  const gear = page.getByRole('button', { name: 'Table settings' });
  await page.mouse.move(0, 600);
  await expect(gear).toHaveCSS('opacity', '0.25');
  await gear.click();
  await expect(settings.getByRole('radio', { name: 'Pine bough' })).toBeChecked();
  await expect(settings.getByRole('radio', { name: 'Grey blue' })).toBeChecked();
  await expect(settings.getByRole('radio', { name: 'Fading' })).toBeChecked();
  await settings.getByText('Dragonflies').click();
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();

  // The choice holds at the table, and can be changed there without a new page.
  await paint(page, origin, POSITIONS['your turn']!);
  await expect(page.locator('.look')).toHaveAttribute('src', /inden-kachi/);
  await gear.click();
  await settings.getByText('Night sea').click();
  await settings.getByText('Basket weave').click();
  await expect(page.locator('.look')).toHaveAttribute('src', /kumiko-sea/);
  const centre = page.locator('.middle .middle-ground');
  await expect(centre).toHaveClass('middle-ground fade');
  await settings.getByText('Plain').click();
  await expect(centre).toHaveClass('middle-ground plain');
  await settings.getByText('Full pattern').click();
  await expect(centre).toHaveClass('middle-ground open');
  await page.mouse.click(300, 600);
  await expect(settings).toBeHidden();
  await page.reload();
  await expect(page.locator('.look')).toHaveAttribute('src', /kumiko-sea/);
  await expect(centre).toHaveClass('middle-ground open');
});

/** A hand, a river and a dora among their tiles */
const TABLE = { ...POSITIONS['large numbers']!, dora: 5 };
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('akakin:look') ?? 'null') as unknown);

test('a stored look that does not exist gives way to the first one', async ({ page, origin }) => {
  await page.addInitScript(() => localStorage.setItem('akakin:look', '{"pattern":"toString","blue":"red","centre":"constructor","shiny":"valueOf"}'));
  await paint(page, origin, TABLE);
  await expect(page.locator('.look')).toHaveAttribute('src', picture);
  await expect(page.locator('.middle .middle-ground')).toHaveClass('middle-ground fade');
  await expect(page.locator('.stage .shine')).not.toHaveCount(0);
});

test('a look stored before there was a choice of centre and shine keeps its pattern', async ({ page, origin }) => {
  await page.addInitScript(() => localStorage.setItem('akakin:look', '{"pattern":"inden","blue":"ink"}'));
  await paint(page, origin, TABLE);
  await expect(page.locator('.look')).toHaveAttribute('src', /inden-ink/);
  await expect(page.locator('.middle .middle-ground')).toHaveClass('middle-ground fade');
  await expect(page.locator('.stage .shine')).not.toHaveCount(0);
});

test('an "off" from the time when the light was off at first does not count, and the rest of that look does', async ({ page, origin }) => {
  await page.goto(origin);
  await page.evaluate(() => localStorage.setItem('akakin:look', '{"pattern":"kumiko","blue":"sea","centre":"open","shine":"off"}'));
  await paint(page, origin, TABLE);
  await expect(page.locator('.look')).toHaveAttribute('src', /kumiko-sea/);
  await expect(page.locator('.middle .middle-ground')).toHaveClass('middle-ground open');
  await expect(page.locator('.stage .shine')).not.toHaveCount(0);

  // Another pattern switches nothing off, also after a reload.
  const settings = page.getByRole('region', { name: 'Table settings' });
  await page.getByRole('button', { name: 'Table settings' }).click();
  await expect(settings.getByRole('radio', { name: 'On', exact: true })).toBeChecked();
  await settings.getByText('Dragonflies').click();
  await page.reload();
  await expect(page.locator('.look')).toHaveAttribute('src', /inden-sea/);
  await expect(page.locator('.stage .shine')).not.toHaveCount(0);

  // An "off" that the player chooses now does count, and stays when they choose something else.
  await page.getByRole('button', { name: 'Table settings' }).click();
  await settings.getByText('Off', { exact: true }).click();
  await settings.getByText('Pine bough').click();
  await expect(page.locator('.stage .shine')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.look')).toHaveAttribute('src', /pine-bough-sea/);
  await expect(page.locator('.stage .shine')).toHaveCount(0);
  expect(await stored(page)).toEqual({ pattern: 'pine-bough', blue: 'sea', centre: 'open', shiny: 'off' });
});

test('every choice can be reached in a low window and in a narrow one', async ({ page, origin }) => {
  for (const [width, height] of [[1280, 600], [1280, 420], [390, 700]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(origin);
    await page.getByRole('button', { name: 'Table settings' }).click();
    const settings = page.getByRole('region', { name: 'Table settings' });
    const box = (await settings.boundingBox())!;
    expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, `${width}×${height}`).toBe(true);
    for (const name of ['Basket weave', 'Plain', 'Ink', 'On', 'Pine bough', 'Fading', 'Grey blue', 'Off']) {
      await settings.getByText(name, { exact: true }).click();
      await expect(settings.getByRole('radio', { name, exact: true })).toBeChecked();
    }
  }
});

test('the honba stand below the dora, inside the window', async ({ page, origin }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const honba of [0, 1, 12]) {
    await paint(page, origin, { ...POSITIONS['ordinary']!, honba });
    await expect(page.getByTestId('honba')).toHaveText(`${honba} honba`);
    const words = (await page.getByTestId('honba').boundingBox())!;
    const dora = (await page.getByRole('group', { name: 'Dora indicators' }).boundingBox())!;
    expect(words.y).toBeGreaterThan(dora.y + dora.height);
    expect(words.x).toBeCloseTo(dora.x, 0);
    // Neither of them sticks to the edge of the window.
    expect(Math.min(dora.x, dora.y)).toBeGreaterThanOrEqual(24);
  }
});

test('the ground of the centre lies inside the ring of the numbers, on the table and in the settings', async ({ page, origin }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await paint(page, origin, POSITIONS['large numbers']!);
  await page.getByRole('button', { name: 'Table settings' }).click();
  const settings = page.getByRole('region', { name: 'Table settings' });
  const inset = (ground: Locator) =>
    ground.evaluate((element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect();
      const around = element.parentElement!.getBoundingClientRect();
      return [left - around.left, top - around.top, around.right - right, around.bottom - bottom].map((away) => Math.round((away / around.width) * 100));
    });
  for (const [name, kind, away] of [['Plain', 'plain', 23], ['Full pattern', 'open', 0], ['Fading', 'fade', 0]] as const) {
    await settings.getByText(name).click();
    const drawn = page.locator(`.middle .middle-ground.${kind}`);
    expect(await inset(drawn), name).toEqual([away, away, away, away]);
    expect(await inset(settings.locator(`.middle-ground.${kind}`)), `${name}, small`).toEqual([away, away, away, away]);
    // Nothing else of the page gives it a colour or a border.
    await expect(drawn).toHaveCSS('border-top-width', '0px');
    await expect(drawn).toHaveCSS('background-color', kind === 'plain' ? 'rgba(7, 19, 27, 0.8)' : 'rgba(0, 0, 0, 0)');
    await expect(drawn).toHaveCSS('background-image', kind === 'fade' ? /^radial-gradient/ : 'none');
  }
});

rigged('the settings can be used while a result shows, and neither continues it nor covers its button', async ({ table }) => {
  const page = (await table.open([RON]))[0]!;
  await table.own(0, '4sa').click();
  await table.own(0, '4sa').click();
  await table.press(1, 'Ron');
  const result = page.getByTestId('result');
  await showAll(page);
  await page.getByRole('button', { name: 'Table settings' }).click();
  const settings = page.getByRole('region', { name: 'Table settings' });
  await settings.getByText('Dragonflies').click();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(settings.getByRole('radio', { name: 'Dragonflies' })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await expect(result.getByRole('button', { name: 'Next hand' })).toBeVisible();
  // The gear stands apart from every word of the result.
  const gear = (await page.getByRole('button', { name: 'Table settings' }).boundingBox())!;
  const covered = await result.evaluate((panel, gear) => {
    const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT), words: string[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.left < gear.x + gear.width && gear.x < box.right && box.top < gear.y + gear.height && gear.y < box.bottom) words.push(node.textContent!);
    }
    return words;
  }, gear);
  expect(covered).toEqual([]);
});
