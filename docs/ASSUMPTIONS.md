# Assumptions

Each entry names the source line, the choice, the reason, and the test that fixes it.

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
| E4 | "Uma 30/10 with 5k Oka" | First place gets the oka of 20,000 and any riichi bets left on the table. Tied players share the bonuses of their places. | The EMA rulebook shares ties (3.7.1). It does not say who gets leftover bets. | "the final conversion" |
| E5 | "1 Shiro Pocchi (Aka) - is a chip + dora regardless if used as a haku or as a wild" and "The Golden Hatsu acts as a shiro pocchi if your hand is open. Drawing it while tenpai with an open hand lets you treat it as a wild" | Shiro Pocchi is wild when a **closed** tenpai hand draws it, with or without riichi. The Golden Hatsu is wild when an open tenpai hand draws it. Both are wild only as the winning tile of a Tsumo, and never when kept. | The second sentence describes the first tile's behaviour and asks for no riichi. Elsewhere, Shiro Pocchi often needs riichi. | `shiroPocchiNeedsRiichi`; `shape.test.ts`: "the winning tile" |
| E6 | "can be wild for any 5 in any suit, but not when melded [...] Counts as a Chun when discarded" | A concealed Aka Chun can be a five at any time, in open hands too, so it widens waits and furiten. In calls, kans and rivers it is a Chun. A Ron on it wins only as a Chun. | Literal reading. | `shape.test.ts`, `riichi.test.ts`: "Aka Chun" |
| E7 | Not covered | A wild tile cannot be the fifth copy of a kind, and a wait needs a copy that the hand does not hold already. | EMA 3.3.8: "A complete hand cannot contain five of the same tile". | `shape.test.ts`: "a fifth copy is never a wait" |
| E8 | "The Golden Pei awards one chip from the discarder in a pon, or one chip all if used in any kan" | Paid at once, not at the end. The Golden Pei may be the called tile or come from the hand. A pon that later becomes a kan pays both. A robbed kan pays nothing. | The award depends on the call and not on winning. | `goldenPeiPon`, `goldenPeiKanEach`; `calls.test.ts`: "the Golden Pei" |
| E9 | "Maneman on (one row match discards = mangan, two rows = yakuman but no chips)" | A player's first 6 (or 12) discards must match the first 6 (or 12) of any **one** other player, in order. Tiles are compared by face. Discards that were called away count. | The NCSOFT list says "他家" (any other player), and the ruleset says that calls are fine. | `manemanRows`; `endings.test.ts`: "Maneman" |
| E10 | The same | The copied player alone pays, as on a Ron, with honba and bets. No chips, for either size. | NCSOFT list: "真似られた人が、真似た人に対して支払う" (the one who was copied pays the one who copied). | "after six equal discards" |
| E11 | The same | After the sixth match the player may claim the mangan, which ends the hand, or pass and try for twelve. A timeout passes. A Ron on the same discard goes first. | If the mangan ended the hand by itself, two rows could never happen. | "passing goes on towards twelve" |
| E12 | "Opening your hand does not disqualify you from nagashi. Treated as a tsumo win at rkk." | Paid like a mangan Tsumo, with honba and bets. The dealer stays only if they achieved it. A discard that was called still disqualifies. No chips. Several players can achieve it at once. | "Treated as a tsumo win". The condition about called discards is part of the standard rule, and only the one about the own hand is lifted. | "Nagashi Mangan" |
| E13 | "Open riichi on (complimentary - does not cost a 1k pt deposit)" | Riichi needs 1,000 points. Open Riichi needs none. | A bet that cannot be paid would mean a negative score. | `riichi.test.ts`: "without 1,000 points" |
| E14 | "2 Aborts are available" | Four riichi, three winners and four kans do not abort. Three winners are all paid. After the fourth kan no more kans are possible. After an abort the dealer stays, and one honba is added. | Only the two named aborts exist. EMA 3.3.5 for the kans. | "aborted hands"; `calls.test.ts`: "no fifth kan" |
| E15 | Not covered | Tenpai hands are shown and paid without asking at an exhaustive draw. | EMA lets players hide a tenpai hand, but that would need one more decision for hardly any use. | "an exhaustive draw" |
| E16 | "Chombo is 3 Chips all" | There is no chombo. | The server offers legal actions only, so the offence cannot happen. | `calls.test.ts`: "an action that was not offered" |

## Clock and privacy

| # | Source | Choice | Why | Fixed by |
| --- | --- | --- | --- | --- |
| C1 | "5 free seconds per decision and a 20-second reserve per seat per hand" | The reserve runs for claims as well as turns. When another player's answer closes a claim, the time used so far still counts. | "Per decision" makes no difference between them. | `tests/unit/table.test.ts`: "the clock" |
| C2 | "Use a deterministic legal discard after calls" | The last legal ordinary tile in hand order; a special tile only if there is no other. | It never throws away a special tile without need. | `timeoutAction`; "after a call, a legal tile is discarded" |
| C3 | "pause all views for a result screen" | Results stay until all four players continue, and for 30 seconds at most. | An absent player must not stop the match. | `RESULT_MS`; "a result screen closes by itself" |
| C4 | "Enforce furiten silently" | Only the player who is asked learns that there is a claim. A window gets a message only when its own view changed, and clocks are shown to their owner only. The **pause** after a discard cannot be hidden: it shows that somebody is thinking, but not who or why. | Any other signal could reveal a hand. | `tests/integration/match.test.ts`; `riichi.test.ts`: "a furiten player is told exactly" |
