// Ties it together: the session (solo or online), the 3D table, the director that plays events, and the HUD.
import { Model, Engine, Calc, View, RoomLib } from '/game.js';
import { createStage, cellOf, THREE, SY } from './scene.js';
import { squareAt } from './boards.js';
import { createPieces } from './pieces.js';
import { createDirector } from './director.js';
import { BOARD_COLORS, BOARD_NAMES, esc, icon, money, portraitURL, squareColor } from './art.js';
import { store } from './net.js';
import * as sound from './sound.js';
import { createDecisions, btn } from './ui/decisions.js';
import { createDialogs } from './ui/dialogs.js';
import { createLobby } from './ui/lobby.js';
import { deedHTML } from './ui/deed.js';

const { sq } = Model;
const $ = (id) => document.getElementById(id);
const HELD = { jailFree: 'Get Out of Jail Free', specialBoy: 'Special boy', godfather: 'The godfather', news: 'News from the outside' };
const DECKS = { chance: ['Chance', '#c9601c', 'question'], chest: ['Community Chest', '#2c659b', 'chest'], special: ['Special', '#6b34a0', 'spark'], prison: ['Prison Chance', '#8a4a1c', 'bars'] };

const coarse = matchMedia('(pointer: coarse)').matches;
const app = {
  session: null, view: null, shown: null, me: null, myPid: null, playing: null, feed: [], chat: [], deadline: 0, unread: 0,
  staticBuild: !!window.STATIC_BUILD,
  prefs: { name: '', color: null, piece: null, quality: coarse ? 'low' : 'high', volume: 0.6, feed: innerWidth > 1100, ...store.get('olagligt-prefs') },
};
window.app = app;
app.savePrefs = () => store.set('olagligt-prefs', app.prefs);
app.setHTML = (el, html) => { // keeps focus and scroll position when a panel is redrawn
  if (el._html === html) return;
  el._html = html;
  const f = document.activeElement, id = f && el.contains(f) ? f.id : null, sel = id && f.selectionStart !== undefined && f.type !== 'number' ? [f.selectionStart, f.selectionEnd] : null, val = id ? f.value : null;
  const scroll = [...el.querySelectorAll('.picklist,.plist,.tlist,.rules,.drawer,.modal')].map((x) => x.scrollTop);
  el.innerHTML = html;
  el.querySelectorAll('.picklist,.plist,.tlist,.rules,.drawer,.modal').forEach((x, i) => { if (scroll[i]) x.scrollTop = scroll[i]; });
  if (id && $(id)) { $(id).focus(); if (val !== null && $(id).value !== val) $(id).value = val; if (sel) $(id).setSelectionRange(...sel); }
};

$('ui').innerHTML = `<div id="front"></div>
  <div id="hud" hidden>
    <div id="topbar"></div><div id="players"></div>
    <div id="feed"><div id="feedlist" role="log" aria-live="polite"></div><form data-form="chat"><input id="chatbox" maxlength="240" placeholder="Say something" autocomplete="off" aria-label="Chat"></form></div>
    <div id="offers"></div><div id="cams"></div><div id="hover"></div>
    <div id="bottom"><div id="decision"></div><div id="panel"></div></div>
  </div>
  <div id="fx"><div id="rolled"></div><div id="cardfx"></div><div id="banner"></div><div id="floats"></div></div><div id="look"></div><div id="dialog"></div><div id="toasts"></div>`;

const decisions = createDecisions(app), dialogs = createDialogs(app), lobby = createLobby(app);

// ---------------------------------------------------------------- the table
await Promise.all(["20px 'Oranienbaum'", "20px 'Limelight'", "600 16px 'Josefin Sans'"].map((f) => document.fonts.load(f).catch(() => {})));
const stage = createStage($('stage'), app.prefs.quality);
const pieces = createPieces(stage);
const director = createDirector(stage, pieces, app);
app.director = director; app.stage = stage; app.pieces = pieces;
stage.paintScreens(false);
director.setMode('menu'); director.snap();
addEventListener('resize', () => stage.resize());

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.25, (now - last) / 1000); last = now;
  pieces.update(now, dt); director.update(dt); stage.render();
  tickClock();
}
app.frame = frame;
if (!window.MANUAL_FRAMES) stage.renderer.setAnimationLoop(frame);

