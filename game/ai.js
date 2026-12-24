'use strict';
// AI players. Every persona uses the same brain with different weights, so each has a recognisable style.
// Pure functions of the game state: decide() answers whatever the engine is asking, findTrade() and
// acceptsTrade() handle deals, and quip() gives them something to say. `rnd` is a () => [0,1) function.
const M = require('./model');
const C = require('./calc');
const Engine = require('./engine');
const { handValue, points } = require('./casino');
const { RULES, sq, groups } = M;

// buy: how eagerly it values property. reserve: cash it likes to keep. build: appetite for buildings.
// gamble: chance to play a casino it lands on. bet: share of spare cash staked. trade: how often it offers deals.
// greed: how much better than fair a deal must be. noise: how random it is. likes: extra weight per property kind.
const PERSONAS = [
  { id: 'shark', name: 'Viktor Haj', title: 'The Shark', about: 'Buys everything in sight, bids you up and squeezes you in trades.', buy: 1.3, reserve: 0.45, build: 1, gamble: 0.3, bet: 0.1, trade: 0.45, greed: 0.25, noise: 0.05, likes: {} },
  { id: 'banker', name: 'Greta Grosshandlare', title: 'The Banker', about: 'Patient and careful. Sits on a pile of cash and never gambles.', buy: 0.95, reserve: 1.7, build: 0.8, gamble: 0, bet: 0, trade: 0.15, greed: 0.3, noise: 0.03, likes: { rail: 1.15, luxury: 1.2 } },
  { id: 'gambler', name: 'Rolf Rulett', title: 'The High Roller', about: 'Lives for the casino. Always has a feeling about number 17.', buy: 1, reserve: 0.4, build: 0.8, gamble: 1, bet: 0.4, trade: 0.25, greed: 0, noise: 0.15, likes: {} },
  { id: 'architect', name: 'Selma Skyline', title: 'The Architect', about: 'Collects colour sets and builds them into skyscrapers.', buy: 1, reserve: 0.55, build: 1.7, gamble: 0.05, bet: 0.05, trade: 0.4, greed: 0.05, noise: 0.05, likes: { street: 1.3, utility: 0.75, cab: 0.7, transit: 0.75 } },
  { id: 'baron', name: 'Don Carlo Kilowatt', title: 'The Utility Baron', about: 'Trains, power plants and taxis. If it sends an invoice, he wants it.', buy: 1.02, reserve: 0.7, build: 0.8, gamble: 0.15, bet: 0.06, trade: 0.3, greed: 0.1, noise: 0.05, likes: { rail: 1.6, utility: 1.6, cab: 1.4, luxury: 1.4, transit: 1.45, street: 0.85 } },
  { id: 'professor', name: 'Professor Lund', title: 'The Calculator', about: 'Plays the odds. The hardest one to beat over a long game.', buy: 1.12, reserve: 0.8, build: 1.2, gamble: 0, bet: 0, trade: 0.4, greed: 0.1, noise: 0, likes: { resort: 1.15 } },
  { id: 'madame', name: 'Madame Riviera', title: 'The Jet-Setter', about: 'Would rather be on the Resort board. Pays any price for a luxury resort.', buy: 1.02, reserve: 0.6, build: 0.9, gamble: 0.55, bet: 0.12, trade: 0.25, greed: 0.05, noise: 0.08, likes: { resort: 1.8, luxury: 1.6 } },
  { id: 'chaos', name: 'Kaos-Kim', title: 'The Wildcard', about: 'Nobody knows what Kim will do next, Kim included.', buy: 1.05, reserve: 0.3, build: 1, gamble: 0.6, bet: 0.25, trade: 0.5, greed: -0.15, noise: 0.45, likes: {} },
  { id: 'dealer', name: 'Dolly Deal', title: 'The Dealmaker', about: 'Has an offer for you. Then another one.', buy: 1.05, reserve: 0.65, build: 1.1, gamble: 0.1, bet: 0.05, trade: 0.95, greed: 0.05, noise: 0.05, likes: {} },
];
const personaById = Object.fromEntries(PERSONAS.map((p) => [p.id, p]));

const KIND = { street: 1.05, rail: 1.05, utility: 0.95, cab: 0.65, luxury: 1.15, transit: 0.85, resort: 1.35 };
const boardStreets = M.streetsOfBoard.map((l) => l.length);

