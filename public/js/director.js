// Plays the server's events on the table in order (dice, moves, payments, cards) and points the camera at them.
// The HUD shows app.shown: the state as far as the animations have got, not the newest one.
import { Pace, Model } from '/game.js';
import { THREE, at, SY, TY, seatSpot, BANK_SPOT } from './scene.js';
import { SCREENS } from './boards.js';
import { money } from './art.js';
import { play } from './sound.js';

const { sq } = Model;

export function createDirector(stage, pieces, app) {
  const cam = stage.camera;
  const state = { mode: 'follow', focus: at(26, 8.5), zoom: 1, board: null, wide: true, orbit: 0 };
  const pos = cam.position.clone(), look = new THREE.Vector3(0, TY, 0), up = new THREE.Vector3(0, 1, 0);
  const wPos = new THREE.Vector3(), wLook = new THREE.Vector3(), wUp = new THREE.Vector3();
  const mouse = { x: 0, y: 0 };
  addEventListener('pointermove', (e) => { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5; });
  let user = 1; // mouse wheel zoom on top of the director's own
  let side = 1; // which side of the table we look from

  const portrait = () => innerWidth / innerHeight < 0.9;
  function wanted() {
    const f = state.focus;
    const k = state.zoom * user * (portrait() ? 1.45 : 1);
    wUp.set(0, 1, 0);
    if (state.mode === 'menu') {
      const a = state.orbit * 0.05 + 2.5;
      wPos.set(Math.cos(a) * 72, 27 + Math.sin(a * 0.7) * 6, Math.sin(a) * 50); wLook.set(0, TY + 2, 0);
    } else if (state.mode === 'seat') {
      const s = seatSpot(app.myPid ?? 0), bank = app.me?.role === 'banker';
      const eye = bank ? at(BANK_SPOT.x - 6, BANK_SPOT.y, TY + 11) : at(s.x, s.y + s.dir * 5.5, TY + 9.5);
      wPos.copy(eye);
      const c = bank ? at(24, 8.5) : at(s.x + (f.x + 43 - s.x) * 0.35, 9.5);
      wLook.copy(c); wLook.x += mouse.x * 26 * side; wLook.z += mouse.y * 8 * side; wLook.y = TY;
    } else if (state.mode === 'top') {
      const b = state.board ?? boardNear(f), s = SCREENS[b];
      const c = at(s.x + s.w / 2, s.y + s.h / 2);
      const size = Math.max(s.h, s.w / Math.min(cam.aspect, 1.6));
      wPos.set(c.x, SY + (size / 2 / Math.tan((cam.fov * Math.PI) / 360)) * (b === 4 ? 1.7 : 1.32), c.z + 0.01 + side * size * 0.09);
      wLook.set(c.x, SY, c.z + side * size * 0.09); wUp.set(0, 0, -side);
    } else { // follow the action
      const s = SCREENS[boardNear(f)], cx = at(s.x + s.w / 2, 0).x, x = f.x + (cx - f.x) * 0.3 * Math.min(1, 1 / k);
      wPos.set(x, SY + 15 * k, f.z + side * 15.5 * k); wLook.set(x, SY, f.z + side * 3 * k);
    }
  }
  const boardNear = (f) => { let best = 0, d = 1e9; SCREENS.forEach((s, i) => { const c = at(s.x + s.w / 2, s.y + s.h / 2); const q = c.distanceTo(f) - (s.w / 2); if (q < d) { d = q; best = i; } }); return best; };
  function update(dt) {
    state.orbit += dt;
    if (state.mode === 'free') { stage.controls.update(); pos.copy(cam.position); look.copy(stage.controls.target); return; }
    wanted();
    const f = 1 - Math.exp(-dt * (state.mode === 'menu' ? 1.2 : 3.2));
    pos.lerp(wPos, f); look.lerp(wLook, f); up.lerp(wUp, f).normalize();
    cam.position.copy(pos); cam.up.copy(up); cam.lookAt(look);
  }
  function setMode(m, board = null) {
    state.mode = m; state.board = board;
    stage.ceiling.visible = stage.projector.visible = m !== 'top';
    for (const x of stage.screens) x.material.roughness = m === 'top' ? 1 : 0.42; // no lamp glare when reading the board from above
    stage.controls.enabled = m === 'free';
    if (m === 'free') { cam.up.set(0, 1, 0); up.set(0, 1, 0); stage.controls.target.copy(look); }
    pieces.hidePortrait(m === 'seat' ? app.myPid : null);
  }
  const focusOn = (p, zoom = 1) => { state.focus.copy(p); state.zoom = zoom; };
  const focusSquare = (id, zoom = 1) => focusOn(pieces.posOf(id), zoom);
  const focusPlayer = (pid) => { const p = pieces.tokenPos(pid); if (p) focusOn(p, sq[app.shown?.players[pid]?.loc]?.kind === 'airport' ? 1.35 : 1); };
  function snap() { wanted(); pos.copy(wPos); look.copy(wLook); up.copy(wUp); }

  // ---------------------------------------------------------------- event queue
  const queue = [];
  let running = false, gen = 0; // clear() starts a new generation, so an animation caught halfway cannot bring old state back
  const wait = (ms) => pieces.tween(ms, () => {});

  function push(update) {
    queue.push(update);
    if (!running) run();
  }
  const backlog = () => queue.reduce((t, u) => t + Pace.totalMs(u.events), 0);
  async function run() {
    running = true;
    const mine = gen;
    while (queue.length) {
      const u = queue.shift();
      app.playing = u;
      const late = backlog() * Pace.SPEEDS[u.settings.speed];
      const speed = Pace.SPEEDS[u.settings.speed] * (late > 5000 ? 0.35 : 1);
      if (u.opening) await opening(u, speed);
      if (mine !== gen) break;
      if (document.hidden || late > 25000 || u.snapshot) { /* catch up at once */ } else {
        for (const e of u.events) { if (mine !== gen) break; try { await playEvent(e, speed, u); } catch (err) { console.error('animation', e.t, err); } }
      }
      if (mine !== gen) break;
      settle(u);
    }
    if (mine !== gen) { // whatever replaced us has already drawn the right state, but our last tween moved a token
      if (!running && app.shown) pieces.sync(app.shown, app.view.members);
      return;
    }
    app.playing = null;
    running = false;
    app.onIdle();
  }
  function settle(u) {
    app.show(u);
    if (app.shown) {
      pieces.sync(app.shown, app.view.members);
      pieces.setCasino(app.shown.casino, app.view.members);
      const pd = app.shown.pending;
      pieces.setActive(pd ? pd.p : null);
    }
  }

  // The host started the game: the dark screens light up one after another.
  async function opening(u, speed) {
    const mine = gen;
    app.show(u);
    app.enterGame(u);
    const first = app.shown;
    pieces.seatPlayers(u.members);
    pieces.sync({ ...first, players: first.players.map((p) => ({ ...p, loc: Model.goOf(0) })) }, u.members);
    play('lights');
    const ms = 4600 * speed;
    if (ms > 300) {
      setMode('follow'); focusOn(at(27, 9), 2.7);
      await pieces.tween(ms, (k) => { for (let i = 0; i < 5; i++) { const t = Math.max(0, Math.min(1, k * 1.9 - i * 0.18)); const flick = t > 0 && t < 0.35 ? 0.35 + 0.65 * Math.abs(Math.sin(t * 60)) : 1; stage.lightScreen(i, t * flick); } stage.setBeam(Math.max(0, k * 2 - 1)); });
    }
    if (mine !== gen) return;
    lightsOn();
    focusSquare(Model.goOf(0));
  }
  function lightsOn() { for (let i = 0; i < 5; i++) stage.lightScreen(i, 1); stage.setBeam(1); }
  function lightsOff() { for (let i = 0; i < 5; i++) stage.lightScreen(i, 0); stage.setBeam(0); }

  const cash = (e) => {
    const s = app.shown;
    if (typeof e.from === 'number') s.players[e.from].cash -= e.amt; else if (e.from === 'pot') s.pot = Math.max(0, s.pot - e.amt);
    if (typeof e.to === 'number') s.players[e.to].cash += e.amt; else if (e.to === 'pot') s.pot += e.amt;
  };
  const own = (id, pid) => {
    const s = app.shown, pr = s.props[id];
    if (pr.owner !== null) delete s.players[pr.owner].owned[id];
    pr.owner = pid;
    if (pid !== null) s.players[pid].owned[id] = 1;
  };
  const redraw = () => { pieces.sync(app.shown, app.view.members, { moveTokens: false }); app.refresh(); };

  const does = (pid, you, they = `${you}s`) => `${app.name(pid)} ${pid === app.myPid ? you : they}`; // You win, Kaos-Kim wins

  async function playEvent(e, speed) {
    const ms = Pace.eventMs(e) * speed;
    const s = app.shown;
    if (!s) return;
    app.log(e);
    switch (e.t) {
      case 'turn':
        s.cur = s.order.indexOf(e.p); s.turn = { p: e.p };
        pieces.setActive(e.p); focusPlayer(e.p); app.refresh();
        if (e.p === app.myPid) { play('turn'); app.banner('Your turn'); }
        break;
      case 'roll': {
        focusPlayer(e.p);
        play('dice');
        const c = pieces.tokenPos(e.p) || state.focus.clone();
        c.y = SY + 1.6;
        const done = pieces.rollDice(e.a, e.b, e.jail ? null : e.face, c, ms);
        pieces.tween(ms * 0.68, () => {}).then(() => app.showRoll(e));
        await done;
        return;
      }
      case 'move': {
        const to = e.path[e.path.length - 1];
        if (e.how === 'walk') {
          await pieces.walk(e.p, e.path, ms, () => { play('step'); focusPlayer(e.p); });
        } else {
          if (e.how === 'fly') play('fly'); else if (e.how === 'train') play('train');
          const from = pieces.tokenPos(e.p), dest = pieces.posOf(to);
          if (from) focusOn(from.lerp(dest, 0.5), e.how === 'fly' ? 1.7 : 1.3);
          pieces.tween(ms * 0.55, () => {}).then(() => focusSquare(to));
          await pieces.leap(e.p, to, ms, e.how);
        }
        s.players[e.p].loc = to; s.players[e.p].board = sq[to] ? sq[to].board : s.players[e.p].board;
        if (sq[to] && sq[to].kind === 'airport') focusSquare(to, 1.35);
        return;
      }
      case 'cash': {
        cash(e);
        pieces.flyCoins(e.from, e.to, e.amt, Math.max(ms, 300));
        if (e.to === app.myPid) { play('cash'); app.float(`+${money(e.amt)}`, e.why, 'good'); } else if (e.from === app.myPid) { play('pay'); app.float(`-${money(e.amt)}`, e.why, 'bad'); }
        redraw();
        if (e.why === 'Free Parking pot' || e.why === 'Jackpot') { pieces.celebrate(pieces.seatPos(e.to, 5)); app.banner(`${does(e.to, 'win')} the pot: ${money(e.amt)}`); }
        break;
      }
      case 'buy': own(e.sq, e.p); play('buy'); focusSquare(e.sq); redraw(); break;
      case 'sold':
        play('gavel');
        if (e.p !== null) { own(e.sq, e.p); app.banner(`${e.p === app.myPid ? 'You win it' : `Sold to ${app.name(e.p)}`} for ${money(e.amt)}`); } else app.banner('No bids. It stays unsold.');
        redraw(); break;
      case 'build':
        if (e.lvl) s.props[e.sq].lvl = e.lvl; if (e.depot) s.props[e.sq].depot = true; if (e.upgraded) s.props[e.sq].upgraded = true;
        s.players[e.p].cash -= e.amt || 0;
        play('build'); if (s.pending?.kind !== 'housing' || e.p !== app.myPid) focusSquare(e.sq);
        redraw();
        if (e.lvl === 6) { pieces.celebrate(pieces.posOf(e.sq)); app.banner(`${does(e.p, 'build')} a skyscraper on ${sq[e.sq].name}`); }
        break;
      case 'unbuild': s.props[e.sq].lvl = e.lvl; s.players[e.p].cash += e.amt; redraw(); break;
      case 'mortgage': s.props[e.sq].mortgaged = true; s.players[e.p].cash += e.amt; redraw(); break;
      case 'unmortgage': s.props[e.sq].mortgaged = false; s.players[e.p].cash -= e.amt; redraw(); break;
      case 'card': play('card'); app.showCard(e, ms); await wait(ms); return;
      case 'spin':
        focusSquare(Model.AIRPORT[e.from], 0.95); play('spin'); app.showSpin(e, ms);
        await wait(ms); return;
      case 'jail': play('jail'); app.banner(`${does(e.p, 'go', 'goes')} to jail`); { const t = pieces.leap(e.p, 'jail-mid', ms, 'jump'); focusOn(at(68.75, 5), 0.9); await t; } s.players[e.p].jail = { turns: 0 }; s.players[e.p].loc = 'jail-mid'; redraw(); return;
      case 'release': s.players[e.p].jail = null; app.banner(`${does(e.p, 'are', 'is')} out of jail`); await pieces.leap(e.p, e.to, ms, 'jump'); s.players[e.p].loc = e.to; focusSquare(e.to); redraw(); return;
      case 'auction': play('gavel'); focusSquare(e.sq, 0.9); app.banner(`Auction: ${sq[e.sq].name}`); break;
      case 'bid': play('bid'); break;
      case 'bankrupt': play('bust'); s.players[e.p].bankrupt = true; app.banner(`${does(e.p, 'are', 'is')} bankrupt`); pieces.celebrate(pieces.seatPos(e.p, 4), ['#ff4b5c', '#552222', '#ffb35e'], 1500, 0.8); redraw(); break;
      case 'trade': play('offer'); app.banner(`${app.name(e.from)} and ${app.name(e.to)} make a deal`); for (const id of e.give.sqs) own(id, e.to); for (const id of e.get.sqs) own(id, e.from); redraw(); break;
      case 'blocked': play('win'); app.banner(`${does(e.p, 'dodge')} it: ${e.what}`); break;
      case 'note': app.banner(`${app.name(e.p)} ${e.p === app.myPid ? e.text.replace('now moves', 'now move') : e.text}`, true); break;
      case 'ticket': if (e.p === app.myPid) app.float('+1 bus ticket', '', 'good'); s.players[e.p].tickets++; s.tickets--; redraw(); break;
      case 'casinoOpen': focusOn(e.game === 'roulette' ? pieces.wheelPos.clone().lerp(pieces.betPos, 0.5) : pieces.bjPos, 0.95); app.banner(`${does(e.p, 'open')} the ${e.game} table`); break;
      case 'casinoBet': if (s.casino) { s.casino.bets[e.p] = e.bet; pieces.setCasino(s.casino, app.view.members); } play('bid'); break;
      case 'roulette': {
        focusOn(pieces.wheelPos, 0.62); play('roulette', (ms / 1000) * 0.78); app.showCasino({ spinning: true });
        await pieces.spinRoulette(e.number, ms * 0.78);
        app.showCasino({ roulette: e }); result(e.results);
        await wait(ms * 0.22); return;
      }
      case 'deal': focusOn(pieces.bjPos, 0.8); play('card'); app.showCasino({ deal: e }); pieces.setCasino({ game: 'blackjack', bets: {}, hands: e.hands, dealer: [e.up, null] }, app.view.members); break;
      case 'bjAct': play('card'); break;
      case 'blackjack': focusOn(pieces.bjPos, 0.8); pieces.setCasino({ game: 'blackjack', bets: {}, hands: e.results, dealer: e.dealer }, app.view.members); app.showCasino({ blackjack: e }); result(e.results); await wait(ms); return;
      case 'casinoClose': pieces.setCasino(null); app.showCasino(null); break;
      case 'win': play('fanfare'); focusOn(at(27, 9), 2.4); pieces.celebrate(at(27, 9, SY + 6), undefined, 3200, 2.2); await wait(1500); return;
      default:
    }
    await wait(ms);
  }
  function result(list) { const mine = list.filter((r) => r.p === app.myPid); if (!mine.length) return; const net = mine.reduce((t, r) => t + r.net, 0); if (net > 0) { play('win'); pieces.celebrate(pieces.seatPos(app.myPid, 4)); } else if (net < 0) play('lose'); }

  return {
    push, update, setMode, focusOn, focusSquare, focusPlayer, snap, lightsOn, lightsOff, state,
    setSide(s) { side = s; }, userZoom(d) { user = Math.max(0.5, Math.min(2.4, user * Math.exp(d * 0.0009))); }, idle: () => !running && !queue.length, clear() { queue.length = 0; gen++; running = false; app.playing = null; }, boardNear,
  };
}
