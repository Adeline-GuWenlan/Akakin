# Assets

Everything is bundled. The page loads nothing from other servers.

| Asset | Origin | Licence |
| --- | --- | --- |
| Faces of the 34 kinds, `src/client/tiles/*.svg` | [FluffyStuff/riichi-mahjong-tiles](https://github.com/FluffyStuff/riichi-mahjong-tiles), folder `Regular`, commit `26e127ba2117f45cdce5ea0225748cc0cfad3169`, fetched 2026-12-27 | Public domain ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)), says its `LICENSE.md` |
| Haku, Shiro Pocchi, the Prismatic 5p, tile backs, and the grounds and marks of all special tiles | Drawn for this project in `scripts/make-tiles.mjs` and `table.css` | Part of this project |
| `public/icon.svg`, table, sticks and chips | Drawn for this project | Part of this project |

`scripts/make-tiles.mjs` turns the original files into the bundled ones. It removes everything but the shapes, adjusts some
colors, and builds the special tiles. The usage is at the top of the script. No sounds or fonts are bundled.

## How to tell the 17 special tiles apart

Color is never the only sign:

| Tiles | Corner | Ground and face |
| --- | --- | --- |
| Red 3s, red 5s, Aka Chun | White **diamond** on a red corner | Pink ground, all ink red |
| Shiro Pocchi | White diamond on a red corner | A large red **disc**; an ordinary Haku is an empty frame |
| Gold 5s, gold 7s, Golden Pei, Golden Hatsu | **Star** on a dark corner | Gold ground with a frame, all ink dark brown |
| Prismatic 5p | None | **Striped** edge and five coins of different colors |

Every tile also has its name as a tooltip and for screen readers, for example "Gold 5 pin".

## Software

`npm install` fetches these packages from the npm registry. They are not copied into the repository.

| Used for | Packages | Licence |
| --- | --- | --- |
| The game itself | `react`, `react-dom`, `ws`, `zod` | MIT |
| Building it | `vite`, `@vitejs/plugin-react`; Vite brings `lightningcss` | MIT; `lightningcss` is MPL-2.0 |
| Tests and type check | `vitest`, the `@types` packages; `typescript`, `@playwright/test` | MIT; Apache-2.0 |

React is part of the page that `npm run build` makes, so its MIT notice has to go with that page if you pass it on.

This project itself has no licence yet. Until its owner adds one, others may not reuse the code or the drawn tiles.