// How close a player is to one of the instant wins, 0..1.
function winProgress(p) {
  return Math.max(p.count123 / M.WIN_PROPERTIES, ...p.streets.map((n, b) => n / boardStreets[b]));
}

// What property `id` is worth to player `p`, whether or not they already own it.
function worth(state, p, id, per) {
  const s = sq[id];
  let v = s.price * KIND[s.kind] * (per.likes[s.kind] || 1);
  if (s.kind === 'street') {
    const g = groups[s.group];
    let mine = 0;
    const rivals = {};
    for (const m of g.members) {
      if (m === id) continue;
      const o = state.props[m].owner;
      if (o === p.id) mine++; else if (o !== null) rivals[o] = (rivals[o] || 0) + 1;
    }
    const need = g.size - g.buildGap;
    const like = per.likes.street || 1;
    if (mine + 1 === g.size) v += s.price * 1.3 * like;
    else if (mine + 1 >= need) v += s.price * 1.1 * like;
    else v += s.price * 0.5 * like * (mine / g.size);
    for (const n of Object.values(rivals)) if (n + 1 >= need) v += s.price * 0.45; // keep it from someone who needs it
  } else if (s.kind === 'rail') v += Math.min(C.countOwned(state, p.id, 'rail', s.board), 4) * 45;
  else if (s.kind === 'utility') v += Math.min(C.countOwned(state, p.id, 'utility', s.board), 10) * 28;
  else if (s.kind === 'resort') v += C.resortBonus(state, p.id) * 60;
  else if (s.kind === 'transit') v += C.countOwned(state, p.id, 'transit', s.board) * 25;
  if (state.props[id].mortgaged) v -= C.unmortgageCost(id) * 0.8;
  if (s.board <= 2) { // the instant wins make every property on boards 1 to 3 matter more late in the game
    const close = Math.max(p.count123 / M.WIN_PROPERTIES, s.kind === 'street' ? p.streets[s.board] / boardStreets[s.board] : 0);
    if (close > 0.5) v *= 1 + (close - 0.5) * 3;
  }
  // Money loses its meaning as it piles up: a rich player pays (and asks) more.
  return v * (1 + Math.min(8, Math.max(0, p.cash - 2500) / 5000));
}

// Extra value in stopping a rival who is about to win with this property.
function blockValue(state, p, id) {
  const s = sq[id];
  if (s.board > 2) return 0;
  let top = 0;
  for (const q of state.players) {
    if (q.id === p.id || q.bankrupt) continue;
    const c = Math.max(q.count123 / M.WIN_PROPERTIES, s.kind === 'street' ? q.streets[s.board] / boardStreets[s.board] : 0);
    if (c > top) top = c;
  }
  return top > 0.8 ? s.price * (top - 0.8) * 25 : 0;
}

// Worst rent this player could face in the next few moves, used to size the cash cushion.
function danger(state, p) {
  if (p.board > 2 || p.jail) return 300;
  const path = M.boards[p.board].path;
  const pos = path.indexOf(p.loc);
  let worst = 0;
  for (let k = 2; k <= 15; k++) {
    const id = path[pos + (p.reverse ? -k : k)];
    if (!id || !M.isProperty(id)) continue;
    const due = C.rentDue(state, id, p, { white: 7, all: 7 });
    if (due && due.total > worst) worst = due.total;
  }
  return worst;
}
const reserve = (state, p, per) => per.reserve * (180 + 0.75 * danger(state, p) + Math.min(400, state.turnNo));

