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
     1389310185 (Nagashi Mangan).
   - **Maneman:** a list of local yaku by NCSOFT Japan (in Japanese),
     <https://st.ncjapan.co.jp/ncjapan/ncsoft/jannyumon/v_haipai/pdf/yaku.pdf>.
     SHA-256 `461110c8ff3e0952c2f9421d9330d7eeb19b95fa5fddcb2f56255735b13da3ec`.
   - **Tonshaba:** the entry "東西・南北" of a wiki of local rules, <https://w.atwiki.jp/mahjlocal/pages/2361.html>. The
     page refuses automated requests, so only a search engine's summary of it was read.

Constants and provisional rules are in `src/engine/scoring/config.ts`. Interpretations are in
[ASSUMPTIONS.md](ASSUMPTIONS.md).

## Implemented so far

| Rule | Source |
| --- | --- |
| 17 special tiles, each replacing an ordinary copy; 136 tiles in all | Akakin |
| Aka Chun, Shiro Pocchi and Golden Hatsu as wild tiles; Golden Pei chips | Akakin |
| Riichi and Open Riichi: no bet, only the wait is shown | House rules, Akakin |
| 25,000 start, 30,000 return, uma 30/10, busting, honba 1,500, chips at 2,000 | House rules, Akakin |
| Two rounds, East-West and South-North, with two round winds each | Akakin; Tonshaba source |
| Four equal winds and nine terminals; no other aborts | Akakin; conditions from Wikipedia |
| Maneman after 6 and 12 discards; Nagashi Mangan with an open hand | Akakin; details from the sources above |
| Calls, no swap calling, three kinds of kan, four kans at most, robbing a kan | EMA 3.3.1 to 3.3.5, 3.3.13 |
| A kan dora is revealed right after every kind of kan. The dead wall stays at 14 tiles | EMA 3.3.4 |
| No wait on, and no hand with, a fifth copy of a tile | EMA 3.3.8 |
| Furiten: own discards even if called, missed wins until the next draw or call, for good after riichi | EMA 3.3.9 |
| Riichi needs one tile left in the wall. Closed kans after riichi must not change the hand | EMA 3.3.10 |
| Several winners: all are paid, each with the honba and their own bet; other bets go to the first in turn order | EMA 3.3.10, 3.4.4 |
| The last discard can only be won on. 3,000 points at an exhaustive draw. The dealer stays on a win or tenpai | EMA 3.4 |

Yaku, fu, dora and chip values are **provisional** until scoring is built (`src/engine/scoring/score.ts`).
