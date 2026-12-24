'use strict';
// Casino minigames: European roulette (3 spins) and blackjack (4 hands), played for real, with up to two
// other players joining from anywhere. Winnings come from the Bank, losses go into the Free Parking pot.
//
// Flow: casino (pick a game) -> casinoJoin (others ask in, the host approves) ->
//       casinoBet (everyone at the table bets) -> spin, or casinoHand per blackjack hand -> next round.
const R = require('./rng');
const { RULES } = require('./model');

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const MIN = RULES.casino.minBet;

// Payout odds (x : 1) and the winning test for every roulette bet. `n` is the number, dozen or column.
const BETS = {
  number: { odds: 35, wins: (r, n) => r === n, valid: (n) => Number.isInteger(n) && n >= 0 && n <= 36 },
  dozen: { odds: 2, wins: (r, n) => r > 0 && Math.ceil(r / 12) === n, valid: (n) => [1, 2, 3].includes(n) },
  column: { odds: 2, wins: (r, n) => r > 0 && ((r - 1) % 3) + 1 === n, valid: (n) => [1, 2, 3].includes(n) },
  red: { odds: 1, wins: (r) => RED.has(r) },
  black: { odds: 1, wins: (r) => r > 0 && !RED.has(r) },
  odd: { odds: 1, wins: (r) => r % 2 === 1 },
  even: { odds: 1, wins: (r) => r > 0 && r % 2 === 0 },
  low: { odds: 1, wins: (r) => r >= 1 && r <= 18 },
  high: { odds: 1, wins: (r) => r >= 19 },
};

// Cards are 0..51: rank = c % 13 (0 is the ace), suit = floor(c / 13).
const points = (c) => { const r = c % 13; return r === 0 ? 11 : Math.min(r + 1, 10); };
function handValue(cards) {
  let total = cards.reduce((a, c) => a + points(c), 0);
  let aces = cards.filter((c) => c % 13 === 0).length;
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return { total, soft: aces > 0 };
}
const isNatural = (h) => h.cards.length === 2 && !h.split && handValue(h.cards).total === 21;

