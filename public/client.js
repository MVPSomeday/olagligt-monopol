// Client skeleton: lobby UI and realtime room state.
const socket = io();

const $ = (id) => document.getElementById(id);
const el = {
  lobby: $('lobby'),
  room: $('room'),
  game: $('game'),
  name: $('name'),
  code: $('code'),
  create: $('create'),
  join: $('join'),
  error: $('error'),
  roomCode: $('roomCode'),
  players: $('players'),
  start: $('start'),
  waiting: $('waiting'),
  messages: $('messages'),
  chatForm: $('chatForm'),
  chatInput: $('chatInput'),
};

let myId = null;

socket.on('connect', () => { myId = socket.id; });

function showError(msg) {
  el.error.textContent = msg || '';
}

function playerName() {
  return el.name.value.trim();
}

function renderRoom(room) {
  el.roomCode.textContent = room.code;
  el.players.innerHTML = '';
  for (const p of room.players) {
    const li = document.createElement('li');
    li.textContent = p.name + (p.id === room.hostId ? ' (värd)' : '') + (p.id === myId ? ' (du)' : '');
    el.players.appendChild(li);
  }
  const isHost = room.hostId === myId;
  el.start.hidden = !isHost;
  el.waiting.hidden = isHost;
}

function enterRoom(room) {
  el.lobby.hidden = true;
  el.room.hidden = false;
  renderRoom(room);
}

el.create.addEventListener('click', () => {
  showError('');
  socket.emit('room:create', { name: playerName() }, (res) => {
    if (res.ok) enterRoom(res.room);
    else showError(res.error);
  });
});

el.join.addEventListener('click', () => {
  showError('');
  socket.emit('room:join', { code: el.code.value, name: playerName() }, (res) => {
    if (res.ok) enterRoom(res.room);
    else showError(res.error);
  });
});

el.start.addEventListener('click', () => {
  socket.emit('room:start', {}, (res) => {
    if (!res.ok) showError(res.error);
  });
});

el.chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = el.chatInput.value.trim();
  if (!text) return;
  socket.emit('chat:send', { text });
  el.chatInput.value = '';
});

socket.on('room:update', renderRoom);

socket.on('chat:message', ({ name, text }) => {
  const line = document.createElement('div');
  const who = document.createElement('strong');
  who.textContent = name + ': ';
  line.appendChild(who);
  line.appendChild(document.createTextNode(text));
  el.messages.appendChild(line);
  el.messages.scrollTop = el.messages.scrollHeight;
});

socket.on('game:started', () => {
  el.room.hidden = true;
  el.game.hidden = false;
});
