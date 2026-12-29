/** Every kind of settlement screen, in all four windows. Amounts are worked out by hand in the comments. */
import type { Page } from '@playwright/test';
import { RIICHI_DISCARD_MS } from '../../src/shared/protocol';
import { COPIED, JUNK, type Deal } from '../support/deal';
import { expect, showAll, test, tilesIn, type RiggedTable } from './rigged';
import { FITS, fits } from './settlement';

type Four = [string, string, string, string];

/** The same result is on all four screens, with these changes of points and chips per seat, and without a row for no change. */
async function expectResult(table: RiggedTable, reason: string, points: Four, chips: Four, more: (page: Page) => Promise<void>) {
  for (const page of table.pages) {
    await expect(page.getByTestId('result')).toHaveAttribute('data-reason', reason);
    await showAll(page);
    const changed = [0, 1, 2, 3].filter((seat) => points[seat] !== '0' || chips[seat] !== '0');
    for (const seat of changed) {
      await expect(page.getByTestId(`settlement-${seat}`).getByRole('cell')).toHaveText([points[seat]!, chips[seat]!]);
    }
    await expect(page.locator('[data-testid^="settlement-"]')).toHaveCount(changed.length);
    await expect(page.getByTestId('no-changes')).toHaveCount(changed.length === 0 ? 1 : 0);
    expect(await fits(page)).toEqual(FITS);
    await more(page);
    // The table waits: nobody can discard or call behind the result.
    await expect(page.getByTestId('hand')).toHaveCount(0);
  }
}
const NO_CHIPS: Four = ['0', '0', '0', '0'];

test('Tsumo with a wild tile, dora, ura dora and chips; all four must continue', async ({ table }) => {
  const pages = await table.open([
    { hands: ['234m567m345s9p9p4z4z', JUNK[1], JUNK[2], JUNK[3]], draws: '9ma 1p 9s 9s 5zr', dora: '8p', ura: '3za' },
  ]);
  await table.press(0, 'Riichi');
  await table.discard(0, '9ma');
  await table.runOutUntil(table.action(0, 'Tsumo'));
  await table.press(0, 'Tsumo');
  // Riichi 1 and 1 more in the first go-around, Ippatsu 1, Tsumo 1, red 1, dora 2 (9p 9p), ura 3 (three 4z) = 10 han, a
  // baiman: 8,000 from each, and the own bet of 1,000 back. Chips from each: red 1, ippatsu 1, ura 3.
  await expectResult(table, 'win', ['+25,000', '−8,000', '−8,000', '−8,000'], ['+15', '−5', '−5', '−5'], async (page) => {
    await expect(page.getByTestId('value')).toHaveText(/^Baiman: 10 han, \d0 fu$/);
    await expect(page.getByTestId('wilds')).toContainText('Shiro Pocchi counts as 北');
    await expect(page.getByTestId('result').getByTestId('shuffle-id')).toHaveText(/^[0-9a-f-]{14}$/);
    expect(await tilesIn(page.getByRole('group', { name: 'Winning tile' }))).toEqual(['5zr']);
    for (const line of ['Riichi1 han', 'Double Riichi (extra)1 han', 'Ippatsu1 han', 'Menzen Tsumo1 han']) {
      await expect(page.getByTestId('yaku')).toContainText(line);
    }
    await expect(page.getByTestId('dora')).toHaveText('Dora2 hanUra dora3 hanRed tiles1 han');
    await expect(page.getByTestId('win-chips')).toHaveText('Red tiles3 chipsIppatsu3 chipsUra dora9 chips');
    await expect(page.getByTestId('point-lines').locator('tbody tr')).toHaveText(['Hand+24,000−8,000−8,000−8,000', '1 stick × 1,000+1,000']);
    expect(await tilesIn(page.getByRole('group', { name: 'Ura dora indicators' }))).toEqual(['3za']);
  });

  for (const page of pages.slice(0, 3)) await page.getByRole('button', { name: 'Next hand' }).click();
  await expect(pages[0]!.getByText('Waiting for the other players')).toBeVisible();
  await expect(pages[3]!.getByTestId('result')).toBeVisible();
  await pages[3]!.getByRole('button', { name: 'Next hand' }).click();
  for (const page of pages) {
    await expect(page.getByTestId('result')).toHaveCount(0);
    await expect(page.getByTestId('honba')).toHaveText('1 honba');
    await expect(page.getByTestId('plate-0')).toContainText('49,000');
    await expect(page.getByTestId('plate-0')).toContainText('35 chips');
  }
});

