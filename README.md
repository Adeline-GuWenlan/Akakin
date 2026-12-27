# Akakin Mahjong

A four-player Akakin Mahjong client for one laptop. One local server, four ordinary browser windows.

**Status:** the room and the rules engine work. The server plays complete matches with every call, riichi, draw and the
clock. Scoring knows only a few yaku so far, and the browser still shows a marked placeholder instead of the table.

## Set up and start

You need Node.js 22.12 or newer.

```sh
npm install
npm start
```

Open the address it prints, normally <http://localhost:5170>. `npm start` builds first whenever the sources have changed.
To use another port, run `PORT=8080 npm start`. The server accepts connections from this computer only.

## Join a room

1. In the first window, enter a name, choose a starting seat and select **Create room**. You are the host.
2. Copy the join link and open it in three more windows. They can all be in the same browser profile.
3. In each window, enter a name and choose a free seat. East deals first.
4. Select **Ready** in all four windows. The host then selects **Start match**.

Good to know:

- **Refresh or lost connection:** the window returns to its seat by itself.
- **Duplicated tab:** only one window controls a seat. The copy says so, and lets you move the seat there or join as a
  new player.
- **Someone closed their window before the start:** another seated player can select **Free this seat**.
- **Closed window during a match:** its seat credential is gone with it, unless the browser can reopen the closed tab.
- Rooms live in the server's memory. They end when the server stops.

## Development

| Command | What it does |
| --- | --- |
| `npm start` | Build if needed, then serve the UI and the WebSocket |
| `npm run verify` | Type check, unit and integration tests, and the production build, all at once |
| `npm run e2e` | Build, then run the browser tests (run `npx playwright install chromium` once first) |
| `npm test` | Unit and integration tests only |

```
src/shared/   seats, message types (protocol.ts), runtime validation (schema.ts, server only)
src/engine/   pure game rules: no sockets or timers, and all randomness comes from a seed
              match.ts (state + action -> state), legal.ts, shape.ts, view.ts, scoring/, connector.ts
src/server/   room.ts: room rules without sockets; table.ts and clock.ts: a match and its 20+5 clock
              hub.ts: connections, seat control and timers; http.ts; main.ts
src/client/   session.ts: this window's connection; the rest is React
tests/        engine, unit, integration (real sockets), e2e (four pages of one browser context)
```

How seats and messages work:

- Claiming a seat returns a random credential, kept in that tab's `sessionStorage`. Cookies and `localStorage` are not
  used. The server binds each seat to at most one connection.
- When a second window presents a credential that is in use, the server pings the first window. If it answers, the second
  window is refused. If it does not, it is gone and the second window gets the seat.
- Every action carries the seat, the room's `epoch` (it rises when the phase changes) and a `seq` that rises by one. The
  server refuses wrong seats, old epochs, repeats and gaps. The count belongs to the credential, so a replay fails after a
  reconnect too.
- Each outgoing room view is built for one recipient by `Room.view`, and is sent only when it changed for that recipient.
- During a match, a view lists the legal actions of its own seat. A window answers with `play`, the number of the decision
  and one of these actions. An answer to a closed decision is refused, so a late or repeated click changes nothing.
- The server's clock plays for a seat when its time is up, whether or not any window is awake.

A future AI would use the contract in [docs/AI_CONNECTOR.md](docs/AI_CONNECTOR.md). It is not connected.

Sources for the rules are in [docs/RULES.md](docs/RULES.md). Choices made where the rules are silent are in
[docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md).
