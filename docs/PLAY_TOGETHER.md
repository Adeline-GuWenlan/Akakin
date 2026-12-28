# Play from four computers

> **The easy way is one link:** `npm run host`, as in the [README](../README.md#play-with-friends-on-the-internet). It needs no keys
> and no SSH. The rest of this page is the other way, for when that does not work.

One player is the **host** and runs the server. The three others reach it through SSH, each with their own key, and play in
their browser. They do not install the game.

The host needs macOS or Linux. Friends can use macOS, Linux or Windows.

> **Use your own computer.** Do not do this on a university, work or cluster account: every key you add there gives somebody
> else a way into that account. Friends could usually not reach such a machine anyway.

## 1. Host: prepare once

Install the game as in the [README](../README.md), then switch on SSH:

- **macOS:** System Settings → General → Sharing → switch on **Remote Login**. Under its ⓘ, allow only your own user.
- **Ubuntu, Debian:** `sudo apt install openssh-server`
- **Fedora:** `sudo dnf install openssh-server && sudo systemctl enable --now sshd`

This also lets anybody on your network try your password, so have a good one, and switch SSH off again afterwards (step 5).

**Can your friends reach you?**

- **Same Wi-Fi at home:** yes. Many campus, hotel and guest networks keep devices apart. Then do it as below.
- **Different places:** install [Tailscale](https://tailscale.com/download) on all four computers, each with an own account. In
  its [admin console](https://login.tailscale.com/admin/machines), open the **…** menu of your computer, choose **Share**, and
  send your friends the link. They reach only this one computer.
- Do not open a port in your router. That would show your SSH to the whole internet.

## 2. Send this to your friends

```text
Open a terminal (Windows: PowerShell) and paste this line. Press Enter at every question.
If it says that akakin already exists, answer n.
打开终端（Windows 用 PowerShell），粘贴下面这一行。每次提问都直接按回车。
如果提示 akakin 已经存在，回答 n。

cd ~; ssh-keygen -t ed25519 -f akakin; cat akakin.pub

Send me the last line, the one that starts with "ssh-ed25519". Never send the file "akakin" without .pub to anybody.
把最后一行（开头是 ssh-ed25519）发给我。没有 .pub 的那个 akakin 文件不要发给任何人。
```

## 3. Host: add their keys

```sh
npm run invite
```

Paste each line that you got and press Enter. An empty line ends the list. The command then prints a message with your user
name and address, ready to send:

```text
cd ~; ssh -N -i akakin -o IdentitiesOnly=yes -L 5170:127.0.0.1:5170 anna@192.168.1.23
```

This has to be done once for each friend. The next time they only need the message, and a new one if your address has changed.

## 4. Play

1. Host: run `npm start`, open <http://localhost:5170>, create a room and send everybody the **join link**.
2. Friends: run the line from step 3, leave that window open, and open the join link.

The link says `localhost` for everybody. That is right: on a friend's computer it leads through SSH to yours.

## 5. Afterwards

```sh
npm run invite -- --remove
```

removes all keys that `npm run invite` added, and no others. To switch SSH off: on macOS, switch off **Remote Login**. On
Ubuntu and Debian, run `sudo systemctl disable --now ssh.socket ssh`, on Fedora `sudo systemctl disable --now sshd`.

## If it does not work

| What you see | What to do |
| --- | --- |
| `Connection timed out`, `No route to host` | The friend cannot reach the host. Is the host awake, on the same Wi-Fi, and is the address still right? Otherwise use Tailscale. |
| `Connection refused` right after the friend runs the line | SSH is off on the host's computer (step 1). |
| `Permission denied`, or it asks for a password | The key is not there. Send the `ssh-ed25519` line again, and add it with `npm run invite`. |
| `Address already in use` | Something on the friend's computer uses port 5170, perhaps an older tunnel. Close it. Or write `-L 5171:127.0.0.1:5170`, and change 5170 to 5171 in the join link. |
| The line works, but the page does not open | The host has not run `npm start`, or the friend has closed the terminal. |
| "Reconnecting…" during a game | The terminal was closed or a computer went to sleep. Run the line again. The page returns to its seat by itself, but the clock goes on. |

For another port, use the same one twice: `PORT=8080 npm run invite` and `PORT=8080 npm start`.

## What a friend's key can do

It opens the game's port on your computer. It gives no shell, runs no command, copies no files, and reaches no other port.
OpenSSH has one gap that a key's options cannot close: its owner could make new, empty socket files in your folders. So invite
people you trust, and remove the keys when you are done.