test('closed and open kans are told apart, with their fu', async ({ table }) => {
  const pages = await table.open([
    {
      hands: ['111z999s234m78p55m', '28m147p36s234567z', '369m28p147s22367z', '147m369p28s23567z'],
      draws: '9s 1z',
      replacements: '4s 6p',
      dora: '8m8m8m',
    },
  ]);
  const drawn = pages[0]!.getByTestId('drawn');
  await table.press(0, 'Kan');
  for (const page of pages) await expect(page.locator('.banner')).toHaveText('Closed Kan');
  await drawn.click();
  await drawn.click();
  await pages[1]!.getByTestId('drawn').click();
  await pages[1]!.getByTestId('drawn').click();
  await table.press(0, 'Kan');
  for (const page of pages) await expect(page.locator('.banner')).toHaveText('Open Kan');
  await table.press(0, 'Tsumo');
  // Seat wind 1, round wind 1, Rinshan 1. 20 fu + closed kan of terminals 32 + open kan of honors 16 + Tsumo 2 = 70 fu.
  // 3 han 70 fu is a mangan: 4,000 from each.
  await expectResult(table, 'win', ['+12,000', '−4,000', '−4,000', '−4,000'], NO_CHIPS, async (page) => {
    await expect(page.getByTestId('value')).toHaveText('Mangan: 3 han, 70 fu');
    await expect(page.getByTestId('kans').locator('span')).toHaveText(['Closed Kan 9 sou: 32 fu', 'Open Kan 东: 16 fu']);
  });
});

test('two winners on one discard', async ({ table }) => {
  await table.open([
    { hands: ['4s147m369p28s1235z', '234678m234p56s88s', '345m567m345p5s6s22s', '19m169p19s123467z'], draws: '9p', dora: '4z' },
  ]);
  await table.own(0, '4sa').click();
  await table.own(0, '4sa').click();
  await table.press(1, 'Ron');
  await table.press(2, 'Ron');
  // Both have Pinfu and All Simples: 2 han 30 fu, 2,000 each. The indicator 4z makes 1z the dora, which neither holds.
  await expectResult(table, 'win', ['−4,000', '+2,000', '+2,000', '0'], NO_CHIPS, async (page) => {
    for (const seat of [1, 2]) {
      const win = page.getByTestId(`win-${seat}`);
      await expect(win).toContainText('Ron from Player 0');
      await expect(win.getByTestId('value')).toHaveText('2 han, 30 fu');
      expect(await tilesIn(win.getByRole('group', { name: 'Winning tile' }))).toEqual(['4sa']);
      await expect(win.getByRole('group', { name: 'Concealed tiles' }).getByRole('img')).toHaveCount(13);
    }
  });
});

test('three winners with long lists fit on the screen', async ({ table }) => {
  await table.open([
    {
      hands: ['1z1z1z2z2z2z3z3z3z9p9p9p1p', '3mr5mr3pr4p5pr3sr4s5sr678s88p', '56m234p567p234s22p', '23m678m678p789s22s'],
      draws: '5za 4za 7za 6za 4ma',
      dora: '7p',
      ura: '2s',
    },
  ]);
  for (const [seat, tile] of (['5za', '4za', '7za', '6za'] as const).entries()) {
    await table.press(seat, 'Riichi');
    await table.own(seat, tile).click();
    await table.own(seat, tile).click();
  }
  // East is in riichi, so the server discards the drawn 4m.
  await expect(table.own(0, '4ma')).toBeVisible();
  table.time.advance(RIICHI_DISCARD_MS);
  for (const seat of [1, 2, 3]) await table.press(seat, 'Ron');
  // South: Riichi 1, first go-around 1, Ippatsu 1, All Simples 1, three colors 345 2, Big All Stars 3, red 6, dora 2
  // (88p), ura 1 (3s) = 18 han, a Yonbaiman of 32,000. Chips: 6 + 1 + 1.
  // West: Riichi 1 + 1, Ippatsu 1, All Simples 1, Pinfu 1, ura 1 = 6 han, a haneman of 12,000. Chips: 1 + 1.
  // North: Riichi 1 + 1, Ippatsu 1, Pinfu 1, dora 1 = 5 han, a mangan of 8,000. One chip.
  // Each gets the own bet of 1,000 back, and South also the bet of East.
  await expectResult(table, 'win', ['−52,000', '+34,000', '+13,000', '+9,000'], ['−11', '+8', '+2', '+1'], async (page) => {
    await expect(page.getByTestId('win-1').getByTestId('value')).toHaveText(/^Yonbaiman: 18 han/);
    await expect(page.getByTestId('win-1').getByTestId('yaku').locator('dt')).toHaveCount(6);
    // One line for each reason, whoever won: the hands on the left say who got what.
    await expect(page.getByTestId('chip-lines').locator('tbody th')).toHaveText(['Red tiles', 'Ippatsu', 'Ura dora']);
    await expect(page.getByTestId('chip-lines').locator('tbody tr').nth(1).getByRole('cell')).toHaveText(['−3', '+1', '+1', '+1']);
    // The red tiles are between South and East alone.
    await expect(page.getByTestId('chip-lines').locator('tbody tr').nth(0).getByRole('cell')).toHaveText(['−6', '+6', '', '']);
  });
});

