// Two ways to sit at a table with the same interface: a solo game that runs inside this page, or a table on the
// server. Both give updates through on('update'|'chat'|'kicked'|'status') and take moves through cmd().
import { RoomLib } from '/game.js';

const { Room } = RoomLib;
const SOLO_KEY = 'olagligt-solo';
const SEAT_KEY = 'olagligt-seat';
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: no saves */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* same */ } },
};
export { store };

class Emitter {
  constructor() { this.subs = {}; }
  on(t, fn) { (this.subs[t] ||= []).push(fn); return this; }
  emit(t, d) { for (const fn of this.subs[t] || []) fn(d); }
}

export class SoloSession extends Emitter {
  constructor(profile, saved) {
    super();
    this.solo = true;
    this.saveTimer = null;
    this.bye = () => this.save();
    addEventListener('pagehide', this.bye);
    const opts = {
      solo: true,
      send: (_id, type, data) => this.emit(type, structuredClone(data)),
      onChange: () => { this.saveTimer ||= setTimeout(() => this.save(), 800); },
    };
    if (saved) {
      this.room = Room.fromJSON(saved, opts);
      const seat = this.room.members.find((m) => !m.ai);
      this.me = this.room.join({ token: seat.token });
    } else {
      this.room = new Room(opts);
      this.me = this.room.join(profile);
    }
  }
  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (this.room.phase === 'playing') store.set(SOLO_KEY, this.room); else if (this.room.phase === 'over') store.del(SOLO_KEY);
  }
  get view() { return structuredClone(this.room.snapshot(this.me.id)); }
  cmd(type, data) { return new Promise((ok) => { this.room.command(this.me.id, type, structuredClone(data ?? {})); ok(); }); }
  leave() { this.save(); removeEventListener('pagehide', this.bye); this.room.close(); }
  static saved() { const s = store.get(SOLO_KEY); return s && s.v === 1 && s.phase === 'playing' ? s : null; }
  static forget() { store.del(SOLO_KEY); }
}

let ioReady = null;
const loadIO = () => (ioReady ||= new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = '/socket.io/socket.io.js';
  s.onload = () => ok(window.io);
  s.onerror = () => { ioReady = null; no(new Error('Online play needs the game server. Start it with "npm start".')); };
  document.head.append(s);
}));

export class OnlineSession extends Emitter {
  static async open(kind, data) { // kind: 'create' | 'join'
    const io = await loadIO();
    const s = new OnlineSession();
    s.solo = false;
    s.socket = io({ transports: ['websocket', 'polling'] });
    s.socket.on('update', (d) => s.emit('update', d));
    s.socket.on('chat', (d) => s.emit('chat', d));
    s.socket.on('kicked', () => { store.del(SEAT_KEY); s.emit('kicked'); });
    const r = await s.ask(kind, data);
    s.seat = { code: r.code, token: r.token };
    s.view = r.view;
    store.set(SEAT_KEY, s.seat);
    s.socket.on('disconnect', () => s.emit('status', 'offline'));
    s.socket.on('connect', async () => { // take our seat back after a dropped connection
      try { const again = await s.ask('join', s.seat); s.emit('status', 'online'); s.emit('update', again.view); } catch (e) { s.emit('status', 'lost'); s.emit('kicked', e.message); }
    });
    return s;
  }
  ask(type, ...args) {
    return new Promise((ok, no) => this.socket.timeout(9000).emit(type, ...args, (err, r) => (err ? no(new Error('The server did not answer.')) : r.ok ? ok(r) : no(new Error(r.error)))));
  }
  cmd(type, data) { return this.ask('cmd', type, data ?? {}); }
  async leave() { store.del(SEAT_KEY); try { await this.ask('leave'); } catch { /* gone anyway */ } this.socket.disconnect(); }
  static seat() { return store.get(SEAT_KEY); }
  static forget() { store.del(SEAT_KEY); }
}
