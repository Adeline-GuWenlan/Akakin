/** Each player's own look of the table. */
import { expect, test } from './fixtures';
import { POSITIONS, paint } from './painted';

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
  await page.mouse.click(300, 600);
  await expect(settings).toBeHidden();
  await page.reload();
  await expect(page.locator('.look')).toHaveAttribute('src', /kumiko-sea/);
});

test('a stored look that does not exist gives way to the first one', async ({ page, origin }) => {
  await page.addInitScript(() => localStorage.setItem('akakin:look', '{"pattern":"toString","blue":"red"}'));
  await paint(page, origin, POSITIONS['start']!);
  await expect(page.locator('.look')).toHaveAttribute('src', picture);
});

test('one lamp is lit for each honba, at least seven are there, and the words are still there to be read out', async ({ page, origin }) => {
  for (const [honba, all] of [[0, 7], [1, 7], [7, 7], [12, 12]] as const) {
    await paint(page, origin, { ...POSITIONS['ordinary']!, honba });
    await expect(page.locator('.lamp')).toHaveCount(all);
    await expect(page.locator('.lamp.on')).toHaveCount(honba);
    await expect(page.getByTestId('honba')).toHaveText(`${honba} honba`);
  }
});
