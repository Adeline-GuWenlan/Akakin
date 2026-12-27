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
