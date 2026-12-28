# Assumptions

Each entry names the source line, the choice, the reason, and the test that fixes it.

## Decisions for you

These choices change results or habits at the table, and no source settles them. The game works as in "Now". Keys are in
`src/engine/scoring/config.ts`. After a change, the tests named in the entry fail until their expected values are changed too.

| Question | Now | If you want it differently | Entry |
| --- | --- | --- | --- |
| Everybody starts with 20 chips. What happens to a player who has none left? | Nothing: the count goes below zero and is paid at the end | Needs a code change in `match.ts` | E17 |
| Which rulebook decides standard Riichi? `riichi.wiki` refuses automated requests, so nobody compared the game with it. | Wikipedia for payments, EMA 2025 for play | Read the entries below against the wiki, or tell the next developer what it says | [RULES.md](RULES.md) |
| Is Shiro Pocchi wild without a riichi? | Yes, in every closed tenpai hand | `shiroPocchiNeedsRiichi: true` | E5 |
| Do Shiro Pocchi and the Aka Chun pay anything in an open hand? The ruleset says "regardless" about the first, but lists it under tiles for closed hands. | No | Needs a code change in `score.ts` | P12 |
| Do several yakuman in one hand add up? | Yes, in points and chips | `yakumanStack: false` | P6 |
| Does a yakuman also pay the chips for red tiles, ippatsu and ura dora? | Yes | Needs a code change in `score.ts` | P5 |
| Are 4 han 30 fu and 3 han 60 fu a mangan? | No: 7,700, or 11,600 for the dealer | `kiriageMangan: true` | P7 |
| Fu for a pair that is both seat and round wind? | 4 | `fu.doubleWindPair: 2` | P7 |
| Does the player who feeds the last dragon or wind set pay for the yakuman, chips included? | Yes | `liability: false` | P15 |
| Is an Open Riichi in the first go-around worth 1 han more? | Yes, 3 han | `doubleRiichiExtraHan: 0` (also for Riichi) | P3 |
| Does one All Stars hand get only its highest tier? (provisional in the task) | Yes | `allStars.highestTierOnly: false` | P1 |
| Who pays Maneman, and should a yakuman for 12 matches be possible? Since the button is gone, nobody can go on from 6 to 12. The owner has not decided this yet. | The copied player alone. The mangan is always claimed after 6 matches. | The first needs a code change in `match.ts`, the second one in `claimManeman` | E9 to E11 |
| Does the match go on if nobody has 30,000 after the South-North round? | No | Needs a code change in `match.ts` | E2 |
| May the leading dealer end the match by winning the last hand? | Yes, if alone in first with 30,000 | `leadingDealerEndsMatch: false` | E3 |
| How long does a result stay if somebody does not continue? | 30 seconds | `RESULT_MS` in `src/shared/protocol.ts` | C3 |
| Under which licence is this project published? | None is chosen, so all rights are reserved | Add a `LICENSE` file | [ASSETS.md](ASSETS.md) |

## Room

| # | Source | Choice | Why | Fixed by |
| --- | --- | --- | --- | --- |
| R1 | "Each window claims a distinct seat" | The seat a player claims is their starting wind. East deals first. There is no random draw for seats. | The claim would mean nothing if seats were shuffled afterwards. | `tests/e2e/four-windows.spec.ts` |
| R2 | "Start with four ready humans" | The host presses **Start match**. It needs four players who are ready and connected. | Nobody is surprised by a start, and an absent player cannot be dealt in. | `room.test.ts`: "the host needs four ready, connected players" |
| R3 | "Let a host create a room" | The creator takes a seat and hosts. If the host leaves, hosting passes to a connected player. | A room must not be stuck without a host. | `room.test.ts`: "hosting passes to a connected player" |
| R4 | "Support refresh and reconnect in place" | Before the start, any seated player can free an offline seat. During a match a seat cannot be left or freed. | A closed window would otherwise block the room for good. In a match the seat must wait for its player. | `room.test.ts`: "only an offline seat can be freed" |
| R5 | "Handle duplicated tabs without giving two windows control of one seat" | The first live window keeps the seat. A copy gets it only through an explicit click, and the first window then loses it. | A copy must never take a seat by accident, but the player may want to move. | `tests/e2e/refresh-and-duplicate.spec.ts` |
| R6 | Not covered | A visitor without a seat sees names and readiness, and nothing of the table. | The rules mention no spectators, so the least is shown. | `lobby.test.ts`: "a fifth visitor" |

