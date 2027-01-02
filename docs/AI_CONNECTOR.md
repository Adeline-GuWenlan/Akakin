# AI connector

How an AI plays a seat. The Host adds it to a free seat of the room ([README](../README.md#playing-with-an-ai)). The program that decides is not part of this
repository. It runs beside the server and talks with it over stdin and stdout.

```
Table.question ──> consult (src/engine/connector.ts) ──> Ai (src/server/ai.ts) ──> the program
Table.play     <── consult, which checks the answer  <── one line of JSON      <──
```

## The seat

- An AI seat has no window, no credential and no link. Nobody can claim it or come back to it. It is always ready and never hosts.
- `Room.questions` gives each open decision of an AI seat out once. `Hub.askAis` asks for it and waits.
- The answer goes through `Table.play` with the number of the decision, as a click does. So a late one changes nothing.
- The server makes some moves itself, and asks nobody: the only possible discard after a riichi, a Maneman, and going on from a result.

## The pause

An AI acts 0.9 to 1.6 seconds after it was asked (`AI_PAUSE` in `src/server/hub.ts`), so that people can follow. The pause is drawn by chance before the program is
asked, and it is the same for all AIs that are asked at one moment: they wait together and not one after the other. After its own riichi an AI takes one
second, as the server does when it discards for it. So the pause tells nobody what an AI could have done. That somebody may call a tile delays the next turn, as it does with
people.

## The contract

```ts
interface SeatAgent {
  decide(seatView: SeatView, legalActions: readonly Action[], deadline: number): Action | Promise<Action>;
}
```

| Part | Meaning |
| --- | --- |
| `seatView` | Exactly what a human in that seat sees (`src/engine/view.ts`). It never holds other hands, the wall or the seed. `seatView.you` is the seat. `seatView.furiten` is true while the seat has a ready hand and is furiten. It tells nothing about the furiten of anybody else. |
| `legalActions` | Every action the seat may take now, never empty. They name exact physical tiles, for example `{ type: 'discard', tile: '5pg' }`. The type is `Action` in `src/engine/types.ts`. |
| `deadline` | When the decision runs out, in milliseconds since the epoch. |
| Result | One of `legalActions`, directly or as a promise. |

`consult(agent, seatView, deadline, now)` asks an agent once and checks the answer:

- It returns `{ ok: true, action }`, or `{ ok: false, reason }` with `late`, `illegal` or `failed`.
- The agent gets copies, so it cannot change the caller's data.
- `consult` does not interrupt an agent that never answers. The server's own clock stays in charge, as it is for human players.

## The program

`findAi` in `src/server/ai.ts` looks in the folder `AKAKIN_AI` for `tools/play/bin/python` (on Windows `tools/play/Scripts/python.exe`) or `tools/env/bin/python`, for `scripts/serve.py`, and for the weights: `weights/model.pth`, or
the file that `AKAKIN_AI_MODEL` names. One program serves all rooms. It starts when the first AI is added, and ends with the server. If the server crashes, its
stdin closes, and that ends it too.

Each line is one JSON object:

| Line | Meaning |
| --- | --- |
| `{"ready":true,"protocol":1,"rulesVersion":2,…}` | The first line of the program. Another `protocol`, or other rules than `RULES_VERSION`, are refused. |
| `{"id":7,"view":…,"events":[…],"draws":[…]}` | A question. `view` is the `SeatView` with its `decision`. `events` are the public events of this hand from the deal on, as in the [export](MATCH_LOG.md#the-export). `draws` are the seat's own draws. Nothing else is sent, and each question stands alone. |
| `{"id":7,"action":0}` | The answer: an index in `view.decision.actions`. |
| `{"id":7,"error":"…"}` | It could not answer. The text is not shown, because it could name tiles and the Host may play too. |

**If it fails:** an answer that is late, wrong or an error, a line that is no JSON, or the end of the program. The seats that wait for an answer then do what the clock would do: pass, or
discard the drawn tile. The log says `clock` for it. The program is ended and started again, at once the first time, and after a growing break of up to 30 seconds if that does
not help. It is late after 5 seconds, or sooner if the clock runs out. Only while it starts for the first time does a question wait for as long as the clock allows. The Host's window says that the AI does not answer
until it is ready again.

## Tiles

An id is rank, suit and copy: `5pg` is the gold five of pins. The suits are `m`, `p`, `s` and `z` (`1z` to `7z` are East,
South, West, North, Haku, Hatsu and Chun; the screens call the winds 東, 南, 西 and 北). The copies are `r` red, `g` gold, `x` prismatic, and `a` to `d` ordinary. A
`Kind` is a number from 0 to 33 for the face only, and is used for winds and for what a wild tile stands for.

An Open Riichi shows some concealed tiles in `players[].shown`, sorted, and null for everybody else. The view never names
that wait: an agent has to work it out from these tiles, as a human does. They can be read in only one way
([T10](ASSUMPTIONS.md#table)). The order says nothing about their place in the hand.

## Tests

`tests/unit/connector.test.ts` plays a complete match through `consult` and checks every way an answer can be refused. `tests/integration/ai.test.ts` has
the whole way over real sockets, with `tests/support/fake-ai.mjs` as the program: what it is told, the pause, and everything that can go wrong. `tests/e2e/ai.spec.ts` has the screens.
`AKAKIN_AI=../AkakinAI npx vitest run tests/integration/real-ai.test.ts` lets the real program play. Without `AKAKIN_AI` that test is skipped.