// Expected value of ending a move on square `id`.
function landScore(state, p, id, per) {
  const s = sq[id];
  if (M.isProperty(id)) {
    const pr = state.props[id];
    if (pr.owner === p.id) return 5;
    if (pr.owner === null) return p.cash >= s.price ? Math.max(10, worth(state, p, id, per) + blockValue(state, p, id) - s.price * 0.8) : 5;
    const due = C.rentDue(state, id, p, { white: 7, all: 7 });
    if (!due) return 0;
    return due.total >= p.cash ? -due.total * 2 : -due.total;
  }
  const go = C.goPayout(state, p);
  switch (s.kind) {
    case 'go': return go;
    case 'airport': return p.board === 3 ? go * 0.9 : go; // flying lands on another GO, which pays
    case 'freeParking': return state.pot;
    case 'taxRefund': return state.pot / 2;
    case 'goToJail': case 'jailEntrance': return p.held.godfather.length || p.held.specialBoy.length ? -100 : -450;
    case 'payDay': return 350;
    case 'bonus': return 300;
    case 'birthday': return 250;
    case 'casino': return per.gamble * 250;
    case 'tax': return s.tax.mode === 'flat' ? -s.tax.amount : -Math.max(s.tax.min, (go * s.tax.percent) / 100);
    case 'special': return 120;
    case 'housingMarket': return Object.keys(p.owned).some((x) => C.nextBuild(state, p, x, { housesOnly: true })) ? 200 * per.build : 0;
    case 'busTicket': return 60;
    case 'subway': return 80;
    case 'auction': return 80;
    case 'reverse': return -120;
    default: return 30;
  }
}
const best = (list, score) => list.reduce((a, x) => { const v = score(x); return !a || v > a.v ? { x, v } : a; }, null);

// ---------------------------------------------------------------- spending

function rentAt(id, lvl, whole) {
  const r = sq[id].rent;
  if (lvl === 6) return r.skyscraper;
  if (lvl === 5) return r.hotel;
  return lvl ? r.houses[lvl - 1] : whole ? r.set : r.base;
}
// The best thing to spend spare cash on, or null.
function improvement(state, p, per, acts, discount = 1) {
  const spare = p.cash - reserve(state, p, per);
  const opts = [];
  for (const a of acts) {
    const s = sq[a.sq];
    if (a.type === 'build' || a.type === 'buildDiscount') {
      const nb = C.nextBuild(state, p, a.sq, { housesOnly: a.type === 'buildDiscount' });
      const lvl = state.props[a.sq].lvl;
      const cost = nb.cost * discount;
      const gain = rentAt(a.sq, nb.to, false) - rentAt(a.sq, lvl, C.ownsWholeGroup(state, p.id, s.group));
      if (cost <= spare) opts.push({ a, v: ((gain * per.build) / cost) * (nb.to === 3 ? 1.3 : 1) });
    } else if (a.type === 'depot' && spare >= RULES.rail.depotCost) {
      const already = Object.keys(p.owned).some((x) => sq[x].kind === 'rail' && sq[x].board === s.board && state.props[x].depot);
      const n = Math.min(4, C.countOwned(state, p.id, 'rail', s.board));
      if (!already) opts.push({ a, v: RULES.rail.rents[n - 1] / 100 * per.build });
    } else if (a.type === 'upgrade' && spare >= RULES.resort.upgradeCost) opts.push({ a, v: 0.75 * (per.likes.resort || 1) });
    else if (a.type === 'unmortgage' && spare >= C.unmortgageCost(a.sq) * 1.5) opts.push({ a, v: 0.35 });
  }
  const b = best(opts, (o) => o.v);
  return b && b.v > 0.2 ? b.x.a : null;
}

// Raise cash while hurting ourselves as little as possible.
function raiseCash(state, p, per, acts) {
  const cost = (a) => {
    const s = sq[a.sq];
    if (a.type === 'mortgage') {
      const inSet = s.kind === 'street' && C.ownerSetMembers(state, p.id, s.group).length >= groups[s.group].size - groups[s.group].buildGap;
      return worth(state, p, a.sq, per) / C.mortgageValue(a.sq) + (inSet ? 1.5 : 0);
    }
    if (a.type === 'sellDepot') return 5;
    if (a.type === 'sellUpgrade') return 3.2;
    return 4 + state.props[a.sq].lvl * 0.2;
  };
  const list = acts.filter((a) => ['mortgage', 'sell', 'sellDepot', 'sellUpgrade'].includes(a.type));
  const b = best(list, (a) => -cost(a));
  return b ? b.x : null;
}

// ---------------------------------------------------------------- decisions

