import * as THREE from 'three';
import { BOARD } from './board.js';
import {
  START_MONEY, JAIL_FINE, JAIL_TILE, BUS_TICKETS_TOTAL, SPEED_FACES, CARDS,
  goPayout, taxAmount, rentFor, nextOfType, isProperty, mortgageValue, groupTiles,
} from './rules.js';
import {
  renderer, scene, camera, controls, tilePos, TILE_Y, COLORS, animateDice, tween, ease, sleep, buildSeats, drawScreen, drawBank,
  swipeCard, makeToken, setHolo, camState, setCamMode, frame, seatInfo, tokenGroup,
} from './room.js';

document.body.prepend(renderer.domElement);
const $ = (id) => document.getElementById(id);
const AUTO = new URLSearchParams(location.search).has('auto');
const money = (n) => '$' + n.toLocaleString('sv-SE');

// ---------- state ----------
const S = { players: [], cur: 0, view: 0, owners: [], mortgaged: [], pot: 0, bankPaid: 0, busLeft: BUS_TICKETS_TOTAL, deck: [], over: false, last: [0, 0, 0] };
let pending = null; // { options, res }

// ---------- HUD ----------
const setMsg = (t) => { $('msg').textContent = t; };
function choose(msg, options) {
  setMsg(msg);
  const box = $('choices'); box.innerHTML = '';
  return new Promise((res) => {
    const done = (i) => { box.innerHTML = ''; pending = null; res(i); };
    options.forEach((o, i) => {
      const b = document.createElement('button'); b.textContent = o; if (i > 0) b.className = 'alt';
      b.addEventListener('click', () => done(i)); box.appendChild(b);
    });
    pending = { options, done };
    if (AUTO) setTimeout(() => { if (pending && pending.done === done) done(Math.random() < 0.7 ? 0 : Math.floor(Math.random() * options.length)); }, 120);
  });
}
function log(t) {
  const d = document.createElement('div'); d.textContent = t; const l = $('ledger'); l.prepend(d);
  while (l.children.length > 40) l.lastChild.remove();
}
const ownedBy = (pi) => BOARD.map((t, i) => i).filter((i) => S.owners[i] === pi);
const propSummary = (p) => `${ownedBy(p.index).length} fastigheter` + (p.bus ? ` · ${p.bus} bussbiljett` : '') + (p.goojf ? ` · ${p.goojf} frikort` : '');

function refresh() {
  S.players.forEach((p) => drawScreen(p, propSummary(p) + (p.inJail ? ' · FÄNGELSE' : '')));
  drawBank(S.pot, S.bankPaid);
  const pl = $('players'); pl.innerHTML = '';
  S.players.forEach((p, i) => {
    const d = document.createElement('div'); d.className = 'pl' + (i === S.cur ? ' cur' : '') + (i === S.view ? ' view' : '');
    d.style.borderColor = p.color; d.textContent = `${p.name}: ${p.alive ? money(p.money) : 'ute'} · ${ownedBy(i).length} st`;
    d.addEventListener('click', () => { S.view = i; refresh(); }); pl.appendChild(d);
  });
  renderPanel();
}
function renderPanel() {
  const p = S.players[S.view]; const el = $('panel'); if (!p) { el.innerHTML = ''; return; }
  const mine = S.view === S.cur && !S.over;
  el.innerHTML = `<h3 style="color:${p.color}">${p.name}</h3><div class="bal">${p.alive ? money(p.money) : 'Ute ur spelet'}</div>
    <div>Kort: 🎟 ${p.bus} bussbiljett · 🗝 ${p.goojf} frikort · ${p.grants} bidrag</div><div>Start-peng: ${money(goPayout(p, S.owners))}</div><hr style="border-color:#2a2a3a">`;
  ownedBy(p.index).forEach((i) => {
    const t = BOARD[i]; const row = document.createElement('div'); row.className = 'prop';
    const nm = document.createElement('span'); nm.textContent = (S.mortgaged[i] ? '🔒 ' : '') + t.name;
    nm.style.borderLeft = `6px solid ${t.color}`; nm.style.paddingLeft = '4px'; row.appendChild(nm);
    if (mine && pending) {
      const b = document.createElement('button'); b.className = 'alt'; b.textContent = S.mortgaged[i] ? `Lös ${money(Math.round(mortgageValue(t) * 1.1))}` : `Pantsätt +${money(mortgageValue(t))}`;
      b.addEventListener('click', () => toggleMortgage(i)); row.appendChild(b);
    }
    el.appendChild(row);
  });
}
function toggleMortgage(i) {
  const p = S.players[S.cur], t = BOARD[i];
  if (S.mortgaged[i]) { const cost = Math.round(mortgageValue(t) * 1.1); if (p.money < cost) { setMsg('Inte råd att lösa.'); return; } tx(p.index, 'bank', cost, `Löser ${t.name}`); S.mortgaged[i] = false; }
  else { if (groupTiles(t.group || '').length === 0 && t.type === 'prop') return; tx('bank', p.index, mortgageValue(t), `Pantsätter ${t.name}`); S.mortgaged[i] = true; }
  setHolo(i, S.players[S.owners[i]].color, S.mortgaged[i]); refresh();
}

