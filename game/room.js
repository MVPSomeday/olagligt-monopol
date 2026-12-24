'use strict';
// One table: who is sitting at it, the lobby, the running game, AI players, trades, chat and timers.
// It knows nothing about sockets. The server hosts many rooms; the browser hosts one for solo play.
//
//   const room = new Room({ code, send: (memberId, type, data) => {} });
//   const me = room.join({ name: 'Ben', token });
//   room.command(me.id, 'addAI', { persona: 'shark' });
//   room.command(me.id, 'start');
const Engine = require('./engine');
const AI = require('./ai');
const C = require('./calc');
const M = require('./model');
const { packView } = require('./view');
const { SPEEDS, totalMs } = require('./pace');

const { sq, RULES } = M;
const COLORS = ['#e5484d', '#3e8fff', '#f5b82e', '#2fbf71', '#b26bff', '#ff7ac0', '#ff8a3d', '#2ec9d6', '#e9e4d8', '#9fce3f'];
const TOKENS = ['car', 'hat', 'dog', 'ship', 'boot', 'thimble', 'plane', 'cat', 'crown', 'duck'];
// How a game ends. "Rising rents" and round limits are the backstop the rules left open.
const LENGTHS = {
  quick: { name: 'Quick game', about: '20 rounds, then the richest player wins.', roundLimit: 20 },
  evening: { name: 'Evening game', about: '40 rounds, then the richest player wins.', roundLimit: 40 },
  full: { name: 'Full game', about: 'Play to a real win. Every rent rises 10% a round from round 15 so somebody always gets there.', risingRents: 15 },
  classic: { name: 'No backstop', about: 'Your rules exactly as written. Can go on for a very long time.' },
};
const DEFAULTS = { length: 'full', speed: 'normal', turnTimer: 0, aiTrades: true };
const MAX = RULES.players.max;
const AWAY_MS = 25000;
const AUCTION_MS = 20000;

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const uid = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
const fail = (msg) => { throw new Error(msg); };

class Room {
  constructor(opts = {}) {
    this.code = opts.code || 'SOLO';
    this.send = opts.send || (() => {});
    this.onChange = opts.onChange || (() => {});
    this.rnd = opts.random || Math.random;
    this.solo = !!opts.solo;
    this.members = [];
    this.host = null;
    this.phase = 'lobby';
    this.settings = { ...DEFAULTS };
    this.state = null;
    this.offers = [];
    this.chat = [];
    this.history = []; // recent events, for the ledger of someone who joins or reconnects
    this.worth = [];   // net worth per round, for the end screen
    this.seq = 0;
    this.busyUntil = 0;
    this.deadline = 0;
    this.nextId = 1;
    this.timers = {};
    this.refused = {};
    this.touched = Date.now();
    this.dead = false;
  }

  // ------------------------------------------------------------ people

  member(id) { return this.members.find((m) => m.id === id); }
  bySeat(pid) { return this.members.find((m) => m.pid === pid); }
  seated() { return this.members.filter((m) => m.role === 'player'); }
  humans() { return this.members.filter((m) => !m.ai && m.connected); }

  freeOf(key, list) { const used = new Set(this.members.map((m) => m[key])); return list.find((x) => !used.has(x)) || list[0]; }

  join({ name, token, color, piece } = {}) {
    let m = token && this.members.find((x) => x.token === token);
    if (m) {
      m.connected = true;
      m.auto = false;
      clearTimeout(this.timers['away' + m.id]);
      if (!this.host) this.host = m.id;
      this.changed();
      return m;
    }
    const watching = this.phase !== 'lobby' || this.seated().length >= MAX;
    m = {
      id: 'm' + this.nextId++, token: token || uid(), name: this.uniqueName(clean(name, 18) || 'Player'), role: watching ? 'watcher' : 'player', ai: null, auto: false, connected: true, pid: null,
      color: this.members.some((x) => x.color === color) || !COLORS.includes(color) ? this.freeOf('color', COLORS) : color,
      piece: this.members.some((x) => x.piece === piece) || !TOKENS.includes(piece) ? this.freeOf('piece', TOKENS) : piece,
    };
    this.members.push(m);
    if (!this.host) this.host = m.id;
    this.changed();
    return m;
  }

