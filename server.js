// Olagligt Monopol - server skeleton.
// Express serves the static client from ./public, Socket.IO handles realtime rooms.
// Game rules are intentionally not implemented yet; this only covers lobbies and state sync.

const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 6;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));
// three.js is served locally (no CDN) so the 3D client works offline.
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules', 'three')));

// rooms: code -> { code, hostId, players: [{ id, name }], started }
const rooms = new Map();

function makeCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function publicRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    started: room.started,
    players: room.players,
  };
}

function leaveCurrentRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  socket.leave(code);
  socket.data.roomCode = null;
  if (!room) return;

  room.players = room.players.filter((p) => p.id !== socket.id);
  if (room.players.length === 0) {
    rooms.delete(code);
    return;
  }
  if (room.hostId === socket.id) room.hostId = room.players[0].id;
  io.to(code).emit('room:update', publicRoom(room));
}

io.on('connection', (socket) => {
  socket.data.roomCode = null;

  socket.on('room:create', ({ name } = {}, ack) => {
    leaveCurrentRoom(socket);
    const code = makeCode();
    const room = {
      code,
      hostId: socket.id,
      started: false,
      players: [{ id: socket.id, name: sanitizeName(name) }],
    };
    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;
    ack?.({ ok: true, room: publicRoom(room) });
  });

  socket.on('room:join', ({ code, name } = {}, ack) => {
    const key = String(code || '').toUpperCase().trim();
    const room = rooms.get(key);
    if (!room) return ack?.({ ok: false, error: 'Rummet finns inte.' });
    if (room.started) return ack?.({ ok: false, error: 'Spelet har redan startat.' });
    if (room.players.length >= MAX_PLAYERS) return ack?.({ ok: false, error: 'Rummet är fullt.' });

    leaveCurrentRoom(socket);
    room.players.push({ id: socket.id, name: sanitizeName(name) });
    socket.join(key);
    socket.data.roomCode = key;
    ack?.({ ok: true, room: publicRoom(room) });
    io.to(key).emit('room:update', publicRoom(room));
  });

  socket.on('room:start', (_payload, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room) return ack?.({ ok: false, error: 'Du är inte i ett rum.' });
    if (room.hostId !== socket.id) return ack?.({ ok: false, error: 'Bara värden kan starta spelet.' });
    if (room.players.length < 2) return ack?.({ ok: false, error: 'Minst två spelare krävs.' });

    room.started = true;
    ack?.({ ok: true });
    io.to(room.code).emit('room:update', publicRoom(room));
    io.to(room.code).emit('game:started', publicRoom(room));
  });

  socket.on('chat:send', ({ text } = {}) => {
    const code = socket.data.roomCode;
    if (!code) return;
    const room = rooms.get(code);
    const player = room?.players.find((p) => p.id === socket.id);
    const message = String(text || '').slice(0, 200).trim();
    if (!player || !message) return;
    io.to(code).emit('chat:message', { name: player.name, text: message });
  });

  socket.on('disconnect', () => leaveCurrentRoom(socket));
});

function sanitizeName(name) {
  const cleaned = String(name || '').replace(/[<>]/g, '').trim().slice(0, 20);
  return cleaned || 'Anonym';
}

server.listen(PORT, () => {
  console.log(`Olagligt Monopol kör på http://localhost:${PORT}`);
});