function rouletteBets(state, p, per, amount, rnd) {
  const split = (parts) => { const each = Math.floor(amount / parts.length); return parts.map((x, i) => ({ ...x, amt: i ? each : amount - each * (parts.length - 1) })); };
  if (per.id === 'gambler') return split([{ k: 'number', n: 17 }, { k: 'black' }, { k: 'dozen', n: 2 }]);
  if (per.id === 'chaos') return split([{ k: 'number', n: Math.floor(rnd() * 37) }, { k: 'number', n: Math.floor(rnd() * 37) }]);
  if (per.id === 'madame') return split([{ k: 'red' }, { k: 'column', n: 2 }]);
  return [{ k: rnd() < 0.5 ? 'red' : 'black', amt: amount }];
}
function blackjackPlay(state, pd, legal) {
  const c = state.casino;
  const cards = c.hands[pd.hand].cards;
  const { total, soft } = handValue(cards);
  const up = points(c.dealer[0]);
  const can = (t) => legal.some((a) => a.type === t);
  const pair = points(cards[0]);
  if (can('split') && (pair === 11 || pair === 8 || (up <= 6 && [2, 3, 6, 7, 9].includes(pair)))) return 'split';
  if (can('double') && !soft && (total === 11 || (total === 10 && up <= 9) || (total === 9 && up >= 3 && up <= 6))) return 'double';
  if (soft) return total <= 17 || (total === 18 && up >= 9) ? 'hit' : 'stand';
  if (total <= 11) return 'hit';
  if (total === 12) return up >= 4 && up <= 6 ? 'stand' : 'hit';
  return total <= 16 && up >= 7 ? 'hit' : 'stand';
}

function decide(state, pid, per, rnd = Math.random) {
  const pd = state.pending;
  const p = state.players[pid];
  const acts = Engine.legalActions(state, pid);
  const wild = rnd() < per.noise;
  const score = (id) => landScore(state, p, id, per) * (1 + (rnd() - 0.5) * per.noise);
  const pickOne = (arr) => arr[Math.floor(rnd() * arr.length)];

  switch (pd.kind) {
    case 'turn': {
      if (pd.p !== pid) return null;
      const imp = improvement(state, p, per, acts);
      if (imp) return imp;
      if (pd.phase === 'post') return { type: 'end' };
      const subway = acts.filter((a) => a.type === 'subway');
      if (subway.length) { const b = best(subway, (a) => score(a.to)); if (b.v > 60) return b.x; }
      const tickets = acts.filter((a) => a.type === 'ticket');
      if (tickets.length) {
        const path = p.board <= 2 ? [...M.boards[p.board].path, M.AIRPORT[p.board]] : null;
        const at = path ? path.indexOf(p.loc) : 0;
        const target = (a) => a.to || path[Math.max(0, Math.min(path.length - 1, at + (p.reverse ? -a.steps : a.steps)))];
        const b = best(tickets, (a) => score(target(a)));
        if (b.v > (wild ? 60 : p.tickets > 2 ? 110 : 190)) return b.x;
      }
      return { type: 'roll' };
    }
    case 'jail': return acts.find((a) => a.type === 'jailCard') || { type: 'jailRoll' };
    case 'buy': {
      const v = (worth(state, p, pd.sq, per) + blockValue(state, p, pd.sq)) * per.buy;
      const keep = reserve(state, p, per);
      if (wild) return p.cash >= pd.price && rnd() < 0.6 ? { type: 'buy' } : { type: 'decline' };
      if (p.cash >= pd.price) {
        const left = p.cash - pd.price;
        return v >= pd.price * 0.9 && (left >= keep * 0.4 || v > pd.price * 1.7) ? { type: 'buy' } : { type: 'decline' };
      }
      // Short of cash: worth mortgaging for if it completes something.
      if (v > pd.price * 2) { const m = raiseCash(state, p, per, acts.filter((a) => a.type === 'mortgage')); if (m) return m; }
      return { type: 'decline' };
    }
    case 'auction': {
      const id = pd.sq;
      const bid = acts.find((a) => a.type === 'bid');
      const limit = Math.min((worth(state, p, id, per) + blockValue(state, p, id)) * per.buy * (0.82 + rnd() * 0.12), p.cash - reserve(state, p, per) * 0.4);
      if (!bid || limit < bid.min) return { type: 'pass' };
      const step = Math.max(5, Math.round((limit * (0.08 + rnd() * 0.14)) / 5) * 5);
      const open = pd.best ? pd.best + step : Math.max(10, Math.round((limit * 0.3) / 10) * 10);
      return { type: 'bid', amount: Math.max(bid.min, Math.min(Math.floor(limit), bid.max, open)) };
    }
    case 'birthday': return { type: p.tickets < 2 && rnd() < 0.35 ? 'ticket' : 'cash' };
    case 'busFace': return { type: p.tickets < 3 ? 'ticket' : 'chance' };
    case 'ride': {
      const list = M.transitList[p.board];
      const at = list.indexOf(p.loc);
      const rides = acts.filter((a) => a.type === 'ride');
      const b = best(rides, (a) => {
        const end = list[at + a.stops] || M.AIRPORT[p.board];
        const owner = state.props[end] ? state.props[end].owner : null;
        return score(end) - (owner === p.id ? 0 : a.stops * RULES.transit.farePerStop);
      });
      return b && b.v > 40 ? b.x : { type: 'stay' };
    }
    case 'casino': {
      const spare = p.cash - reserve(state, p, per);
      if (spare < 4 * RULES.casino.minBet || rnd() > per.gamble) return { type: 'skip' };
      return { type: 'play', game: per.id === 'gambler' || per.id === 'chaos' ? (rnd() < 0.7 ? 'roulette' : 'blackjack') : rnd() < 0.4 ? 'roulette' : 'blackjack' };
    }
    case 'casinoJoin': return acts.find((a) => a.type === 'approve') || acts.find((a) => a.type === 'deny') || { type: 'start' };
    case 'casinoBet': {
      const spare = p.cash - reserve(state, p, per);
      const amount = Math.max(RULES.casino.minBet, Math.round((spare * per.bet * (0.6 + rnd() * 0.8)) / 10) * 10);
      if (amount > p.cash || (spare < RULES.casino.minBet && per.id !== 'gambler')) return { type: 'leave' };
      return pd.game === 'blackjack' ? { type: 'bet', amount } : { type: 'bet', bets: rouletteBets(state, p, per, amount, rnd) };
    }
    case 'casinoHand': return { type: wild ? pickOne(acts).type : blackjackPlay(state, pd, acts) };
    case 'choosePlayer': return { type: 'choosePlayer', target: best(pd.options, (id) => state.players[id].cash).x };
    case 'housing': return improvement(state, p, per, acts.filter((a) => a.type === 'buildDiscount'), RULES.building.housingMarketDiscount) || { type: 'done' };
    case 'debt': return raiseCash(state, p, per, acts) || { type: 'bankrupt' };
    case 'choose': return { type: 'choose', ids: chooseSquares(state, p, per, pd, score, wild, rnd) };
    default: throw new Error('no AI policy for ' + pd.kind);
  }
}