// ---------------------------------------------------------------- session
app.member = (pid) => app.view.members.find((m) => m.pid === pid) || { name: app.shown?.players[pid]?.name || 'Player', color: '#999', id: 'x' };
app.name = (pid) => (pid === app.myPid ? 'You' : app.shown?.players[pid]?.name || app.member(pid).name);
app.cmd = (type, data) => app.session.cmd(type, data).catch((e) => app.toast(e.message, true));
let acting = false;
app.act = (action, quiet) => {
  if (acting && !quiet) return;
  if (!quiet) { acting = true; app.setHTML($('decision'), ''); }
  app.session.cmd('act', { action }).catch((e) => { app.toast(/^(illegal|not your)/.test(e.message) ? 'Too late, the table has moved on.' : e.message, true); }).finally(() => { if (!quiet) { acting = false; setTimeout(app.refreshDecision, 60); } });
};
app.sit = (session) => {
  app.session = session;
  app.feed = []; app.chat = []; app.unread = 0;
  session.on('update', receive).on('chat', (c) => { addChat(c); sayBubble(c); });
  session.on('kicked', (why) => { app.toast(why || 'The host removed you from the table.', true); standUp(); });
  session.on('status', (s) => { document.body.classList.toggle('offline', s === 'offline'); if (s === 'offline') app.toast('Connection lost. Trying to get back in.', true); });
  receive(session.view);
};
function standUp() {
  app.session = null; app.view = null; app.shown = null; app.me = null; app.myPid = null;
  director.clear(); director.lightsOff(); director.setMode('menu'); pieces.seatPlayers([]); pieces.setCasino(null); pieces.marks.set([]); pieces.setActive(null);
  dialogs.close(); app.setHTML($('fx').querySelector('#cardfx'), '');
  if (location.search) history.replaceState(null, '', location.pathname);
  app.refresh();
}
app.leave = () => { const s = app.session; standUp(); if (s) s.leave(); app.refresh(); };

function receive(v) {
  const prev = app.latest;
  app.latest = v;
  if (v.snapshot) { // first view, or back after a dropped connection: no animation, just the state
    director.clear();
    app.chat = []; app.feed = [];
    for (const e of v.history || []) logEvent(e, true);
    for (const c of v.chat || []) addChat(c, true);
    app.show(v);
    if (v.phase !== 'lobby') { app.enterGame(v); pieces.seatPlayers(v.members); director.lightsOn(); pieces.sync(app.shown, v.members); pieces.setCasino(app.shown.casino, v.members); if (app.shown.pending) { pieces.setActive(app.shown.pending.p); director.focusPlayer(app.shown.pending.p); } director.setMode('follow'); }
    app.refresh(); app.onIdle();
    return;
  }
  if (v.phase === 'lobby') { director.clear(); app.show(v); if (prev && prev.phase !== 'lobby') { director.lightsOff(); director.setMode('menu'); pieces.seatPlayers([]); pieces.marks.set([]); dialogs.close(); } app.refresh(); return; }
  if (prev && v.offers.some((o) => o.to === v.members.find((m) => m.id === v.you)?.pid && !o.accepted && !prev.offers.some((x) => x.id === o.id))) sound.play('offer');
  if (v.events.length || v.opening || !director.idle()) director.push(v);
  else { app.show(v); pieces.sync(app.shown, v.members); app.onIdle(); }
  if (Pacey(v.events)) app.clearDecision();
}
const Pacey = (events) => events.some((e) => !['bid', 'casinoBet', 'bjAct', 'note', 'mortgage', 'unmortgage', 'unbuild', 'build'].includes(e.t));
app.clearDecision = () => { if (!['auction', 'casinoHand', 'casinoBet'].includes(app.shown?.pending?.kind)) app.setHTML($('decision'), ''); };

