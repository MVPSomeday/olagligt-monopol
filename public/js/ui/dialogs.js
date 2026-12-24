// Drawers and dialogs: a player's portfolio, trades, the rulebook, settings and the end of the game.
import { Model, Engine, Calc, AI } from '/game.js';
import { BOARD_COLORS, BOARD_NAMES, esc, groupName, icon, inkOn, money, portraitURL, squareColor, squareIcon } from '../art.js';
import { chip, deedHTML } from './deed.js';
import { btn } from './decisions.js';

const { sq, groups } = Model;
const HELD = { jailFree: 'Get Out of Jail Free', specialBoy: 'Special boy', godfather: 'The godfather', news: 'News from the outside' };
const TRADE_HELD = ['jailFree', 'specialBoy', 'godfather'];
const boardOrder = (a, b) => sq[a].board - sq[b].board || (sq[a].kind === 'street') - (sq[b].kind === 'street') || (sq[a].group || '').localeCompare(sq[b].group || '') || (sq[a].pos ?? 0) - (sq[b].pos ?? 0);

export function createDialogs(app) {
  let open = null; // { kind, ...state }
  const canManage = () => { const pd = app.shown?.pending, p = app.shown?.players[app.myPid]; return !!(pd && p && !p.bankrupt && pd.manage && !app.me.auto && (pd.p === app.myPid || (pd.kind === 'turn' && !p.jail))); };

  // ---------------------------------------------------------------- portfolio
  function portfolio() {
    const s = app.shown, pid = open.pid, p = s.players[pid], m = app.member(pid), mine = pid === app.myPid;
    const acts = {};
    if (mine && canManage()) for (const a of Engine.legalActions(s, pid)) if (a.sq) (acts[a.sq] ||= new Set()).add(a.type);
    const ids = Object.keys(p.owned).sort(boardOrder).filter((id) => { const k = sq[id].kind; return open.filter === 'all' || (open.filter === 'streets' && k === 'street') || (open.filter === 'travel' && ['rail', 'transit'].includes(k)) || (open.filter === 'services' && ['utility', 'cab', 'luxury'].includes(k)) || (open.filter === 'resorts' && k === 'resort') || (open.filter === 'build' && acts[id] && ['build', 'depot', 'upgrade'].some((x) => acts[id].has(x))); });
    let html = '', last = '';
    for (const id of ids) {
      const x = sq[id], sec = x.kind === 'street' ? x.group : x.board + x.kind;
      if (sec !== last) {
        last = sec;
        const label = x.kind === 'street' ? `${groupName(x.group)} <small>${Calc.ownerSetMembers(s, pid, x.group).length} of ${groups[x.group].size}</small>` : { rail: 'Railroads', utility: 'Utilities', cab: 'Cab companies', luxury: 'Luxury services', transit: 'Transit stations', resort: 'Resorts' }[x.kind];
        html += `<h4><i style="background:${squareColor(x)}"></i>${label}<span>${BOARD_NAMES[x.board]}</span></h4>`;
      }
      const a = acts[id] || new Set(), pr = s.props[id], b = [];
      const nb = x.kind === 'street' && Calc.nextBuild(s, p, id), ns = x.kind === 'street' && Calc.nextSell(s, p, id);
      if (a.has('build')) b.push(btn(`+ ${nb.kind} ${money(nb.cost)}`, `mg:build,${id}`, 'mini gold'));
      if (a.has('sell')) b.push(btn(`Sell ${money(ns.refund)}`, `mg:sell,${id}`, 'mini'));
      if (a.has('depot')) b.push(btn('Depot $100', `mg:depot,${id}`, 'mini gold'));
      if (a.has('sellDepot')) b.push(btn('Sell depot $50', `mg:sellDepot,${id}`, 'mini'));
      if (a.has('upgrade')) b.push(btn('Upgrade $1,000', `mg:upgrade,${id}`, 'mini gold'));
      if (a.has('sellUpgrade')) b.push(btn('Sell upgrade $500', `mg:sellUpgrade,${id}`, 'mini'));
      if (a.has('mortgage')) b.push(btn(`Mortgage ${money(Calc.mortgageValue(id))}`, `mg:mortgage,${id}`, 'mini'));
      if (a.has('unmortgage')) b.push(btn(`Lift ${money(Calc.unmortgageCost(id))}`, `mg:unmortgage,${id}`, 'mini gold'));
      html += `<div class="prow${pr.mortgaged ? ' mort' : ''}" data-sq="${id}"><button class="pname" data-do="look:${id}">${chip(id, s)}</button><div class="pact">${b.join('')}</div></div>`;
    }
    const tabs = [['all', 'All'], ['streets', 'Streets'], ['travel', 'Travel'], ['services', 'Services'], ['resorts', 'Resorts'], ...(mine ? [['build', 'Can build']] : [])];
    const held = Object.entries(p.held).filter(([, v]) => v.length).map(([k, v]) => `<span class="heldc">${HELD[k]}${v.length > 1 ? ` × ${v.length}` : ''}</span>`).join('');
    const prog = Model.streetsOfBoard.map((l, i) => `<div class="prog" title="Streets on ${BOARD_NAMES[i]}: own them all to win"><i style="width:${(p.streets[i] / l.length) * 100}%;background:${BOARD_COLORS[i]}"></i><span>${BOARD_NAMES[i]} ${p.streets[i]}/${l.length}</span></div>`).join('') + `<div class="prog" title="Properties on boards 1 to 3: own ${Model.WIN_PROPERTIES} to win"><i style="width:${Math.min(100, (p.count123 / Model.WIN_PROPERTIES) * 100)}%;background:#d9a93f"></i><span>All ${p.count123}/${Model.WIN_PROPERTIES}</span></div>`;
    return drawer(`<div class="pfhead"><img src="${portraitURL(m)}" alt="" style="border-color:${m.color}"><div><h2>${esc(m.name)}</h2><p>${money(p.cash)} cash · ${money(Calc.netWorth(s, p))} net worth</p></div></div>
      <div class="progs">${prog}</div>${held ? `<div class="heldrow">${held}</div>` : ''}
      <div class="tabs">${tabs.map(([k, l]) => `<button class="${open.filter === k ? 'on' : ''}" data-do="pffilter:${k}">${l}</button>`).join('')}</div>
      ${mine && !canManage() && !p.bankrupt ? `<p class="muted">${p.jail ? 'You cannot build or trade in jail.' : 'You can build and mortgage as soon as this move is finished.'}</p>` : ''}
      <div class="plist">${html || '<p class="muted">Nothing here yet.</p>'}</div>
      ${!mine && app.myPid !== null && !p.bankrupt ? `<div class="btns">${btn(`${icon('swap')}Trade with ${esc(m.name)}`, `tradewith:${pid}`, 'gold')}</div>` : ''}`);
  }

  // ---------------------------------------------------------------- trade
  const emptySide = () => ({ cash: 0, sqs: [], tickets: 0, held: {} });
  function trade() {
    const s = app.shown, others = s.players.filter((q) => q.id !== app.myPid && !q.bankrupt);
    if (open.to === null) return modal('Trade', `<p>Who do you want to deal with?</p><div class="people">${others.map((q) => { const m = app.member(q.id); return `<button class="person" data-do="tradewith:${q.id}"${q.jail ? ' disabled' : ''}><img src="${portraitURL(m)}" alt=""><b>${esc(m.name)}</b><span>${q.jail ? 'in jail' : `${Object.keys(q.owned).length} properties`}</span></button>`; }).join('')}</div>`, 'wide');
    const them = s.players[open.to], you = s.players[app.myPid];
    const side = (p, k, title) => {
      const o = open[k], q = (open.q?.[k] || '').toLowerCase();
      const list = Object.keys(p.owned).sort(boardOrder);
      const shown = list.filter((id) => !q || `${sq[id].name} ${sq[id].group ? groupName(sq[id].group) : ''} ${BOARD_NAMES[sq[id].board]}`.toLowerCase().includes(q));
      const wantedBy = k === 'get' ? you : them; // mark what completes a set for the other side
      return `<section><h3>${title}</h3>
        <div class="tline"><label class="amt">$<input type="number" min="0" max="${p.cash}" value="${o.cash || ''}" placeholder="0" data-trade="${k}.cash"></label><small>of ${money(p.cash)}</small></div>
        ${p.tickets || TRADE_HELD.some((h) => p.held[h].length) ? `<div class="tline">${p.tickets ? `<label>Bus tickets <select data-trade="${k}.tickets">${Array.from({ length: p.tickets + 1 }, (_, i) => `<option${i === o.tickets ? ' selected' : ''}>${i}</option>`).join('')}</select></label>` : ''}${TRADE_HELD.filter((h) => p.held[h].length).map((h) => `<label class="ck"><input type="checkbox" data-trade="${k}.${h}"${o.held[h] ? ' checked' : ''}>${HELD[h]}</label>`).join('')}</div>` : ''}
        ${list.length > 10 ? `<input type="search" placeholder="Search ${list.length} properties" value="${esc(open.q?.[k] || '')}" data-tq="${k}" id="tq-${k}">` : ''}
        <div class="tlist">${shown.map((id) => { const ok = Engine.tradable(s, p, id), on = o.sqs.includes(id); const need = sq[id].group && Calc.ownerSetMembers(s, wantedBy.id, sq[id].group).length; return `<button class="tprop${on ? ' on' : ''}" data-do="tprop:${k},${id}" data-sq="${id}"${ok ? '' : ' disabled title="Sell the buildings in this set first"'}>${chip(id, s)}${need ? `<small>${need}/${groups[sq[id].group].size}</small>` : ''}</button>`; }).join('') || '<p class="muted">No properties.</p>'}</div></section>`;
    };
    const val = (o) => o.cash + o.sqs.reduce((t, id) => t + sq[id].price, 0);
    return modal(`Trade with ${esc(them.name)}`, `<div class="trade">${side(you, 'give', 'You give')}${side(them, 'get', 'You get')}</div>
      <div class="tsum"><span>You give <b>${money(val(open.give))}</b> at printed prices</span><span>You get <b>${money(val(open.get))}</b></span></div>
      ${open.error ? `<p class="err">${esc(open.error)}</p>` : ''}
      <div class="btns">${btn('Send offer', 'sendoffer', 'gold big')}${btn('Pick someone else', 'tradewith:-1')}</div>`, 'wide');
  }
  const sideText = (o) => {
    const s = app.shown, x = [];
    if (o.cash) x.push(`<b class="cashy">${money(o.cash)}</b>`);
    o.sqs.forEach((id) => x.push(`<button class="look" data-do="look:${id}" data-sq="${id}">${chip(id, s)}</button>`));
    if (o.tickets) x.push(`<span class="heldc">${o.tickets} bus ticket${o.tickets > 1 ? 's' : ''}</span>`);
    for (const k of TRADE_HELD) if (o.held?.[k]) x.push(`<span class="heldc">${HELD[k]}</span>`);
    return x.join('') || '<span class="muted">nothing</span>';
  };
  function offersHTML() {
    if (app.myPid === null || !app.shown || app.shown.winner) return '';
    return app.view.offers.filter((o) => o.to === app.myPid || o.from === app.myPid).map((o) => {
      const inc = o.to === app.myPid, other = app.member(inc ? o.from : o.to);
      if (o.accepted) return `<div class="offer done"><p>Deal with ${esc(other.name)}. It goes through when this move is finished.</p></div>`;
      if (!inc) return `<div class="offer mine"><p>Waiting for ${esc(other.name)}'s answer.</p>${btn('Withdraw', `withdraw:${o.id}`, 'mini')}</div>`;
      return `<div class="offer"><header><img src="${portraitURL(other)}" alt=""><p><b>${esc(other.name)}</b> ${o.note === 'counter' ? 'makes a counter-offer' : 'offers you a deal'}</p></header>
        <div class="oside"><small>You get</small>${sideText(o.give)}</div><div class="oside"><small>You give</small>${sideText(o.get)}</div>
        <div class="btns">${btn('Accept', `answer:${o.id},1`, 'gold mini')}${btn('Decline', `answer:${o.id},0`, 'mini')}${btn('Change it', `counter:${o.id}`, 'mini')}</div></div>`;
    }).join('');
  }

  // ---------------------------------------------------------------- rulebook
  let rules = null;
  async function loadRules() { if (rules === null && window.STATIC_BUILD) rules = window.STATIC_BUILD.rules;
    if (rules === null) { try { const r = await fetch('/rules.md'); rules = r.ok ? await r.text() : ''; } catch { rules = ''; } if (open?.kind === 'rules') draw(); } }
  function rulebook() {
    if (rules === null) return modal('Rulebook', '<p class="muted">Opening the rulebook.</p>', 'wide');
    const q = (open.q || '').toLowerCase();
    const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/^_(.+)_$/, '');
    let sect = '', html = '';
    for (const block of rules.split(/\n(?=#{1,3} )/)) {
      const [h, ...rest] = block.split('\n'), lvl = h.match(/^#+/)?.[0].length || 0, title = h.replace(/^#+ /, '');
      if (lvl === 1) continue;
      if (lvl === 2) { sect = title; if (!q) html += `<h3>${esc(title)}</h3>`; continue; }
      const body = rest.join('\n').trim();
      if (q && !`${sect} ${title} ${body}`.toLowerCase().includes(q)) continue;
      const tag = body.match(/^\*(Classic|Changed|New)\*/)?.[1];
      const paras = body.replace(/^\*(Classic|Changed|New)\*\n*/, '').split(/\n{2,}/).map((p) => (/^- /m.test(p) ? `${p.split('\n').filter((l) => !l.startsWith('- ')).map((l) => `<p>${inline(l)}</p>`).join('')}<ul>${p.split('\n').filter((l) => l.startsWith('- ')).map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>` : `<p>${inline(p).replace(/\n/g, '<br>')}</p>`)).join('');
      html += `<article><h4>${esc(title)}${tag ? `<span class="tag ${tag}">${tag}</span>` : ''}</h4>${paras}</article>`;
    }
    return modal('Rulebook', `<input id="ruleq" type="search" placeholder="Search the rules" value="${esc(open.q || '')}"><div class="rules">${html || '<p class="muted">Nothing matches.</p>'}</div>`, 'wide');
  }

  // ---------------------------------------------------------------- settings
  function settings() {
    const pf = app.prefs, v = app.view, host = v && v.host === v.you;
    const seg = (name, val, opts) => `<div class="seg">${opts.map(([k, l]) => `<button class="${String(val) === String(k) ? 'on' : ''}" data-do="${name}:${k}">${l}</button>`).join('')}</div>`;
    return modal('Settings', `<div class="srow"><span>Graphics<small>High adds floor reflections and glow. Changing this reloads the table.</small></span>${seg('quality', pf.quality, [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])}</div>
      <div class="srow"><span>Sound</span>${seg('volume', pf.volume, [[0, 'Off'], [0.3, 'Low'], [0.6, 'Normal'], [1, 'Loud']])}</div>
      ${v && v.phase !== 'lobby' ? `<div class="srow"><span>Game speed<small>${host ? 'For everyone at the table' : 'Only the host can change this'}</small></span>${host ? seg('gspeed', v.settings.speed, [['relaxed', 'Relaxed'], ['normal', 'Normal'], ['fast', 'Fast'], ['turbo', 'Turbo']]) : `<b>${v.settings.speed}</b>`}</div>` : ''}
      ${app.myPid !== null && v?.phase === 'playing' ? `<div class="srow"><span>Autopilot<small>An AI plays your seat until you switch it off</small></span>${seg('autoset', app.me.auto ? 1 : 0, [[0, 'Off'], [1, 'On']])}</div>` : ''}
      <div class="srow"><span>Keys</span><p class="keys"><kbd>Space</kbd> roll or end turn <kbd>F</kbd> follow <kbd>V</kbd> seat <kbd>T</kbd> top <kbd>G</kbd> free <kbd>1</kbd> to <kbd>5</kbd> boards <kbd>P</kbd> properties <kbd>X</kbd> trade <kbd>Enter</kbd> chat</p></div>
      <div class="btns">${btn(`${icon('book')}Rulebook`, 'rules')}${v ? btn(`${icon('exit')}Leave the table`, 'leave', 'danger') : ''}</div>`);
  }

  // ---------------------------------------------------------------- the end
  function ending() {
    const s = app.view.state && app.shown, w = s.winner, m = app.member(w.id), hist = app.view.worth || [];
    const why = { properties: `owns ${s.players[w.id].count123} of the 260 properties on boards 1 to 3`, monopoly: 'owns every street on a whole board', last: 'is the last one standing', limit: 'is the richest when the last round ends' }[w.reason];
    const max = Math.max(1, ...hist.flatMap((h) => h.slice(1))), W = 640, H = 210;
    const line = (i) => hist.map((h, k) => `${k ? 'L' : 'M'}${((k / Math.max(1, hist.length - 1)) * W).toFixed(1)} ${(H - (h[i + 1] / max) * (H - 8)).toFixed(1)}`).join('');
    const rank = s.players.slice().sort((a, b) => (b.id === w.id) - (a.id === w.id) || Calc.netWorth(s, b) - Calc.netWorth(s, a));
    const rounds = Math.min(s.round, s.options.roundLimit || Infinity);
    return modal('', `<div class="winner"><img src="${portraitURL(m)}" alt="" style="border-color:${m.color}"><div><small>The winner</small><h1>${esc(m.name)}</h1><p>${why}, after ${rounds} rounds.</p></div></div>
      ${hist.length > 2 ? `<figure><svg viewBox="0 -4 ${W} ${H + 8}" preserveAspectRatio="none" role="img" aria-label="Net worth of every player by round">${s.players.map((p) => `<path d="${line(p.id)}" fill="none" stroke="${app.member(p.id).color}" stroke-width="${p.id === w.id ? 3.5 : 2}" vector-effect="non-scaling-stroke"/>`).join('')}</svg><figcaption><span>Round 1</span><span>Net worth, up to ${money(max)}</span><span>Round ${rounds}</span></figcaption></figure>` : ''}
      <table class="rank"><thead><tr><th>Player</th><th>Net worth</th><th>Cash</th><th>Properties</th></tr></thead><tbody>${rank.map((p) => { const q = app.member(p.id); return `<tr><td><i style="background:${q.color}"></i>${esc(q.name)}</td><td>${p.bankrupt ? 'bankrupt' : money(Calc.netWorth(s, p))}</td><td>${money(p.cash)}</td><td>${Object.keys(p.owned).length}</td></tr>`; }).join('')}</tbody></table>
      <p class="muted">${s.stats.jailTrips} jail trips, ${s.stats.flights} flights, ${s.stats.auctions} auctions, ${s.stats.built} buildings and a biggest pot of ${money(s.stats.potPeak)}.</p>
      <div class="btns">${app.view.host === app.view.you ? btn('Play again', 'again', 'gold big') : '<p class="muted">The host can start a new game.</p>'}${btn('Look at the table', 'close')}${btn('Leave', 'leave')}</div>`, 'wide end');
  }

  const modal = (title, body, cls = '') => `<div class="veil" data-do="veil"><div class="modal ${cls}" role="dialog" aria-modal="true" aria-label="${title || 'Result'}">${title ? `<header><h2>${title}</h2></header>` : ''}<button class="x" data-do="close" aria-label="Close">×</button>${body}</div></div>`;
  const drawer = (body) => `<div class="drawer" role="dialog"><button class="x" data-do="close" aria-label="Close">×</button>${body}</div>`;

  function draw() {
    const el = document.getElementById('dialog');
    if (!open) { if (el.innerHTML) el.innerHTML = ''; return; }
    if (['portfolio', 'trade', 'end'].includes(open.kind) && !app.shown) { open = null; el.innerHTML = ''; return; }
    if (open.kind === 'trade' && open.to !== null) { const s = app.shown; for (const [k, pid] of [['give', app.myPid], ['get', open.to]]) open[k].sqs = open[k].sqs.filter((id) => s.props[id].owner === pid && Engine.tradable(s, s.players[pid], id)); }
    const html = { portfolio, trade, rules: rulebook, settings, end: ending, about }[open.kind]();
    app.setHTML(el, html);
  }
  function about() { return modal('The AI players', `<div class="aigrid">${AI.PERSONAS.map((p) => `<div class="aicard"><img src="${portraitURL({ ai: p.id, name: p.name, id: p.id, color: '#d9a93f' })}" alt=""><div><b>${esc(p.name)}</b><small>${esc(p.title)}</small><p>${esc(p.about)}</p></div></div>`).join('')}</div>`, 'wide'); }

  function show(kind, data = {}) { open = { kind, filter: 'all', ...data }; if (kind === 'rules') loadRules(); draw(); }
  function startTrade(to = null, give = emptySide(), get = emptySide()) { show('trade', { to, give: { ...emptySide(), ...give, held: { ...give.held } }, get: { ...emptySide(), ...get, held: { ...get.held } }, q: {} }); }
  function handle(name, arg, ev) {
    switch (name) {
      case 'close': open = null; draw(); return true;
      case 'veil': if (ev.target.dataset.do === 'veil' && open?.kind !== 'end') { open = null; draw(); } return true;
      case 'manage': open?.kind === 'portfolio' && open.pid === app.myPid ? (open = null, draw()) : show('portfolio', { pid: app.myPid }); return true;
      case 'player': show('portfolio', { pid: Number(arg) }); return true;
      case 'pffilter': open.filter = arg; draw(); return true;
      case 'mg': { const [type, id] = arg.split(','); app.act({ type, sq: id }, true); return true; }
      case 'trade': startTrade(); return true;
      case 'tradewith': startTrade(Number(arg) < 0 ? null : Number(arg)); return true;
      case 'tprop': { const i = arg.indexOf(','), k = arg.slice(0, i), id = arg.slice(i + 1), l = open[k].sqs; open[k].sqs = l.includes(id) ? l.filter((x) => x !== id) : [...l, id]; open.error = null; draw(); return true; }
      case 'sendoffer':
        app.session.cmd('offer', { to: open.to, give: open.give, get: open.get }).then(() => { open = null; draw(); app.toast('Offer sent.'); }, (e) => { if (open) { open.error = e.message; draw(); } });
        return true;
      case 'answer': { const [id, yes] = arg.split(','); app.cmd('answer', { id: Number(id), accept: yes === '1' }); return true; }
      case 'withdraw': app.cmd('withdraw', { id: Number(arg) }); return true;
      case 'counter': { const o = app.view.offers.find((x) => x.id === Number(arg)); if (o) startTrade(o.from, structuredClone(o.get), structuredClone(o.give)); return true; }
      case 'rules': show('rules'); return true;
      case 'settings': show('settings'); return true;
      case 'aiabout': show('about'); return true;
      default: return false;
    }
  }
  function input(el) {
    if (el.id === 'ruleq') { open.q = el.value; draw(); return true; }
    if (el.dataset.tq) { open.q[el.dataset.tq] = el.value; draw(); return true; }
    if (el.dataset.trade) {
      const [k, f] = el.dataset.trade.split('.');
      if (f === 'cash') { open[k].cash = Math.max(0, Math.floor(Number(el.value) || 0)); clearTimeout(open.t); open.t = setTimeout(() => { if (open?.kind === 'trade') draw(); }, 600); } else if (f === 'tickets') { open[k].tickets = Number(el.value); draw(); } else { open[k].held[f] = el.checked ? 1 : 0; draw(); }
      return true;
    }
    return false;
  }
  return { draw, show, handle, input, offersHTML, get open() { return open; }, close() { open = null; draw(); }, deedHTML, icon, inkOn, squareIcon };
}