  uniqueName(name, self) {
    let n = name;
    for (let k = 2; this.members.some((m) => m !== self && m.name.toLowerCase() === n.toLowerCase()); k++) n = `${name} ${k}`;
    return n;
  }

  // The connection dropped. The seat is kept; after a while an AI plays it until they are back.
  disconnect(id) {
    const m = this.member(id);
    if (!m) return;
    m.connected = false;
    clearTimeout(this.timers['away' + id]);
    this.timers['away' + id] = this.after(AWAY_MS, () => {
      if (m.connected) return;
      if (this.phase === 'lobby' || m.role !== 'player') this.members = this.members.filter((x) => x !== m);
      else m.auto = true;
      this.moveHost();
      this.changed();
    });
    this.changed();
  }

  // Leaving on purpose hands the seat to an AI straight away.
  leave(id) {
    const m = this.member(id);
    if (!m) return;
    m.connected = false;
    if (this.phase === 'lobby' || m.role !== 'player') this.members = this.members.filter((x) => x !== m);
    else m.auto = true;
    this.moveHost();
    this.changed();
  }

  moveHost() {
    const h = this.member(this.host);
    if (h && h.connected) return;
    const next = this.members.find((m) => !m.ai && m.connected);
    if (next) this.host = next.id; else if (!h) this.host = null;
  }

  isAI(m) { return !!m && (!!m.ai || m.auto); }
  persona(pid) { const m = this.bySeat(pid); return m && m.ai ? AI.personaById[m.ai] : m && m.auto ? AI.personaById.professor : null; }

  // ------------------------------------------------------------ commands from members

  command(id, type, d = {}) {
    const m = this.member(id);
    if (!m) fail('You are not at this table.');
    this.touched = Date.now();
    const fn = COMMANDS[type];
    if (!fn) fail('Unknown command.');
    return fn(this, m, d || {});
  }

  needHost(m) { if (m.id !== this.host) fail('Only the host can do that.'); }
  needLobby() { if (this.phase !== 'lobby') fail('The game has already started.'); }

  // ------------------------------------------------------------ game

  start() {
    const seats = this.seated();
    if (seats.length < 2) fail('You need at least two players. Add an AI or invite a friend.');
    const len = LENGTHS[this.settings.length];
    seats.forEach((m, i) => { m.pid = i; m.auto = false; });
    this.state = Engine.createGame({ players: seats.map((m) => m.name), seed: Math.floor(this.rnd() * 2 ** 31), events: true, roundLimit: len.roundLimit, risingRents: len.risingRents });
    this.phase = 'playing';
    this.offers = [];
    this.history = [];
    this.worth = [];
    this.refused = {};
    this.busyUntil = Date.now() + 5200 * SPEEDS[this.settings.speed]; // the screens light up first
    this.changed(this.state.events.splice(0), { opening: true });
  }

  act(pid, action) {
    if (this.phase !== 'playing') fail('The game is not running.');
    Engine.apply(this.state, action, pid);
    this.afterChange();
  }

  afterChange() {
    const events = this.state.events.splice(0);
    this.busyUntil = Math.max(Date.now(), this.busyUntil) + totalMs(events) * SPEEDS[this.settings.speed];
    this.settleOffers(events);
    this.quips(events);
    if (this.state.winner) { this.phase = 'over'; this.trackWorth(true); }
    this.changed(events);
  }

  trackWorth(force) {
    const last = this.worth[this.worth.length - 1];
    if (!force && last && last[0] === this.state.round) return;
    this.worth.push([this.state.round, ...this.state.players.map((p) => (p.bankrupt ? 0 : Math.round(C.netWorth(this.state, p))))]);
    if (this.worth.length > 400) this.worth = this.worth.filter((_, i) => i % 2 === 0);
  }

