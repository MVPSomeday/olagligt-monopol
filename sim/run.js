'use strict';
// Bot simulation: plays full games between the AI personas and reports how they went.
//   node sim/run.js [games=100] [players=0 for a mix of 4..10] [roundCap=400] [firstSeed=1] [roundLimit=0] [risingRents=0]
const Engine = require('../game/engine');
const AI = require('../game/ai');

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function playGame(seed, n, roundCap, opts = {}) {
  const rnd = mulberry(seed * 7919);
  const pool = AI.PERSONAS.slice();
  const cast = Array.from({ length: n }, () => (pool.length ? pool.splice(Math.floor(rnd() * pool.length), 1)[0] : AI.PERSONAS[Math.floor(rnd() * AI.PERSONAS.length)]));
  const g = Engine.createGame({ players: cast.map((c) => c.name), seed, roundLimit: opts.roundLimit, risingRents: opts.risingRents });
  const personaOf = (id) => cast[id];
  let trades = 0, lastTurn = 0, actions = 0;
  while (!g.winner && g.round <= roundCap) {
    const pd = g.pending;
    if (pd.kind === 'turn' && pd.phase === 'pre' && g.turnNo !== lastTurn) {
      lastTurn = g.turnNo;
      if (rnd() < cast[pd.p].trade * 0.5) {
        const offer = AI.findTrade(g, pd.p, cast[pd.p], personaOf, rnd);
        if (offer) { Engine.executeTrade(g, offer); trades++; continue; }
      }
    }
    if (pd.kind === 'casinoJoin' && !pd.asked) {
      pd.asked = true;
      for (const q of g.players) if (Engine.legalActions(g, q.id).some((a) => a.type === 'request') && AI.wantsSeat(g, q.id, cast[q.id], rnd)) Engine.apply(g, { type: 'request' }, q.id);
    }
    const who = Engine.actors(g);
    const pid = who[Math.floor(rnd() * who.length)];
    Engine.apply(g, AI.decide(g, pid, cast[pid], rnd), pid);
    if (++actions > 3e6) throw new Error('stuck on ' + JSON.stringify(g.pending));
  }
  return { g, cast, trades, actions };
}

if (require.main === module) {
  const games = Number(process.argv[2] || 100), fixed = Number(process.argv[3] || 0), cap = Number(process.argv[4] || 400), first = Number(process.argv[5] || 1);
  const opts = { roundLimit: Number(process.argv[6] || 0), risingRents: Number(process.argv[7] || 0) };
  const pct = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : null; };
  const rounds = [], reasons = {}, wins = {}, seats = {}, by = {}; let bankrupt = 0, trades = 0, potPeak = [], casino = 0;
  for (let i = 0; i < games; i++) {
    const n = fixed || 4 + (i % 7);
    const r = playGame(first + i, n, cap, opts);
    r.cast.forEach((c) => { seats[c.id] = (seats[c.id] || 0) + 1; });
    const reason = r.g.winner ? r.g.winner.reason : 'capped';
    reasons[reason] = (reasons[reason] || 0) + 1;
    if (r.g.winner) { const w = r.cast[r.g.winner.id].id; wins[w] = (wins[w] || 0) + 1; rounds.push(r.g.round); (by[n] = by[n] || []).push(r.g.round); }
    bankrupt += r.g.stats.bankruptcies; trades += r.trades; potPeak.push(r.g.stats.potPeak); casino += r.g.stats.casinoLost;
  }
  console.log({ games, reasons, rounds: { p10: pct(rounds, 0.1), median: pct(rounds, 0.5), p90: pct(rounds, 0.9) }, bankruptciesPerGame: bankrupt / games, tradesPerGame: trades / games, potPeakMedian: pct(potPeak, 0.5), casinoLostPerGame: Math.round(casino / games) });
  console.log('median rounds by player count', Object.fromEntries(Object.entries(by).map(([k, v]) => [k, Math.round(pct(v, 0.5))])));
  console.log('win rate when seated', Object.fromEntries(Object.keys(seats).map((k) => [k, +((wins[k] || 0) / seats[k]).toFixed(2)])));
}
module.exports = { playGame };
