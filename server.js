// Olagligt Monopol server. Express serves the game client, Socket.IO connects players to their tables.
// All rules run here (game/room.js and game/engine.js); clients only send what they want to do.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { Room } = require('./game/room');
const { bundleGame } = require('./tools/bundle-game');

const PORT = Number(process.env.PORT) || 3000;
const SAVE_DIR = process.env.SAVE_DIR || path.join(__dirname, 'saves');
const KEEP_MS = 7 * 24 * 3600 * 1000; // unfinished games are kept for a week
const MAX_ROOMS = 200;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alikes

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e5, perMessageDeflate: { threshold: 1024 } });

// ---------- static files ----------
const gameModule = bundleGame();
app.disable('x-powered-by');
app.get('/game.js', (_req, res) => res.type('text/javascript').send(gameModule));
app.get('/rules.md', (_req, res) => res.sendFile(path.join(__dirname, 'game', 'RULES.md')));
// Where friends can reach this table: a host who plays on localhost needs the network address for the invite link.
app.get('/where', (_req, res) => res.json({ urls: process.env.PUBLIC_URL ? [process.env.PUBLIC_URL.replace(/\/$/, '')] : lanAddresses().map((ip) => `http://${ip}:${PORT}`) }));
app.get('/health', (_req, res) => res.json({ ok: true, rooms: rooms.size }));
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules', 'three'), { maxAge: '7d' }));
app.use('/vendor/fonts', express.static(path.join(__dirname, 'node_modules', '@fontsource'), { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- rooms ----------
/** @type {Map<string, Room>} */
const rooms = new Map();
const saveTimers = new Map();
const saveFile = (code) => path.join(SAVE_DIR, `${code}.json`);

function newCode() {
  for (;;) {
    const code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    if (!rooms.has(code)) return code;
  }
}

function hooks(code) {
  return {
    code,
    send: (memberId, type, data) => io.to(`${code}:${memberId}`).emit(type, data),
    onChange: (room) => {
      if (room.phase === 'lobby' || saveTimers.has(code)) return;
      saveTimers.set(code, setTimeout(() => { saveTimers.delete(code); save(room); }, 2500));
    },
  };
}

function save(room) {
  if (!rooms.has(room.code)) return;
  try {
    fs.mkdirSync(SAVE_DIR, { recursive: true });
    const tmp = saveFile(room.code) + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(room));
    fs.renameSync(tmp, saveFile(room.code));
  } catch (err) { console.error('Could not save the game:', err.message); }
}

function closeRoom(code) {
  const room = rooms.get(code);
  if (room) room.close();
  rooms.delete(code);
  clearTimeout(saveTimers.get(code));
  saveTimers.delete(code);
  fs.rm(saveFile(code), { force: true }, () => {});
}

function loadSaves() {
  if (!fs.existsSync(SAVE_DIR)) return;
  for (const file of fs.readdirSync(SAVE_DIR).filter((f) => /^[A-Z0-9]{4}\.json$/.test(f))) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(SAVE_DIR, file), 'utf8'));
      if (Date.now() - data.touched > KEEP_MS) { fs.rmSync(path.join(SAVE_DIR, file)); continue; }
      const code = file.slice(0, 4);
      rooms.set(code, Room.fromJSON(data, hooks(code)));
    } catch (err) { console.error(`Skipping save ${file}:`, err.message); }
  }
  if (rooms.size) console.log(`Restored ${rooms.size} saved game(s).`);
}

setInterval(() => {
  for (const [code, room] of rooms) {
    const idle = Date.now() - room.touched;
    const empty = !room.members.some((m) => !m.ai && m.connected);
    if (empty && (idle > KEEP_MS || (room.phase !== 'playing' && idle > 15 * 60 * 1000))) closeRoom(code);
  }
}, 60 * 1000).unref();

// ---------- sockets ----------
io.on('connection', (socket) => {
  let room = null;
  let me = null;

  const reply = (cb, fn) => {
    const done = typeof cb === 'function' ? cb : () => {};
    try { done({ ok: true, ...fn() }); } catch (err) { done({ ok: false, error: err.message }); }
  };
  const leave = (how) => {
    if (!room || !me) return;
    const [r, m] = [room, me];
    socket.leave(`${r.code}:${m.id}`);
    room = me = null;
    // Another tab may still hold this seat.
    if (how === 'disconnect' && io.sockets.adapter.rooms.get(`${r.code}:${m.id}`)?.size) return;
    r[how](m.id);
  };
  const enter = (r, d) => {
    leave('leave');
    me = r.join({ name: d.name, token: d.token, color: d.color, piece: d.piece });
    room = r;
    socket.join(`${r.code}:${me.id}`);
    return { code: r.code, token: me.token, view: r.snapshot(me.id) };
  };

  socket.on('create', (d, cb) => reply(cb, () => {
    if (rooms.size >= MAX_ROOMS) throw new Error('The server is full. Try again later.');
    const code = newCode();
    const r = new Room(hooks(code));
    rooms.set(code, r);
    return enter(r, d || {});
  }));

  socket.on('join', (d, cb) => reply(cb, () => {
    const code = String((d && d.code) || '').trim().toUpperCase();
    const r = rooms.get(code);
    if (!r) throw new Error(`There is no table with the code ${code || '(empty)'}.`);
    return enter(r, d);
  }));

  socket.on('cmd', (type, d, cb) => reply(cb, () => {
    if (!room || !me || !room.member(me.id)) throw new Error('You are not at a table.');
    room.command(me.id, String(type), d);
    return {};
  }));

  socket.on('sync', (cb) => reply(cb, () => {
    if (!room || !me) throw new Error('You are not at a table.');
    return { view: room.snapshot(me.id) };
  }));

  socket.on('leave', (cb) => reply(cb, () => { leave('leave'); return {}; }));
  socket.on('disconnect', () => leave('disconnect'));
});

// ---------- start ----------
function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n.address);
}

loadSaves();
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') console.error(`Port ${PORT} is already in use. Is the game already running? You can pick another one with PORT=3001.`);
  else console.error(err);
  process.exit(1);
});
server.listen(PORT, () => {
  console.log('\n  OLAGLIGT MONOPOL is running\n');
  console.log(`  On this computer:  http://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`  On your network:   http://${ip}:${PORT}`);
  console.log('\n  Leave this window open while you play. Press Ctrl+C to stop.\n');
});

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => {
  for (const r of rooms.values()) if (r.phase === 'playing') save(r);
  process.exit(0);
});
