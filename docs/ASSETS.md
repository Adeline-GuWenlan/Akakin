# Assets

Everything is bundled. The page loads nothing from other servers.

| Asset | Origin | Licence |
| --- | --- | --- |
| Faces of the 34 kinds, `src/client/tiles/*.svg` | [FluffyStuff/riichi-mahjong-tiles](https://github.com/FluffyStuff/riichi-mahjong-tiles), folder `Regular`, commit `26e127ba2117f45cdce5ea0225748cc0cfad3169`, fetched 2026-12-27 | Public domain ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)), says its `LICENSE.md` |
| Haku, Shiro Pocchi, tile backs, the dots, and the red, orange, gold and rainbow colors | Drawn for this project in `scripts/make-tiles.mjs` and `table.css` | Part of this project |
| `public/icon.svg`, table, sticks and chips | Drawn for this project | Part of this project |
| `chi`, `pon`, `kan`, `riichi` and `ron` in `src/client/buttons/` | Cut out of a screenshot of the default buttons in Riichi City, which the owner supplied on 2026-12-27 | **Belongs to the makers of Riichi City.** This project has no licence for it |
| The other pictures in `src/client/buttons/` | The plates of the same screenshot without their words, with new words in Noto Sans SC Black | The plates as above; the font is under the SIL Open Font License 1.1 |

`scripts/make-tiles.mjs` turns the original files into the bundled ones. It removes everything but the shapes, adjusts some
colors, and builds the special tiles. The usage is at the top of the script. No sounds or fonts are bundled.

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
called 东, 南, 西 and 北. No font is bundled for them: every current desktop system has one.

## Software

`npm install` fetches these packages from the npm registry. They are not copied into the repository.

| Used for | Packages | Licence |
| --- | --- | --- |
| The game itself | `react`, `react-dom`, `ws`, `zod` | MIT |
| Building it | `vite`, `@vitejs/plugin-react`; Vite brings `lightningcss` | MIT; `lightningcss` is MPL-2.0 |
| Tests and type check | `vitest`, the `@types` packages; `typescript`, `@playwright/test` | MIT; Apache-2.0 |

React is part of the page that `npm run build` makes, so its MIT notice has to go with that page if you pass it on.

This project itself has no licence yet. Until its owner adds one, others may not reuse the code or the drawn tiles.
