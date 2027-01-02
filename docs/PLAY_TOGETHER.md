# Playing together from several computers

The steps for a game are in the [README](../README.md#2-several-computers-anywhere). In short: the **Host** runs
`npm run host` and sends the link of the room, and each **Friend** opens it in a browser. This page answers questions about
that, and shows two private ways for when you do not want to use the link or it does not work.

> **Host the game on your own computer**, not on a university, work or cluster machine.

## Questions

**Do friends need a public key?** No, not with the link. Nobody generates or sends anything. Friends open the link, and that is
all. Keys belong only to [SSH with keys](#ssh-with-keys) below.

**What ends when the Host stops the server?** Everything: the link, the room and a match that is being played. The next
`npm run host` starts with no rooms.

**What survives a lost connection?** The match. The server holds the hands, points and clocks, so when a Friend's Wi-Fi drops, the
page returns to its seat by itself. The clock goes on meanwhile, and plays for that seat when the time is up.

**Why is the link different each time?** `npm run host` opens a Cloudflare Quick Tunnel. It has no account, so Cloudflare gives it a
new random address at every start. The link also names the room, and each room is new.

**What if the link changes during a match?** If the connection to Cloudflare breaks, a new one is opened and the match goes on, but
under a new address. The browser of a Friend keeps the seat under the old one. So the Host makes a new link for each Friend:

1. **Host, on the Host's computer:** wait until the game says that the public address has changed.
2. **Host:** at each seat that says "Offline", press **New link for this seat**, and send the link to that player only.
3. **Friend:** open it. The same hand is there. The old page can be closed.

Before the match has started, press **Free this seat** at the offline seats, and send the new **Join link** to everybody.

**Who can see what?**

- Whoever has the link of the room can join while a place is free. Send it only to people you want at the table.
- Whoever opens the link of a seat gets that hand. It works once and for 10 minutes, and everybody sees that the Host made it.
- The traffic passes through Cloudflare, which decrypts it and encrypts it again on the way.
- A Quick Tunnel has **no uptime guarantee**. Cloudflare offers it for testing and development.

## Tailscale Funnel

This has the same address every time. Only the Host has an account, with [Tailscale](https://tailscale.com/pricing). Friends
open a link, as before. Funnel is still in beta. The commands are from
[Tailscale's documentation](https://tailscale.com/kb/1223/funnel).

**Once, on the Host's computer:** [install Tailscale](https://tailscale.com/download) and sign in. The command `tailscale` has to
work in your terminal.

**Every game:**

1. **Host:** run this in a first terminal, and leave it open. The first time, a web page asks you to allow Funnel.

   ```sh
   tailscale funnel 5170
   ```

   You should see `Available on the internet:` and an address like `https://my-computer.tail1234.ts.net`.
2. **Host:** run this in a second terminal, in the folder of the game, with **your** address:

   ```sh
   npm run host -- https://my-computer.tail1234.ts.net
   ```

   You should see `Public link:` with that address.
3. **Host and Friends:** go on with step 2 of the [README](../README.md#2-several-computers-anywhere).
4. **Host, after the game:** press Ctrl+C in both terminals.

The first time, it can take up to 10 minutes until friends can open the address. Tailscale only passes the encrypted traffic
on and cannot read it. The room, and so the end of the link, is still new for each game.

## SSH with keys

Nothing public is opened, and no other company is needed on the same Wi-Fi. But each Friend needs a key, and the Host needs macOS or
Linux. Friends can use macOS, Linux or Windows.

### Once

1. **Host, on the Host's computer:** switch on SSH.
   - **macOS:** System Settings → General → Sharing → switch on **Remote Login**. Under its ⓘ, allow only your own user.
   - **Ubuntu, Debian:** `sudo apt install openssh-server`
   - **Fedora:** `sudo dnf install openssh-server && sudo systemctl enable --now sshd`

   Anybody on your network can now try your password, so have a good one.
2. **Host:** make sure that friends can reach your computer.
   - On the same Wi-Fi at home they can. Many campus, hotel and guest networks keep devices apart.
   - From other places, everybody installs [Tailscale](https://tailscale.com/download), each with their own account. Then share
     your computer from the **…** menu of the [admin console](https://login.tailscale.com/admin/machines).
   - Do not open a port in your router. That would show your SSH to the whole internet.
3. **Friend, on the Friend's computer:** make a key. Open a terminal (Windows: PowerShell), paste this line, and press Enter at
   every question. If it says that `akakin` already exists, answer `n`.

   ```sh
   cd ~; ssh-keygen -t ed25519 -f akakin; cat akakin.pub
   ```

   You should see a last line that starts with `ssh-ed25519`.
4. **Friend:** send that line to the Host. Never send the file `akakin` without `.pub` to anybody.
5. **Host:** in the folder of the game, run this, paste the line of each Friend, and press Enter on an empty line at the end.

   ```sh
   npm run invite
   ```

   You should see `Added.` for each key, and then a message to send to your friends. It has their `ssh` line in it.

### Every game

1. **Host:** run `npm start`, open <http://localhost:5170> and create a room.
2. **Friend:** open a terminal, run the `ssh` line from the Host's message, and leave the terminal open. It looks like this:

   ```sh
   cd ~; ssh -N -i akakin -o IdentitiesOnly=yes -L 5170:127.0.0.1:5170 anna@192.168.1.23
   ```

   The first time, and after a change of the address, answer `yes`. After that it prints nothing, and that means it works.
3. **Host:** press **Copy link** in the room and send the link. It starts with `http://localhost:5170` for everybody. That is right:
   on a Friend's computer it leads through SSH to yours.
4. **Friend:** open the link, and go on with step 4 of the [README](../README.md#2-several-computers-anywhere).

### What has to be repeated

| | |
| --- | --- |
| **The Friend makes a key** | Once. Again only if it is lost, or on another computer. |
| **The Host adds a key** | Once for each key. Again only after `npm run invite -- --remove`, for a new key, or for another port. |
| **The Friend runs the `ssh` line** | Every game, always the same line. |
| **The Host's address has changed** | The Host runs `npm run invite` and presses Enter on the empty line. It prints the message with the new address. No key is needed. |

### Afterwards

**Host:** to take back all keys that `npm run invite` added, and no others, run:

```sh
npm run invite -- --remove
```

To switch SSH off: on macOS, switch off **Remote Login**. On Ubuntu and Debian, run
`sudo systemctl disable --now ssh.socket ssh`, on Fedora `sudo systemctl disable --now sshd`.

### What a friend's key can do

It opens the game's port on your computer. It gives no shell, runs no command, copies no files, and reaches no other port.
OpenSSH has one gap that a key's options cannot close: its owner could make new, empty socket files in your folders. So invite
people you trust, and remove the keys when you are done.

## If it does not work

With the link:

| What you see | What to do |
| --- | --- |
| `npm run host` says that `cloudflared` is missing | Run the command that it prints. Then open a new terminal and try again. |
| It names a configuration file of `cloudflared` | You have another tunnel. Give the file another name while you play, as it says. |
| No link appears, or it says that port 7844 may be blocked | The network of the Host blocks the tunnel. Try another network, such as a phone's hotspot, or use SSH. |
| A Friend's browser cannot find the page | Wait a minute after the start: a new address needs a moment. Is it the newest link, and does the Host's terminal still run? |
| "Please ask the host for the link of the room" | The end of the link is missing. Use **Copy link** in the room, not the address from the terminal. |
| "This room does not exist" | The Host has started the server again. Create a new room and send its link. |
| "The match is in progress" | That window has no seat. If one is yours, the Host presses **New link for this seat**. |
| "This link for a seat does not work any more" | It was used, is older than 10 minutes, or its player came back. The Host makes a new one. |
| "Reconnecting…" for more than a minute | The address may have changed. Ask the Host for a new link. |

With SSH:

| What you see | What to do |
| --- | --- |
| `Connection timed out`, `No route to host` | The Friend cannot reach the Host. Is the Host's computer awake, on the same Wi-Fi, and is the address still right? Otherwise use Tailscale. |
| `Connection refused` right after the Friend runs the line | SSH is off on the Host's computer. |
| `Permission denied`, or it asks for a password | The key is not there. Send the `ssh-ed25519` line again, and add it with `npm run invite`. |
| `Address already in use` | Something on the Friend's computer uses port 5170, perhaps an older `ssh` line. Close it. Or write `-L 5171:127.0.0.1:5170`, and change 5170 to 5171 in the link of the room. |
| The line works, but the page does not open | The Host has not run `npm start`, or the Friend has closed the terminal. |
| "Reconnecting…" during a game | The terminal was closed or a computer went to sleep. Run the line again. The page returns to its seat by itself. |

For another port with SSH, use the same one twice: `PORT=8080 npm run invite` and `PORT=8080 npm start`. Paste the keys again.
