// The panel that asks the player for whatever the rules engine is waiting for. render() returns HTML for the
// current decision; clicks come back through handle() as data-do="name:argument".
import { Model, Engine, Calc, Casino } from '/game.js';
import { BOARD_NAMES, esc, groupName, icon, money, portraitURL, squareColor } from '../art.js';
import { deedHTML, chip } from './deed.js';

const { sq, RULES } = Model;
const btn = (label, act, cls = '', dis = false) => `<button class="btn ${cls}" data-do="${act}"${dis ? ' disabled' : ''}>${label}</button>`;
const CHIPS = [10, 50, 100, 500, 1000];
const cardFace = (n) => {
  if (n === null) return '<span class="pc back"></span>';
  const r = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'][n % 13], s = Math.floor(n / 13);
  return `<span class="pc${s < 2 ? ' red' : ''}"><b>${r}</b><i>${'♥♦♣♠'[s]}\uFE0E</i></span>`;
};

export function createDecisions(app) {
  const local = { picked: [], search: '', chip: 50, bets: [], bet: 100, bid: null, ticket: false, subway: false, key: '' };
  const me = () => app.shown.players[app.myPid];
  const key = (pd) => [app.shown.turnNo, pd.kind, pd.phase, pd.purpose, pd.sq, pd.round, pd.hand].join();

  function reset(pd) {
    const k = key(pd);
    if (local.key === k) return;
    local.key = k; local.picked = []; local.search = ''; local.bets = []; local.bid = null; local.ticket = false; local.subway = false;
    if (me()) local.bet = Math.min(Math.max(50, local.bet), me().cash);
  }

  // squares the player can click on the board right now: id -> handler
  function choices() {
    const s = app.shown, pd = s?.pending;
    if (!pd || app.myPid === null || s.winner) return null;
    if (pd.kind === 'choose' && pd.p === app.myPid) return { ids: pd.options, picked: local.picked, max: pd.max };
    if (pd.kind === 'turn' && pd.p === app.myPid && local.ticket) return { ids: ticketTargets().map((t) => t.id), picked: local.picked, max: 1 };
    if (pd.kind === 'turn' && pd.p === app.myPid && local.subway) return { ids: Engine.legalActions(s, app.myPid).filter((a) => a.type === 'subway').map((a) => a.to), picked: local.picked, max: 1 };
    return null;
  }
  function ticketTargets() {
    const p = me();
    if (p.board === 3) return Engine.legalActions(app.shown, app.myPid).filter((a) => a.type === 'ticket').map((a) => ({ id: a.to, act: a }));
    const path = [...Model.boards[p.board].path, Model.AIRPORT[p.board]];
    const pos = sq[p.loc].kind === 'airport' ? path.length - 1 : sq[p.loc].pos;
    const seen = new Set(), out = [];
    for (let k = 1; k <= RULES.busTickets.maxRange; k++) { const i = Math.max(0, Math.min(path.length - 1, pos + (p.reverse ? -k : k))); if (!seen.has(path[i])) { seen.add(path[i]); out.push({ id: path[i], act: { type: 'ticket', steps: k }, steps: k }); } }
    return out;
  }

  const head = (title, sub = '') => `<header><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</header>`;
  const tools = (p) => `<div class="btns sub">${btn(`${icon('house')}Properties`, 'manage')}${p.jail ? '' : btn(`${icon('swap')}Trade`, 'trade')}</div>`;

  function picker(ids, title, sub, { max = 1, min = 1, confirm = 'Go here', skip } = {}) {
    const q = local.search.trim().toLowerCase();
    const s = app.shown;
    const own = (id) => { const o = s.props[id]?.owner; return o === null || o === undefined ? '' : app.name(o); };
    const list = ids.filter((id) => !q || `${sq[id].name} ${own(id)} ${sq[id].group ? groupName(sq[id].group) : ''} ${BOARD_NAMES[sq[id].board]}`.toLowerCase().includes(q)).sort((a, b) => sq[a].board - sq[b].board || (sq[a].pos ?? 0) - (sq[b].pos ?? 0));
    const row = (id) => `<button class="pick${local.picked.includes(id) ? ' on' : ''}" data-do="pick:${id}"><i style="background:${squareColor(sq[id])}"></i><b>${esc(sq[id].name)}</b><span>${sq[id].price ? money(sq[id].price) : ''}${own(id) ? ` · ${esc(own(id))}` : ''}</span></button>`;
    return `${head(title, sub)}${ids.length > 8 ? `<input id="picksearch" type="search" placeholder="Search ${ids.length} squares, or click one on the board" value="${esc(local.search)}" autocomplete="off">` : ''}
      <div class="picklist">${list.slice(0, 160).map(row).join('') || '<p class="muted">Nothing matches.</p>'}</div>
      <div class="btns">${btn(max > 1 ? `Confirm ${local.picked.length} of ${max}` : confirm, 'confirm', 'gold', local.picked.length < Math.max(1, min))}${skip ? btn(skip, 'skippick') : ''}</div>`;
  }

  function render() {
    const s = app.shown, pd = s?.pending;
    if (!pd || s.winner) return '';
    if (app.myPid === null) return pd.kind === 'auction' ? auction(pd) : pd.kind.startsWith('casino') ? casinoWatch() : '';
    if (app.me.auto) return `${head('Autopilot is playing for you')}<div class="btns">${btn('Take back control', 'autooff', 'gold')}</div>`;
    reset(pd);
    const p = me();
    if (p.bankrupt) return pd.kind === 'auction' ? auction(pd) : '';
    if (pd.kind === 'auction') return auction(pd);
    if (pd.kind.startsWith('casino')) return casino(pd, p);
    if (pd.p !== app.myPid) return '';
    switch (pd.kind) {
      case 'turn': return turn(pd, p);
      case 'jail': return head('You are in jail', p.jail.turns >= 1 ? `Failed attempts: ${p.jail.turns} of 3. After three you pay the $50 fine and walk out.` : 'Roll a double to get out. If you miss, you move round the jail loop with one die.')
        + `<div class="btns">${btn('Roll for a double', 'act:jailRoll', 'gold big')}${pd.card ? btn('Use Get Out of Jail Free', 'act:jailCard') : ''}</div>`;
      case 'buy': {
        const short = p.cash < pd.price, resort = sq[pd.sq].kind === 'resort';
        return `<div class="with-deed">${deedHTML(pd.sq, s, app.view.members)}<div>${head(`Buy ${esc(sq[pd.sq].name)}?`, short ? `You have ${money(p.cash)}. Mortgage or sell something to afford it.` : `You have ${money(p.cash)}, and ${money(p.cash - pd.price)} after buying.`)}
          <div class="btns col">${btn(`Buy for ${money(pd.price)}`, 'act:buy', 'gold big', short)}${btn(resort ? 'Leave it unsold' : 'Send it to auction', 'act:decline')}</div>${tools(p)}</div></div>`;
      }
      case 'birthday': return head('Birthday Gift') + `<div class="btns">${btn(`Take ${money(RULES.birthday.cash)}`, 'act:cash', 'gold big')}${btn('Take a bus ticket', 'act:ticket', 'big')}</div>`;
      case 'busFace': return head('You rolled the Bus') + `<div class="btns">${btn('Take a bus ticket', 'act:ticket', 'gold big')}${btn('Move on to the nearest Chance or Community Chest', 'act:chance', 'big')}</div>`;
      case 'ride': {
        const list = Model.transitList[p.board], at = list.indexOf(p.loc);
        const opts = Array.from({ length: pd.max }, (_, i) => { const id = list[at + i + 1] || Model.AIRPORT[p.board]; const o = s.props[id]?.owner; return `<button class="pick" data-do="ride:${i + 1}" data-sq="${id}"><i style="background:${squareColor(sq[id])}"></i><b>${esc(sq[id].name)}</b><span>${o === app.myPid ? 'yours, free' : money(RULES.transit.farePerStop * (i + 1)) + (o !== null && o !== undefined ? ` to ${esc(app.name(o))}` : '')}</span></button>`; });
        return head('Take the train?', 'Up to four stops ahead. You resolve the station you get off at.') + `<div class="picklist">${opts.join('')}</div><div class="btns">${btn('Stay here', 'act:stay', 'gold')}</div>`;
      }
      case 'housing': {
        const acts = Engine.legalActions(s, app.myPid).filter((a) => a.type === 'buildDiscount');
        return head('Housing Market', 'Houses at half price on any set you can build on.') + `<div class="picklist">${acts.map((a) => `<button class="pick" data-do="half:${a.sq}" data-sq="${a.sq}"><i style="background:${squareColor(sq[a.sq])}"></i><b>${esc(sq[a.sq].name)}</b><span>${s.props[a.sq].lvl} → ${s.props[a.sq].lvl + 1} houses · ${money(Math.floor(sq[a.sq].cost.house / 2))}</span></button>`).join('') || '<p class="muted">You have no set that can take another house right now.</p>'}</div><div class="btns">${btn('Done', 'act:done', 'gold')}</div>`;
      }
      case 'debt': return head(`You owe ${money(pd.owe)}`, `${pd.why ? esc(pd.why) + '. ' : ''}You have ${money(p.cash)}. Sell buildings, mortgage property or make a deal to raise ${money(pd.owe - p.cash)}.`)
        + `<div class="btns">${btn(`${icon('house')}Raise cash`, 'manage', 'gold big')}${btn(`${icon('swap')}Trade`, 'trade')}${btn('Declare bankruptcy', 'bankrupt', 'danger')}</div>`;
      case 'choosePlayer': return head('Rob another inmate', 'Take $100 from one of them.') + `<div class="people">${pd.options.map((id) => person(id, `rob:${id}`)).join('')}</div>`;
      case 'choose': return choose(pd);
      default: return '';
    }
  }
  const person = (pid, act) => { const m = app.view.members.find((x) => x.pid === pid); return `<button class="person" data-do="${act}"><img src="${portraitURL(m)}" alt=""><b>${esc(m.name)}</b><span>${money(app.shown.players[pid].cash)}</span></button>`; };

  function turn(pd, p) {
    if (local.ticket) return picker(ticketTargets().map((t) => t.id), 'Use a bus ticket', p.board === 3 ? 'Ride to any square within 12 steps.' : 'Ride up to 12 squares ahead instead of rolling.', { confirm: 'Ride here', skip: 'Back' });
    if (local.subway) return picker(choices().ids, 'Take the Subway', 'Travel to any street on boards 1 to 3 instead of rolling.', { confirm: 'Travel here', skip: 'Back' });
    if (pd.phase === 'post') return head('Your move is done', 'Build, trade or end your turn.') + `<div class="btns">${btn('End turn <kbd>Space</kbd>', 'act:end', 'gold big')}</div>${tools(p)}`;
    const where = `${BOARD_NAMES[p.board]}, ${sq[p.loc].name}${p.reverse ? ', moving in reverse' : ''}`;
    return head(pd.reroll ? 'Doubles! Roll again' : 'Your turn', esc(where)) + `<div class="btns">${btn('Roll the dice <kbd>Space</kbd>', 'act:roll', 'gold big')}${p.tickets ? btn(`${icon('bus')}Bus ticket (${p.tickets})`, 'ticket') : ''}${p.subway === 'ready' ? btn(`${icon('metro')}Subway`, 'subway') : ''}</div>${tools(p)}`;
  }

  const CHOOSE = {
    goto: ['Move anywhere', 'Pick the square to move to.', 'Go here'], resortMove: ['Pick your route', 'Any square you can reach with this roll. Landing on the airport flies you off the Resort.', 'Walk here'],
    auctionPick: ['Auction square', 'Pick the property the Bank will auction.', 'Auction it'], housingCrisis: ['Housing crisis', 'Place a free house on up to five of your streets without houses.', 'Place'],
    sky: ['Touch the sky', 'Turn one of your streets with houses into a skyscraper.', 'Build it'], gamba: ['Gamba time', 'Choose a Resort casino.', 'Go there'],
    bankers: ['In with the bankers', 'Lift the mortgage on up to four properties for free.', 'Unmortgage'], insider: ['Insider', 'Buy any unowned property at half price.', 'Buy it'],
  };
  function choose(pd) {
    const [t, sub, ok] = CHOOSE[pd.purpose] || ['Choose a square', '', 'Choose'];
    return picker(pd.options, t, pd.purpose === 'auctionPick' && pd.seller !== null && pd.seller !== undefined ? 'Everything is owned, so you must put one of your own properties up.' : sub, { max: pd.max, min: pd.min ?? 0, confirm: ok, skip: (pd.min ?? 0) === 0 ? 'Skip' : null });
  }

  // ---------------------------------------------------------------- auction
  function auction(pd) {
    const s = app.shown, p = app.myPid === null ? null : me();
    const top = pd.bestBy === null ? 'No bids yet' : pd.bestBy === app.myPid ? 'You lead with' : `${esc(app.name(pd.bestBy))} leads with`;
    const inIt = p && pd.active.includes(app.myPid), mine = pd.bestBy === app.myPid;
    const minBid = pd.best + 1;
    const steps = [10, 50, 100, 250].map((k) => pd.best + k).filter((v) => p && v <= p.cash);
    if (local.bid === null || local.bid < minBid) local.bid = Math.min(p ? p.cash : 0, pd.best ? pd.best + 10 : Math.max(10, Math.round(sq[pd.sq].price / 20) * 10));
    const people = s.players.filter((q) => !q.bankrupt).map((q) => { const m = app.view.members.find((x) => x.pid === q.id); const out = !pd.active.includes(q.id); return `<span class="bidder${out ? ' out' : ''}${pd.bestBy === q.id ? ' top' : ''}" title="${esc(q.name)}${out ? ' is out' : ''}"><img src="${portraitURL(m)}" alt="${esc(q.name)}"></span>`; }).join('');
    return `<div class="with-deed">${deedHTML(pd.sq, s, app.view.members)}<div>${head(`Auction${pd.seller !== null ? ` for ${esc(app.name(pd.seller))}` : ''}`)}
      <div class="bidnow"><small>${top}</small><strong>${pd.best ? money(pd.best) : 'Open'}</strong></div><div class="bidders">${people}</div>
      ${!inIt ? `<p class="muted">${!p ? (app.me?.role === 'banker' ? 'You run this auction.' : 'You are watching.') : p.jail ? 'You cannot bid from jail.' : 'You are out of this auction.'}</p>${app.me?.role === 'banker' ? `<div class="btns">${btn(`${icon('gavel')}Bring the hammer down`, 'hammer', 'gold big')}</div>` : ''}`
        : mine ? '<p class="muted">You have the highest bid. Waiting for the others.</p>'
          : `<div class="btns">${steps.map((v) => btn(money(v), `bid:${v}`)).join('')}</div><div class="btns"><label class="amt">$<input id="bidamt" type="number" min="${minBid}" max="${p.cash}" value="${local.bid}"></label>${btn('Bid', 'bidamt', 'gold', p.cash < minBid)}${btn('Pass', 'act:pass')}</div><p class="muted">You have ${money(p.cash)}</p>`}
    </div></div>`;
  }

  // ---------------------------------------------------------------- casino
  function casinoWatch() { return ''; }
  function roulette(last) {
    const total = {}; for (const b of local.bets) { const k = b.k + (b.n ?? ''); total[k] = (total[k] || 0) + b.amt; }
    const cell = (k, n, label, cls = '') => { const t = total[k + (n ?? '')]; return `<button class="rb ${cls}" data-do="rbet:${k}${n === undefined ? '' : `,${n}`}">${label}${t ? `<em>${t >= 1000 ? `${Math.round(t / 100) / 10}k` : t}</em>` : ''}</button>`; };
    const num = (n) => cell('number', n, n, n === 0 ? 'zero' : Casino.RED.has(n) ? 'red' : 'black');
    let grid = `<div class="rgrid">${num(0)}`;
    for (let row = 0; row < 3; row++) { for (let c = 0; c < 12; c++) grid += num(c * 3 + 3 - row); grid += cell('column', 3 - row, '2:1', 'col'); }
    grid += '</div><div class="rrow">' + [1, 2, 3].map((n) => cell('dozen', n, ['1st 12', '2nd 12', '3rd 12'][n - 1])).join('') + '</div><div class="rrow six">' + [['low', '1-18'], ['even', 'Even'], ['red', 'Red', 'red'], ['black', 'Black', 'black'], ['odd', 'Odd'], ['high', '19-36']].map(([k, l, c]) => cell(k, undefined, l, c || '')).join('') + '</div>';
    return grid + (last ? '' : '');
  }
  function casino(pd, p) {
    const s = app.shown, c = s.casino;
    if (pd.kind === 'casino') {
      if (pd.p !== app.myPid) return '';
      const can = p.cash >= RULES.casino.minBet;
      return head('Welcome to the casino', can ? 'Winnings come from the Bank. Losses go into the Free Parking pot.' : `You need at least ${money(RULES.casino.minBet)} to play.`) + `<div class="btns">${btn('Roulette<small>3 spins</small>', 'game:roulette', 'gold big', !can)}${btn('Blackjack<small>4 hands</small>', 'game:blackjack', 'gold big', !can)}${btn('Walk past', 'act:skip')}</div>`;
    }
    const game = c ? c.game : pd.game;
    const title = game === 'roulette' ? 'Roulette' : 'Blackjack';
    if (pd.kind === 'casinoJoin') {
      if (pd.p === app.myPid) return head(`Your ${game} table`, pd.requests.length ? 'Somebody wants to join.' : 'Up to two other players may ask to join.') + `<div class="people">${pd.requests.map((id) => `<div class="person"><img src="${portraitURL(app.view.members.find((m) => m.pid === id))}" alt=""><b>${esc(app.name(id))}</b><div class="btns">${btn('Let in', `approve:${id}`, 'gold')}${btn('No', `deny:${id}`)}</div></div>`).join('')}</div>${c.seats.length > 1 ? `<p class="muted">At the table: ${c.seats.map((id) => esc(app.name(id))).join(', ')}</p>` : ''}<div class="btns">${btn('Start playing', 'act:start', 'gold big')}</div>`;
      const asked = pd.requests.includes(app.myPid), denied = pd.denied.includes(app.myPid), seated = c.seats.includes(app.myPid);
      if (seated || p.jail || p.cash < RULES.casino.minBet) return seated ? head(`You have a seat at the ${game} table`, `Waiting for ${esc(app.name(pd.p))} to start.`) : '';
      return head(`${esc(app.name(pd.p))} is at the ${game} table`, denied ? 'They said no this time.' : asked ? 'You asked to join. Waiting for an answer.' : 'You can join in from anywhere on the boards.') + (asked || denied ? '' : `<div class="btns">${btn('Ask to join', 'act:request', 'gold')}</div>`);
    }
    if (!c || !c.seats.includes(app.myPid)) return '';
    const net = c.net[app.myPid] || 0;
    const score = `Round ${c.round} of ${c.rounds} · ${net === 0 ? 'even so far' : net > 0 ? `up ${money(net)}` : `down ${money(-net)}`}`;
    if (pd.kind === 'casinoBet') {
      if (!pd.waiting.includes(app.myPid)) return head(title, `${score}. Waiting for the other bets.`);
      if (game === 'roulette') {
        const sum = local.bets.reduce((t, b) => t + b.amt, 0);
        return `${head('Place your bets', score)}${roulette()}<div class="chips">${CHIPS.filter((v) => v <= p.cash).map((v) => `<button class="cchip c${v}${local.chip === v ? ' on' : ''}" data-do="chip:${v}">${v >= 1000 ? '1k' : v}</button>`).join('')}<button class="cchip all${local.chip === 'all' ? ' on' : ''}" data-do="chip:all">All in</button><span>On the table <b>${money(sum)}</b> of ${money(p.cash)}</span></div>
          <div class="btns">${btn(`Spin for ${money(sum)}`, 'rspin', 'gold big', sum < RULES.casino.minBet || sum > p.cash)}${btn('Clear', 'rclear', '', !sum)}${btn('Leave the table', 'act:leave')}</div>`;
      }
      return `${head('Blackjack', score)}<div class="btns">${[50, 100, 250, 500, 1000].filter((v) => v <= p.cash).map((v) => btn(money(v), `bjset:${v}`, local.bet === v ? 'on' : '')).join('')}${btn('All in', `bjset:${p.cash}`, local.bet === p.cash ? 'on' : '')}</div><div class="btns"><label class="amt">$<input id="bjamt" type="number" min="50" max="${p.cash}" value="${local.bet}"></label>${btn('Deal', 'bjbet', 'gold big')}${btn('Leave the table', 'act:leave')}</div>`;
    }
    if (pd.kind === 'casinoHand') {
      const up = c.dealer, hv = (cards) => Casino.handValue(cards.filter((x) => x !== null));
      const hands = c.hands.map((h, i) => { const v = hv(h.cards); return `<div class="hand${i === pd.hand ? ' on' : ''}"><small>${h.p === app.myPid ? 'You' : esc(app.name(h.p))} · ${money(h.bet)}</small><div>${h.cards.map(cardFace).join('')}</div><b>${v.soft && v.total < 21 ? 'soft ' : ''}${v.total}${v.total > 21 ? ' bust' : ''}</b></div>`; }).join('');
      const acts = pd.p === app.myPid ? Engine.legalActions(s, app.myPid).map((a) => a.type) : [];
      return `${head('Blackjack', score)}<div class="bjtable"><div class="hand"><small>Dealer</small><div>${up.map(cardFace).join('')}</div><b>${hv(up).total}</b></div>${hands}</div><div class="btns">${acts.length ? acts.map((a) => btn({ hit: 'Hit', stand: 'Stand', double: 'Double', split: 'Split' }[a], `act:${a}`, a === 'hit' || a === 'stand' ? 'gold big' : 'big')).join('') : `<p class="muted">${esc(app.name(pd.p))} is playing.</p>`}</div>`;
    }
    return '';
  }

  // ---------------------------------------------------------------- input
  function togglePick(id) {
    const c = choices();
    if (!c || !c.ids.includes(id)) return false;
    if (c.max === 1) local.picked = [id];
    else if (local.picked.includes(id)) local.picked = local.picked.filter((x) => x !== id);
    else if (local.picked.length < c.max) local.picked.push(id);
    app.focus(id);
    app.refreshDecision();
    return true;
  }
  function handle(name, arg) {
    const pd = app.shown?.pending;
    if (!pd) return false;
    switch (name) {
      case 'act': app.act({ type: arg }); return true;
      case 'ticket': local.ticket = true; local.picked = []; app.refreshDecision(); return true;
      case 'subway': local.subway = true; local.picked = []; app.refreshDecision(); return true;
      case 'pick': togglePick(arg); return true;
      case 'skippick': if (local.ticket || local.subway) { local.ticket = local.subway = false; local.picked = []; app.refreshDecision(); } else app.act({ type: 'choose', ids: [] }); return true;
      case 'confirm':
        if (local.ticket) app.act(ticketTargets().find((t) => t.id === local.picked[0]).act);
        else if (local.subway) app.act({ type: 'subway', to: local.picked[0] });
        else app.act({ type: 'choose', ids: local.picked });
        return true;
      case 'ride': app.act({ type: 'ride', stops: Number(arg) }); return true;
      case 'half': app.act({ type: 'buildDiscount', sq: arg }); return true;
      case 'rob': app.act({ type: 'choosePlayer', target: Number(arg) }); return true;
      case 'bid': app.act({ type: 'bid', amount: Number(arg) }); return true;
      case 'bidamt': app.act({ type: 'bid', amount: Number(document.getElementById('bidamt').value) }); return true;
      case 'game': app.act({ type: 'play', game: arg }); return true;
      case 'approve': case 'deny': app.act({ type: name, target: Number(arg) }); return true;
      case 'chip': local.chip = arg === 'all' ? 'all' : Number(arg); app.refreshDecision(); return true;
      case 'rbet': {
        const [k, n] = arg.split(','), left = me().cash - local.bets.reduce((t, b) => t + b.amt, 0), amt = local.chip === 'all' ? left : Math.min(local.chip, left);
        if (amt > 0) { const same = local.bets.find((b) => b.k === k && String(b.n ?? '') === (n ?? '')); if (same) same.amt += amt; else local.bets.push({ k, ...(n === undefined ? {} : { n: Number(n) }), amt }); }
        app.refreshDecision(); return true;
      }
      case 'rclear': local.bets = []; app.refreshDecision(); return true;
      case 'rspin': app.act({ type: 'bet', bets: local.bets }); return true;
      case 'bjset': local.bet = Number(arg); app.refreshDecision(); return true;
      case 'bjbet': local.bet = Math.floor(Number(document.getElementById('bjamt').value)); app.act({ type: 'bet', amount: local.bet }); return true;
      default: return false;
    }
  }
  function input(el) {
    if (el.id === 'picksearch') { local.search = el.value; app.refreshDecision(); return true; }
    if (el.id === 'bidamt') { local.bid = Number(el.value); return true; }
    if (el.id === 'bjamt') { local.bet = Number(el.value); return true; }
    return false;
  }
  const spaceAction = () => { const pd = app.shown?.pending; if (!pd || pd.p !== app.myPid || pd.kind !== 'turn' || local.ticket || local.subway) return null; return pd.phase === 'pre' ? 'roll' : 'end'; };
  return { render, handle, input, choices, togglePick, spaceAction, cardFace };
}
export { btn, chip, Calc };