app.show = (v) => { // the animations have caught up with view v
  app.view = v;
  app.me = v.members.find((m) => m.id === v.you) || null;
  app.myPid = app.me && app.me.pid !== null ? app.me.pid : null;
  app.shown = v.state ? View.unpackView(v.state) : null;
  app.deadline = v.deadline ? performance.now() + v.deadline : 0;
};
app.enterGame = () => {
  const far = app.myPid !== null && app.myPid % 2 === 1;
  director.setSide(far ? -1 : 1); pieces.setFlip(far); stage.paintScreens(far);
  if (director.state.mode === 'menu') director.setMode('follow');
  dialogs.close();
};
app.onIdle = () => {
  if (!app.view) return;
  app.refresh();
  const pd = app.shown?.pending;
  if (app.view.phase === 'over' && app.shown?.winner && dialogs.open?.kind !== 'end' && !app.endSeen) { app.endSeen = true; dialogs.show('end'); }
  if (app.view.phase === 'playing') app.endSeen = false;
  if (pd && pd.p === app.myPid && pd.sq) director.focusSquare(pd.sq);
  if (pd && pd.kind === 'debt' && pd.p === app.myPid && dialogs.open?.kind !== 'portfolio') dialogs.show('portfolio', { pid: app.myPid });
};

// ---------------------------------------------------------------- HUD
app.refresh = () => {
  const inGame = !!(app.view && app.view.phase !== 'lobby' && app.shown);
  $('hud').hidden = !inGame;
  document.body.classList.toggle('playing', inGame);
  app.setHTML($('front'), !app.view ? lobby.menu() : app.view.phase === 'lobby' ? lobby.lobby() : '');
  if (!inGame) { app.setHTML($('decision'), ''); dialogs.draw(); return; }
  app.setHTML($('topbar'), topbar()); app.setHTML($('players'), players()); app.setHTML($('panel'), panel()); app.setHTML($('cams'), cams());
  app.setHTML($('offers'), dialogs.offersHTML());
  document.body.classList.toggle('feedopen', app.prefs.feed);
  app.refreshDecision(); dialogs.draw();
};
app.refreshDecision = () => {
  if (!app.shown || !app.view || app.view.phase !== 'playing') { app.setHTML($('decision'), ''); pieces.marks.set([]); return; }
  const busy = !director.idle() && !['auction', 'casinoHand', 'casinoBet'].includes(app.shown.pending?.kind);
  app.setHTML($('decision'), busy || acting ? '' : decisions.render());
  const c = busy ? null : decisions.choices();
  pieces.marks.set(c ? c.ids.map((id) => ({ id, color: c.picked.includes(id) ? '#ffffff' : '#ffd35e', kind: c.picked.includes(id) ? 2 : 0 })) : app.shown.pending?.sq ? [{ id: app.shown.pending.sq, color: '#ffd35e' }] : []);
};
function topbar() {
  const s = app.shown, v = app.view, pd = s.pending, lim = s.options.roundLimit, rise = Calc.rentRise(s);
  const who = s.winner ? `${esc(app.name(s.winner.id))} won` : pd && pd.kind === 'auction' ? 'Auction' : app.myPid !== null && s.order[s.cur] === app.myPid ? 'Your turn' : `${esc(s.players[s.order[s.cur]].name)}'s turn`;
  return `<div class="tb"><span><small>Round</small><b>${Math.max(1, lim ? Math.min(lim, s.round) : s.round)}${lim ? ` of ${lim}` : ''}</b></span><span class="who"><b>${who}</b><em id="clock"></em></span><span><small>${innerWidth < 700 ? 'Pot' : 'Free Parking pot'}</small><b class="pot">${money(s.pot)}</b></span>${rise > 1 ? `<span title="Rents rise 10% a round from round ${s.options.risingRents}"><small>Rents</small><b>× ${rise.toFixed(1)}</b></span>` : ''}${v.solo ? '' : `<span><small>Table</small><b>${v.code}</b></span>`}</div>`;
}
function players() {
  const s = app.shown;
  return s.order.map((pid) => {
    const p = s.players[pid], m = app.member(pid), prog = Math.max(p.count123 / Model.WIN_PROPERTIES, ...p.streets.map((n, i) => n / Model.streetsOfBoard[i].length));
    const tags = `${p.jail ? icon('bars') : ''}${p.tickets ? `<span>${icon('bus')}${p.tickets}</span>` : ''}${p.held.jailFree.length ? icon('cuffs') : ''}${p.held.specialBoy.length || p.held.godfather.length ? icon('star') : ''}${m.auto ? '<span>auto</span>' : !m.ai && !m.connected ? '<span>away</span>' : ''}`;
    return `<button class="pl${s.order[s.cur] === pid && !s.winner ? ' cur' : ''}${p.bankrupt ? ' out' : ''}${pid === app.myPid ? ' me' : ''}" style="--c:${m.color}" data-do="player:${pid}" id="pl${pid}"><img src="${portraitURL(m)}" alt=""><div><b>${esc(p.name)}</b><strong>${p.bankrupt ? 'Bankrupt' : money(p.cash)}</strong><i class="bar" title="Closest instant win"><i style="width:${Math.min(100, prog * 100)}%"></i></i></div><aside><em>${Object.keys(p.owned).length}</em>${tags}</aside></button>`;
  }).join('') + (app.myPid === null && app.view.phase === 'playing' && app.me?.role !== 'banker' && app.view.members.some((m) => m.ai && m.pid !== null && !s.players[m.pid].bankrupt) ? `<div class="takeover"><small>You are watching. Take over an AI seat:</small>${app.view.members.filter((m) => m.ai && m.pid !== null && !s.players[m.pid].bankrupt).map((m) => btn(esc(m.name), `takeseat:${m.pid}`, 'mini')).join('')}</div>` : '');
}
function panel() {
  if (app.myPid === null) { return app.me?.role === 'banker' ? bankerPanel() : ''; }
  const s = app.shown, p = s.players[app.myPid], ids = Object.keys(p.owned);
  const n = (...k) => ids.filter((id) => k.includes(sq[id].kind)).length, mort = ids.filter((id) => s.props[id].mortgaged).length;
  const lv = ids.map((id) => s.props[id].lvl), houses = lv.filter((l) => l < 5).reduce((a, b) => a + b, 0);
  const held = Object.entries(p.held).flatMap(([k, v]) => v.map(() => k));
  const cat = (f, label, c) => `<button data-do="cat:${f}"><span>${label}</span><b>${c}</b></button>`;
  return `<div class="deco"><div class="nameplate" style="--c:${app.me.color}">${esc(p.name)}</div>
    <section class="bal"><small>Balance</small><strong>${money(p.cash)}</strong><small>Net worth</small><b>${money(Calc.netWorth(s, p))}</b></section>
    <section class="own"><small>Owned properties <em>${ids.length - mort} active${mort ? `, ${mort} mortgaged` : ''}</em></small>${cat('streets', 'Streets', n('street'))}${cat('services', 'Services', n('utility', 'cab', 'luxury'))}${cat('travel', 'Travel', n('rail', 'transit'))}${cat('resorts', 'Resorts', n('resort'))}</section>
    <section class="cards"><small>Cards</small><div>${held.map((k) => `<span class="mini-card">${HELD[k]}</span>`).join('') || '<span class="muted">None held</span>'}</div></section>
    <section class="stats"><p><small>Income on pass GO</small><b>${money(Calc.goPayout(s, p))}</b></p><p><small>Buildings</small><b>${houses} houses, ${lv.filter((l) => l === 5).length} hotels${lv.includes(6) ? `, ${lv.filter((l) => l === 6).length} towers` : ''}</b></p><p><small>Bus tickets</small><b>${p.tickets}</b></p></section></div>`;
}
function bankerPanel() {
  const s = app.shown;
  return `<div class="deco"><div class="nameplate" style="--c:#d9a93f">The Bank</div><section class="bal"><small>Free Parking pot</small><strong>${money(s.pot)}</strong><small>GO money paid out</small><b>${money(s.stats.goPaid)}</b></section><section class="stats"><p><small>Unsold properties</small><b>${Object.values(s.props).filter((p) => p.owner === null).length} of 311</b></p><p><small>Bus tickets left</small><b>${s.tickets}</b></p><p><small>Rent paid so far</small><b>${money(s.stats.rentPaid)}</b></p></section></div>`;
}
function cams() {
  const m = director.state.mode, b = director.state.board;
  const c = (k, l, t) => `<button class="${m === k && b === null ? 'on' : ''}" data-do="cam:${k}" title="${t}">${l}</button>`;
  return `<div>${c('follow', 'Follow', 'Follow the action (F)')}${app.myPid !== null || app.me?.role === 'banker' ? c('seat', 'Seat', 'Look from your chair (V)') : ''}${c('top', 'Top', 'Look straight down (T)')}${c('free', 'Free', 'Drag to look around (G)')}</div><div>${BOARD_NAMES.map((n, i) => `<button class="${m === 'top' && b === i ? 'on' : ''}" style="--c:${BOARD_COLORS[i]}" data-do="board:${i}" title="${n} (${i + 1})">${i < 3 ? i + 1 : n}</button>`).join('')}</div>
    <div><button data-do="feed" class="${app.prefs.feed ? 'on' : ''}" title="Log and chat">${icon('chat')}${app.unread && !app.prefs.feed ? `<em>${app.unread}</em>` : ''}</button><button data-do="mute" title="Sound">${icon(app.prefs.volume ? 'sound' : 'mute')}</button><button data-do="rules" title="Rulebook">${icon('book')}</button><button data-do="settings" title="Settings">${icon('gear')}</button></div>`;
}
function tickClock() {
  const el = $('clock');
  if (!el) return;
  const left = app.deadline ? Math.ceil((app.deadline - performance.now()) / 1000) : 0;
  const t = left > 0 && director.idle() ? `${left}s` : '';
  if (el.textContent !== t) { el.textContent = t; el.classList.toggle('hot', left <= 5); }
}

