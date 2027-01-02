# Akakin Mahjong

A four-player Akakin Mahjong client. One player's computer runs the game. Everybody plays in an ordinary browser window, on
that computer or anywhere else.

It plays complete matches: every call, Riichi and Open Riichi, a clock with the time you choose, full scoring with chips,
final placements and a rematch. [Computer players](#playing-with-an-ai) can take free seats.

![The table during a hand](docs/table.png)

## Which of these are you?

1. [One computer, four windows](#1-one-computer-four-windows)
2. [Several computers, anywhere](#2-several-computers-anywhere): friends join with one link
3. [Two people with two hands each](#3-two-people-with-two-hands-each)
4. [Playing again another day](#4-playing-again-another-day)

Fewer than four people? [Add an AI](#playing-with-an-ai) to each free seat.

The **Host** is the player whose computer runs the game. A **Friend** is anybody else, and only needs a browser.

Once, before the first game, on the Host's computer:

1. **Host:** install [Node.js](https://nodejs.org/en/download) 22.12 or newer. `node --version` shows which one you have.
2. **Host:** install [Git](https://git-scm.com/downloads), open a terminal and run:

   ```sh
   git clone https://github.com/Adeline-GuWenlan/Akakin.git
   cd Akakin
   npm install
   ```

   You should see a line that starts with `added`. The folder `Akakin` is the folder of the game.

### 1. One computer, four windows

Everything happens on the Host's computer.

1. **Host:** in the folder of the game, run:

   ```sh
   npm start
   ```

   You should see `Akakin is running at http://localhost:5170`. Leave this terminal open.
2. **Host:** open <http://localhost:5170>, enter a name and press **Create room**. You should see four boxes with your
   name in the first one, and a **Join link** above them.
3. **Host:** press **Copy link**, and open that link in three more windows.
4. **In each of the three windows:** enter a name and press **Join**. Your name should appear in the next box, with
   "You" below it.
5. **In all four windows:** press **Ready**.
6. **Host, in the first window:** press **Start match**. All four windows should show the table with tiles. Chance has decided
   who is East (東), South (南), West (西) and North (北). East deals first. A rematch draws again.

### 2. Several computers, anywhere

The computers do not have to be on the same Wi-Fi. Friends install nothing, and need no account and no key.

**Once, on the Host's computer:** install `cloudflared`, a free program by Cloudflare. It needs no account.

- macOS with [Homebrew](https://brew.sh): `brew install cloudflared`
- Windows: `winget install --id Cloudflare.cloudflared`
- Linux: skip this. Step 1 below prints the command for your system.

Then open a new terminal.

**Every game:**

1. **Host, on the Host's computer:** in the folder of the game, run:

   ```sh
   npm run host
   ```

   You should see a box with `Public link:`. Leave this terminal open, and keep the computer awake.
2. **Host:** open <http://localhost:5170> on the same computer, enter a name and press **Create room**.
3. **Host:** press **Copy link** in the room, and send the link to your friends. It starts with `https://` and has `/r/` in it.
4. **Each Friend, on their own computer or [phone](#on-a-phone):** open the link in a browser, enter a name and press **Join**. Your box
   should say "You", and the Host should see your name.
5. **Everybody:** press **Ready**.
6. **Host:** press **Start match**. The seats are drawn, and everybody should see their own tiles.
7. **Host, after the game:** press Ctrl+C in the terminal. The game ends and the link is dead.

Send the link only to people you want at the table: whoever has it can join while a place is free.
[Questions, problems and other ways to connect](docs/PLAY_TOGETHER.md)

### 3. Two people with two hands each

This works on the same Wi-Fi and on different ones.

1. **Host and Friend:** do steps 1 to 3 of [Several computers, anywhere](#2-several-computers-anywhere).
2. **Host, on the Host's computer:** open <http://localhost:5170> in the first window as above. Copy the address of the room
   from its address bar, open it in a second window, and join there with a second name.
3. **Friend, on the Friend's computer:** open the link from the Host in **two** windows, and join in each with a **different** name.
4. **Host and Friend:** put your two windows side by side, so that you see both all the time.
5. **Host and Friend:** press **Ready** in both of your windows. The room should say "4 of 4 players ready".
6. **Host:** press **Start match** in the first window.

Good to know: each seat has its own clock, so both of your hands can be waiting for you at the same time. The title of a window
starts with ● when that seat has something to decide. Each of you sees both of your own hands, so agree before you start that
this is fine.

### 4. Playing again another day

| | Again each time | Not again |
| --- | --- | --- |
| **Host** | `npm start` or `npm run host`, create a room, send the new link | Node.js, `npm install`, `cloudflared` |
| **Friend** | Open the new link, enter a name | Nothing was installed |

Yesterday's link does not work today: rooms end when the server stops, and `npm run host` gets a new address each time.

For another match with the same players on the same day, do not stop anything: press **Rematch** after the final standings.

## On a phone

A friend can play on a phone. The Host still needs a computer.

1. Open the link from the Host, and hold the phone sideways. The game is made for a phone in landscape. If the page does not turn
   with the phone, switch off its rotation lock.
2. Enter your name, press **Join**, then **Ready**.
3. The first tap on a tile lifts it, and a second tap on the same tile discards it. A tap on the felt puts it down again.
   To look closer, spread two fingers on the table: it gets larger for as long as both are down. Two quick taps do not discard.
4. The faint gear at the top right changes the look of your table.
5. After a hand, the part with the hands scrolls if it has more to show. The payments and the button to go on are always in sight.

**You looked at another app, or locked the screen?** Come back to the page: it returns to your seat by itself, with the same hand.
If it does not within a few seconds, reload it. The clock goes on while you are away, and when your time is up the server passes, or
discards the tile you drew. Closing the page is different: then the Host has to
[send you a new link](#if-a-window-is-lost).

Tested in Chromium only, the base of Chrome and Edge, with the screen and the touches of a phone emulated on a computer. Safari on
an iPhone and real phones were not tested.

## Playing with an AI

The Host can give free seats to an AI, one to three of them. It runs on the Host's computer, a Mac with Apple silicon (macOS 14 or later),
Linux or Windows, and needs no graphics card and no internet. Nobody else installs anything.

**On Windows**, follow [these steps](#an-ai-on-windows) instead of the next ones.

**Once, on the Host's computer:**

1. On a Mac: `xcode-select --install` and `brew install python@3.13`. On Linux you need Python 3.12 or 3.13, git, curl and a C compiler.
2. In the folder of the game, run this. It puts the AI into a folder beside that of the game, and installs it together with its weights. It takes some
   minutes and about 1.7 GB.

   ```sh
   cd ..
   git clone -b akakin/play-server https://github.com/Adeline-GuWenlan/AkakinAI.git
   cd AkakinAI
   bash scripts/setup_play.sh
   cd ../Akakin
   ```

   You should see a line that starts with `Ready`. If the script stops before that, it says why. Run it again then: what is done is skipped.

**Every game**, in the folder of the game:

```sh
AKAKIN_AI=../AkakinAI npm start
```

`AKAKIN_AI=../AkakinAI npm run host` works in the same way. Then press **Add AI** in a free box of the room. An AI is ready at once, and it
wants every rematch. **Remove** makes its seat free again. Chance decides where it sits, as for everybody.

- **The buttons are grey?** Look at the terminal: it names what is missing. If it names nothing, `AKAKIN_AI` was not set.
- **Updates:** with `AKAKIN_AI`, `npm start` also looks for [a newer version](#updates) of the AI, because it has to know the rules of your game. Update both.
- **Other weights?** The script downloads [the published ones](https://github.com/Adeline-GuWenlan/AkakinAI/releases/tag/weights-v1) to `weights/model.pth` in the folder
  of the AI. For another file: `AKAKIN_AI_MODEL=/path/to/model.pth`.
- **"The AI does not answer"** is shown to the Host only. The program is then being started again. Until it is back, its seats pass and discard what they draw, and the
  match goes on.
- **What it knows:** what a person in its seat sees, and nothing else. It waits about a second before it acts, whatever it does.
- It was not tested on a Mac. On Windows it was tested on a server of GitHub, and not yet on a player's computer.

### An AI on Windows

For Windows 10 or 11 on an Intel or AMD processor. Use the **Command Prompt** (press the Windows key, type `cmd`, press Enter), not PowerShell, which can refuse to run `npm`.

**Once:**

1. Install what is needed, then close the window and open a new one:

   ```bat
   winget install --id Python.Python.3.13
   winget install --id Microsoft.VCRedist.2015+.x64
   ```

2. In the folder of the game, run this. It takes some minutes and about 1 GB.

   ```bat
   cd ..
   git clone -b akakin/play-server https://github.com/Adeline-GuWenlan/AkakinAI.git
   cd AkakinAI
   py -3.13 scripts\setup_play.py
   cd ..\Akakin
   ```

   You should see a line that starts with `Ready`. If the script stops before that, it says why. Run it again then: what is done is skipped.

**Every game**, in the folder of the game:

```bat
set AKAKIN_AI=..\AkakinAI
npm start
```

`npm run host` instead of `npm start` works in the same way. Everything else is as above.


## If a window is lost

- **Reloaded page or lost connection:** the window returns to its seat by itself. The clock goes on meanwhile.
- **Closed window during a match, or a new public link:** the Host sees "Offline" at that seat.
  1. **Host, on the Host's computer:** press **New link for this seat** next to the name. The link is copied. If it is not,
     press **Copy link**.
  2. **Host:** send it to that player only. Everybody at the table sees that you made it.
  3. **The player:** open it. You go on with the same hand, and the clock was not stopped.

  The link works once, for 10 minutes. It cannot take a seat from a player who is connected.
- **The Host's own window is closed:** open the closed tab again (Ctrl+Shift+T, on macOS Cmd+Shift+T). If that does not bring the
  seat back, open the address of the room from the history of the browser, press **New link for this seat** at your seat, and
  open that link.
- **Closed window before the match:** another player presses **Free this seat**, and the player joins again with the room link.
- **Copied tab:** only one window controls a seat. The copy says so, and lets you move the seat there.

Rooms are kept in the server's memory. They end when the server stops.

## Start options

`npm start` and `npm run host` build the game first whenever its sources have changed. For another port, run
`PORT=8080 npm start` (in PowerShell: `$env:PORT=8080; npm start`). `npm start` accepts connections from this computer only.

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

## Play

- **Discard:** click a tile to select it, and click it again to discard it. Clicking another tile moves the selection.
- **Riichi and Open Riichi:** press the button, then choose one of the bright tiles in the same way. **Cancel** or Escape
  takes it back until the second click. A Riichi costs 1,000 points, and its blue stick lies in the middle.
  Whoever wins takes all sticks, also those of others. Open Riichi costs nothing. It shows the others the tiles around your wait, for example 6 and 8 if you wait for 7, and they have to work out the wait
  themselves. These tiles lie in the middle of your row, wherever they are in your hand, and you see an eye above each of
  them. An open hand can declare neither.
- **Honba and sticks:** each hand without a winner, and each win of the dealer, adds a honba, which stands below the dora
  indicators. The next winner gets 1,500 points
  for each honba and all riichi sticks on the table, also those of earlier hands. The result names both in small type
  below the payments.
- **After a riichi** your hand is locked, and the server discards what you draw after one second. It asks you only when you
  could win or make a closed kan.
- **Furiten:** a small red label, 振聴, at the left of your hand says that you cannot win by Ron now, because you passed on a
  tile that you wait for, or discarded one. It goes when that ends. Only you see it.
- **Calls and wins:** buttons appear above the right end of your hand when you have a choice. If you could use different
  copies for a call, you choose them.
- **Switches on the left:** each player has four, for their own window only.
  - **Auto sort** keeps your hand in order. It is on at first. When it is off, new tiles stay at the right end.
  - **Auto win** takes every Ron and Tsumo at once.
  - **No open calls** passes on chi, pon and open kan. You are still asked about a win.
  - **Auto discard** discards the tile you draw, also when you could declare a riichi or a kan. It stops only for a win.

  The last three are off again in the next hand.
- **Who goes first:** Ron, then pon and kan, then chi, no matter who clicks first. Two or three players can win on the same
  discard, and all of them are paid.
- **Maneman:** if your first six discards are the same kinds, in the same order, as those of another player, that player pays you
  a mangan and the hand ends. This happens by itself. Only a Ron on your sixth discard goes first.
- **Kans:** a closed kan has twice the fu of an open one, and only a closed one keeps the hand closed. The result
  names each kan with its fu.
- **Same tiles:** point at any open tile, and every tile of that kind on the table lights up, whatever its color. This works
  for your own hand, discards, melds, indicators and the tiles of an Open Riichi, also when it is not your turn.
- **Your table:** the faint gear at the top right changes the pattern in the middle, its blue, and what is behind the words in the
  centre. **Shiny dora** lets a light pass over every dora on the table; it is on at first. Only you see your choices, and
  your browser keeps them for the next match.
- **Rivers:** a discard that somebody calls goes to their meld, and the next discard takes its place.
- **Chips:** everybody starts with 20. At the end, each chip above or below 20 is worth 2,000 points.
- **The match ends early** after a hand in which somebody has run out of points or of chips, at zero or below.
- **The last hand** is South 4. A dealer who wins it, or is tenpai in a draw, plays on. If nobody has 30,000 points when it is
  over, an extra round follows, West 1 to West 4, until somebody has them. Whoever creates the room can switch that round off.
- **Clock:** "5 + 20" means 5 free seconds for this decision and 20 more for the whole hand. The large number is the one
  that runs. It starts one second after you are asked. When both are used up, the window says so, and you have two more seconds.
  Then the server passes, or discards the tile you drew. Whoever creates the room can type another time, for example 60 + 100, and it holds for rematches too.
- **Special tiles:** they look like the ordinary ones in other colors. Red tiles are red, the Aka Chun is orange, gold tiles
  are gold and black, and each coin of the Prismatic 5p has its own color, red and gold among them. A dot marks the two red tiles that can be wild:
  Shiro Pocchi and the Aka Chun ([all of them](docs/ASSETS.md)).
- **Results** come in steps: the hand with the dora and, after a riichi, the ura beside them, then the yaku and the value,
  then below who pays whom. The amounts move to the winner, and the points and chips count to their new values. Players without a
  change are not listed. Click anywhere on the result, or press Enter or Space, to see the rest at once. The next hand starts when everybody has continued, or after 75 seconds. An AI does so at once.
- **Rematch:** after the final standings all players press **Rematch**, and the host presses **Start rematch**.

The table is made for windows of 1280×720 and larger, and scales to fit smaller ones. A window with a side below 500 pixels gets a
layout of its own, which is made for [a phone in landscape](#on-a-phone).

## Shuffles

Each deal starts from 136 tiles in a fixed order and mixes them with a
[Fisher-Yates shuffle](https://en.wikipedia.org/wiki/Fisher%E2%80%93Yates_shuffle), which gives every tile the same chance for
every place. Its random numbers come from SHA-256 of a secret 256-bit seed and the number of the deal. Every match gets a new
random seed from the operating system. Red, gold and prismatic tiles are shuffled like all others (`src/engine/wall.ts`).

Every shuffle has a fixed id such as `6302-58e6-714e`, shown on the result screen. It is made from the order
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

## Recorded matches

**The Host's computer records every match: names, tiles, actions, thinking times and results.** The room says so before the
start. The files stay in `logs/matches/` on that computer, and a hand is written only when it is over.
`MATCH_LOG=off npm start` (or `npm run host`) records nothing.

```sh
npm run matches                            # the recorded matches
npm run matches -- --check                 # play all of them again and compare every result
npm run matches -- --export training-data  # what each player saw and did, without names, for training an AI
```

A match takes about 50 kB, and its export about 1.7 MB. [docs/MATCH_LOG.md](docs/MATCH_LOG.md) describes both formats.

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
| `npm run matches` | List, check or export the recorded matches (see above) |

```
src/shared/   seats, names of tiles, message types (protocol.ts), runtime validation (schema.ts, server only)
src/engine/   pure game rules: no sockets or timers, and all randomness comes from a seed
              match.ts (state + action -> state), legal.ts, shape.ts, view.ts, scoring/, connector.ts
src/server/   room.ts: room rules without sockets; table.ts and clock.ts: a match and its clock
              ai.ts: the program that plays for AI seats (docs/AI_CONNECTOR.md)
              hub.ts: connections, seat control, limits and timers; http.ts: who may connect; main.ts
              tunnel.ts runs cloudflared for `npm run host`
              shuffle-log.ts writes the log of all deals; shuffles.ts and shuffle-report.ts read it
              match-log.ts writes the record of each match; matches.ts and match-report.ts read it
src/client/   session.ts: this window's connection; the rest is React. table/: the table, results and final standings
              tiles/: tile images, made by scripts/make-tiles.mjs (docs/ASSETS.md)
tests/        engine, unit, integration (real sockets), e2e (four pages of one browser context)
```

How seats and messages work:

- Joining a room returns a random credential, kept in that tab's `sessionStorage`. Cookies and `localStorage` are not
  used. It alone finds the player again: a returning window names no seat, because the start of a match draws the seats.
  The server binds each seat to at most one connection.
- When a second window presents a credential that is in use, the server pings the first window. If it answers, the second
  window is refused. If it does not, it is gone and the second window gets the seat.
- Every action carries the seat, the room's `epoch` (it rises when the phase changes) and a `seq` that rises by one. The
  server refuses wrong seats, old epochs, repeats and gaps. The count belongs to the credential, so a replay fails after a
  reconnect too.
- Each outgoing room view is built for one recipient by `Room.view`, and is sent only when it changed for that recipient.
- During a match, a view lists the legal actions of its own seat. A window answers with `play`, the number of the decision
  and one of these actions. An answer to a closed decision is refused, so a late or repeated click changes nothing.
- During a match, a seat without a window can get a new one through a link of the host. Its secret stands behind the `#` of the
  address, works once for ten minutes, and is exchanged for a new credential. Only a window on the host's computer may ask for
  it, and the count `newLinks` in the room view tells everybody.
- With `npm run host`, the server also accepts the host name of the current tunnel, with an https Origin. A request is local only
  if its Host is localhost and it has none of the headers that Cloudflare or Tailscale add. The remote address proves nothing, because the
  tunnel connects from this computer. Visitors have limits on connections and on wrong room ids (`src/server/hub.ts`).
- The server's clock plays for a seat when its time is up, whether or not any window is awake.

An AI seat has no connection and no credential. The server asks a program for it, with the view of its seat, and plays the answer as it plays a
click: [docs/AI_CONNECTOR.md](docs/AI_CONNECTOR.md).

Tests that need a certain deal start the server in their own process and pass it a seed or a wall, and an order of the
seats (`newMatch` and `drawSeats` in `src/server/room.ts`). `npm start` passes nothing, so its deals and its seats are always random.
No message, address or environment variable can change that.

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