// ---------- money ----------
function name(e) { return e === 'bank' ? 'Banken' : e === 'pot' ? 'Gratis parkering' : S.players[e].name; }
function tx(from, to, amount, reason) {
  if (amount <= 0) return Promise.resolve();
  if (typeof from === 'number') S.players[from].money -= amount; else if (from === 'pot') S.pot -= amount; else if (from === 'bank') S.bankPaid += amount;
  if (typeof to === 'number') S.players[to].money += amount; else if (to === 'pot') S.pot += amount; else if (to === 'bank') S.bankPaid -= amount;
  log(`${name(from)} → ${name(to)}: ${money(amount)} (${reason})`);
  refresh();
  const payer = typeof from === 'number' ? from : typeof to === 'number' ? to : null;
  return payer == null ? sleep(150) : swipeCard(payer, typeof from === 'number' ? to : from, S.players);
}
// Pay `amount` from player `pi` to `to`. Handles debt (mortgage / bankruptcy). Returns false if the payer went bankrupt.
async function pay(pi, to, amount, reason) {
  const p = S.players[pi]; if (amount <= 0) return true;
  while (p.money < amount) {
    const need = amount - p.money; const mortg = ownedBy(pi).filter((i) => !S.mortgaged[i]);
    setMsg(`${p.name} saknar ${money(need)} för: ${reason}`);
    const opts = mortg.length ? ['Pantsätt automatiskt', 'Gå i konkurs'] : ['Gå i konkurs'];
    const c = await choose(`${p.name} saknar ${money(need)} för: ${reason}. Pantsätt via panelen eller välj.`, opts);
    if (mortg.length && c === 0) {
      for (const i of mortg.sort((a, b) => BOARD[b].price - BOARD[a].price)) {
        if (p.money >= amount) break; S.mortgaged[i] = true; await tx('bank', pi, mortgageValue(BOARD[i]), `Pantsätter ${BOARD[i].name}`); setHolo(i, p.color, true);
      }
    } else { await bankrupt(pi, to); return false; }
  }
  await tx(pi, to, amount, reason); return true;
}
async function bankrupt(pi, creditor) {
  const p = S.players[pi]; setMsg(`${p.name} är pank och åker ur spelet!`); log(`${p.name} gick i konkurs`);
  const cash = Math.max(0, p.money);
  if (typeof creditor === 'number') { S.players[creditor].money += cash; } else if (creditor === 'pot') S.pot += cash; else S.bankPaid -= cash;
  p.money = 0;
  ownedBy(pi).forEach((i) => { if (typeof creditor === 'number') { S.owners[i] = creditor; setHolo(i, S.players[creditor].color, S.mortgaged[i]); } else { S.owners[i] = null; S.mortgaged[i] = false; setHolo(i, null); } });
  if (typeof creditor === 'number') { S.players[creditor].goojf += p.goojf; S.players[creditor].bus += p.bus; } else S.busLeft += p.bus;
  p.goojf = 0; p.bus = 0; p.alive = false; p.token.visible = false; p.avatar.visible = false;
  refresh(); await sleep(1500);
  const alive = S.players.filter((x) => x.alive); if (alive.length <= 1) finish(alive[0]);
}
function finish(winner) {
  S.over = true; $('choices').innerHTML = ''; pending = null;
  const w = winner || [...S.players].sort((a, b) => netWorth(b) - netWorth(a))[0];
  setMsg(`${w.name} vinner! 🎉 (ladda om för nytt spel)`); log(`${w.name} vinner spelet`);
}
const netWorth = (p) => p.money + ownedBy(p.index).reduce((s, i) => s + (S.mortgaged[i] ? 0 : BOARD[i].price), 0);