function chooseSquares(state, p, per, pd, score, wild, rnd) {
  const top = (list, n, f) => list.map((id) => [id, f(id)]).sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0]);
  switch (pd.purpose) {
    case 'housingCrisis': return top(pd.options, pd.max, (id) => rentAt(id, 1, false));
    case 'sky': return top(pd.options, 1, (id) => rentAt(id, 6, false) - rentAt(id, state.props[id].lvl, false));
    case 'bankers': return top(pd.options, pd.max, (id) => C.mortgageValue(id));
    case 'insider': {
      const id = top(pd.options, 1, (x) => worth(state, p, x, per) + blockValue(state, p, x) - sq[x].price / 2)[0];
      return id && p.cash - sq[id].price / 2 > reserve(state, p, per) * 0.3 ? [id] : [];
    }
    case 'auctionPick':
      if (pd.seller !== null && pd.seller !== undefined) return top(pd.options, 1, (id) => -worth(state, p, id, per));
      return top(pd.options, 1, (id) => worth(state, p, id, per) / sq[id].price + (sq[id].price > p.cash ? -2 : 0));
    default:
      if (wild) return [pd.options[Math.floor(rnd() * pd.options.length)]];
      return top(pd.options, 1, score);
  }
}

// Does this AI want to sit down at someone else's casino table?
function wantsSeat(state, pid, per, rnd = Math.random) {
  const p = state.players[pid];
  return p.cash - reserve(state, p, per) > 300 && rnd() < per.gamble * 0.7;
}

// ---------------------------------------------------------------- trades

