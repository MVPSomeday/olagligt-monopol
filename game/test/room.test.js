'use strict';
// A table without a server: lobby, AI players, trades, autopilot, saving. Run: node --test game/test/room.test.js
require('./fast');
const { test } = require('node:test');
const assert = require('node:assert');
const { Room } = require('../room');
const Engine = require('../engine');
const M = require('../model');

const until = async (fn, ms = 30000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('waited too long'); await new Promise((r) => setTimeout(r, 5)); } };
function table(ais = 3, length = 'quick') {
  const sent = [];
  const room = new Room({ send: (id, type, data) => sent.push({ id, type, data }) });
  const me = room.join({ name: 'Ann' });
  for (let i = 0; i < ais; i++) room.command(me.id, 'addAI');
  room.command(me.id, 'settings', { speed: 'turbo', length });
  return { room, me, sent };
}
const streets = (n) => M.data.squares.filter((s) => s.kind === 'street').slice(0, n).map((s) => s.id);

test('ten players fit, an eleventh watches, and only the host changes the table', () => {
  const { room, me } = table(8);
  const bob = room.join({ name: 'Ann' });
  assert.equal(bob.name, 'Ann 2');
  assert.equal(room.seated().length, 10);
  assert.throws(() => room.command(me.id, 'addAI'), /full/);
  assert.equal(room.join({ name: 'Cleo' }).role, 'watcher');
  assert.throws(() => room.command(bob.id, 'start'), /host/);
  assert.equal(new Set(room.members.filter((m) => m.role === 'player').map((m) => m.piece)).size, 10);
});

for (const length of ['quick', 'full']) {
  test(`a ${length} game with an autopiloted human reaches a winner`, async () => {
    const { room, me, sent } = table(4, length);
    room.command(me.id, 'start');
    room.busyUntil = 0;
    room.command(me.id, 'auto', { on: true });
    await until(() => room.phase === 'over', 100000);
    assert.ok(room.state.winner);
    assert.ok(room.worth.length > 5);
    const last = sent.filter((x) => x.type === 'update').pop().data;
    assert.equal(last.phase, 'over');
    room.command(me.id, 'again');
    assert.equal(room.phase, 'lobby');
    room.close();
  });
}

test('views never show the seed, the decks or a hidden card', () => {
  const { room, me } = table();
  room.command(me.id, 'start');
  const text = JSON.stringify(room.snapshot(me.id));
  for (const word of ['"seed"', '"rng"', '"shoe"', '"token"']) assert.ok(!text.includes(word), word);
  assert.ok(Object.values(room.snapshot(me.id).state.decks).every(Number.isInteger)); // only how many cards are left
  room.close();
});

test('two humans trade, and an AI answers an offer', async () => {
  const { room, me } = table(1);
  const bob = room.join({ name: 'Bob' });
  room.command(me.id, 'start');
  const s = room.state;
  clearTimeout(room.timers.ai);
  s.pending = { kind: 'turn', phase: 'pre', p: me.pid, manage: true };
  const [a, b] = streets(2);
  Engine.E.setOwner(s, a, me.pid); Engine.E.setOwner(s, b, bob.pid);
  const cash = s.players[me.pid].cash;
  room.command(me.id, 'offer', { to: bob.pid, give: { cash: 100, sqs: [a] }, get: { sqs: [b] } });
  assert.throws(() => room.command(me.id, 'answer', { id: room.offers[0].id, accept: true }), /gone/);
  room.command(bob.id, 'answer', { id: room.offers[0].id, accept: true });
  assert.equal(s.props[a].owner, bob.pid);
  assert.equal(s.props[b].owner, me.pid);
  assert.equal(s.players[me.pid].cash, cash - 100);
  const ai = room.members.find((m) => m.ai).pid;
  room.command(me.id, 'offer', { to: ai, give: { cash: 900, sqs: [] }, get: { cash: 1, sqs: [] } });
  await until(() => !room.offers.length);
  assert.equal(s.players[me.pid].cash, cash - 100 - 899);
  room.close();
});

test('someone who leaves is replaced by an AI and gets the seat back', async () => {
  const { room, me } = table(1);
  const bob = room.join({ name: 'Bob' });
  room.command(me.id, 'start');
  room.leave(me.id);
  assert.equal(room.host, bob.id);
  assert.ok(room.persona(me.pid));
  const back = room.join({ token: me.token });
  assert.equal(back.id, me.id);
  assert.equal(room.persona(me.pid), null);
  room.close();
});

test('a saved game carries on where it stopped', () => {
  const { room, me } = table();
  room.command(me.id, 'start');
  const copy = Room.fromJSON(JSON.parse(JSON.stringify(room)));
  room.close();
  assert.deepEqual(copy.state, JSON.parse(JSON.stringify(room.state)));
  assert.equal(copy.join({ token: me.token }).pid, me.pid);
  copy.close();
});