## Match and tiles

Config keys are in `src/engine/scoring/config.ts`. Tests are in `tests/engine/` unless another folder is named.

| # | Source | Choice | Why | Fixed by |
| --- | --- | --- | --- | --- |
| E1 | "Tonshaba (East-West round, South-North Round)" | A hanchan has two rounds of four dealers. East and West are both round winds in the first, South and North in the second. | This is what the local rule of that name means. It also explains why the rounds have double names. | `roundWinds`; `endings.test.ts`: "the first round is East-West" |
| E2 | "Hanchan, 25k start, busting on" | The match ends after the South-North round even if nobody has 30,000. A score below zero ends it at once; exactly zero does not. | All four winds have been used, and the source names no extra round. | `endings.test.ts`: "the match" |
| E3 | Not covered | In the last hand, a dealer who wins or is tenpai plays on, unless they are alone in first with 30,000 or more. Then the match ends. | Playing on could only hurt that dealer. The common online clients do the same. | `leadingDealerEndsMatch`; "in the last hand a winning dealer" |
| E4 | "25k start, busting on, 30/10 with 5k Oka" | First place gets the oka of 20,000 and any riichi bets left on the table. Tied players share the bonuses of their places. | The EMA rulebook shares ties (3.7.1) and gives leftover bets to the winner of the match (3.7). | "the final conversion" |
| E5 | "1 Shiro Pocchi (Aka) - is a chip + dora regardless if used as a haku or as a wild" and "The Golden Hatsu acts as a shiro pocchi if your hand is open. Drawing it while tenpai with an open hand lets you treat it as a wild" | Shiro Pocchi is wild when a **closed** tenpai hand draws it, with or without riichi. The Golden Hatsu is wild when an open tenpai hand draws it. Both are wild only as the winning tile of a Tsumo, and never when kept. | The second sentence describes the first tile's behaviour and asks for no riichi. Elsewhere, Shiro Pocchi often needs riichi. | `shiroPocchiNeedsRiichi`; `shape.test.ts`: "the winning tile" |
| E6 | "can be wild for any 5 in any suit, but not when melded [...] Counts as a Chun when discarded" | A concealed Aka Chun can be a five at any time, in open hands too, so it widens waits and furiten. In calls, kans and rivers it is a Chun. A Ron on it wins only as a Chun. | Literal reading. | `shape.test.ts`, `riichi.test.ts`: "Aka Chun" |
| E7 | Not covered | A wild tile cannot be the fifth copy of a kind, and a wait needs a copy that the hand does not hold already. | EMA 3.3.8: "A complete hand cannot contain five of the same tile". | `shape.test.ts`: "a fifth copy is never a wait" |
| E8 | "The Golden Pei awards one chip from the discarder in a pon, or one chip all if used in any kan" | Paid at once, not at the end. The Golden Pei may be the called tile or come from the hand. A pon that later becomes a kan pays both. A robbed kan pays nothing. | The award depends on the call and not on winning. | `goldenPeiPon`, `goldenPeiKanEach`; `calls.test.ts`: "the Golden Pei" |
| E9 | "Maneman on (one row match discards = mangan, two rows = yakuman but no chips)" | A player's first 6 (or 12) discards must match the first 6 (or 12) of any **one** other player, in order. Tiles are compared by face. Discards that were called away count. | The NCSOFT list says "他家" (any other player), and the ruleset says that calls are fine. | `manemanRows`; `endings.test.ts`: "Maneman" |
| E10 | The same | The copied player alone pays, as on a Ron, with honba and bets. No chips, for either size. | NCSOFT list: "真似られた人が、真似た人に対して支払う" (the one who was copied pays the one who copied). | "after six equal discards" |
| E11 | "maneman 这个按钮就不需要了" (the owner, 2026-12-28) | There is no button. The server claims the mangan with the sixth match, also for an offline player, and the hand ends. A Ron on the same discard goes first. The engine still has the rule for twelve, but **nobody can reach it at the table any more**. The owner has not decided yet whether that should stay so. | Without a question, somebody has to claim it, and the first row comes first. | `claimManeman`; `tests/unit/table.test.ts`: "Maneman"; `tests/e2e/results.spec.ts`; the engine alone: "passing goes on towards twelve" |
| E12 | "Opening your hand does not disqualify you from nagashi. Treated as a tsumo win at rkk." | Paid like a mangan Tsumo, with honba and bets. The dealer stays only if they achieved it. A discard that was called still disqualifies. No chips. Several players can achieve it at once. | "Treated as a tsumo win". The condition about called discards is part of the standard rule, and only the one about the own hand is lifted. | "Nagashi Mangan" |
| E13 | "Open riichi on (complimentary - does not cost a 1k pt deposit)", and "Riichi应该是算分的，要减掉1000分。如果另一个人赢了的话，他同时也会把这个1000分给拿走" (the owner, 2026-12-27) | Riichi costs 1,000 points, and whoever wins takes them. Without 1,000 points nobody can declare it. Open Riichi costs nothing. | A bet that cannot be paid would mean a negative score. | `riichi.test.ts`: "another player who wins takes the riichi bet", "without 1,000 points" |
| E14 | "2 Aborts are available", and "double ron and triple ron should be on" (the owner, 2026-12-27) | Four riichi, three winners and four kans do not abort. Two or three winners are all paid. After the fourth kan no more kans are possible. After an abort the dealer stays, and one honba is added. | Only the two named aborts exist. EMA 3.3.5 for the kans. | "aborted hands"; `calls.test.ts`: "no fifth kan" |
| E15 | Not covered | Tenpai hands are shown and paid without asking at an exhaustive draw. | EMA lets players hide a tenpai hand, but that would need one more decision for hardly any use. | "an exhaustive draw" |
| E16 | "Chombo is 3 Chips all" | There is no chombo. | The server offers legal actions only, so the offence cannot happen. | `calls.test.ts`: "an action that was not offered" |
| E17 | "Everybody should start with 20 chips" (the owner, 2026-12-27) | Only the difference to 20 is converted at the end, at 2,000 points each. A stack may go below zero and does not end the match. | The 20 chips are the same for everybody, so counting them all would add 40,000 points to each score, and the scores would no longer add up to zero. | `startingChips`; `endings.test.ts`: "everybody starts with 20 chips" |
| E18 | "Honba是1500分每局", and "如果赢了那一局，他们得到的分数将会是重复多少轮的Honba的分数，再加上所有的立直棒的总和" (the owner, 2026-12-27) | Honba and riichi sticks pile up over hands without a winner, and the next winner gets all of them on top of the hand. Two or three winners each get the honba, and the first after the discarder gets the sticks of others. | The owner's words cover one winner. EMA 3.3.10 and 3.4.4 cover several. | `RULES.honba`, `pointLines`; `endings.test.ts`: "several hands without a winner" |