// ---------------------------------------------------------------- log and chat
const nm = (x) => (typeof x === 'number' ? `<b style="color:${app.latest.members.find((m) => m.pid === x)?.color || '#fff'}">${x === (app.latest.members.find((m) => m.id === app.latest.you)?.pid ?? -1) ? 'You' : esc(app.latest.members.find((m) => m.pid === x)?.name || 'Player')}</b>` : x === 'pot' ? 'the pot' : 'the Bank');
const place = (id) => `<button class="lk" data-do="look:${id}">${esc(sq[id].name)}</button>`;
const list = (o) => [o.cash ? money(o.cash) : '', ...o.sqs.map(place), o.tickets ? `${o.tickets} bus tickets` : '', ...Object.entries(o.held || {}).filter(([, n]) => n).map(([k]) => HELD[k])].filter(Boolean).join(', ') || 'nothing';
const LOG = {
  roll: (e) => `${nm(e.p)} rolled ${e.a} + ${e.b}${e.face && e.face !== 'blank' ? ` and ${e.face === 'mr' ? 'Mr. Monopoly' : e.face === 'bus' ? 'the Bus' : e.face}` : ''}`,
  cash: (e) => (e.why.startsWith('Bought') || e.why.startsWith('Auction') || e.why === 'Trade' ? null : typeof e.from === 'number' ? `${nm(e.from)} paid ${nm(e.to)} ${money(e.amt)}${e.why ? `, ${esc(e.why.toLowerCase().startsWith('rent: ') ? 'rent on ' + e.why.slice(6) : e.why.toLowerCase())}` : ''}` : `${nm(e.to)} got ${money(e.amt)}${e.why ? `, ${esc(e.why === e.why.toUpperCase() ? e.why : e.why.replace('Pay Day', 'Pay Day '))}` : ''}`),
  buy: (e) => `${nm(e.p)} bought ${place(e.sq)} for ${money(e.amt)}`, sold: (e) => (e.p === null ? `Nobody bid on ${place(e.sq)}` : `${nm(e.p)} won ${place(e.sq)} for ${money(e.amt)}`),
  build: (e) => `${nm(e.p)} built ${e.lvl === 6 ? 'a skyscraper' : e.lvl === 5 ? 'a hotel' : e.depot ? 'a depot' : e.upgraded ? 'an upgrade' : 'a house'} on ${place(e.sq)}`, unbuild: (e) => `${nm(e.p)} sold a building on ${place(e.sq)}`,
  mortgage: (e) => `${nm(e.p)} mortgaged ${place(e.sq)}`, unmortgage: (e) => `${nm(e.p)} lifted the mortgage on ${place(e.sq)}`, card: (e) => `${nm(e.p)} drew <i>${esc(e.title)}</i>`,
  spin: (e) => `${nm(e.p)} flew to ${BOARD_NAMES[e.dest]}`, jail: (e) => `${nm(e.p)} went to jail`, release: (e) => `${nm(e.p)} got out of jail`, auction: (e) => `${place(e.sq)} goes to auction`, bankrupt: (e) => `${nm(e.p)} went bankrupt`,
  trade: (e) => `${nm(e.from)} traded ${list(e.give)} to ${nm(e.to)} for ${list(e.get)}`, blocked: (e) => `${nm(e.p)} dodged it: ${esc(e.what)}`, casinoOpen: (e) => `${nm(e.p)} sat down to play ${e.game}`, casinoSeat: (e) => `${nm(e.p)} joined the table`,
  roulette: (e) => `The ball lands on ${e.number}`, win: (e) => `${nm(e.p)} won the game`, ticket: (e) => `${nm(e.p)} took a bus ticket`,
};
function logEvent(e, quiet) {
  const f = LOG[e.t], h = f && f(e);
  if (!h) return;
  app.feed.push(`<p>${h}</p>`);
  if (app.feed.length > 260) app.feed.splice(0, 60);
  if (!quiet) drawFeed();
}
app.log = (e) => logEvent(e);
function addChat(c, quiet) {
  const m = app.latest?.members.find((x) => x.pid === c.pid && c.pid !== null);
  app.feed.push(c.name ? `<p class="say"><b style="color:${m ? m.color : '#f1d48a'}">${esc(c.name)}</b> ${esc(c.text)}</p>` : `<p class="sys">${esc(c.text)}</p>`);
  if (!quiet) { if (!app.prefs.feed && c.name) { app.unread++; if (app.shown) app.setHTML($('cams'), cams()); } drawFeed(); }
}
function drawFeed() { const el = $('feedlist'), stick = el.scrollHeight - el.scrollTop - el.clientHeight < 60; app.setHTML(el, app.feed.join('')); if (stick) el.scrollTop = el.scrollHeight; }
function sayBubble(c) {
  const row = c.pid !== null && $('pl' + c.pid);
  if (!row) return;
  const r = row.getBoundingClientRect(), b = document.createElement('div');
  b.className = 'bubble'; b.textContent = c.text; b.style.top = `${r.top + r.height / 2}px`; b.style.left = `${r.right + 12}px`;
  $('floats').append(b); setTimeout(() => b.remove(), 2400 + c.text.length * 45);
}

