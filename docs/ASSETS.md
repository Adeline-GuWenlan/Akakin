# Assets

Everything is bundled. The page loads nothing from other servers.

| Asset | Origin | Licence |
| --- | --- | --- |
| Faces of the 34 kinds, `src/client/tiles/*.svg` | [FluffyStuff/riichi-mahjong-tiles](https://github.com/FluffyStuff/riichi-mahjong-tiles), folder `Regular`, commit `26e127ba2117f45cdce5ea0225748cc0cfad3169`, fetched 2026-12-27 | Public domain ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)), says its `LICENSE.md` |
| Haku, Shiro Pocchi, tile backs, the dots, and the red, orange, gold and rainbow colors | Drawn for this project in `scripts/make-tiles.mjs` and `table.css` | Part of this project |
| `public/icon.svg`, table, sticks and chips | Drawn for this project | Part of this project |
| The nine grounds in the middle of the table, `src/client/table/looks/*.webp` | Drawn for this project in `scripts/looks.mjs`: pine boughs, dragonflies as on lacquered deerskin (inden) and woven wood (kumiko), each in three blues. Only the traditional motifs are old; no picture or pattern file was used | Part of this project |
| The ten buttons, `src/client/buttons/*.svg` | Drawn for this project in `scripts/make-buttons.py`. The words are outlines of Noto Sans SC Black, from `@fontsource/noto-sans-sc` 6.0.0 | Part of this project; the font is under the [SIL Open Font License 1.1](https://openfontlicense.org) |
| The four winds in the corners of the middle, `src/client/table/fonts/winds.woff2` | Made in `scripts/make-fonts.py` from Xuanhe Shoujin Bold 28.2, [gradetwo/shoujin](https://github.com/gradetwo/shoujin), commit `e45e7db697791dfa6bec240eea33d0193905580a`, fetched 2026-12-29. Only 東, 南, 西 and 北 are kept, and they are larger, 東 most of all; the font itself says what was changed, and when. Its characters are drawn over the strokes of Make Me a Hanzi, which come from fonts of Arphic Technology | Arphic Public License, `winds-ARPHICPL.TXT` in the same folder |
| The sign 振聴 beside a hand, `src/client/table/fonts/furiten.woff2` | Made in `scripts/make-fonts.py` from the outlines in `scripts/furiten.svg`. These were traced on 2027-01-01 from two pictures in the slender gold style that the owner of this project supplied, 振 and 聽; where the pictures come from is not recorded here. 振 is as in its picture. 聴, the Japanese form, is put together from whole strokes of 聽: without 壬 and without the level stroke above 心, with the rising stroke and the lower short stroke of 耳 further down, and with 十罒 and 心 closer together | See the pictures: their source and licence have to be settled before others reuse this sign |
| Digits and Latin letters on the table, `src/client/table/fonts/text.woff2` | Made in `scripts/make-fonts.py` from ZCOOL XiaoWei, [google/fonts](https://github.com/google/fonts), folder `ofl/zcoolxiaowei`, fetched 2026-12-29 | SIL Open Font License 1.1, `text-OFL.txt` in the same folder |

`scripts/make-tiles.mjs` turns the original files into the bundled ones. It removes everything but the shapes, adjusts some
colors, and builds the special tiles. `scripts/make-buttons.py` draws the buttons. `scripts/make-fonts.py` takes the few characters that
the table needs out of two fonts, and makes one from `scripts/furiten.svg`. `scripts/looks.mjs` draws the grounds. The usage is at the top of each script. No sounds are bundled.

## How to tell the 17 special tiles apart

Special tiles have the same ground and the same drawing as all others. Only the colors of the pattern or character are different:

| Tiles | Look | The ordinary tile |
| --- | --- | --- |
| Red 3s, red 5s | The whole pattern is bright red | Black, blue or green, with some dark red |
| Gold 5m, gold 7m | The number is black and the 萬 is gold | The 萬 is dark red |
| Gold 5p, 7p, 5s, 7s | Gold coins or sticks, and black ones where the ordinary tile has dark red | Blue coins in black rings or green sticks, with some dark red |
| Golden Pei, Golden Hatsu | The whole character is gold | Blue, green |
| Aka Chun | Orange, with an **orange dot** in the corner | Dark red, no dot |
| Shiro Pocchi | One **red dot** in the middle | Haku: completely blank |
| Prismatic 5p | Red, orange, green, blue and purple: **each coin has its own color** | Four blue coins and a dark red one, in black rings |

The dot means that the tile can be wild.

The gold is a muted one with a single soft light, and it has no outline of its own. Another outline would fill the narrow gaps
between and inside the coins and sticks, and then small tiles blur.

Every tile also has its name as a tooltip and for screen readers, for example "Gold 5 pin". The winds are
called 東, 南, 西 and 北. On the table they have their own font. In a tooltip the system's font shows them: every current
desktop system has one.

## Software

`npm install` fetches these packages from the npm registry. They are not copied into the repository.

| Used for | Packages | Licence |
| --- | --- | --- |
| The game itself | `react`, `react-dom`, `ws`, `zod` | MIT |
| Building it | `vite`, `@vitejs/plugin-react`; Vite brings `lightningcss` | MIT; `lightningcss` is MPL-2.0 |
| Tests and type check | `vitest`, the `@types` packages; `typescript`, `@playwright/test` | MIT; Apache-2.0 |

React is part of the page that `npm run build` makes, so its MIT notice has to go with that page if you pass it on.

This project itself has no licence yet. Until its owner adds one, others may not reuse the code, the drawn tiles or the buttons.