// ---------- movement ----------
function tokenPos(p, tile) { const a = (p.index / S.players.length) * Math.PI * 2; return tilePos(tile).add(new THREE.Vector3(Math.cos(a) * 0.28, 0.08, Math.sin(a) * 0.28)); }
async function hop(p, from, to) {
  const a = tokenPos(p, from), b = tokenPos(p, to);
  await tween(240, (k) => { p.token.position.lerpVectors(a, b, k); p.token.position.y += Math.sin(k * Math.PI) * 0.6; });
}
async function moveBy(p, steps) {
  for (let s = 0; s < steps; s++) {
    const next = (p.pos + 1) % BOARD.length; await hop(p, p.pos, next); p.pos = next;
    if (next === 0) await passGo(p, 1);
  }
}
async function passGo(p, factor) {
  const amt = Math.round(goPayout(p, S.owners) * factor);
  setMsg(`${p.name} får Start-peng ${money(amt)}`); await tx('bank', p.index, amt, factor < 1 ? 'Start-peng (50% efter fängelse)' : 'Start-peng');
}
async function flyTo(p, to, dur = 700) {
  const a = p.token.position.clone(), b = tokenPos(p, to);
  await tween(dur, (k) => { p.token.position.lerpVectors(a, b, ease(k)); p.token.position.y += Math.sin(k * Math.PI) * 3; }); p.pos = to;
}
async function moveForwardTo(p, target) { await moveBy(p, (target - p.pos + BOARD.length) % BOARD.length || BOARD.length); }
async function goToJail(p) {
  setMsg(`${p.name} åker i fängelse!`); await sleep(500); await flyTo(p, JAIL_TILE); p.inJail = true; p.jailTurns = 0; p.endTurn = true;
}
async function release(p, why) {
  p.inJail = false; p.jailTurns = 0; log(`${p.name} lämnar fängelset (${why})`);
  await flyTo(p, 0); await passGo(p, 0.5); p.endTurn = true;
}