// ---------------------------------------------------------------- moments
app.toast = (text, bad) => { const t = document.createElement('div'); t.className = `toast${bad ? ' bad' : ''}`; t.textContent = text; $('toasts').append(t); setTimeout(() => t.remove(), 4200); };
let bannerT;
app.banner = (text, small) => { const b = $('banner'); b.textContent = text; b.className = small ? 'on small' : 'on'; clearTimeout(bannerT); bannerT = setTimeout(() => { b.className = ''; }, 2100); };
app.float = (text, why, cls) => { const f = document.createElement('div'); f.className = `float ${cls}`; f.innerHTML = `<b>${esc(text)}</b><small>${esc(why)}</small>`; $('floats').append(f); setTimeout(() => f.remove(), 2300); };
let rollT;
app.showRoll = (e) => {
  const face = e.face === undefined ? '' : { mr: 'Mr. Monopoly', bus: 'Bus', blank: '' }[e.face] ?? `+ ${e.face}`;
  const pip = Number(e.face) || 0, dbl = e.a === e.b;
  $('rolled').innerHTML = `<b>${e.a + e.b + pip}</b><span>${e.a} + ${e.b} ${face}${dbl ? `<em>${pip === e.a ? 'Triple!' : 'Doubles!'}</em>` : ''}</span>`;
  $('rolled').className = 'on'; clearTimeout(rollT); rollT = setTimeout(() => { $('rolled').className = ''; }, 1900);
};
app.showCard = (e, ms) => {
  const [name, color, ic] = DECKS[e.deck] || DECKS.chance;
  $('cardfx').innerHTML = `<div class="flip" style="--c:${color};--ms:${ms}ms"><div class="back">${icon(ic)}<span>${name}</span></div><div class="front"><small>${name} · ${esc(app.name(e.p))}</small><h3>${esc(e.title)}</h3><p>${esc(e.text)}</p>${e.held ? '<em>Kept until used</em>' : ''}</div></div>`;
  setTimeout(() => { $('cardfx').innerHTML = ''; }, ms);
};
app.showSpin = (e, ms) => {
  const d = [0, 1, 2, 3].filter((b) => b !== e.from), i = d.indexOf(e.dest), turn = 360 * 5 - (i * 120 + 60);
  $('cardfx').innerHTML = `<div class="spinner"><div class="wheel" style="--to:${turn}deg;--ms:${ms * 0.72}ms;background:conic-gradient(${d.map((b, k) => `${BOARD_COLORS[b]} ${k * 120}deg ${(k + 1) * 120}deg`).join(',')})">${d.map((b, k) => `<span style="transform:rotate(${k * 120 + 60}deg)"><b>${BOARD_NAMES[b]}</b></span>`).join('')}</div><i></i><p>${esc(app.name(e.p))} at the airport</p></div>`;
  setTimeout(() => app.banner(`Flying to ${BOARD_NAMES[e.dest]}`), ms * 0.75);
  setTimeout(() => { $('cardfx').innerHTML = ''; }, ms);
};
app.showCasino = (x) => {
  const el = $('rolled');
  clearTimeout(rollT);
  const res = (r) => r.map((q) => `<span class="${q.net > 0 ? 'good' : q.net < 0 ? 'bad' : ''}">${esc(app.name(q.p))} ${q.net > 0 ? '+' : ''}${money(q.net)}</span>`).join('');
  if (x?.roulette) { const n = x.roulette.number, red = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36].includes(n); el.innerHTML = `<b class="ball ${n === 0 ? 'zero' : red ? 'red' : 'black'}">${n}</b>${res(x.roulette.results)}`; } else if (x?.blackjack) { const b = x.blackjack; el.innerHTML = `<b>${b.value > 21 ? 'Dealer busts' : `Dealer ${b.value}`}</b><span class="fan">${b.dealer.map(decisions.cardFace).join('')}</span>${res(b.results)}`; } else { el.className = ''; return; }
  el.className = 'on casino'; rollT = setTimeout(() => { el.className = ''; }, 3200);
};