  // Tell everybody, then see whether an AI has something to do.
  changed(events = [], extra = {}) {
    if (this.dead) return;
    this.seq++;
    if (this.state) this.trackWorth(false);
    const log = events.filter((e) => e.t !== 'move' && e.t !== 'turn');
    this.history.push(...log);
    if (this.history.length > 400) this.history.splice(0, this.history.length - 400);
    this.pump();
    const base = this.view();
    for (const m of this.members) if (!m.ai && m.connected) this.send(m.id, 'update', { ...base, you: m.id, events, ...extra });
    this.onChange(this);
  }

  view() {
    return {
      seq: this.seq, code: this.code, solo: this.solo, phase: this.phase, host: this.host, settings: this.settings,
      members: this.members.map(({ token, ...m }) => m),
      offers: this.offers.map(({ until, ...o }) => o),
      deadline: this.deadline ? Math.max(0, this.deadline - Date.now()) : 0,
      state: this.state ? packView(this.state) : null,
      worth: this.phase === 'over' ? this.worth : null,
    };
  }

  // Everything a client needs when it (re)connects.
  snapshot(id) { return { ...this.view(), you: id, events: [], chat: this.chat.slice(-60), history: this.history, snapshot: true }; }

  // ------------------------------------------------------------ AI players and timers

  after(ms, fn) {
    const t = setTimeout(() => { if (!this.dead) fn(); }, ms);
    if (t.unref) t.unref();
    return t;
  }

  pump() {
    clearTimeout(this.timers.ai);
    clearTimeout(this.timers.human);
    this.deadline = 0;
    if (this.phase !== 'playing' || !this.state.pending) return;
    if (!this.humans().length) return; // nobody is watching: pause
    const s = this.state;
    const pd = s.pending;
    const speed = SPEEDS[this.settings.speed];
    const wait = Math.max(0, this.busyUntil - Date.now());
    const waiting = Engine.actors(s);
    const bots = waiting.filter((pid) => this.persona(pid));
    const people = waiting.filter((pid) => !this.persona(pid));

    if (pd.kind === 'casinoJoin') { this.pumpCasinoJoin(pd, wait, speed); return; }
    if (bots.length) {
      const pid = bots[Math.floor(this.rnd() * bots.length)];
      const manage = pd.kind === 'turn' && pd.phase === 'post';
      const think = pd.kind === 'auction' ? 500 + this.rnd() * 900 : manage ? 250 + this.rnd() * 300 : 550 + this.rnd() * 700;
      this.timers.ai = this.after(wait + think * speed, () => this.playAI(pid));
    }
    if (people.length) {
      // Auctions are open to all, so in company they need a clock. Other moves only if the host set one.
      const crowd = this.members.filter((m) => m.role === 'player' && !m.ai).length > 1;
      const limit = pd.kind === 'auction' && crowd ? AUCTION_MS : this.settings.turnTimer * 1000;
      if (limit) {
        this.deadline = Date.now() + wait + limit;
        this.timers.human = this.after(wait + limit, () => this.timeUp(people));
      }
    }
  }

  // The Casino door: AIs with a taste for it ask to join, and an AI host waits a moment for humans to ask.
  pumpCasinoJoin(pd, wait, speed) {
    const s = this.state;
    const c = s.casino;
    const key = s.turnNo + ':' + pd.p;
    if (this.joinKey !== key) {
      this.joinKey = key;
      this.joinQueue = s.players.map((p) => p.id).filter((pid) => {
        const per = pid !== pd.p && this.persona(pid);
        return per && Engine.legalActions(s, pid).length && AI.wantsSeat(s, pid, per, this.rnd);
      }).slice(0, 2);
      this.joinOpen = Date.now() + wait + 7000;
    }
    const asker = this.joinQueue.find((pid) => Engine.legalActions(s, pid).some((a) => a.type === 'request'));
    if (asker !== undefined) {
      this.joinQueue = this.joinQueue.filter((x) => x !== asker);
      this.timers.ai = this.after(wait + (500 + this.rnd() * 700) * speed, () => this.tryAct(asker, { type: 'request' }));
      return;
    }
    if (this.persona(pd.p)) {
      const humansCanJoin = c.seats.length <= RULES.casino.maxJoiners && s.players.some((p) => !this.persona(p.id) && Engine.legalActions(s, p.id).some((a) => a.type === 'request'));
      const hold = pd.requests.length ? 700 * speed : humansCanJoin ? Math.max(0, this.joinOpen - Date.now()) : 600 * speed;
      this.timers.ai = this.after(Math.max(wait, hold), () => this.playAI(pd.p));
    } else if (this.settings.turnTimer) {
      this.deadline = Date.now() + wait + this.settings.turnTimer * 1000;
      this.timers.human = this.after(wait + this.settings.turnTimer * 1000, () => this.tryAct(pd.p, { type: 'start' }));
    }
  }

