# AI connector

A typed contract for a future Akakin AI. **It is not connected.** Nothing in the application imports it, all four seats
are human, and this release has no bots, no model selection and no automatic seat filling.

The contract is in `src/engine/connector.ts`:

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
- `consult` does not interrupt an agent that never answers. The server's own clock must stay in charge, as it is for human
  players: at the deadline it plays the timeout action and closes the decision.

## Tiles

An id is rank, suit and copy: `5pg` is the gold five of pins. The suits are `m`, `p`, `s` and `z` (`1z` to `7z` are East,
South, West, North, Haku, Hatsu and Chun; the screens call the winds 東, 南, 西 and 北). The copies are `r` red, `g` gold, `x` prismatic, and `a` to `d` ordinary. A
`Kind` is a number from 0 to 33 for the face only, and is used for winds and for what a wild tile stands for.

An Open Riichi shows some concealed tiles in `players[].shown`, sorted, and null for everybody else. The view never names
that wait: an agent has to work it out from these tiles, as a human does. They can be read in only one way
([T10](ASSUMPTIONS.md#table)). The order says nothing about their place in the hand.

## Connecting it later

1. Give the seat to an agent on the server, next to the place where `Table.play` handles a human's answer.
2. When the seat's view has a `decision`, call `consult` with that view and its clock's `deadline`. After a riichi there is
   one only if the seat could win or make a kan. Otherwise the server discards the drawn tile itself. It also claims a Maneman itself.
3. Pass the action to `Table.play` with the decision's `id`. A late answer is then refused like a late click.

`tests/unit/connector.test.ts` plays a complete match with a test double and checks every way an answer can be refused.