## Scoring

Tests are in `tests/engine/scoring/`. Values are in `RULES` and `YAKU_HAN`.

| # | Source | Choice | Why | Fixed by |
| --- | --- | --- | --- | --- |
| P1 | "award only the highest qualifying All Stars tier once" | **Provisional**, as the task says. All eight tiles are a yakuman and nothing else, all six are 3 han, not 3 + 1 + 1. | House rule. | `allStars.highestTierOnly`; `all-stars.test.ts` |
| P2 | "prefer more chips for the winner, then use a stable ordering" | **Provisional**, as the task says. After points and chips: more han, more fu, then the wild tile's own face, then the lowest face in hand order. | Han and fu change nothing at that point, but they show the better-looking hand. | `preferredReading`; `wildcards.test.ts` |
| P3 | "Open Riichi contributes 2 han [...] Count the declaration once" | It replaces the 1 han of Riichi. In the first go-around either kind is worth 1 han more, so 3 for Open Riichi. | "Double Riichi" rewards the timing, not the declaration. | `YAKU_HAN['open-riichi']`, `doubleRiichiExtraHan`; `open-riichi.test.ts` |
| P4 | "Award yakuman on Ron if the discarder has no established riichi at deal-in" | An Open Riichi of the discarder counts as a riichi. A kan that is robbed counts as dealing in. | Both are the plain meaning. | `open-riichi.test.ts` |
| P5 | "Yakuman - 10 Chips, or 5 Chips all Tsumo [...] you will still earn chips from the hand itself" | A yakuman pays its chips **on top of** the chips for special tiles, ippatsu and ura dora. | "Still" says that chips of the hand do not depend on the yakuman chips. | `akakin.test.ts`: "a yakuman keeps the other chips" |
| P6 | Not covered (the sources disagree, see [RULES.md](RULES.md)) | Different yakuman are added up, in points and in yakuman chips. No single yakuman counts double, whatever the wait. | The common rule. The ruleset names a double yakuman only for the optional Daichisei. | `yakumanStack`; `standard.test.ts`: "different yakuman add up" |
| P7 | Not covered (the sources disagree) | 4 han 30 fu stays at 7,700. A pair of seat and round wind has 4 fu. | The common rules. The ruleset mentions no rounding up. | `kiriageMangan`, `fu.doubleWindPair`; `standard.test.ts` |
| P8 | "Tonshaba (East-West round, South-North Round)" | A triplet of either round wind is 1 han, triplets of both are 2, and the own wind adds 1. A pair of either has fu. | Follows from E1. | `standard.test.ts`: "both round winds" |
| P9 | "Each is counted as a dora and chip, except as noted" | One chip per special tile that counts. The discarder alone pays it on a Ron, all three pay it on a Tsumo. The same for ippatsu and for **each** ura dora. | The yakuman line pays in the same way ("5 Chips all Tsumo"). | `chips`; `akakin.test.ts`: "chips" |
| P10 | "is an akadora in a closed hand (chip + dora), or is a 1 han yaku in an open hand only if the hand has no other yaku" | In an open hand the Prismatic 5p never gives a chip or a dora. Dora are no yaku, but All Stars is one. | "Or" makes it one of the two. | `akakin.test.ts`: "the Prismatic 5p" |
| P11 | "Kin Tiles only count for dora / chip in OPEN hands" and "The Golden Pei awards one chip from the discarder in a pon" | In an open winning hand the Golden Pei is a dora and a chip like other gold tiles, besides what the call paid. | Its note adds an award and takes nothing away. | `settlement.test.ts`: "it is also a gold dora" |
| P12 | "is a chip + dora regardless if used as a haku or as a wild", listed under "Aka Tiles only count for dora / chip in MENZEN" | This holds for closed hands. In an open hand Shiro Pocchi and the Aka Chun count for nothing. The Golden Hatsu is the mirror image. | House rule: open hands have "zero red dora or red chips". | `wildcards.test.ts` |
| P13 | "Keep physical identity separate from the face a wildcard represents" | A wild tile matches a dora indicator by its face. As a special tile it counts by what it is. | A dora is a kind of tile, a red or gold tile is a physical one. | `wildcards.test.ts`, `all-stars.test.ts` |
| P14 | "Ryuuiisou can still use red 3s, golden hatsu" | Only the kind of a tile matters, also for wild tiles. A Hatsu is not needed. Seven pairs of green tiles count. | Literal reading, and EMA: "composed entirely of green tiles". | `akakin.test.ts`: "Ryuuiisou" |
| P15 | Not covered | Liability: on a Tsumo the liable player pays the whole yakuman, its 15 chips and all honba. On a Ron they share points and chips equally with the discarder, who pays the honba alone. It covers that yakuman only. A closed kan on the table counts as one of the sets, but the last set must have been fed. | EMA 3.3.7 for the points. It does not mention chips, or honba on a Tsumo, so these follow the points. | `liability`; `liability.test.ts` |

