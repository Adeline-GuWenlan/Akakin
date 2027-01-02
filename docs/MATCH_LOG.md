# Match log and training data

The server records every match, so that it can be played again exactly, and so that one match gives the data of four players, people or [AIs](AI_CONNECTOR.md).
This page specifies both formats: the [log](#the-log) on the host's computer, and the [export](#the-export) for training.

## Commands

```sh
npm run matches                            # the recorded matches
npm run matches -- --check                 # play all of them again and compare every result
npm run matches -- --export training-data  # write the training data into a new folder
```

- `--check` and `--export` leave out a file that is damaged, or that ends in another way than it was recorded. They say why, and
  the exit code is then 1.
- `MATCH_LOG=off npm start` records nothing. Any other value of `MATCH_LOG` is a folder to use instead of `logs/matches`.
- To delete a record, delete its file.

## Tiles, seats and actions

They are the same in both formats.

- **Tile:** rank, suit and copy, for example `5pg`. Suits are `m`, `p`, `s` and `z` (`1z` to `7z`: East, South, West, North, Haku,
  Hatsu, Chun). Copies are `r` red, `g` gold, `x` prismatic, and `a` to `d` ordinary. Each of the 136 tiles has its own id.
  Ordinary copies of a kind mean the same.
- **Kind:** a face without a copy, from 0 to 33: 0-8 man, 9-17 pin, 18-26 sou, 27-33 honors in the order above.
- **Seat:** 0 to 3 in turn order. Seat 0 is the first dealer. Lists with four numbers are by seat.
- **Round:** 0 is the East-West round, 1 the South-North round, 2 the extra round, East-West again.
- **Action:** one of these. The types are in `src/engine/types.ts`.

| Action | Meaning |
| --- | --- |
| `{type: 'discard', tile}` | |
| `{type: 'riichi', tile, open}` | Declares and discards in one step. `open`: Open Riichi |
| `{type: 'tsumo'}`, `{type: 'ron'}` | |
| `{type: 'ankan', tiles}` | All four tiles |
| `{type: 'kakan', tile}` | The tile that is added to a pon |
| `{type: 'chi', tiles}`, `{type: 'pon', tiles}`, `{type: 'kan', tiles}` | Calls a discard. `tiles` come from the caller's hand, as exact copies |
| `{type: 'maneman'}` | Claims Maneman with one's own discard. The server does this, no player |
| `{type: 'nine-terminals'}` | Ends the hand on the first draw |
| `{type: 'pass'}` | Takes nothing of what is offered |

## The log

One file for each match, `<time>-<room>-<match>.jsonl`, in the order of play. Each line is a JSON object. A line is added when its
hand is over, never earlier: players may be able to read the files of that computer. The seed of the shuffles is never written.
A write that fails does not stop the game. The next one then writes the whole file again.

**First line, `type: 'match'`.** Written when the match starts.

| Field | Meaning |
| --- | --- |
| `format` | 2. It changes when a reader has to |
| `rulesVersion`, `rules` | `RULES_VERSION`, and all constants of `src/engine/scoring/config.ts` as they were |
| `time` | When the match started, in UTC |
| `room`, `match` | The room, and the number of the match in it, from 1 |
| `names` | The four players by seat |
| `ai` | By seat, whether an AI played it. Since 2027-01-01. Matches without it had none |
| `extraRound` | Whether an extra round follows if nobody has 30,000 points at the end. Since version 2 of the rules |
| `timeLimit` | The time that the room had, in whole seconds: `action` for each decision, and `reserve` for each seat in a whole hand. Since 2026-12-31. Matches without it had 5 + 20 |

**One line for each hand, `type: 'hand'`.**

| Field | Meaning |
| --- | --- |
| `deal` | The number of the hand, from 1 |
| `round`, `dealer`, `honba`, `bets` | When the tiles were dealt. `bets` are the riichi sticks on the table |
| `wall` | All 136 tiles in order. `src/engine/wall.ts` says what each place is for |
| `actions` | Every action in order: `seat`, `ms`, `by`, `action` |
| `result` | `HandResult` of `src/engine/types.ts`. **Null: the server stopped in the middle of this hand** |

`ms` is the time since the seat was asked. Since 2026-12-31 that includes one second before the clock starts, and an answer counts
until two seconds after the time is up. So `ms` can be up to 3 seconds more than the chosen time. Leaving the result screen is not recorded. A decision that somebody else's claim closed
has no action. `by` is one of these:

| `by` | Who made the action |
| --- | --- |
| `player` | The player's window. That includes the switches such as Auto discard: they press the buttons, and the server cannot tell |
| `ai` | An AI. Since 2027-01-01 |
| `clock` | The server, because the time was up, or because an AI did not answer |
| `riichi` | The server, after a riichi: the only possible discard |
| `maneman` | The server, which claims a Maneman right after the discard that finishes it. `ms` is 0. If somebody can win on that discard, their `ron` or `pass` comes after it, and a Ron goes first |

**Last line, `type: 'final'`,** with the final `standings`. It is there only if the match was finished.

Every line ends with `digest`: the first 16 hexadecimal digits of SHA-256 of the digest of the line before (nothing for the first
line) followed by the JSON text of the line without its digest. So `--check` also finds changes that lead to the same result,
such as two exchanged tiles that nobody drew. It is no protection against somebody who works out new digests. Lines that are cut
off at the end cannot be told from a match that was not finished.

The engine is deterministic: walls and actions are enough for everything else. A match can be checked only with the rules it
was played with. If `rulesVersion` or the constants differ, `--check` says so. Version 2, since
2026-12-30, ends a match when a player has no points or no chips left, has the extra round, and lets the last dealer play on.
In version 1, only a score below zero ended a match early, there was no extra round, and a last dealer in first place ended it.
Since 2027-01-01 a few Open Riichi show more tiles ([T10](ASSUMPTIONS.md#table)). No result depends on that, so older matches still check,
but their export has the tiles that would be shown now.

**Format 1** was written by test versions before 2026-12-29. The commands name such files and leave them out. In it, a player claimed
the Maneman, an Open Riichi showed its wait, and the result had no `pointLines`.

## The export

One file for each match, `match-0001.jsonl` and so on, in the order of play. It has no names, no room ids, no times of day and no
thinking times. **Everything except `result`, `standings` and `outcome` was known at that moment to the seat, or to everybody.**

The first line is the match. Then comes each finished hand, followed at once by its decisions in the order in which they were
made. A hand that was not finished is left out.

**`type: 'match'`**

| Field | Meaning |
| --- | --- |
| `format` | 2 |
| `rulesVersion`, `rules` | As in the log: `rules.RULES` and `rules.YAKU_HAN` |
| `extraRound` | As in the log |
| `specialTiles` | The red, gold and prismatic tiles of this deck: 17 in the game, 12 in the [training deck](#the-training-deck) |
| `standings` | By place: `seat`, `place`, `points`, `overReturn`, `placeBonus`, `chips`, `chipPoints`, `total`. Null if the match was not finished |

**`type: 'hand'`**

| Field | Meaning |
| --- | --- |
| `hand` | The number of the hand, from 1 |
| `round`, `dealer`, `honba`, `bets` | When the tiles were dealt |
| `points`, `chips` | By seat, when the tiles were dealt |
| `events` | What everybody could see, in order: see below |
| `result` | What the result screen shows. **Nobody knew it during the hand** |

**`type: 'decision'`**: one for each decision that a person or an AI made, or that the clock made for the seat. A choice between several players' claims gives one record for each
seat that answered.

| Field | Meaning |
| --- | --- |
| `hand`, `seat` | |
| `events` | How many of the hand's `events` had happened. `events.slice(0, n)` is the public past |
| `view` | What the player's window got: `SeatView` of `src/engine/view.ts`, but without `furiten`. That follows from the hand, the discards and the events |
| `choice` | The index of the chosen action in `view.decision.actions`, which are all legal actions |
| `by` | `player`, `ai`, or `clock` if the time was up or an AI did not answer. Take only `player` to learn from people |
| `outcome` | `points` and `chips`: the change over the whole hand for this seat, its own riichi bet included. `place` and `total` at the end of the match, or null if it was not finished. **Not known to the seat** |

The changes of all hands add up to the points and chips at the end. `total` also has the place bonus, the oka, the sticks left on
the table, and 2,000 points for each chip.

In `view`:

- `hand` is without the drawn tile, which is in `drawn`. After a call `drawn` is null, and `decision.actions` lacks the discards
  that swap calling forbids.
- `players` is by seat. `discards` keeps called tiles, with `calledBy`. `riichi` is `riichi`, `open` or null.
- `players[].shown` are the concealed tiles that an Open Riichi shows, in hand order, and null for everybody else. The wait is
  written nowhere: it has to be worked out from these tiles, as the players do ([T10](ASSUMPTIONS.md#table)).
- `decision.id` counts the decisions of the seat, and `events` holds only the latest events, in the form for the screens.
- `shuffleId` names the wall. It tells nothing about the tiles, and it is not an input for learning.
- `result` and `final` are always null here.

What the server does by itself is no decision. Its discards after a riichi are in the events: the tile was the drawn one. A Maneman
is the event `end` with that reason.

**Events**

| Event | Meaning |
| --- | --- |
| `{type: 'deal', indicator}` | The hand starts, with the first dora indicator |
| `{type: 'draw', seat, rinshan}` | `rinshan`: the replacement tile after a kan. The tile itself is not public |
| `{type: 'riichi', seat, open, shown}` | Always followed by the discard. `shown` are the tiles that an Open Riichi shows, as in the view, otherwise null |
| `{type: 'discard', seat, tile, drawn, riichi}` | `drawn`: it was discarded as it was drawn. `riichi`: it declared the riichi |
| `{type: 'chi' \| 'pon' \| 'daiminkan' \| 'ankan' \| 'kakan', seat, tiles, called, from}` | The meld as it lies on the table afterwards. The added tile of a kakan comes last |
| `{type: 'dora', indicator}` | A new indicator after a kan that nobody robbed. It comes before the replacement tile |
| `{type: 'end', reason}` | `win`, `maneman`, `nagashi-mangan`, `exhaustive`, `four-winds` or `nine-terminals` |

The bet for a riichi is paid when nobody wins on its discard. So it is on the table at the next event, unless that is an `end` with
`win`. An Open Riichi has no bet.

## The training deck

`createMatch({ seed, plain: PLAIN_IN_TRAINING })` replaces five special tiles by ordinary copies in every shuffle. The three red 3s,
red 5s, gold 5s and gold 7s stay.

| Instead of | Aka Chun `7zr` | Shiro Pocchi `5zr` | Golden Hatsu `6zg` | Golden Pei `4zg` | Prismatic 5p `5px` |
| --- | --- | --- | --- | --- | --- |
| there is | `7zd` | `5zd` | `6zd` | `4zd` | `5pb` |

The same seed puts all other tiles in the same places. The constants in `rules` stay as they are, so they still name tiles that
this deck does not have. Only a program that calls the engine can choose this deck. The server that people play on never does,
and no message, variable or start option changes that.

`matchLog(folder)` of `src/server/match-log.ts` writes the same files for matches between programs. `tests/support/record.ts`
shows how: it plays seeded matches in a `Room`. The commands above read them with `MATCH_LOG=<folder>`.