  tryAct(pid, action) {
    try { this.act(pid, action); return true; } catch { return false; }
  }

  playAI(pid) {
    const s = this.state;
    const per = this.persona(pid);
    if (!s || !s.pending || !per) return;
    if (this.settings.aiTrades && this.aiTrade(pid, per)) return;
    let action = null;
    try { action = AI.decide(s, pid, per, this.rnd); } catch (e) { console.error('AI could not decide', s.pending.kind, e.message); }
    if (action && this.tryAct(pid, action)) return;
    if (action) console.error('AI move refused', s.pending.kind, JSON.stringify(action));
    this.fallback(pid);
  }

  // A plain legal move, used when a clock runs out or an AI trips over something.
  fallback(pid) {
    const acts = Engine.legalActions(this.state, pid);
    const prefer = ['roll', 'end', 'jailRoll', 'pass', 'decline', 'stay', 'skip', 'start', 'leave', 'stand', 'done', 'cash', 'chance', 'choosePlayer', 'mortgage', 'sell', 'bankrupt'];
    for (const t of prefer) { const a = acts.find((x) => x.type === t); if (a && this.tryAct(pid, a)) return true; }
    const c = acts.find((a) => a.type === 'choose');
    return !!c && this.tryAct(pid, { type: 'choose', ids: c.options.slice(0, c.min) });
  }

  timeUp(people) {
    const pd = this.state && this.state.pending;
    if (!pd) return;
    for (const pid of people) {
      if (this.state.pending !== pd || !Engine.actors(this.state).includes(pid)) continue;
      this.say(null, `${this.state.players[pid].name} ran out of time.`);
      this.fallback(pid);
    }
  }

  // ------------------------------------------------------------ trades

  // An AI looks for one deal at the start of its turn. Returns true if it acted.
  aiTrade(pid, per) {
    const s = this.state;
    if (s.pending.kind !== 'turn' || s.pending.phase !== 'pre' || s.pending.reroll || this.tradeTurn === s.turnNo) return false;
    this.tradeTurn = s.turnNo;
    if (this.rnd() > per.trade * 0.45) return false;
    const offer = AI.findTrade(s, pid, per, (id) => this.persona(id), this.rnd);
    if (!offer) return false;
    if (this.persona(offer.to)) {
      try { Engine.executeTrade(s, offer); } catch { return false; }
      this.afterChange();
      return true;
    }
    // A human gets the offer on their screen. Do not nag with the same idea.
    const key = `${pid}>${offer.to}:${offer.get.sqs.join()}`;
    if ((this.refused[key] || 0) > s.round || this.offers.some((o) => o.from === pid && o.to === offer.to)) return false;
    this.refused[key] = s.round + 6;
    this.addOffer(offer);
    const line = AI.quip(per.id, 'trade', this.rnd);
    if (line) this.say(pid, line);
    this.changed();
    return true;
  }

  addOffer(offer, note) {
    const o = { ...offer, id: this.nextId++, accepted: false, round: this.state.round, note: note || null };
    this.offers.push(o);
    if (this.offers.length > 30) this.offers.shift();
    return o;
  }