// ---------------------------------------------------------------- looking at squares
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -SY - 0.05), hit = new THREE.Vector3(), ptr = new THREE.Vector2();
function squareUnder(ev) {
  ptr.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ptr, stage.camera);
  if (!ray.ray.intersectPlane(plane, hit)) return null;
  return squareAt(...cellOf(hit));
}
app.focus = (id) => { if (director.state.mode === 'follow') director.focusSquare(id); else if (director.state.mode === 'top') setCam('top', sq[id].board); };
app.look = (id) => { if (!id) { app.setHTML($('look'), ''); return; } app.setHTML($('look'), `<div class="lookbox"><button class="x" data-do="unlook" aria-label="Close">×</button>${deedHTML(id, app.shown, app.view.members)}</div>`); };
let hoverId = null, downAt = null;
const canvas = $('stage');
canvas.addEventListener('pointermove', (ev) => {
  if (!app.shown || coarse) return;
  const id = ev.buttons ? null : squareUnder(ev);
  if (id !== hoverId) { hoverId = id; app.setHTML($('hover'), id ? deedHTML(id, app.shown, app.view.members, { small: true }) : ''); const c = decisions.choices(); canvas.style.cursor = id ? (c && c.ids.includes(id) ? 'pointer' : 'help') : ''; }
  if (id) { const h = $('hover'), w = 250; h.style.transform = `translate(${Math.min(ev.clientX + 18, innerWidth - w - 10)}px, ${Math.max(8, Math.min(ev.clientY - 40, innerHeight - h.offsetHeight - 12))}px)`; }
});
canvas.addEventListener('pointerleave', () => { hoverId = null; app.setHTML($('hover'), ''); });
canvas.addEventListener('pointerdown', (ev) => { downAt = [ev.clientX, ev.clientY]; });
canvas.addEventListener('pointerup', (ev) => {
  if (!app.shown || !downAt || Math.hypot(ev.clientX - downAt[0], ev.clientY - downAt[1]) > 6) return;
  const id = squareUnder(ev);
  if (id && director.idle() && decisions.togglePick(id)) return;
  app.look(id);
});
canvas.addEventListener('wheel', (ev) => { if (director.state.mode === 'follow') { director.userZoom(ev.deltaY); } }, { passive: true });