const HELD_VALUE = { jailFree: 120, specialBoy: 250, godfather: 60 };
const extras = (s) => s.tickets * 70 + Object.entries(HELD_VALUE).reduce((t, [k, v]) => t + v * (s.held ? s.held[k] || 0 : 0), 0);

// Gain in value for `pid` if `offer` goes through. Properties are judged together, one after another, so two
// halves of a set are worth more than the sum of their parts.
function tradeGain(state, pid, per, offer) {
  const p = state.players[pid];
  const other = state.players[offer.from === pid ? offer.to : offer.from];
  const out = offer.from === pid ? offer.give : offer.get;
  const back = offer.from === pid ? offer.get : offer.give;
  const saved = [];
  const move = (id, to) => {
    const pr = state.props[id];
    saved.push([id, pr.owner]);
    delete state.players[pr.owner].owned[id];
    pr.owner = to;
    state.players[to].owned[id] = 1;
  };
  let v = 0;
  for (const id of out.sqs) { v -= worth(state, p, id, per); move(id, other.id); }
  for (const id of back.sqs) { v += worth(state, p, id, per); move(id, p.id); }
  // Handing a rival a set or a win costs more than the property itself.
  for (const id of out.sqs) {
    const s = sq[id];
    if (s.kind === 'street') {
      const g = groups[s.group];
      if (C.ownerSetMembers(state, other.id, s.group).length >= g.size - g.buildGap) v -= s.price * 0.9;
    }
    v -= blockValue(state, p, id);
  }
  for (const [id, owner] of saved.reverse()) {
    delete state.players[state.props[id].owner].owned[id];
    state.props[id].owner = owner;
    state.players[owner].owned[id] = 1;
  }
  const short = Math.max(0, reserve(state, p, per) - (p.cash - out.cash + back.cash));
  return v + back.cash - out.cash - short * 0.6 + extras(back) - extras(out);
}

function acceptsTrade(state, pid, per, offer) {
  const out = offer.from === pid ? offer.give : offer.get;
  const size = out.cash + out.sqs.reduce((t, id) => t + sq[id].price, 0);
  return tradeGain(state, pid, per, offer) > Math.max(10, size * per.greed);
}

// Look for a deal that finishes (or nearly finishes) one of our colour sets. personaOf(pid) returns the
// persona of an AI player, or null for a human, who gets a slightly sweeter offer.
function findTrade(state, pid, per, personaOf, rnd = Math.random) {
  const p = state.players[pid];
  if (p.jail || p.bankrupt || state.winner) return null;
  const wanted = [];
  for (const g of M.data.groups) {
    const mine = C.ownerSetMembers(state, pid, g.id).length;
    if (!mine || mine === g.size) continue;
    for (const id of g.members) {
      const o = state.props[id].owner;
      if (o === null || o === pid) continue;
      const q = state.players[o];
      if (!q.jail && Engine.tradable(state, q, id)) wanted.push({ id, o, v: worth(state, p, id, per) / sq[id].price + rnd() * 0.3 });
    }
  }
  wanted.sort((a, b) => b.v - a.v);
  for (const w of wanted.slice(0, 5)) {
    const q = state.players[w.o];
    const qPer = personaOf(w.o) || { ...personaById.professor, greed: 0.2 };
    const empty = () => ({ cash: 0, sqs: [], tickets: 0, held: {} });
    // First try a swap for something they need, then plain cash.
    const swap = Object.keys(p.owned)
      .filter((id) => sq[id].kind === 'street' && Engine.tradable(state, p, id) && sq[id].group !== sq[w.id].group)
      .map((id) => ({ id, v: worth(state, q, id, qPer) - worth(state, p, id, per) }))
      .sort((a, b) => b.v - a.v)[0];
    for (const give of [...(swap && swap.v > 0 ? [[swap.id]] : []), []]) {
      const offer = { from: pid, to: w.o, give: { ...empty(), sqs: give }, get: { ...empty(), sqs: [w.id] } };
      const need = -tradeGain(state, w.o, qPer, offer) + (give.length ? sq[w.id].price * Math.max(0, qPer.greed) : 0) + sq[w.id].price * (0.12 + Math.max(0, qPer.greed));
      const cash = Math.round(Math.abs(need) / 10) * 10;
      if (need > 0) offer.give.cash = cash; else if (cash > 40) offer.get.cash = Math.min(Math.round(cash / 20) * 10, Math.floor(q.cash / 3));
      if (offer.give.cash > p.cash - reserve(state, p, per) * 0.5) continue;
      if (!acceptsTrade(state, pid, { ...per, greed: Math.min(per.greed, 0.05) }, offer)) continue;
      if (personaOf(w.o) && !acceptsTrade(state, w.o, qPer, offer)) continue;
      try { return Engine.checkTrade(state, offer); } catch { /* somebody cannot afford it */ }
    }
  }
  return null;
}