test('Maneman is settled without a button', async ({ table }) => {
  // East and South draw the same six kinds, and everybody discards what they draw.
  const draws = '8m8m6s5s 9m9m6s7s 1p1p4s4s 4z4z3s3s 9p9p2s1s 8p8p';
  await table.open([{ hands: [...JUNK] as Deal['hands'], draws }]);
  await table.runOutUntil(table.page(1).getByTestId('result'));
  // A mangan of a player who is not the dealer, paid by one: 8,000.
  await expectResult(table, 'maneman', ['−8,000', '+8,000', '0', '0'], NO_CHIPS, async (page) => {
    await expect(page.getByTestId('special-1')).toContainText('The first 6 discards are the same as Player 0’s');
    await expect(page.getByTestId('special-1').locator('[data-tile]')).toHaveCount(12);
  });
});

test('Maneman is settled for a player who is offline', async ({ table }) => {
  // North draws the same six kinds as East.
  await table.open([{ hands: [...JUNK] as Deal['hands'], draws: '8m1z6s8m 9m5z5s9m 1p6z4s1p 4z7s3s4z 9p1s2s9p 8p9s7s8p' }]);
  await table.pages.pop()!.close();
  for (const page of table.pages) await expect(page.getByTestId('plate-3')).toContainText('Offline');
  await table.runOutUntil(table.page(0).getByTestId('result'));
  await expectResult(table, 'maneman', ['−8,000', '0', '0', '+8,000'], NO_CHIPS, async (page) => {
    await expect(page.getByTestId('special-3')).toContainText('The first 6 discards are the same as Player 0’s');
  });
});

for (const taken of [true, false]) {
  test(`a Ron goes before a Maneman on the same tile${taken ? '' : ', which is settled once the winner passes'}`, async ({ table }) => {
    await table.open([COPIED]);
    // The switches of West change nothing.
    for (const name of ['No open calls', 'Auto win', 'Auto discard']) await table.page(2).getByRole('switch', { name }).click();
    await table.runOutUntil(table.action(1, 'Ron'));
    await table.press(1, 'Pass');
    await table.runOutUntil(table.action(1, 'Ron'));
    await expect(table.river(1, 2).locator('[data-tile]')).toHaveCount(6);
    await expect(table.page(2).getByRole('group', { name: 'Actions' }).getByRole('button')).toHaveCount(0);
    await expect(table.page(2).getByRole('timer', { name: 'Time left' })).toHaveCount(0);
    await table.press(1, taken ? 'Ron' : 'Pass');
    for (const page of table.pages) await expect(page.getByTestId('result')).toHaveAttribute('data-reason', taken ? 'win' : 'maneman');
    if (taken) await expect(table.page(2).getByTestId('win-1')).toContainText('Ron from Player 2');
  });
}