// ---------- space resolution ----------
function holdBus(p) { if (S.busLeft > 0) { S.busLeft--; p.bus++; log(`${p.name} tar en bussbiljett`); refresh(); return true; } return false; }
async function landOn(p, diceTotal) {
  const t = BOARD[p.pos];
  if (isProperty(t)) {
    const o = S.owners[p.pos];
    if (o == null) {
      if (p.money >= t.price) {
        const c = await choose(`${p.name} landar på ${t.name} (${money(t.price)}). Köpa?`, [`Köp för ${money(t.price)}`, 'Nej, auktion']);
        if (c === 0) { await tx(p.index, 'bank', t.price, `Köper ${t.name}`); setOwner(p.pos, p.index); } else await auction(p.pos);
      } else { setMsg(`${p.name} har inte råd med ${t.name}. Auktion!`); await sleep(800); await auction(p.pos); }
    } else if (o !== p.index) {
      const rent = rentFor(p.pos, S.owners, S.mortgaged, diceTotal);
      if (rent) { setMsg(`${p.name} betalar ${money(rent)} i hyra till ${S.players[o].name}.`); await pay(p.index, o, rent, `Hyra ${t.name}`); }
      else setMsg(`${t.name} är pantsatt. Ingen hyra.`);
    } else setMsg(`${p.name} äger redan ${t.name}.`);
  } else if (t.type === 'tax') {
    const amt = taxAmount(t, goPayout(p, S.owners)); setMsg(`${t.name}: betala ${money(amt)} till Gratis parkering.`); await pay(p.index, 'pot', amt, t.name);
  } else if (t.type === 'chance' || t.type === 'chest') await drawCard(p);
  else if (t.type === 'busticket') { setMsg(holdBus(p) ? `${p.name} tar en bussbiljett.` : 'Inga biljetter kvar.'); await sleep(900); }
  else if (t.type === 'birthday') {
    const c = await choose(`${p.name}: Födelsedagspresent! Ta $250 eller en bussbiljett?`, ['Ta $250', 'Ta bussbiljett']);
    if (c === 0 || !holdBus(p)) await tx('bank', p.index, 250, 'Födelsedagspresent');
  } else if (t.type === 'goto') await goToJail(p);
  else if (t.type === 'parking') { setMsg(`${p.name} vinner potten ${money(S.pot)}!`); const amt = S.pot; await tx('pot', p.index, amt, 'Gratis parkering'); }
  else setMsg(`${p.name} är på ${t.name}.`);
  refresh();
}
function setOwner(i, pi) { S.owners[i] = pi; S.mortgaged[i] = false; setHolo(i, S.players[pi].color, false); refresh(); }

async function auction(i) {
  const t = BOARD[i]; let bid = 0, bidder = null; let active = S.players.filter((x) => x.alive).map((x) => x.index);
  let turn = 0;
  while (active.length > 1 || (active.length === 1 && bidder == null && bid === 0 && false)) {
    const pi = active[turn % active.length]; const p = S.players[pi];
    if (bidder === pi) break;
    const raise = [bid + 10, bid + 50].filter((v) => v <= p.money);
    if (!raise.length) { active = active.filter((x) => x !== pi); continue; }
    const c = await choose(`Auktion på ${t.name}: ${bidder != null ? `högsta bud ${money(bid)} (${S.players[bidder].name})` : 'inga bud'}. ${p.name}?`, [...raise.map((v) => `Bjud ${money(v)}`), 'Passa']);
    if (c < raise.length) { bid = raise[c]; bidder = pi; turn++; }
    else { active = active.filter((x) => x !== pi); }
    if (active.length <= 1) break;
  }
  if (bidder != null && S.players[bidder].money >= bid) { setMsg(`${S.players[bidder].name} vinner auktionen för ${money(bid)}.`); await tx(bidder, 'bank', bid, `Auktion ${t.name}`); setOwner(i, bidder); }
  else { setMsg(`Ingen köpte ${t.name}.`); await sleep(700); }
}

// ---------- cards ----------
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
async function drawCard(p) {
  if (!S.deck.length) S.deck = shuffle(CARDS.map((_, i) => i));
  const c = CARDS[S.deck.pop()]; await choose(`${BOARD[p.pos].name}: ${c.text}`, ['OK']);
  switch (c.fx) {
    case 'bank+': await tx('bank', p.index, c.n, 'Kort'); break;
    case 'pot-': await pay(p.index, 'pot', c.n, 'Böter (kort)'); break;
    case 'payEach': for (const o of S.players.filter((x) => x.alive && x !== p)) { if (!p.alive) break; await pay(p.index, o.index, c.n, 'Kort'); } break;
    case 'eachPay': for (const o of S.players.filter((x) => x.alive && x !== p)) await pay(o.index, p.index, c.n, 'Kort'); break;
    case 'goto': await moveForwardTo(p, c.n); await landOn(p, 0); break;
    case 'nearestStation': await moveForwardTo(p, nextOfType(p.pos, (t) => t.type === 'station')); await landOn(p, 0); break;
    case 'jail': await goToJail(p); break;
    case 'goojf': p.goojf++; break;
    case 'bus': holdBus(p); break;
    case 'jackpot': { const a = S.pot; await tx('pot', p.index, a, 'Jackpot'); break; }
    case 'grant': p.grants++; break;
  }
  refresh();
}

