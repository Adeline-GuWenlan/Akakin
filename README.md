# Akakin Mahjong

A four-player Akakin Mahjong client. One player's computer runs the game, and everybody plays in an ordinary browser window:
four on one laptop, or friends anywhere [with one link](#play-with-friends-on-the-internet).

It plays complete matches: every call, Riichi and Open Riichi, the 20+5 clock, full scoring with chips, final placements
and a rematch.

![The table during a hand](docs/table.png)

## Set up and start

You need Node.js 22.12 or newer.

```sh
npm install
npm start
```

Open the address it prints, normally <http://localhost:5170>. `npm start` builds first whenever the sources have changed.
To use another port, run `PORT=8080 npm start`. The server accepts connections from this computer only.

### Play with friends on the internet

```sh
npm run host
```

This does the same as `npm start` and also prints a public https link. The first time it may ask you to install `cloudflared`, a
free program by Cloudflare, and shows the command for your system. Nobody needs an account, and your friends install nothing.

1. Open <http://localhost:5170> on your computer and create a room.
2. Press **Copy link** in the room and send that link to your friends. They open it in a browser and choose a seat.

The link works until you press Ctrl+C, and the next `npm run host` makes a new one. If the connection to Cloudflare breaks in
between, a new link appears in the terminal, and the match goes on. A friend who opens the new link does not get their seat of a
running match back yet, because their browser keeps it under the old address.

Whoever has the link of a room can join it, so send it only to your friends. Only your own computer can create rooms. The
traffic goes through Cloudflare, whose Quick Tunnels are meant for testing and promise no uptime. Without them, use
[SSH](docs/PLAY_TOGETHER.md).

### Updates

`npm start` first looks for a newer version on GitHub. If there is one, it lists the changes and asks:

```text
There is a newer version of Akakin (2 changes):
  - Show the blue riichi stick
  - Move the buttons for calls
Update now? [Y]es, [n]o, [a]lways without asking:
```

After **yes** it gets the new version, installs packages if they changed, builds and starts. **Always** does the same at every
later start without a question. To change that:

```sh
git config akakin.update ask     # ask every time, as at the beginning
git config akakin.update auto    # always update
git config akakin.update off     # never look
```

`AKAKIN_UPDATE=off npm start` does it for one start. Without a connection, the game starts after a few seconds with the version
you have. If the new version touches a file that you changed yourself, nothing is updated, and it says so. This works in a
copy made with `git clone`, not in a downloaded ZIP. A copy from before this feature needs one last `git pull && npm install`.

## Join a room

1. In the first window, enter a name, choose a starting seat and select **Create room**. You are the host.
2. Copy the join link and open it in three more windows. They can all be in the same browser profile.
3. In each window, enter a name and choose a free seat. 东 deals first.
4. Select **Ready** in all four windows. The host then selects **Start match**.

Good to know:

- **Refresh or lost connection:** the window returns to its seat by itself.
- **Duplicated tab:** only one window controls a seat. The copy says so, and lets you move the seat there or join as a
  new player.
- **Someone closed their window before the start:** another seated player can select **Free this seat**.
- **Closed window during a match:** its seat credential is gone with it, unless the browser can reopen the closed tab. The
  clock plays for that seat until the match ends. Then the seat can be freed for somebody else.
- Rooms live in the server's memory. They end when the server stops.

## Play

- **Discard:** click a tile to select it, and click it again to discard it. Clicking another tile moves the selection.
- **Riichi and Open Riichi:** press the button, then choose one of the bright tiles in the same way. **Cancel** or Escape
  takes it back until the second click. A Riichi costs 1,000 points, and its blue stick lies in the middle.
  Whoever wins takes all sticks, also those of others, and the top left corner counts them. Open Riichi costs nothing. It
  shows the others the tiles around your wait, for example 6 and 8 if you wait for 7, and they have to work out the wait
  themselves. These tiles lie in the middle of your row, wherever they are in your hand, and you see an eye above each of
  them. An open hand can declare neither.
- **Honba and sticks:** each hand without a winner, and each win of the dealer, adds a honba. The next winner gets 1,500 points
  for each honba and all riichi sticks on the table, also those of earlier hands. The result lists both in lines of their own.
- **After a riichi** your hand is locked, and the server discards what you draw after one second. It asks you only when you
  could win or make a closed kan.
- **Calls and wins:** buttons appear above the right end of your hand when you have a choice. If you could use different
  copies for a call, you choose them.
- **Switches on the left:** each player has four, for their own window only.
  - **Auto sort** keeps your hand in order. It is on at first. When it is off, new tiles stay at the right end.
  - **No open calls** passes on chi, pon and open kan. You are still asked about a win.
  - **Auto win** takes every Ron and Tsumo at once.
  - **Auto discard** discards the tile you draw, also when you could declare a riichi or a kan. It stops only for a win.

  The last three are off again in the next hand.
- **Who goes first:** Ron, then pon and kan, then chi, no matter who clicks first. Two or three players can win on the same
  discard, and all of them are paid.
- **Maneman:** if your first six discards are the same kinds, in the same order, as those of another player, that player pays you
  a mangan and the hand ends. This happens by itself. Only a Ron on your sixth discard goes first.
- **Kans:** a closed kan (暗杠) has twice the fu of an open one (明杠), and only a closed one keeps the hand closed. The result
  names each kan with its fu.
- **Same tiles:** point at any open tile, and every tile of that kind on the table lights up, whatever its color. This works
  for your own hand, discards, melds, indicators and the tiles of an Open Riichi, also when it is not your turn.
- **Rivers:** a discard that somebody calls goes to their meld, and the next discard takes its place.
- **Chips:** everybody starts with 20. At the end, each chip above or below 20 is worth 2,000 points.
- **Clock:** "5 + 20" means 5 free seconds for this decision and 20 more for the whole hand. When both are used up, the
  server passes, or discards the tile you drew.
- **Special tiles:** they look like the ordinary ones in other colors. Red tiles are red, the Aka Chun is orange, gold tiles
  are gold and black, and each coin of the Prismatic 5p has its own color. A dot marks the two red tiles that can be wild:
  Shiro Pocchi and the Aka Chun ([all of them](docs/ASSETS.md)).
- **Results:** the next hand starts when all four players continue, or after 30 seconds.
- **Rematch:** after the final standings all four players press **Rematch**, and the host presses **Start rematch**.

The table is made for windows of 1280×720 and larger. It scales to fit any window.

## Shuffles

Each deal starts from 136 tiles in a fixed order and mixes them with a
[Fisher-Yates shuffle](https://en.wikipedia.org/wiki/Fisher%E2%80%93Yates_shuffle), which gives every tile the same chance for
every place. Its random numbers come from SHA-256 of a secret 256-bit seed and the number of the deal. Every match gets a new
random seed from the operating system. Red, gold and prismatic tiles are shuffled like all others (`src/engine/wall.ts`).

Every shuffle has a fixed id such as `6302-58e6-714e`, shown on the table and on the result screen. It is made from the order
of the tiles, so the same id means the same order. When a hand ends, or the server stops, the server adds the whole order to
`logs/shuffles.jsonl`. It never does so while the hand is played, because players may have access to that file.

```sh
npm run shuffles                         # the latest deals, and statistics over all of them
npm run shuffles -- 6302-58e6-714e       # one deal: hands, draws, dead wall, and where each special tile was
npm run shuffles -- --simulate 100000    # the same statistics for new random deals
```

The statistics count repeated orders, compare each deal with the one before it, and show how often each special tile was in
each hand, in the live wall and in the dead wall. They name what chance would give, and judge only with enough deals (53 for
the special tiles). To keep the log somewhere else, set `SHUFFLE_LOG` to a file name. Delete the file to start again.

## Development

| Command | What it does |
| --- | --- |
| `npm start` | Offer a newer version, build if needed, then serve the UI and the WebSocket |
| `npm run host` | The same, and open a public link for friends |
| `npm run verify` | Type check, unit and integration tests, and the production build, all at once |
| `npm run e2e` | Build, then run the browser tests in a few minutes (run `npx playwright install chromium` once first) |
| `npm run e2e -- hanchan` | Only the release check: four windows click through a full hanchan and start a rematch |
| `npm test` | Unit and integration tests only |
| `npm run shuffles` | Trace a shuffle or check many of them (see above) |

```
src/shared/   seats, names of tiles, message types (protocol.ts), runtime validation (schema.ts, server only)
src/engine/   pure game rules: no sockets or timers, and all randomness comes from a seed
              match.ts (state + action -> state), legal.ts, shape.ts, view.ts, scoring/, connector.ts
src/server/   room.ts: room rules without sockets; table.ts and clock.ts: a match and its 20+5 clock
              hub.ts: connections, seat control, limits and timers; http.ts: who may connect; main.ts
              tunnel.ts runs cloudflared for `npm run host`
              shuffle-log.ts writes the log of all deals; shuffles.ts and shuffle-report.ts read it
src/client/   session.ts: this window's connection; the rest is React. table/: the table, results and final standings
              tiles/: tile images, made by scripts/make-tiles.mjs (docs/ASSETS.md)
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
- With `npm run host`, the server also accepts the host name of the current tunnel, with an https Origin. A request is local only
  if its Host is localhost and it has none of the headers that Cloudflare adds. The remote address proves nothing, because the
  tunnel connects from this computer. Visitors have limits on connections and on wrong room ids (`src/server/hub.ts`).
- The server's clock plays for a seat when its time is up, whether or not any window is awake.

A future AI would use the contract in [docs/AI_CONNECTOR.md](docs/AI_CONNECTOR.md). It is not connected.

Tests that need a certain deal start the server in their own process and pass it a seed or a wall (`newMatch` in
`src/server/room.ts`). `npm start` passes nothing, so its deals are always random. No message, address or environment
variable can change that.

No test opens a real tunnel. A fake `cloudflared` and a local https proxy stand in for it (`tests/support/edge.ts`, which needs
`openssl` for the browser tests).

The release check (`tests/e2e/hanchan.spec.ts`) plays one seeded hanchan, compares all four windows with a copy of the engine
after every click, and checks every settlement screen. On the way it refreshes windows and sends wrong messages. At the end
it looks through everything the server sent to each window: only what that seat may see, field by field and tile by tile.

## Rules and licences

- [docs/RULES.md](docs/RULES.md): the sources with their revisions, and what is implemented.
- [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md): choices made where the rules are silent. **It starts with the decisions that are
  still yours.**
- [docs/ASSETS.md](docs/ASSETS.md): where the tile images come from, and the licences of images and packages. This project
  has no licence of its own yet.
