// The front page and the lobby where the host fills the seats.
import { AI, RoomLib } from '/game.js';
import { esc, icon, portraitURL } from '../art.js';
import { btn } from './decisions.js';
import { OnlineSession, SoloSession } from '../net.js';

const { COLORS, TOKENS, LENGTHS } = RoomLib;
const TOKEN_NAMES = { car: 'Car', hat: 'Top hat', dog: 'Dog', ship: 'Ship', boot: 'Boot', thimble: 'Thimble', plane: 'Plane', cat: 'Cat', crown: 'Crown', duck: 'Duck' };

export function createLobby(app) {
  let busy = false;
  // On localhost the invite link must carry an address that other people can open.
  let base = location.origin + location.pathname;
  if (['localhost', '127.0.0.1'].includes(location.hostname) && !app.staticBuild) fetch('/where').then((r) => r.json()).then(({ urls }) => { if (urls[0]) { base = `${urls[0]}/`; if (app.view?.phase === 'lobby') app.refresh(); } }, () => {});
  const logo = '<div class="logo"><small>Mega Edition</small><h1>Olagligt<br>Monopol</h1><i></i></div>';
  function menu() {
    const pf = app.prefs, saved = SoloSession.saved(), seat = OnlineSession.seat(), code = new URLSearchParams(location.search).get('table') || '';
    return `<main class="menu">${logo}
      <div class="card"><label>Your name<input id="name" maxlength="18" value="${esc(pf.name)}" placeholder="Player" autocomplete="nickname"></label>
        ${code && !app.staticBuild ? `<div class="btns col">${btn(`Join table ${esc(code.toUpperCase())}`, `joincode:${esc(code)}`, 'gold big', busy)}</div>` : ''}
        <div class="btns col">${saved ? btn(`Continue your game <small>round ${saved.state.round} against ${saved.members.filter((m) => m.ai).length} AI</small>`, 'resume', 'gold big') : ''}
        ${seat && !code ? btn(`Back to table ${esc(seat.code)}`, 'rejoin', 'gold big', busy) : ''}
        ${btn('Play against AI', 'solo', saved || code ? 'big' : 'gold big')}
        ${app.staticBuild ? '' : btn('Host an online table', 'host', 'big', busy)}</div>
        ${app.staticBuild ? '' : `<form class="join" data-form="join"><input id="code" maxlength="4" placeholder="Table code" value="${esc(code)}" autocomplete="off" aria-label="Table code"><button class="btn"${busy ? ' disabled' : ''}>Join</button></form>`}
        <div class="btns sub">${btn(`${icon('book')}Rulebook`, 'rules')}${btn(`${icon('crown')}The AI players`, 'aiabout')}${btn(`${icon('gear')}Settings`, 'settings')}</div>
      </div></main>`;
  }

  function lobby() {
    const v = app.view, host = v.host === v.you, me = v.members.find((m) => m.id === v.you);
    const seats = v.members.filter((m) => m.role === 'player'), rest = v.members.filter((m) => m.role !== 'player');
    const link = `${base}?table=${v.code}`;
    const seat = (m) => `<li class="seat" style="--c:${m.color}"><img src="${portraitURL(m)}" alt=""><div><b>${esc(m.name)}${m.id === v.host ? ` <span class="tag">host</span>` : ''}${m.connected ? '' : ' <span class="tag">away</span>'}</b>
      ${m.ai ? (host ? `<select data-ai="${m.id}" aria-label="AI personality">${AI.PERSONAS.map((p) => `<option value="${p.id}"${p.id === m.ai ? ' selected' : ''}>${esc(p.title)}</option>`).join('')}</select>` : `<small>${esc(AI.personaById[m.ai].title)}</small>`) : `<small>${m.id === v.you ? 'You' : 'Player'} · ${TOKEN_NAMES[m.piece]}</small>`}</div>
      ${host && m.id !== v.you ? `<button class="x" data-do="kick:${m.id}" aria-label="Remove ${esc(m.name)}">×</button>` : ''}</li>`;
    const used = new Set(v.members.filter((m) => m !== me).map((m) => m.color)), usedP = new Set(v.members.filter((m) => m !== me).map((m) => m.piece));
    const seg = (name, val, opts, dis) => `<div class="seg">${opts.map(([k, l]) => `<button class="${String(val) === String(k) ? 'on' : ''}" data-do="${name}:${k}"${dis ? ' disabled' : ''}>${l}</button>`).join('')}</div>`;
    return `<main class="lobby"><div class="card">
      <header><h2>${v.solo ? 'Play against AI' : 'Your table'}</h2>${v.solo ? '' : `<div class="codebox"><small>Table code</small><strong>${v.code}</strong><button class="btn mini" data-do="copy:${esc(link)}">Copy link</button></div>`}</header>${v.solo ? '' : `<p class="muted">Friends join at ${esc(link)}</p>`}
      <div class="cols"><section><h3>Players <small>${seats.length} of 10</small></h3><ul class="seats">${seats.map(seat).join('')}</ul>
        ${host ? `<div class="btns">${btn('+ Add an AI player', 'addai', '', seats.length >= 10)}${btn(`${icon('question')}Who are they?`, 'aiabout')}</div>` : ''}
        ${rest.length ? `<p class="muted">${rest.map((m) => `${esc(m.name)} (${m.role})`).join(', ')}</p>` : ''}</section>
      <section><h3>Your token</h3><div class="tokens">${TOKENS.map((t) => `<button class="${me.piece === t ? 'on' : ''}" data-do="piece:${t}"${usedP.has(t) ? ' disabled' : ''}>${TOKEN_NAMES[t]}</button>`).join('')}</div>
        <div class="colors">${COLORS.map((c) => `<button class="${me.color === c ? 'on' : ''}" style="background:${c}" data-do="color:${c}"${used.has(c) ? ' disabled' : ''} aria-label="Colour ${c}"></button>`).join('')}</div>
        ${v.solo ? '' : `<h3>Your role</h3>${seg('role', me.role, [['player', 'Player'], ['banker', 'Banker'], ['watcher', 'Spectator']])}${me.role === 'banker' ? '<p class="muted">You run the auctions with the hammer and watch the ledger, but do not play.</p>' : ''}`}
        <h3>Game length</h3><div class="lengths">${Object.entries(LENGTHS).map(([k, l]) => `<button class="${v.settings.length === k ? 'on' : ''}" data-do="length:${k}"${host ? '' : ' disabled'}><b>${l.name}</b><small>${l.about}</small></button>`).join('')}</div>
        <h3>Speed</h3>${seg('gspeed', v.settings.speed, [['relaxed', 'Relaxed'], ['normal', 'Normal'], ['fast', 'Fast'], ['turbo', 'Turbo']], !host)}
        ${v.solo ? '' : `<h3>Turn clock</h3>${seg('timer', v.settings.turnTimer, [[0, 'Off'], [45, '45 s'], [90, '90 s'], [180, '3 min']], !host)}`}
      </section></div>
      <footer class="btns">${host ? btn(seats.length < 2 ? 'Add a player to start' : 'Start the game', 'start', 'gold big', seats.length < 2) : '<p class="muted">Waiting for the host to start the game.</p>'}${btn('Leave', 'leave')}</footer></div></main>`;
  }

  const profile = () => { const n = document.getElementById('name')?.value.trim(); if (n) { app.prefs.name = n; app.savePrefs(); } return { name: n || app.prefs.name || 'Player', color: app.prefs.color, piece: app.prefs.piece }; };
  async function online(kind, data) {
    busy = true; app.refresh();
    try { app.sit(await OnlineSession.open(kind, data)); } catch (e) { app.toast(e.message, true); if (kind === 'join' && data.token) OnlineSession.forget(); } finally { busy = false; app.refresh(); }
  }
  function handle(name, arg) {
    switch (name) {
      case 'solo': { const p = profile(); const s = new SoloSession(p); app.sit(s); for (let i = 0; i < 3; i++) s.cmd('addAI'); return true; }
      case 'resume': app.sit(new SoloSession(null, SoloSession.saved())); return true;
      case 'host': online('create', profile()); return true;
      case 'rejoin': online('join', { ...profile(), ...OnlineSession.seat() }); return true;
      case 'joincode': online('join', { ...profile(), ...(OnlineSession.seat()?.code === arg.toUpperCase() ? OnlineSession.seat() : {}), code: arg }); return true;
      case 'addai': app.cmd('addAI'); return true;
      case 'kick': app.cmd('kick', { id: arg }); return true;
      case 'piece': app.prefs.piece = arg; app.savePrefs(); app.cmd('me', { piece: arg }); return true;
      case 'color': app.prefs.color = arg; app.savePrefs(); app.cmd('me', { color: arg }); return true;
      case 'role': app.cmd('role', { role: arg }); return true;
      case 'length': app.cmd('settings', { length: arg }); return true;
      case 'gspeed': app.cmd('settings', { speed: arg }); return true;
      case 'timer': app.cmd('settings', { turnTimer: Number(arg) }); return true;
      case 'start': app.cmd('start'); return true;
      case 'copy': (navigator.clipboard?.writeText(arg) || Promise.reject()).then(() => app.toast('Link copied. Send it to your friends.'), () => app.toast(arg)); return true;
      default: return false;
    }
  }
  function change(el) { if (el.dataset.ai) { app.cmd('setAI', { id: el.dataset.ai, persona: el.value }); return true; } return false; }
  function submit(form) { if (form.dataset.form !== 'join') return false; const code = document.getElementById('code').value.trim(); if (code) handle('joincode', code); return true; }
  return { menu, lobby, handle, change, submit };
}