  // Accepted deals go through as soon as the table is between moves; stale offers disappear.
  settleOffers(events) {
    const s = this.state;
    if (s.winner) { this.offers = []; return; }
    for (const o of this.offers.filter((x) => x.accepted)) {
      if (!['turn', 'debt', 'buy'].includes(s.pending && s.pending.kind)) break;
      this.offers = this.offers.filter((x) => x !== o);
      try { Engine.executeTrade(s, o); } catch (e) { this.say(null, `The trade fell through: ${e.message}`); }
      events.push(...s.events.splice(0));
    }
    this.offers = this.offers.filter((o) => {
      if (o.accepted) return true;
      if (s.round > o.round + 2) return false;
      try { Engine.checkTrade(s, o); return true; } catch (e) { return /in jail|enough cash/.test(e.message); }
    });
  }

  // An AI answers a human's offer: yes, no, or "add this much cash and we have a deal".
  answerOffer(o) {
    if (!this.offers.includes(o) || o.accepted || this.phase !== 'playing') return;
    const s = this.state;
    const per = this.persona(o.to);
    if (!per) return;
    this.offers = this.offers.filter((x) => x !== o);
    const name = s.players[o.to].name;
    let ok = false;
    try { Engine.checkTrade(s, o); ok = AI.acceptsTrade(s, o.to, per, o); } catch (e) { this.say(null, `The offer to ${name} fell through: ${e.message}`); this.changed(); return; }
    if (ok) {
      o.accepted = true;
      this.offers.push(o);
      this.say(o.to, 'Deal.');
      const events = [];
      this.settleOffers(events);
      this.busyUntil = Math.max(Date.now(), this.busyUntil) + totalMs(events) * SPEEDS[this.settings.speed];
      if (this.state.winner) { this.phase = 'over'; this.trackWorth(true); }
      this.changed(events);
      return;
    }
    const counter = this.counter(o, per);
    if (counter) {
      this.addOffer(counter, 'counter');
      this.say(o.to, 'Not quite. Try this instead.');
    } else this.say(o.to, 'No thanks.');
    this.changed();
  }

  counter(o, per) {
    const s = this.state;
    if (!o.get.sqs.length && !o.give.sqs.length) return null;
    const size = o.get.cash + o.get.sqs.reduce((t, id) => t + sq[id].price, 0);
    const short = Math.max(10, size * per.greed) - AI.tradeGain(s, o.to, per, o);
    if (!(short > 0) || short > size * 4 + 400) return null;
    const extra = Math.ceil((short + 5) / 10) * 10;
    // Seen from the AI's side: it becomes the one making the offer.
    const back = { from: o.to, to: o.from, give: { ...o.get }, get: { ...o.give } };
    const less = Math.min(back.give.cash, extra);
    back.give.cash -= less;
    back.get.cash += extra - less;
    try { const t = Engine.checkTrade(s, back); return AI.acceptsTrade(s, o.to, per, t) ? t : null; } catch { return null; }
  }

  // ------------------------------------------------------------ talk

  say(pid, text) {
    const m = pid === null ? null : this.bySeat(pid);
    this.pushChat({ pid, name: m ? m.name : null, text });
  }
  pushChat(msg) {
    const c = { ...msg, id: this.nextId++ };
    this.chat.push(c);
    if (this.chat.length > 200) this.chat.shift();
    for (const m of this.members) if (!m.ai && m.connected) this.send(m.id, 'chat', c);
  }

  quips(events) {
    let budget = 1;
    const talk = (pid, topic, chance) => {
      const m = this.bySeat(pid);
      if (!budget || !m || !m.ai || this.rnd() > chance || (this.lastQuip || 0) > Date.now() - 6000) return;
      const line = AI.quip(m.ai, topic, this.rnd);
      if (line) { budget--; this.lastQuip = Date.now(); this.say(pid, line); }
    };
    for (const e of events) {
      if (e.t === 'win') { this.lastQuip = 0; budget = 1; talk(e.p, 'win', 1); }
      else if (e.t === 'bankrupt') talk(e.p, 'bankrupt', 1);
      else if (e.t === 'jail') talk(e.p, 'jail', 0.7);
      else if (e.t === 'sold' && e.p !== null) talk(e.p, 'auction', 0.4);
      else if (e.t === 'casinoOpen') talk(e.p, 'casino', 0.9);
      else if (e.t === 'build' && (e.lvl >= 5 || this.rnd() < 0.2)) talk(e.p, 'build', 0.6);
      else if (e.t === 'buy') talk(e.p, 'buy', 0.18);
      else if (e.t === 'cash' && e.why.startsWith('Rent') && e.amt >= 150) { talk(e.to, 'rentIn', 0.35); talk(e.from, 'rentOut', 0.35); }
    }
  }

