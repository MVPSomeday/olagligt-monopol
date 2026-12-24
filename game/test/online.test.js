'use strict';
// The real server with real sockets: two people and two AIs. Run: node --test game/test/online.test.js
const { test, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { io } = require('socket.io-client');
const Engine = require('../engine');
const AI = require('../ai');
const { unpackView } = require('../view');

const PORT = 3900 + (process.pid % 90);
const SAVE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'olagligt-'));
const root = path.join(__dirname, '..', '..');
let server = null;
const sockets = [];
const until = async (fn, ms = 30000) => { const t = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('waited too long'); await new Promise((r) => setTimeout(r, 10)); } };

async function boot() {
  server = spawn(process.execPath, ['--require', path.join(__dirname, 'fast.js'), 'server.js'], { cwd: root, env: { ...process.env, PORT: String(PORT), SAVE_DIR }, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  server.stdout.on('data', (d) => { out += d; });
  await until(() => out.includes('is running'));
}
const halt = () => new Promise((ok) => { server.once('exit', ok); server.kill('SIGTERM'); });
after(async () => { sockets.forEach((s) => s.disconnect()); await halt(); fs.rmSync(SAVE_DIR, { recursive: true, force: true }); });

function client() {
  const s = io(`http://localhost:${PORT}`, { transports: ['websocket'], reconnection: false });
  sockets.push(s);
  const c = { s, view: null, said: [] };
  c.ask = (type, ...a) => new Promise((ok, no) => s.timeout(8000).emit(type, ...a, (err, r) => (err ? no(err) : r.ok ? ok(r) : no(new Error(r.error)))));
  c.cmd = (type, d = {}) => c.ask('cmd', type, d);
  c.enter = async (type, d) => { const r = await c.ask(type, d); c.view = r.view; c.token = r.token; c.code = r.code; return r; };
  c.pid = () => c.view.members.find((m) => m.id === c.view.you).pid;
  s.on('update', (v) => { c.view = v; });
  s.on('chat', (m) => c.said.push(m));
  return c;
}
// Plays a person's seat over the wire, with nothing but what the server showed them.
function play(c) {
  let seq = 0;
  c.moves = 0;
  c.timer = setInterval(async () => {
    const v = c.view;
    if (v.phase !== 'playing' || v.seq === seq || !v.state) return;
    const s = unpackView(v.state), pid = c.pid();
    if (!Engine.actors(s).includes(pid)) return;
    seq = v.seq;
    const a = AI.decide(s, pid, AI.personaById.banker) || Engine.legalActions(s, pid)[0];
    try { await c.cmd('act', { action: a }); c.moves++; } catch (e) { if (!/not your|auction|illegal/i.test(e.message)) c.bad = e; }
  }, 4);
}

test('two people play a whole game online, through a dropped connection and a server restart', { timeout: 110000 }, async () => {
  await boot();
  const ann = client(); let bob = client();
  await ann.enter('create', { name: 'Ann' });
  await assert.rejects(bob.enter('join', { code: 'ZZZZ' }), /no table/i);
  await bob.enter('join', { code: ann.code.toLowerCase(), name: 'Bob' });
  await assert.rejects(bob.cmd('start'), /host/);
  await ann.cmd('addAI'); await ann.cmd('addAI');
  await ann.cmd('settings', { speed: 'turbo', length: 'evening' });
  await bob.cmd('chat', { text: 'hej!' });
  await until(() => ann.said.some((m) => m.text === 'hej!'));
  await ann.cmd('start');
  await until(() => bob.view.phase === 'playing');
  play(ann); play(bob);
  await until(() => ann.view.state.round >= 6, 45000);
  assert.deepEqual(ann.view.state, bob.view.state);

  const token = bob.token, pid = bob.pid(); // Bob's wifi drops and comes back
  clearInterval(bob.timer); bob.s.disconnect();
  await until(() => ann.view.members.some((m) => m.name === 'Bob' && !m.connected));
  bob = client();
  await bob.enter('join', { code: ann.code, token });
  assert.equal(bob.pid(), pid);
  play(bob);
  await until(() => ann.view.state.round >= 10, 45000);

  clearInterval(ann.timer); clearInterval(bob.timer); // the server goes down and comes up again
  const code = ann.code, tokens = [ann.token, bob.token], round = ann.view.state.round;
  await halt(); await boot();
  const [ann2, bob2] = [client(), client()];
  await ann2.enter('join', { code, token: tokens[0] });
  await bob2.enter('join', { code, token: tokens[1] });
  assert.ok(ann2.view.state.round >= round);
  play(ann2); play(bob2);
  await until(() => ann2.view.phase === 'over' && bob2.view.phase === 'over', 60000);
  assert.ok(ann2.view.state.winner);
  assert.ok(ann2.moves > 20 && bob2.moves > 5, `moves ${ann2.moves} and ${bob2.moves}`);
  assert.equal(ann2.bad || bob2.bad, undefined);
  clearInterval(ann2.timer); clearInterval(bob2.timer);
});