// ---------------------------------------------------------------- input
function setCam(mode, board = null) { director.setMode(mode, board); app.refresh(); }
function handle(name, arg, ev) {
  switch (name) {
    case 'leave': app.leave(); return;
    case 'cam': setCam(arg); return;
    case 'board': setCam('top', Number(arg)); return;
    case 'look': app.focus(arg); app.look(arg); return;
    case 'unlook': app.look(null); return;
    case 'feed': app.prefs.feed = !app.prefs.feed; app.unread = 0; app.savePrefs(); app.refresh(); drawFeed(); return;
    case 'mute': app.prefs.volume = app.prefs.volume ? 0 : 0.6; sound.setVolume(app.prefs.volume); app.savePrefs(); app.refresh(); return;
    case 'volume': app.prefs.volume = Number(arg); sound.setVolume(app.prefs.volume); app.savePrefs(); dialogs.draw(); app.refresh(); return;
    case 'quality': if (arg === app.prefs.quality) return; app.prefs.quality = arg; app.savePrefs(); if (app.session?.solo) app.session.leave(); location.reload(); return;
    case 'autoset': app.cmd('auto', { on: arg === '1' }); dialogs.close(); return;
    case 'autooff': app.cmd('auto', { on: false }); return;
    case 'again': app.cmd('again'); dialogs.close(); return;
    case 'hammer': app.cmd('hammer'); return;
    case 'takeseat': app.cmd('takeSeat', { pid: Number(arg) }); return;
    case 'cat': dialogs.show('portfolio', { pid: app.myPid, filter: arg }); return;
    case 'bankrupt': if (confirmTwice(ev.target)) app.act({ type: 'bankrupt' }); return;
    default: decisions.handle(name, arg) || dialogs.handle(name, arg, ev) || lobby.handle(name, arg);
  }
}
let sure = 0;
function confirmTwice(b) { if (Date.now() - sure < 4000) { sure = 0; return true; } sure = Date.now(); b.textContent = 'Press again to give up'; return false; }
document.addEventListener('click', (ev) => {
  sound.unlock(); sound.setVolume(app.prefs.volume);
  const el = ev.target.closest('[data-do]');
  if (!el || el.disabled) return;
  const d = el.dataset.do, i = d.indexOf(':');
  handle(i < 0 ? d : d.slice(0, i), i < 0 ? undefined : d.slice(i + 1), ev);
});
document.addEventListener('input', (ev) => { decisions.input(ev.target) || dialogs.input(ev.target); });
document.addEventListener('change', (ev) => { lobby.change(ev.target); });
document.addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (ev.target.dataset.form === 'chat') { const t = $('chatbox').value.trim(); if (t) app.cmd('chat', { text: t }); $('chatbox').value = ''; $('chatbox').blur(); return; }
  lobby.submit(ev.target);
});
document.addEventListener('pointerover', (ev) => { const el = ev.target.closest?.('[data-sq]'); if (el && app.shown && !coarse && el.dataset.sq !== hoverId && director.state.mode === 'follow' && director.idle() && ev.target.closest('#decision')) director.focusSquare(el.dataset.sq); });
document.addEventListener('keydown', (ev) => {
  if (/INPUT|SELECT|TEXTAREA/.test(ev.target.tagName)) { if (ev.key === 'Escape') ev.target.blur(); else if (ev.key === 'Enter' && ev.target.id === 'bidamt') handle('bidamt'); return; }
  if (ev.key === 'Escape') { if (dialogs.open) handle('close'); else app.look(null); return; }
  if (!app.shown || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const k = ev.key.toLowerCase();
  if (k === ' ') { ev.preventDefault(); if (dialogs.open || ev.repeat || !director.idle() || acting || app.me?.auto) return; const a = decisions.spaceAction(); if (a) app.act({ type: a }); } else if (k === 'f') setCam('follow'); else if (k === 'v') setCam('seat'); else if (k === 't') setCam('top'); else if (k === 'g') setCam('free');
  else if (k >= '1' && k <= '5') setCam('top', Number(k) - 1); else if (k === 'p' && app.myPid !== null) handle('manage'); else if (k === 'x' && app.myPid !== null) handle('trade');
  else if (k === 'enter') { if (!app.prefs.feed) handle('feed'); $('chatbox').focus(); ev.preventDefault(); }
});
addEventListener('beforeunload', () => { if (app.session?.solo) app.session.leave(); });

app.refresh();
document.body.classList.add('ready');
export { app, Engine, RoomLib, squareColor };