// ---------- turn ----------
const rnd6 = () => 1 + Math.floor(Math.random() * 6);
async function turn(p) {
  p.endTurn = false; let doubles = 0;
  S.view = p.index; camState.viewer = p.index; refresh();
  S.players.forEach((q) => { if (q.avatar) q.avatar.visible = !(camState.mode === 'seat' && q === p) && q.alive; });
  while (p.alive && !S.over && !p.endTurn) {
    const opts = ['🎲 Kasta tärningar'], acts = ['roll'];
    if (p.inJail) { opts.push(`Betala ${money(JAIL_FINE)} böter`); acts.push('fine'); if (p.goojf) { opts.push('Använd frikort'); acts.push('card'); } }
    else if (p.bus > 0) { opts.push(`Bussbiljett (${p.bus})`); acts.push('bus'); }
    const c = acts[await choose(p.inJail ? `${p.name} sitter i fängelse (försök ${p.jailTurns + 1}/3). Slå dubbelt för att komma ut.` : `${p.name}s tur. Kasta tärningarna!`, opts)];
    if (c === 'fine') { if (await pay(p.index, 'pot', JAIL_FINE, 'Fängelsebot')) await release(p, 'böter'); continue; }
    if (c === 'card') { p.goojf--; await release(p, 'frikort'); continue; }
    if (c === 'bus') { const n = await choose('Bussbiljett: hur många rutor framåt?', [...Array.from({ length: 12 }, (_, i) => String(i + 1)), 'Avbryt']); if (n < 12) { p.bus--; S.busLeft++; await moveBy(p, n + 1); await landOn(p, n + 1); } continue; }
    // roll
    const seat = seatInfo(p.index);
    const w1 = rnd6(), w2 = rnd6(), sv = rnd6(), sp = SPEED_FACES[sv - 1];
    if (p.inJail) {
      await animateDice([w1, w2, sv], new THREE.Vector3(seat.x, TILE_Y + 2.4, seat.side * 7), [true, true, false]);
      if (w1 === w2) { setMsg(`${p.name} slog dubbelt (${w1}) och går ut!`); await sleep(700); await release(p, 'dubbelt'); }
      else { p.jailTurns++; if (p.jailTurns >= 3) { setMsg('Tredje försöket misslyckades: bot.'); if (await pay(p.index, 'pot', JAIL_FINE, 'Fängelsebot')) await release(p, 'böter'); } else { setMsg(`${p.name} slog ${w1}+${w2}. Ingen dubbel.`); await sleep(800); p.endTurn = true; } }
      continue;
    }
    setMsg(`${p.name} kastar…`);
    await animateDice([w1, w2, sv], new THREE.Vector3(seat.x, TILE_Y + 2.4, seat.side * 7));
    const isD = w1 === w2; if (isD) doubles++; else doubles = 0;
    const steps = w1 + w2 + (typeof sp === 'number' ? sp : 0);
    const spTxt = sp === 'M' ? ' + Mr. Monopoly' : sp === 'B' ? ' + Buss' : typeof sp === 'number' && sp > 0 ? ` + ${sp}` : ' (blank)';
    setMsg(`${p.name} slog ${w1} + ${w2}${spTxt} = ${steps}${isD ? ' (dubbelt!)' : ''}`); await sleep(700);
    if (isD && doubles >= 4) { await goToJail(p); break; }
    await moveBy(p, steps); await landOn(p, w1 + w2);
    if (!p.alive || p.endTurn || S.over) break;
    if (sp === 'B') {
      const b = await choose('Bussen: ta en bussbiljett eller åk till nästa Chans/Allmänning?', ['Ta bussbiljett', 'Åk till nästa Chans/Allmänning']);
      if (b === 0 && holdBus(p)) { /* kept for later */ } else { await moveForwardTo(p, nextOfType(p.pos, (t) => t.type === 'chance' || t.type === 'chest')); await landOn(p, 0); }
    } else if (sp === 'M') {
      let nx = nextOfType(p.pos, (t, i) => isProperty(t) && S.owners[i] == null);
      if (S.owners[nx] != null) nx = nextOfType(p.pos, (t, i) => isProperty(t) && S.owners[i] != null && S.owners[i] !== p.index && !S.mortgaged[i]);
      if (nx !== p.pos) { setMsg('Mr. Monopoly flyttar dig till nästa fastighet!'); await moveForwardTo(p, nx); await landOn(p, w1 + w2); }
    }
    if (!p.alive || p.endTurn || S.over) break;
    if (isD) { setMsg(`${p.name} slog dubbelt och får kasta igen.`); await sleep(700); continue; }
    break;
  }
}
async function loop() {
  while (!S.over) {
    const p = S.players[S.cur];
    if (p.alive) {
      await turn(p);
      if (S.over) break;
      if (p.alive) {
        const e = await choose(`${p.name}: avsluta turen (pantsätt eller titta på kort först om du vill).`, ['Avsluta tur', 'Avsluta spelet (rikast vinner)']);
        if (e === 1) { finish(null); break; }
      }
    }
    do { S.cur = (S.cur + 1) % S.players.length; } while (!S.players[S.cur].alive);
  }
}