## Table

| # | Source | Choice | Why | Fixed by |
| --- | --- | --- | --- | --- |
| T1 | "offer a rematch" | All four players agree, then the host starts it, as in the lobby. Everybody keeps their seat, and points and chips start again. | The first start works in the same way. | `tests/unit/rematch.test.ts`; `tests/e2e/rematch.spec.ts` |
| T2 | Not covered | After the match a seat can be left, freed if its player is offline, and taken by somebody new. A newcomer does not see the finished match. | Otherwise one closed window would make a rematch impossible. | "a newcomer gets the seat but nothing from the match before" |
| T3 | "Keep each river at six discards per row" and "下一个Tile就放在它原本的位置上" (the owner, 2026-12-27) | A called discard leaves the river, and the next one takes its place. If it was the sideways tile of a riichi, the next one lies sideways instead. **Called discards still count** for Maneman and Nagashi Mangan, so a row on the table may show fewer than the rules count. The result of a Maneman lists them all. | As at a real table. | `tests/unit/river.test.ts`; `tests/e2e/table.spec.ts`: "a called discard leaves its river" |
| T4 | "Make all 17 special tiles recognizable" | A closed kan shows two tiles face down, as usual, but never a special one. | Its special tiles matter to everybody, for dora, chips and All Stars. | `MeldTiles` in `src/client/table/Table.tsx` |
| T5 | "直接出他们riichi之后发到的牌" (the owner, 2026-12-27) | After a riichi the server discards the drawn tile after one second. The player is asked only if the tile wins or makes a closed kan, with the usual clock. **Pass** then discards it. A longer pause so shows the others that there was a choice, as in other clients. | There is nothing else to decide, and one second is enough to see the tile. | `RIICHI_DISCARD_MS` in `src/shared/protocol.ts`; `tests/unit/table.test.ts`: "after a riichi"; `tests/e2e/riichi.spec.ts` |
| T6 | "Allow cancellation until the discard is committed" | Choosing Riichi or Open Riichi, and selecting a tile for it, happens in the window only. The server hears of it with the second click. A timeout before that discards the drawn tile without a riichi. | Nothing has to be taken back, and the others learn nothing from a cancelled riichi. | `tests/e2e/riichi.spec.ts` |
| T7 | "highlight all similar tiles that are visible on the board" (the owner, 2026-12-27) | Tiles are similar if they are of the same kind. Red, gold, prismatic and ordinary copies light up together. Only the window with the pointer shows it. | This is what counts for waits and for what is left. | `tests/e2e/highlight.spec.ts` |
| T8 | "吃在左边，碰在靠右边一点", and "应该在同一个水平线高度，并且应该再大一点，并且能不能做成Riichi city的default样式" (the owner, 2026-12-27) | Large slanted buttons stand in one line right of the middle: chi, pon, kan, then pass. Next to a pass, the pon is above the thirteenth tile. They stay there when calls make the hand shorter. "用上传的png作为素材加入button": they are Riichi City's own default pictures. It has no Open Riichi, which uses the pink plate of its Kita. | The same action is always in the same place, and players of Riichi City know the colors. | `tests/e2e/table.spec.ts`: "chi and pon stand in one line" |
| T9 | "ARCD, Auto sort, no open calls, auto win, auto discard" and "选择开或者关" (the owner, 2026-12-28) | Four switches in each window. The window presses the buttons itself, so the server and the others know nothing about them. A win is never passed on or thrown away. Auto discard does not stop for a riichi or a kan. All but the sorting are off again in the next hand. | A switch that is forgotten would otherwise spoil the next hand. | `tests/unit/auto.test.ts`; `tests/e2e/auto.spec.ts` |

