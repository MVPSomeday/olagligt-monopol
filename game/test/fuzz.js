'use strict';
// Fuzz test: play many games with random legal actions and check invariants after every action.
//   node game/test/fuzz.js [games=50] [maxActions=60000]
const E = require('../engine');
const M = require('../model');
const R = require('../rng');

const games = Number(process.argv[2] || 50);
const maxActions = Number(process.argv[3] || 60000);
const rnd = { rng: 12345 };

function check(g) {
  const owners = {};
  for (const p of g.players) {
    if (!Number.isFinite(p.cash) || p.cash < 0) throw new Error(`bad cash ${p.name} ${p.cash}`);
    for (const id of Object.keys(p.owned)) {
      if (g.props[id].owner !== p.id) throw new Error('owner mismatch ' + id);
      if (p.bankrupt) throw new Error('bankrupt player owns ' + id);
      owners[id] = (owners[id] || 0) + 1;
    }
    const c123 = Object.keys(p.owned).filter((id) => M.sq[id].board <= 2).length;
    if (c123 !== p.count123) throw new Error(`count123 ${p.name} ${c123} vs ${p.count123}`);
    if (!p.bankrupt && !p.jail && !M.sq[p.loc]) throw new Error('bad loc ' + p.loc);
    if (p.jail && p.board !== 4) throw new Error('jailed but not on jail board');
  }
  for (const [id, pr] of Object.entries(g.props)) {
    if (pr.owner !== null && !g.players[pr.owner].owned[id]) throw new Error('prop owner missing ' + id);
    if (pr.lvl > 0 && M.sq[id].kind !== 'street') throw new Error('building on non-street ' + id);
  }
  if (!Number.isFinite(g.pot) || g.pot < 0) throw new Error('bad pot ' + g.pot);
}

function choose(g, acts) {
  const pd = g.pending;
  const p = g.players[pd.p];
  const pickOne = (arr) => arr[R.int(rnd, arr.length)];
  const manage = acts.filter((a) => ['build', 'sell', 'mortgage', 'unmortgage', 'depot', 'sellDepot', 'upgrade', 'sellUpgrade'].includes(a.type));
  switch (pd.kind) {
    case 'turn': {
      if (manage.length && R.next(rnd) < 0.25) return pickOne(manage);
      const tk = acts.filter((a) => a.type === 'ticket' || a.type === 'subway');
      if (tk.length && R.next(rnd) < 0.3) return pickOne(tk);
      return acts.find((a) => a.type === 'roll' || a.type === 'end');
    }
    case 'jail': {
      const card = acts.find((a) => a.type === 'jailCard');
      if (card && R.next(rnd) < 0.5) return card;
      return acts.find((a) => a.type === 'jailRoll');
    }
    case 'buy': return acts.some((a) => a.type === 'buy') && R.next(rnd) < 0.7 ? { type: 'buy' } : { type: 'decline' };
    case 'auction': {
      const bid = acts.find((a) => a.type === 'bid');
      const amount = bid ? Math.floor(bid.min + R.next(rnd) * Math.min(80, bid.max - bid.min)) : 0;
      return bid && amount < pd.best + p.cash * 0.3 && R.next(rnd) < 0.6 ? { type: 'bid', amount } : { type: 'pass' };
    }
    case 'birthday': return R.next(rnd) < 0.5 ? { type: 'cash' } : { type: 'ticket' };
    case 'busFace': return R.next(rnd) < 0.5 ? { type: 'ticket' } : { type: 'chance' };
    case 'choose': {
      const a = acts[0];
      const n = a.min + R.int(rnd, Math.min(a.max, a.options.length) - a.min + 1);
      const pool = a.options.slice();
      const ids = [];
      while (ids.length < n && pool.length) ids.push(pool.splice(R.int(rnd, pool.length), 1)[0]);
      return { type: 'choose', ids };
    }
    case 'ride': return R.next(rnd) < 0.5 ? { type: 'stay' } : { type: 'ride', stops: 1 + R.int(rnd, pd.max) };
    case 'casino': case 'casinoJoin': case 'casinoHand': return pickOne(acts);
    case 'casinoBet': {
      if (R.next(rnd) < 0.1) return { type: 'leave' };
      const amt = 50 + R.int(rnd, p.cash - 49);
      if (pd.game === 'blackjack') return { type: 'bet', amount: amt };
      return { type: 'bet', bets: [pickOne([{ k: 'red' }, { k: 'number', n: 17 }, { k: 'dozen', n: 2 }, { k: 'column', n: 3 }, { k: 'high' }])].map((x) => ({ ...x, amt })) };
    }
    case 'choosePlayer': return pickOne(acts);
    case 'housing': { const b = acts.find((a) => a.type === 'buildDiscount'); return b && R.next(rnd) < 0.7 ? b : { type: 'done' }; }
    case 'debt': {
      const raisers = manage.filter((a) => ['sell', 'mortgage', 'sellDepot', 'sellUpgrade'].includes(a.type));
      return raisers.length ? pickOne(raisers) : { type: 'bankrupt' };
    }
    default: throw new Error('no policy for ' + pd.kind);
  }
}

const pickPlayer = (g) => R.int(rnd, g.players.length);
let trades = 0;
function randomTrade(g) {
  const [from, to] = [pickPlayer(g), pickPlayer(g)];
  const some = (p) => Object.keys(g.players[p].owned).filter((id) => E.tradable(g, g.players[p], id)).slice(0, R.int(rnd, 3));
  const offer = { from, to, give: { sqs: some(from), cash: R.int(rnd, 200) }, get: { sqs: some(to), cash: R.int(rnd, 200) } };
  try { E.checkTrade(g, offer); } catch { return; }
  E.executeTrade(g, offer);
  trades++;
}

const summary = { done: 0, capped: 0, reasons: {}, turns: [], actions: 0 };
const kinds = {};
for (let seed = 1; seed <= games; seed++) {
  const n = 4 + (seed % 7);
  const g = E.createGame({ players: Array.from({ length: n }, (_, i) => 'P' + i), seed });
  let steps = 0;
  try {
    while (!g.winner && steps < maxActions) {
      const acts = E.legalActions(g);
      if (!acts.length) throw new Error('no legal actions for ' + JSON.stringify(g.pending));
      const a = choose(g, acts);
      kinds[g.pending.kind] = (kinds[g.pending.kind] || 0) + 1;
      if (g.pending.kind === 'casinoJoin') { // somebody else at the table sometimes asks in
        const q = pickPlayer(g);
        if (E.legalActions(g, q).some((x) => x.type === 'request')) E.apply(g, { type: 'request' }, q);
      }
      E.apply(g, a);
      if (g.pending && g.pending.kind === 'turn' && R.next(rnd) < 0.05) randomTrade(g);
      steps++;
      if (steps % 50 === 0 || g.winner) check(g);
    }
    check(g);
  } catch (e) {
    console.error(`seed ${seed} failed after ${steps} actions on pending ${JSON.stringify(g.pending && { kind: g.pending.kind, purpose: g.pending.purpose })}:`, e.stack.split('\n').slice(0, 6).join('\n'));
    process.exit(1);
  }
  summary.actions += steps;
  if (g.winner) { summary.done++; summary.reasons[g.winner.reason] = (summary.reasons[g.winner.reason] || 0) + 1; summary.turns.push(g.turnNo); }
  else summary.capped++;
}
summary.turns.sort((a, b) => a - b);
console.log({ games, done: summary.done, capped: summary.capped, reasons: summary.reasons, medianTurns: summary.turns[Math.floor(summary.turns.length / 2)], actions: summary.actions });
console.log(kinds, { trades });
