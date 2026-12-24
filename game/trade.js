'use strict';
// Trades between two players. An offer is { from, to, give, get }: `give` is what `from` hands over and `get`
// is what they want back. Each side is { cash, sqs: [ids], tickets, held: { jailFree, specialBoy, godfather } }.
// Offers live outside the game state (the room keeps them); only an accepted trade touches the game.
const M = require('./model');
const C = require('./calc');
const { RULES, sq } = M;
const HELD = ['jailFree', 'specialBoy', 'godfather']; // "may be traded or sold"

const count = (v) => Math.max(0, Math.floor(Number(v) || 0));
function side(x = {}) {
  const held = {};
  for (const k of HELD) held[k] = count(x.held && x.held[k]);
  return { cash: count(x.cash), sqs: [...new Set(Array.isArray(x.sqs) ? x.sqs.map(String) : [])], tickets: count(x.tickets), held };
}
const isEmpty = (s) => !s.cash && !s.sqs.length && !s.tickets && HELD.every((k) => !s.held[k]);

module.exports = function makeTrade(E) {
  // A property can change hands only when nothing is built on it or anywhere in its colour group.
  function tradable(state, p, id) {
    const pr = state.props[id];
    if (!pr || pr.owner !== p.id || pr.depot || pr.upgraded) return false;
    return sq[id].kind !== 'street' || C.ownerSetMembers(state, p.id, sq[id].group).every((m) => state.props[m].lvl === 0);
  }
  const interest = (state, ids) => ids.reduce((t, id) => t + (state.props[id].mortgaged ? Math.ceil(C.mortgageValue(id) * RULES.building.mortgageInterest) : 0), 0);

  // Returns the cleaned-up trade, or throws with the reason it cannot happen.
  function check(state, raw) {
    const from = state.players[raw.from];
    const to = state.players[raw.to];
    if (!from || !to || from === to) throw new Error('Pick another player to trade with.');
    const t = { from: from.id, to: to.id, give: side(raw.give), get: side(raw.get) };
    if (isEmpty(t.give) && isEmpty(t.get)) throw new Error('The trade is empty.');
    for (const p of [from, to]) {
      if (p.bankrupt) throw new Error(`${p.name} is out of the game.`);
      if (p.jail) throw new Error(`${p.name} is in jail and cannot trade.`);
    }
    for (const [p, s, other] of [[from, t.give, t.get], [to, t.get, t.give]]) {
      const bad = s.sqs.find((id) => !tradable(state, p, id));
      if (bad) throw new Error(`${sq[bad] ? sq[bad].name : 'That property'} cannot be traded by ${p.name} right now.`);
      if (s.tickets > p.tickets || HELD.some((k) => s.held[k] > p.held[k].length)) throw new Error(`${p.name} does not hold those cards.`);
      // The new owner of a mortgaged property pays the Bank 10% at once.
      if (s.cash + interest(state, other.sqs) > p.cash + other.cash || s.cash > p.cash) throw new Error(`${p.name} does not have enough cash.`);
    }
    return t;
  }

  function execute(state, raw) {
    const pd = state.pending;
    if (state.winner || !pd || !['turn', 'debt', 'buy'].includes(pd.kind)) throw new Error('Trades have to wait until this move is finished.');
    const t = check(state, raw);
    const from = state.players[t.from];
    const to = state.players[t.to];
    const fees = [[to, interest(state, t.give.sqs)], [from, interest(state, t.get.sqs)]];
    for (const [a, b, s] of [[from, to, t.give], [to, from, t.get]]) {
      a.cash -= s.cash;
      b.cash += s.cash;
      if (s.cash) E.emit(state, { t: 'cash', from: a.id, to: b.id, amt: s.cash, why: 'Trade' });
      a.tickets -= s.tickets;
      b.tickets += s.tickets;
      for (const k of HELD) b.held[k].push(...a.held[k].splice(0, s.held[k]));
    }
    for (const [p, fee] of fees) if (fee) { p.cash -= fee; E.emit(state, { t: 'cash', from: p.id, to: 'bank', amt: fee, why: 'Mortgage interest' }); }
    E.emit(state, { t: 'trade', from: t.from, to: t.to, give: t.give, get: t.get });
    for (const id of t.give.sqs) if (!state.winner) E.setOwner(state, id, to.id);
    for (const id of t.get.sqs) if (!state.winner) E.setOwner(state, id, from.id);
    if (state.winner || pd.kind === 'debt') { state.pending = null; E.run(state); }
    return t;
  }

  return { check, execute, tradable };
};