## Clock and privacy

| # | Source | Choice | Why | Fixed by |
| --- | --- | --- | --- | --- |
| C1 | "5 free seconds per decision and a 20-second reserve per seat per hand" | The reserve runs for claims as well as turns. When another player's answer closes a claim, the time used so far still counts. | "Per decision" makes no difference between them. | `tests/unit/table.test.ts`: "the clock" |
| C2 | "Use a deterministic legal discard after calls" | The last legal ordinary tile in hand order; a special tile only if there is no other. | It never throws away a special tile without need. | `timeoutAction`; "after a call, a legal tile is discarded" |
| C3 | "pause all views for a result screen" | Results stay until all four players continue, and for 30 seconds at most. | An absent player must not stop the match. | `RESULT_MS`; "a result screen closes by itself" |
| C4 | "Enforce furiten silently" | Only the player who is asked learns that there is a claim. A window gets a message only when its own view changed, and clocks are shown to their owner only. The **pause** after a discard cannot be hidden: it shows that somebody is thinking, but not who or why. | Any other signal could reveal a hand. | `tests/integration/match.test.ts`; `riichi.test.ts`: "a furiten player is told exactly" |
| C5 | "这个应该是要traceable" (the owner, 2026-12-27) | Every player sees the id of the shuffle, which tells nothing about the tiles. The order goes to `logs/shuffles.jsonl` when the hand ends. The seed is never written. | A log of a running hand, or a seed for the later ones, would help anybody who opens the file. | `tests/unit/shuffles.test.ts`; `tests/e2e/normal-start.spec.ts` |
