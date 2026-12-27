# Assets

Everything is bundled. The page loads nothing from other servers.

| Asset | Origin | Licence |
| --- | --- | --- |
| Faces of the 34 kinds, `src/client/tiles/*.svg` | [FluffyStuff/riichi-mahjong-tiles](https://github.com/FluffyStuff/riichi-mahjong-tiles), folder `Regular`, commit `26e127ba2117f45cdce5ea0225748cc0cfad3169`, fetched 2026-12-27 | Public domain ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)), says its `LICENSE.md` |
| Haku, Shiro Pocchi, the Prismatic 5p, tile backs, the red dots, and the red and gold colors | Drawn for this project in `scripts/make-tiles.mjs` and `table.css` | Part of this project |
| `public/icon.svg`, table, sticks and chips | Drawn for this project | Part of this project |

`scripts/make-tiles.mjs` turns the original files into the bundled ones. It removes everything but the shapes, adjusts some
colors, and builds the special tiles. The usage is at the top of the script. No sounds or fonts are bundled.

## How to tell the 17 special tiles apart

Red and gold tiles have the same ground as all others. Only the pattern or character has another color:

| Tiles | Look | The ordinary tile |
| --- | --- | --- |
| Red 3s, red 5s | The whole pattern is bright red | Black, blue or green, with some dark red |
| Gold 5s, gold 7s, Golden Pei, Golden Hatsu | The whole pattern is shiny gold with a thin dark edge | The same |
| Aka Chun | Bright red, with a **red dot** in the corner | Dark red, no dot |
| Shiro Pocchi | One **red dot** in the middle | Haku: completely blank |
| Prismatic 5p | **Striped** edge and five coins of different colors | |

The red dot means that the tile can be wild. The Aka Chun needs it because an ordinary Chun is red too.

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