// ---------- setup ----------
function startGame(names) {
  names = names.slice(0, 10);
  S.players = names.map((n, i) => ({ index: i, name: n, color: COLORS[i], pos: 0, money: START_MONEY, alive: true, inJail: false, jailTurns: 0, goojf: 0, bus: 0, grants: 0 }));
  S.owners = new Array(BOARD.length).fill(null); S.mortgaged = new Array(BOARD.length).fill(false);
  buildSeats(S.players);
  S.players.forEach((p) => { p.token = makeToken(p.color); p.token.position.copy(tokenPos(p, 0)); });
  S.cur = 0; refresh(); setCamMode('seat'); camState.mode = 'seat';
  document.querySelectorAll('#cams button').forEach((b) => b.classList.toggle('on', b.dataset.cam === 'seat'));
  names.forEach((n) => log(`${n} får ${money(START_MONEY)} från Banken`));
  loop();
}
const nameBox = $('names');
for (let i = 0; i < 10; i++) { const inp = document.createElement('input'); inp.placeholder = `Spelare ${i + 1}`; inp.maxLength = 16; if (i < 2) inp.value = i === 0 ? 'Benjamin' : 'Kompis'; nameBox.appendChild(inp); }
$('go').addEventListener('click', () => {
  const names = [...nameBox.querySelectorAll('input')].map((i) => i.value.trim().replace(/[<>]/g, '')).filter(Boolean);
  if (names.length < 2) { alert('Minst två spelare.'); return; }
  $('setup').style.display = 'none'; startGame(names);
});
if (AUTO) { $('auto').checked = true; }

document.querySelectorAll('#cams button').forEach((b) => b.addEventListener('click', () => setCam(b.dataset.cam)));
function setCam(m) {
  setCamMode(m); document.querySelectorAll('#cams button').forEach((b) => b.classList.toggle('on', b.dataset.cam === m));
  S.players.forEach((q, i) => { if (q.avatar) q.avatar.visible = q.alive && !(m === 'seat' && i === S.cur); });
}
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') { e.preventDefault(); if (pending) pending.done(0); }
  if (e.key === '1') setCam('seat'); if (e.key === '2') setCam('top'); if (e.key === '3') setCam('free'); if (e.key === '4') setCam('bank');
});

let last = performance.now();
renderer.setAnimationLoop((now) => { const dt = Math.min(0.1, (now - last) / 1000); last = now; frame(now, dt); });
window.__game = { S, setCam, choose, get pending() { return pending; } };
