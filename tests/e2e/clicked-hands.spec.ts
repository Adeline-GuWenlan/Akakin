import { caller, sensible } from '../support/players';
import { ClickedMatch } from './play';
import { expect, test } from './rigged';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

/** Seeds whose first hand has the named actions. Other rules or scoring may need other seeds. */
for (const [n, style, actions] of [
  [13, caller, ['riichi', 'open riichi', 'chi', 'pon', 'kan', 'ankan', 'kakan', 'tsumo']],
  [14, sensible, ['riichi', 'open riichi', 'chi', 'kan', 'ron']],
  [82, caller, ['riichi', 'chi', 'pon', 'kan', 'ron']],
] as const) {
  test(`a whole hand is played by clicking, and all four windows always show the truth (seed ${n})`, async ({ table }) => {
    test.setTimeout(60_000);
    const seed = `clicked-${n}`;
    const match = new ClickedMatch(await table.open([{ seed }]), seed, table.time);
    await match.play(style, n, (state) => state.deal === 1);
    expect(Object.keys(match.clicked)).toEqual(expect.arrayContaining([...actions]));
  });
}