  // ------------------------------------------------------------ saving

  toJSON() {
    const { code, solo, members, host, phase, settings, state, offers, chat, history, worth, seq, nextId, refused, touched } = this;
    return { v: 1, code, solo, members, host, phase, settings, state, offers, chat, history, worth, seq, nextId, refused, touched };
  }
  static fromJSON(data, opts = {}) {
    if (!data || data.v !== 1) throw new Error('unknown save format');
    const r = new Room(opts);
    const { v, ...rest } = data;
    Object.assign(r, rest);
    for (const m of r.members) if (!m.ai) { m.connected = false; if (r.phase === 'playing' && m.role === 'player') m.auto = true; }
    return r;
  }
  close() {
    this.dead = true;
    for (const t of Object.values(this.timers)) clearTimeout(t);
  }
}

const COMMANDS = {
  // ---- lobby
  me(r, m, d) {
    if (d.name !== undefined) { const n = clean(d.name, 18); if (n) { if (r.phase !== 'lobby') fail('Names are fixed once the game starts.'); m.name = r.uniqueName(n, m); } }
    if (COLORS.includes(d.color)) { if (r.members.some((x) => x !== m && x.color === d.color)) fail('That colour is taken.'); m.color = d.color; }
    if (TOKENS.includes(d.piece)) { if (r.members.some((x) => x !== m && x.piece === d.piece)) fail('That token is taken.'); m.piece = d.piece; }
    r.changed();
  },
  role(r, m, d) {
    r.needLobby();
    if (d.role === 'banker' && r.members.some((x) => x !== m && x.role === 'banker')) fail('There is already a Banker.');
    if (d.role === 'player' && m.role !== 'player' && r.seated().length >= MAX) fail('The table is full.');
    if (['player', 'banker', 'watcher'].includes(d.role)) m.role = d.role;
    r.changed();
  },
  addAI(r, m, d) {
    r.needHost(m); r.needLobby();
    if (r.seated().length >= MAX) fail(`The table is full (${MAX} players).`);
    const used = new Set(r.members.map((x) => x.ai));
    const free = AI.PERSONAS.filter((p) => !used.has(p.id));
    const per = AI.personaById[d.persona] || free[Math.floor(r.rnd() * free.length)] || AI.PERSONAS[Math.floor(r.rnd() * AI.PERSONAS.length)];
    r.members.push({ id: 'm' + r.nextId++, token: null, name: r.uniqueName(per.name), role: 'player', ai: per.id, auto: false, connected: true, pid: null, color: r.freeOf('color', COLORS), piece: r.freeOf('piece', TOKENS) });
    r.changed();
  },
  setAI(r, m, d) {
    r.needHost(m); r.needLobby();
    const bot = r.member(d.id);
    const per = AI.personaById[d.persona];
    if (!bot || !bot.ai || !per) fail('No such AI player.');
    bot.ai = per.id;
    bot.name = r.uniqueName(per.name, bot);
    r.changed();
  },
  kick(r, m, d) {
    r.needHost(m); r.needLobby();
    const x = r.member(d.id);
    if (!x || x === m) fail('You cannot remove that player.');
    r.members = r.members.filter((y) => y !== x);
    if (!x.ai) r.send(x.id, 'kicked', {});
    r.changed();
  },
  settings(r, m, d) {
    r.needHost(m);
    const s = r.settings;
    if (d.length !== undefined) { r.needLobby(); if (Object.hasOwn(LENGTHS, d.length)) s.length = d.length; }
    if (Object.hasOwn(SPEEDS, d.speed ?? '')) s.speed = d.speed;
    if ([0, 45, 90, 180].includes(d.turnTimer)) s.turnTimer = d.turnTimer;
    if (typeof d.aiTrades === 'boolean') s.aiTrades = d.aiTrades;
    r.changed();
  },
  start(r, m) { r.needHost(m); r.needLobby(); r.start(); },
  again(r, m) {
    r.needHost(m);
    if (r.phase !== 'over') fail('The game is still going.');
    r.phase = 'lobby';
    r.state = null;
    r.offers = [];
    r.members = r.members.filter((x) => x.ai || x.connected);
    for (const x of r.members) { x.pid = null; x.auto = false; if (x.role === 'watcher' && r.seated().length < MAX) x.role = 'player'; }
    r.changed();
  },

  // ---- playing
  act(r, m, d) {
    if (m.pid === null) fail('You are not playing in this game.');
    if (m.auto) fail('Autopilot is on for your seat.');
    if (!d.action || typeof d.action.type !== 'string') fail('Bad move.');
    r.act(m.pid, d.action);
  },
  auto(r, m, d) { if (m.pid !== null) { m.auto = !!d.on; r.changed(); } },
  takeSeat(r, m, d) {
    const bot = r.members.find((x) => x.pid === d.pid && x.ai);
    if (m.pid !== null || r.phase !== 'playing' || !bot || r.state.players[d.pid].bankrupt) fail('That seat is not free.');
    r.members = r.members.filter((x) => x !== bot);
    Object.assign(m, { role: 'player', pid: bot.pid, color: bot.color, piece: bot.piece });
    r.state.players[bot.pid].name = m.name;
    r.say(null, `${m.name} takes over from ${bot.name}.`);
    r.changed();
  },
  // The Banker is also the auctioneer: the hammer closes the bidding at the current price.
  hammer(r, m) {
    const pd = r.state && r.state.pending;
    if (m.role !== 'banker' || !pd || pd.kind !== 'auction') fail('There is no auction to close.');
    for (const pid of pd.active.slice()) if (r.state.pending === pd && pd.active.includes(pid) && pid !== pd.bestBy) Engine.apply(r.state, { type: 'pass' }, pid);
    r.say(null, 'The Banker brings the hammer down.');
    r.afterChange();
  },
  offer(r, m, d) {
    if (m.pid === null || r.phase !== 'playing') fail('You cannot trade right now.');
    const t = Engine.checkTrade(r.state, { from: m.pid, to: d.to, give: d.give, get: d.get });
    r.offers = r.offers.filter((o) => o.accepted || !(o.from === m.pid && o.to === t.to) && !(o.from === t.to && o.to === m.pid));
    const o = r.addOffer(t);
    r.changed();
    if (r.persona(t.to)) r.after(1100 * SPEEDS[r.settings.speed] + 300, () => r.answerOffer(o));
  },
  answer(r, m, d) {
    const o = r.offers.find((x) => x.id === d.id && x.to === m.pid && !x.accepted);
    if (!o) fail('That offer is gone.');
    if (!d.accept) {
      r.offers = r.offers.filter((x) => x !== o);
      r.say(null, `${r.state.players[o.to].name} turns down ${r.state.players[o.from].name}'s offer.`);
      r.changed();
      return;
    }
    Engine.checkTrade(r.state, o);
    o.accepted = true;
    const events = [];
    r.settleOffers(events);
    r.busyUntil = Math.max(Date.now(), r.busyUntil) + totalMs(events) * SPEEDS[r.settings.speed];
    if (r.state.winner) { r.phase = 'over'; r.trackWorth(true); }
    r.changed(events);
  },
  withdraw(r, m, d) { r.offers = r.offers.filter((o) => !(o.id === d.id && o.from === m.pid && !o.accepted)); r.changed(); },
  chat(r, m, d) {
    const text = clean(d.text, 240);
    if (!text) return;
    if ((m.lastChat || 0) > Date.now() - 400) fail('Slow down a little.');
    m.lastChat = Date.now();
    r.pushChat({ pid: m.pid, name: m.name, text });
  },
};

module.exports = { Room, COLORS, TOKENS, LENGTHS, DEFAULTS, SPEEDS };