// ---------------------------------------------------------------- small talk

const LINES = {
  shark: { buy: ['Mine.', 'Smells like money.'], rentIn: ['Pay up.', 'Delicious.'], rentOut: ['Enjoy it while it lasts.'], jail: ['I own this place too.'], win: ['Told you. Everything has a price.'], build: ['Bigger teeth.'], bankrupt: ['Impossible...'], auction: ['Too slow.'] },
  banker: { buy: ['A sound investment.'], rentIn: ['I will note that in the ledger.', 'Exact change, thank you.'], rentOut: ['An unbudgeted expense. Dreadful.'], jail: ['There must be a clerical error.'], win: ['Compound interest, my dears.'], build: ['Within budget.'], bankrupt: ['The books... they do not balance.'], auction: ['Below book value.'] },
  gambler: { buy: ['Feeling lucky!'], rentIn: ['Jackpot!'], rentOut: ['Double or nothing?'], jail: ['Best poker table in town in here.'], win: ['Seventeen! It is always seventeen!'], build: ['All in!'], bankrupt: ['One more spin. Just one more.'], auction: ['I had a feeling.'], casino: ['Seventeen, black. Trust me.', 'The night is young!'] },
  architect: { buy: ['I can see the towers already.'], rentIn: ['Form follows finance.'], rentOut: ['Charming little shack.'], jail: ['These proportions are awful.'], win: ['Now that is a skyline.'], build: ['Higher!', 'Look at those lines.'], bankrupt: ['It was load-bearing money.'], auction: ['It completes the plan.'] },
  baron: { buy: ['The lights stay on because of me.'], rentIn: ['Your invoice, signore.'], rentOut: ['I will remember this.'], jail: ['Who pays the power bill in here?'], win: ['The whole city runs on Carlo.'], build: ['More platforms.'], bankrupt: ['Blackout.'], auction: ['A small monopoly between friends.'] },
  professor: { buy: ['Expected value: positive.'], rentIn: ['As predicted.'], rentOut: ['Within one standard deviation.'], jail: ['Statistically inevitable.'], win: ['The proof is complete.'], build: ['Marginal return acceptable.'], bankrupt: ['I must have dropped a sign.'], auction: ['Below my estimate.'] },
  madame: { buy: ['Darling, wrap it up.'], rentIn: ['For the champagne fund.'], rentOut: ['It is only money, darling.'], jail: ['Is there room service?'], win: ['To the Riviera, everyone!'], build: ['It needs a pool on the roof.'], bankrupt: ['Send my regards to the yacht.'], auction: ['I simply had to have it.'], casino: ['Champagne to this table, please.'] },
  chaos: { buy: ['Ooh, shiny!'], rentIn: ['Wait, I own that?'], rentOut: ['Worth it.'], jail: ['Speedrun!'], win: ['I have no idea how that happened.'], build: ['House! House! House!'], bankrupt: ['Oops.'], auction: ['I panicked.'], casino: ['Put it all on yes!'] },
  dealer: { buy: ['I know someone who wants this.'], rentIn: ['Pleasure doing business.'], rentOut: ['Can we negotiate?'], jail: ['I will trade you my cell.'], win: ['Everybody wins! Mostly me.'], build: ['Curb appeal.'], bankrupt: ['Would you take an IOU?'], auction: ['And there is more where that came from.'], trade: ['Have I got a deal for you.'] },
};
function quip(personaId, topic, rnd = Math.random) {
  const l = (LINES[personaId] || {})[topic];
  return l ? l[Math.floor(rnd() * l.length)] : null;
}

module.exports = { PERSONAS, personaById, decide, wantsSeat, findTrade, acceptsTrade, tradeGain, worth, winProgress, quip };
