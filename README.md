# Olagligt Monopol, Mega Edition

Three spiral boards, a round Resort board, a Jail loop and a casino, on one long table in a penthouse at night. 2 to 10 players: play alone against AI players, or online with friends and fill the empty seats with AI.

## Play

You need [Node.js](https://nodejs.org) 18 or newer.

- **Windows:** double-click `start.bat`. The first start installs what the game needs, then your browser opens.
- **Anywhere:** `npm install`, then `npm start`, then open http://localhost:3000.

**Alone:** press *Play against AI*, pick your opponents and start. The game is saved in your browser, so you can close the tab and continue later.

**With friends on the same network:** press *Host an online table* and send them the link shown in the lobby. If they cannot reach it, allow Node.js through the Windows firewall for private networks.

**With friends over the internet**, pick one:

- *From your own computer:* install [cloudflared](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/), start the game, then run `cloudflared tunnel --url http://localhost:3000`. It prints a `trycloudflare.com` address. Open that address yourself too, host the table there and use *Copy link*. Anyone with the address can open the game while the tunnel runs, and the address changes every time.
- *On a host:* any service that runs Node works (`npm install`, `npm start`, it reads `PORT`). Free plans often sleep and lose their files, and saved games with them: on [Render's free plan](https://render.com/docs/free) that happens after 15 quiet minutes.

If someone loses the connection their seat is kept. After 25 seconds an AI plays it until they are back. The server saves running games to `saves/` and picks them up after a restart.

## What is in the game

- 481 squares and 311 properties: streets, railroads, transit stations with train rides, utilities, cab companies, luxury services and resorts.
- Two dice and the Speed Die, bus tickets, the Subway, airports that fly you between boards, reverse direction, Pay Day, a GO payout that grows with what you own, and a Free Parking pot that taxes and casino losses feed.
- Houses, hotels, skyscrapers and depots. Mortgages. Open auctions where everybody bids at once.
- Trades with money, property, bus tickets and kept cards. The AI players make offers, accept, refuse and come back with a counter-offer.
- Chance, Community Chest, Special and Prison Chance decks.
- A casino with roulette (3 spins) and blackjack (4 hands), where up to two others can ask to join.
- Nine AI players, each with their own way of playing.
- Roles: player, Banker (runs auctions with the hammer) and spectator. A spectator can take over an AI's seat.

The full rules are in [game/RULES.md](game/RULES.md) and in the game under the book icon.

### How a game ends

By your own win conditions: 75% of the properties on boards 1 to 3, every street on a whole board, or last one standing. Simulated games with only those rules almost never finished, so the host picks a length:

| Length | What it does |
| --- | --- |
| Quick, Evening | 20 or 40 rounds, then the richest player wins |
| Full (default) | Every rent rises 10% per round from round 15, so somebody always gets there |
| No backstop | The rules exactly as written |

## Controls

`Space` roll or end turn · `F` follow · `V` your seat · `T` top · `G` free camera · `1` to `5` boards · `P` properties · `X` trade · `Enter` chat · `Esc` close. Click any square to read its deed. If the game runs slowly, set Graphics to Low in the settings.

## For developers

```
game/       the rules: engine, cards, casino, trades, AI players, and room.js (one table: lobby, timers, chat)
            plain JavaScript with no dependencies, the same code on the server and in the browser
public/     the client: three.js scene, animation director, interface
server.js   Express and Socket.IO around the rooms
sim/        node sim/run.js 20   plays AI games at full speed and prints win rates and lengths
tools/      bundle-game.js serves game/ as one ES module, build-solo.js packs the solo game into one HTML file
```

- `npm test` runs the rules, room and online tests. The online test plays a whole game over real sockets, with a dropped connection and a server restart.
- `npm run build:solo` writes `dist/olagligt-monopol-solo.html`, the solo game in a single file that needs no server.
- Settings by environment: `PORT` (3000), `SAVE_DIR` (`saves/`), `PUBLIC_URL` (address used in invite links).

All moves are checked on the server. Clients never receive the dice seed, the order of the cards or the dealer's hidden card.
