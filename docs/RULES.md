# Rule sources

Sources apply in this order. An earlier one wins.

1. The project's house rules: Open Riichi, All Stars and tile identity, wildcards, disabled local yaku, and the clock.
2. The Akakin ruleset, <https://pastebin.com/miG0Y760>, "Rev 1.1 11.11.2025", read on 2026-12-26.
   SHA-256 of the text: `a4945c55c201bca08294607834d1784b37efcb63684e241e4f61adde659a3237`.
3. Standard Riichi, for whatever the first two leave open. `riichi.wiki` refuses automated requests (HTTP 403 on
   2026-12-26), so these public references were used instead:
   - **EMA rulebook:** "Riichi: Rules for Japanese Mahjong", 2025 edition, v1.1,
     <https://mahjong.dk/hubfs/Mahjong%20documents/Riichi/Riichi_Rulebook_2025_v1.1.pdf>.
     SHA-256 `b79b7339bbe26f14c9ed571bbf454266dce539074e2ad277a6bd5887a6f4f3b6`. The main source for play.
   - **Wikipedia:** "Japanese mahjong", revision 1383008822 (both aborts), and "Japanese mahjong scoring rules", revision
     1389310185 (fu, payments, combined yakuman, Nagashi Mangan). The main source for payments.
   - **Maneman:** a list of local yaku by NCSOFT Japan (in Japanese),
     <https://st.ncjapan.co.jp/ncjapan/ncsoft/jannyumon/v_haipai/pdf/yaku.pdf>.
     SHA-256 `461110c8ff3e0952c2f9421d9330d7eeb19b95fa5fddcb2f56255735b13da3ec`.
   - **Tonshaba:** the entry "東西・南北" of a wiki of local rules, <https://w.atwiki.jp/mahjlocal/pages/2361.html>. The
     page refuses automated requests, so only a search engine's summary of it was read.

The two disagree in three places. The common rules that Wikipedia describes apply here, not EMA's tournament rules:

| | Here (Wikipedia) | EMA 2025 |
| --- | --- | --- |
| 4 han 30 fu, 3 han 60 fu | 7,700, or 11,600 for the dealer | rounded up to a mangan |
| A pair that is both seat and round wind | 4 fu | 2 fu |
| Several yakuman in one hand | added up | one at most |

Constants and provisional rules are in `src/engine/scoring/config.ts`. Interpretations are in
[ASSUMPTIONS.md](ASSUMPTIONS.md).

## What is implemented

| Rule | Source |
| --- | --- |
| 17 special tiles, each replacing an ordinary copy; 136 tiles in all | Akakin |
| Aka Chun, Shiro Pocchi and Golden Hatsu as wild tiles; Golden Pei chips | Akakin |
| Riichi costs 1,000 points, paid once nobody wins on its discard. The next winner takes the stick, whoever paid it | EMA 3.3.10; the owner |
| Open Riichi costs nothing and shows the tiles around the wait, but not the wait ([T10](ASSUMPTIONS.md)) | Akakin; the owner |
| After a draw the sticks stay on the table for the next winner. At the end of the match, first place gets the rest | EMA 3.3.10, 3.7 |
| Each draw or abort, and each win of the dealer, adds a honba. A winner gets 1,500 for each one (500 from each player on a Tsumo) and all sticks, also those of earlier hands. A win by others clears the honba | House rules, Akakin; the owner; EMA 3.4.4 |
| 25,000 start, 30,000 return, uma 30/10, honba 1,500, 20 chips to start with, chips at 2,000 | House rules, Akakin |
| The match ends when a player has no points or no chips left, at zero or below | Akakin ("busting on"); the owner |
| Two rounds, East-West and South-North, with two round winds each | Akakin; Tonshaba source |
| An extra round if nobody has 30,000, unless the host switches it off. The dealer of the last hand plays on for as long as they stay | The owner |
| Four equal winds and nine terminals; no other aborts | Akakin; conditions from Wikipedia |
| Maneman after 6 discards, claimed by itself (12 cannot be reached at the table, see [E11](ASSUMPTIONS.md)); Nagashi Mangan with an open hand | Akakin; details from the sources above |
| Calls (pon and kan before chi), no swap calling, three kinds of kan, four kans at most, robbing a kan | EMA 3.3.1 to 3.3.5, 3.3.13 |
| A kan dora is revealed right after every kind of kan. The dead wall stays at 14 tiles | EMA 3.3.4 |
| No wait on, and no hand with, a fifth copy of a tile | EMA 3.3.8 |
| Furiten: own discards even if called, missed wins until the next draw or call, for good after riichi | EMA 3.3.9 |
| Riichi needs one tile left in the wall. Closed kans after riichi must not change the hand | EMA 3.3.10 |
| Double and triple Ron: all winners are paid, each with the honba and their own bet; other bets go to the first in turn order | EMA 3.3.10, 3.4.4 |
| The last discard can only be won on. 3,000 points at an exhaustive draw. The dealer stays on a win or tenpai | EMA 3.4 |
| All standard yaku and yakuman with their han, open and closed | EMA 4.2 |
| Fu, payments and rounding | Wikipedia; EMA 4.1 |
| 13 han and more are a Yonbaiman without yakuman chips | Akakin |
| Red tiles in closed hands, gold tiles in open hands; the Prismatic 5p | Akakin |
| Open Riichi: 2 han, or a yakuman against a player without riichi | House rules |
| All Stars, Big All Stars, Yakuman All Stars; only the highest tier | House rules, Akakin |
| Seven Pairs with four equal tiles; All Green with the red 3s and the Golden Hatsu | Akakin |
| Chips for special tiles, ippatsu, ura dora and yakuman | Akakin |
| Liability for the last set of Big Three Dragons and Big Four Winds | EMA 3.3.7 |

## Not in this release

- The optional local yaku of the Akakin ruleset: Sanrenko, Uumensai, Shiiaru Raotai and Daichisei.
- Renhou (a Ron before the first own turn). EMA has it, but Akakin does not name it, and it is a local yaku elsewhere.
- Chombo, tobi chips, yakitori and wareme.

## How scoring is checked

- `tests/engine/scoring/` holds hands with balances worked out by hand, each with its working in a comment.
- `tests/support/reference.ts` is a second calculator with a different method. It reads payments from the published
  table. Every test run compares both on 60,000 random hands.
- `tests/engine/random/settlements.test.ts` settles every win of 200 random matches again. It takes the winds, ippatsu, the
  last tile and the riichi of the discarder from the public course of the match, and adds honba and riichi bets itself.
- `tests/engine/random/offers.test.ts` finds all waits by brute force and tracks furiten from public events. Ron, Riichi and
  Open Riichi must be offered exactly when these say so, and each player must be told of exactly their own furiten.
- `tests/engine/shown.test.ts` searches all parts of random ready hands in the same way. What an Open Riichi shows must explain
  the whole wait, and no smaller part may do so. `readBy` is another player: it gets the shown tiles, the closed kans and the number of
  hidden tiles, and never the hand. It must read the real waits. Seven pairs of hands that showed the same until 2027-01-01 are kept as tests.
- On 2026-12-27, 50,000 random hands without special tiles were also compared with the Python package `mahjong` 2.3.0
  (open All Simples on, no red dora, no double yakuman, no rounding up to a mangan). All payments that it can judge were
  equal. It knows neither Seven Pairs with four equal tiles nor liability, so 3,368 such hands were left out.