/** 70 draws in which every tile of `seat` is a terminal, and every other tile is a simple. */
function terminalsFor(seat: number): string {
  const three = (kinds: string[]) => kinds.flatMap((kind) => [kind, kind, kind]);
  const suits = ['m', 'p', 's'];
  const terminals = three(suits.flatMap((s) => [`1${s}`, `9${s}`]));
  // One round of all kinds after the other, so that no player discards the same row as another: that is a Maneman.
  const simples = Array(3).fill(suits.flatMap((s) => ['2', '4', '6', '8', '3', '7'].map((rank) => rank + s))).flat();
  return Array.from({ length: 70 }, (_, i) => (i % 4 === seat ? terminals.shift() : simples.shift())).join('');
}

test('Nagashi Mangan', async ({ table }) => {
  test.setTimeout(60_000);
  await table.open([{ hands: ['', '', '', ''], draws: terminalsFor(1) }]);
  await table.runOutUntil(table.page(0).getByTestId('result'));
  // Like a mangan Tsumo of South: 4,000 from the dealer, 2,000 from the others.
  await expectResult(table, 'nagashi-mangan', ['−4,000', '+8,000', '−2,000', '−2,000'], NO_CHIPS, async (page) => {
    await expect(page.getByTestId('special-1')).toContainText('Mangan');
    await expect(page.getByTestId('special-1').locator('[data-tile]')).toHaveCount(18);
  });
});

test('an exhaustive draw shows the tenpai hands', async ({ table }) => {
  test.setTimeout(60_000);
  await table.open([{ hands: [JUNK[0], '345m567m345p56s22s', JUNK[2], JUNK[3]] }]);
  await table.runOutUntil(table.page(0).getByTestId('result'));
  await expectResult(table, 'exhaustive', ['−1,000', '+3,000', '−1,000', '−1,000'], NO_CHIPS, async (page) => {
    await expect(page.getByTestId('shown-1')).toContainText('Tenpai');
    await expect(page.getByTestId('shown-1').locator('[data-tile]')).toHaveCount(13);
    await expect(page.getByTestId('shown-0')).toHaveCount(0);
  });
});

test('four equal winds', async ({ table }) => {
  await table.open([
    { hands: ['4z147m369p258s123z', '4z258m147p369s123z', '4z369m28p147s1267z', '4zg147m369p28s2356z'], draws: '9p 9p 8s 8s' },
  ]);
  for (const [seat, tile] of (['4za', '4zb', '4zc', '4zg'] as const).entries()) {
    await table.own(seat, tile).click();
    await table.own(seat, tile).click();
  }
  await expectResult(table, 'four-winds', NO_CHIPS, NO_CHIPS, async (page) => {
    await expect(page.getByTestId('result').getByRole('heading', { name: 'Aborted: four equal winds' })).toBeVisible();
    await expect(page.getByTestId('result').getByRole('img', { name: 'Golden Pei' })).toBeVisible();
    await expect(page.getByTestId('carried')).toHaveText('The next winner also gets 1 honba (1,500 points).');
    await expect(page.getByTestId('point-lines')).toHaveCount(0);
  });
});

test('nine terminals and honors', async ({ table }) => {
  await table.open([{ hands: ['19m19p19s1234z258m', JUNK[1], JUNK[2], JUNK[3]], draws: '8p' }]);
  await table.press(0, 'Ryuukyoku');
  await expectResult(table, 'nine-terminals', NO_CHIPS, NO_CHIPS, async (page) => {
    await expect(page.getByTestId('shown-0').locator('[data-tile]')).toHaveCount(14);
  });
});

test('chips for the Golden Pei are part of the settlement', async ({ table }) => {
  test.setTimeout(60_000);
  const pages = await table.open([{ hands: ['4z147m369p258s123z', JUNK[1], '4zg4z567m789p99s24s', '147m369p28s23567z'], draws: '9m' }]);
  await table.discard(0, '4za');
  await table.press(2, 'Pon');
  // Paid at once, before the hand ends.
  for (const page of pages) {
    await expect(page.getByTestId('plate-2')).toContainText('21 chips');
    await expect(page.getByTestId('plate-0')).toContainText('19 chips');
  }
  await table.runOutUntil(pages[0]!.getByTestId('result'));
  for (const page of pages) {
    await showAll(page);
    await expect(page.getByTestId('chip-lines').locator('tbody tr')).toHaveText(['Golden Pei, pon−1+1']);
    await expect(page.getByTestId('chip-lines').getByRole('columnheader')).toHaveText(['Chips for', '东', '西']);
    await expect(page.getByTestId('settlement-2').getByRole('cell').nth(1)).toHaveText('+1');
  }
});
