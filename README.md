# Olagligt Monopol

Multiplayer friendslop insane monopoly.

Status: **skeleton only.** Lobbies and realtime room sync work. The game rules are not written yet.

## Stack

- **Server:** Node.js + [Express](https://expressjs.com/) (serves the client) + [Socket.IO](https://socket.io/) (realtime). Entry point: `server.js`.
- **Client:** plain HTML, CSS and JavaScript in `public/`. No build step and no bundler. The Socket.IO client is served by the server itself at `/socket.io/socket.io.js`, so no CDN is needed.
- **Why:** it runs locally with one command, each player just opens a browser tab, and Socket.IO handles rooms and reconnects. The stack can be changed later if the game needs it.

## Requirements

- Node.js 18 or newer (developed on Node 24). Check with `node -v`.

## Run it locally

From the project folder:

```powershell
npm install
npm start
```

Then open http://localhost:3000 in your browser. To test multiplayer, open a second tab or window (or a private window) and join with the room code.

Use another port with `$env:PORT=4000; npm start` in PowerShell.

For development with auto-restart on server file changes, use `npm run dev` (Node's built-in `--watch`). Client changes only need a browser refresh.

## How it works right now

1. A player enters a name and clicks **Skapa rum** (create room). They get a 4-character room code.
2. Other players enter the code and click **Gå med** (join). The room list updates for everyone.
3. The host (the first player) clicks **Starta spelet** (start game) when there are at least 2 players. Everyone then sees a placeholder "game started" screen.
4. There is a simple chat in the room while waiting.

Rooms are held in server memory. They are lost on restart and are not persisted.

## Project layout

```
server.js           Express + Socket.IO server, room logic (rooms, join, start, chat)
public/index.html   Lobby, room and game screens
public/client.js    Client-side socket events and DOM updates
public/style.css    Styles with light and dark theme variables
package.json        npm scripts: start, dev
```

## Socket events (current)

| Event | Direction | Purpose |
| --- | --- | --- |
| `room:create` `{ name }` | client → server (ack) | Create a room, the caller becomes host |
| `room:join` `{ code, name }` | client → server (ack) | Join an existing room |
| `room:start` | client → server (ack) | Host starts the game (2–6 players) |
| `room:update` | server → room | Current room state (players, host, started) |
| `game:started` | server → room | Game has started |
| `chat:send` `{ text }` / `chat:message` | both ways | Lobby chat |

## Next steps

- Decide the board and rules (properties, money, "illegal" moves, turn order).
- Add game state on the server and send each player only what they should see.
- Add reconnect handling so a player who refreshes keeps their seat.

## 3D demo (local hotseat)

Open http://localhost:3000/play.html (also linked from the lobby). 2–6 players share one computer: a 3D room with a round table, a 40-tile placeholder board, 3D dice, hopping tokens, buy/rent/events and bankruptcy. Cameras: `1` seated (follows the current player), `2` top-down, `3` free orbit. `Space` rolls / ends turn, `B` buys.

- three.js is installed from npm and served locally at `/vendor/three` (no CDN).
- **Swap the board** by editing `public/board.js` (array of tiles in play order). The 3D layout of tiles is `layoutTile()` in `public/play.js`.
- Not yet connected to the multiplayer lobby: game state is local only.