module.exports = function makeCasino(E) {
  const { later, ask, gain, payTask, emit, H } = E;
  const canPlay = (q) => !q.bankrupt && !q.jail && q.cash >= MIN;

  function open(state, p, game) {
    const rounds = game === 'blackjack' ? RULES.casino.blackjackHands : RULES.casino.rouletteSpins;
    state.casino = { game, host: p.id, seats: [p.id], round: 0, rounds, bets: {}, hands: [], dealer: [], hole: false, net: { [p.id]: 0 }, shoe: null, last: null };
    if (game === 'blackjack') state.casino.shoe = R.shuffle(state, Array.from({ length: 312 }, (_, i) => i % 52));
    emit(state, { t: 'casinoOpen', p: p.id, game });
    if (state.players.some((q) => q.id !== p.id && canPlay(q))) ask(state, { kind: 'casinoJoin', p: p.id, game, requests: [], denied: [] });
    else later(state, [{ t: 'casinoRound' }]);
  }

  H.casinoRound = (state) => {
    const c = state.casino;
    c.round++;
    c.seats = c.seats.filter((id) => canPlay(state.players[id]));
    if (c.round > c.rounds || !c.seats.length) {
      emit(state, { t: 'casinoClose', game: c.game, net: c.net });
      state.casino = null;
      return;
    }
    c.bets = {};
    c.hands = [];
    c.dealer = [];
    c.hole = false;
    ask(state, { kind: 'casinoBet', p: c.seats[0], game: c.game, round: c.round, rounds: c.rounds, waiting: c.seats.slice() });
  };

  // Pay one player's result for the round. A loss can be blocked by Special boy like any other bad effect.
  function settle(state, pid, net) {
    const c = state.casino;
    const p = state.players[pid];
    c.net[pid] = (c.net[pid] || 0) + net;
    if (net > 0) { gain(state, p, net, 'Casino win'); state.stats.casinoWon += net; }
    if (net < 0) { state.stats.casinoLost -= net; return [payTask(p, [{ to: 'pot', amt: -net }], true, 'Casino loss')]; }
    return [];
  }

  function spinRoulette(state) {
    const c = state.casino;
    const number = R.int(state, 37);
    const results = c.seats.map((pid) => {
      let net = 0;
      for (const b of c.bets[pid]) net += BETS[b.k].wins(number, b.n) ? b.amt * BETS[b.k].odds : -b.amt;
      return { p: pid, bets: c.bets[pid], net };
    });
    c.last = { number, results };
    emit(state, { t: 'roulette', number, results, round: c.round });
    later(state, [...results.flatMap((r) => settle(state, r.p, r.net)), { t: 'casinoRound' }]);
  }

  // ---- blackjack
  function dealHands(state) {
    const c = state.casino;
    const card = () => c.shoe.pop();
    c.hands = c.seats.map((pid) => ({ p: pid, bet: c.bets[pid], cards: [card(), card()], done: false, split: false, doubled: false }));
    c.dealer = [card(), card()];
    c.hole = true;
    emit(state, { t: 'deal', round: c.round, hands: c.hands.map((h) => ({ p: h.p, bet: h.bet, cards: h.cards.slice() })), up: c.dealer[0] });
    const dealerNatural = handValue(c.dealer).total === 21;
    for (const h of c.hands) if (dealerNatural || isNatural(h)) h.done = true;
    later(state, [{ t: 'casinoNext' }]);
  }

  H.casinoNext = (state) => {
    const c = state.casino;
    const i = c.hands.findIndex((h) => !h.done);
    if (i >= 0) { ask(state, { kind: 'casinoHand', p: c.hands[i].p, hand: i }); return; }
    c.hole = false;
    const live = c.hands.some((h) => handValue(h.cards).total <= 21 && !isNatural(h));
    if (live) while (handValue(c.dealer).total < 17) c.dealer.push(c.shoe.pop());
    const dealer = handValue(c.dealer).total;
    const dealerNatural = c.dealer.length === 2 && dealer === 21;
    const results = c.hands.map((h) => {
      const v = handValue(h.cards).total;
      let net = 0;
      let how = 'push';
      if (v > 21) { net = -h.bet; how = 'bust'; } else if (isNatural(h) && !dealerNatural) { net = Math.ceil(h.bet * 1.5); how = 'blackjack'; } else if (dealerNatural && !isNatural(h)) { net = -h.bet; how = 'lose'; } else if (dealer > 21 || v > dealer) { net = h.bet; how = 'win'; } else if (v < dealer) { net = -h.bet; how = 'lose'; }
      return { p: h.p, cards: h.cards, bet: h.bet, value: v, net, how };
    });
    c.last = { dealer: c.dealer.slice(), value: dealer, results };
    emit(state, { t: 'blackjack', dealer: c.dealer.slice(), value: dealer, results, round: c.round });
    const totals = new Map();
    for (const r of results) totals.set(r.p, (totals.get(r.p) || 0) + r.net);
    later(state, [...[...totals].flatMap(([pid, net]) => settle(state, pid, net)), { t: 'casinoRound' }]);
  };

  const staked = (c, pid) => c.hands.filter((h) => h.p === pid).reduce((a, h) => a + h.bet, 0);
  function handOptions(state, pd) {
    const c = state.casino;
    const h = c.hands[pd.hand];
    const spare = state.players[h.p].cash - staked(c, h.p) >= h.bet;
    const out = ['hit', 'stand'];
    if (h.cards.length === 2 && spare) {
      out.push('double');
      if (points(h.cards[0]) === points(h.cards[1]) && c.hands.filter((x) => x.p === h.p).length < 4) out.push('split');
    }
    return out;
  }

  function act(state, pd, p, a) {
    const c = state.casino;
    if (pd.kind === 'casino') {
      if (p.id !== pd.p) throw new Error('not your decision');
      if (a.type === 'skip') { state.pending = null; return; }
      if (a.type !== 'play' || !['blackjack', 'roulette'].includes(a.game) || !canPlay(p)) throw new Error('illegal casino action');
      state.pending = null;
      open(state, p, a.game);
      return;
    }
    if (pd.kind === 'casinoJoin') {
      if (p.id !== pd.p) {
        if (a.type !== 'request' || !canPlay(p) || c.seats.includes(p.id) || pd.requests.includes(p.id) || pd.denied.includes(p.id)) throw new Error('cannot join');
        pd.requests.push(p.id);
        return;
      }
      if (a.type === 'approve' && pd.requests.includes(a.target) && c.seats.length <= RULES.casino.maxJoiners) {
        pd.requests = pd.requests.filter((id) => id !== a.target);
        c.seats.push(a.target);
        c.net[a.target] = 0;
        emit(state, { t: 'casinoSeat', p: a.target });
      } else if (a.type === 'deny' && pd.requests.includes(a.target)) {
        pd.requests = pd.requests.filter((id) => id !== a.target);
        pd.denied.push(a.target);
      } else if (a.type === 'start') { state.pending = null; later(state, [{ t: 'casinoRound' }]); } else throw new Error('illegal casino action');
      return;
    }
    if (pd.kind === 'casinoBet') {
      if (!pd.waiting.includes(p.id)) throw new Error('not waiting for your bet');
      if (a.type === 'leave') c.seats = c.seats.filter((id) => id !== p.id);
      else if (a.type === 'bet') {
        if (c.game === 'blackjack') {
          const amt = Math.floor(a.amount);
          if (!(amt >= MIN && amt <= p.cash)) throw new Error('illegal bet');
          c.bets[p.id] = amt;
        } else {
          const bets = (Array.isArray(a.bets) ? a.bets : []).slice(0, 60).map((b) => ({ k: String(b.k), n: b.n === undefined ? null : Number(b.n), amt: Math.floor(b.amt) }));
          const total = bets.reduce((t, b) => t + b.amt, 0);
          if (!bets.every((b) => Object.hasOwn(BETS, b.k) && b.amt > 0 && (!BETS[b.k].valid || BETS[b.k].valid(b.n))) || !(total >= MIN && total <= p.cash)) throw new Error('illegal bet');
          c.bets[p.id] = bets;
        }
        emit(state, { t: 'casinoBet', p: p.id, game: c.game, bet: c.bets[p.id] });
      } else throw new Error('illegal casino action');
      pd.waiting = pd.waiting.filter((id) => id !== p.id);
      if (pd.waiting.length) { pd.p = pd.waiting[0]; return; }
      state.pending = null;
      if (!c.seats.length) later(state, [{ t: 'casinoRound' }]);
      else if (c.game === 'roulette') spinRoulette(state);
      else dealHands(state);
      return;
    }
    // casinoHand
    if (p.id !== pd.p || !handOptions(state, pd).includes(a.type)) throw new Error('illegal blackjack action');
    const h = c.hands[pd.hand];
    state.pending = null;
    if (a.type === 'stand') h.done = true;
    else if (a.type === 'split') {
      const second = { p: h.p, bet: h.bet, cards: [h.cards.pop(), c.shoe.pop()], done: false, split: true, doubled: false };
      h.split = true;
      h.cards.push(c.shoe.pop());
      c.hands.splice(pd.hand + 1, 0, second);
    } else {
      if (a.type === 'double') { h.bet *= 2; h.doubled = true; h.done = true; }
      h.cards.push(c.shoe.pop());
    }
    for (const x of c.hands) if (handValue(x.cards).total >= 21) x.done = true;
    emit(state, { t: 'bjAct', p: h.p, act: a.type, hand: pd.hand, value: handValue(h.cards).total });
    later(state, [{ t: 'casinoNext' }]);
  }

  function legal(state, pd, p) {
    const c = state.casino;
    if (pd.kind === 'casino') return p.id !== pd.p ? [] : [{ type: 'skip' }, ...(canPlay(p) ? [{ type: 'play', game: 'roulette' }, { type: 'play', game: 'blackjack' }] : [])];
    if (pd.kind === 'casinoJoin') {
      if (p.id !== pd.p) return canPlay(p) && !c.seats.includes(p.id) && !pd.requests.includes(p.id) && !pd.denied.includes(p.id) ? [{ type: 'request' }] : [];
      const full = c.seats.length > RULES.casino.maxJoiners;
      return [{ type: 'start' }, ...pd.requests.flatMap((id) => [...(full ? [] : [{ type: 'approve', target: id }]), { type: 'deny', target: id }])];
    }
    if (pd.kind === 'casinoBet') return pd.waiting.includes(p.id) ? [{ type: 'bet', game: c.game, min: MIN, max: p.cash }, { type: 'leave' }] : [];
    return p.id === pd.p ? handOptions(state, pd).map((type) => ({ type })) : [];
  }

  return { act, legal };
};
module.exports.handValue = handValue;
module.exports.points = points;
module.exports.RED = RED;
module.exports.BETS = BETS;
