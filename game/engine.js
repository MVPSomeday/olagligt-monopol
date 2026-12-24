'use strict';
// Rules engine: pure, deterministic (seeded RNG), no I/O.
//
//   const g = createGame({ players: ['A', 'B', 'C', 'D'], seed: 1 });
//   g.pending                 // the decision the engine is waiting for
//   legalActions(g)           // what that player may do
//   apply(g, { type: 'roll' })// answer it; the engine runs on to the next decision
//
// The game is a queue of small tasks (state.queue). A task either finishes at once or sets
// state.pending (a question for a player) and waits for apply(). All state is plain JSON.
// Rule sources: plan/RULES.md. Where the rules were silent the choice is marked ASSUMPTION.
const R = require('./rng');
const M = require('./model');
const C = require('./calc');
const { RULES, sq } = M;

const SPEED = ['1', '2', '3', 'mr', 'bus', 'blank'];
const H = {}; // task handlers
let Cards = null;
let Casino = null;

// Events describe what just happened (dice, moves, payments, cards) so a client can animate them.
// They are only collected when state.events is an array; the simulator leaves it off.
const emit = (state, ev) => { if (state.events) state.events.push(ev); };

// ---------------------------------------------------------------- setup

function createGame(opts) {
  const names = opts.players.map((p) => (typeof p === 'string' ? p : p.name));
  if (names.length < 2 || names.length > RULES.players.max) throw new Error('2 to 10 players');
  const seed = opts.seed ?? 1;
  const state = {
    seed,
    rng: R.seedState(seed),
    players: [],
    order: [],
    cur: 0,
    turnNo: 0,
    turn: null,
    props: {},
    pot: 0,
    tickets: RULES.busTickets.total,
    decks: {},
    queue: [],
    pending: null,
    winner: null,
    casino: null,
    round: 1,
    options: { roundLimit: opts.roundLimit || 0, risingRents: opts.risingRents || 0 },
    events: opts.events ? [] : null,
    stats: {
      goPaid: 0, goCount: 0, potPeak: 0, potPaidOut: 0, bankruptcies: 0, jailTrips: 0, flights: 0,
      casinoWon: 0, casinoLost: 0, rentPaid: 0, auctions: 0, buys: 0, built: 0,
    },
  };
  names.forEach((name, id) => state.players.push({
    id, name, cash: RULES.startMoney, board: 0, loc: M.goOf(0), reverse: false, jail: null, tickets: 0,
    grants: 0, bankrupt: false, subway: false, tripleStreak: 0, owned: {}, count123: 0, streets: [0, 0, 0],
    held: { jailFree: [], specialBoy: [], godfather: [], news: [] },
  }));
  for (const s of M.data.squares) if (M.isProperty(s.id)) state.props[s.id] = { owner: null, mortgaged: false, lvl: 0, depot: false, upgraded: false };
  for (const [key, cards] of Object.entries(M.data.decks)) state.decks[key] = R.shuffle(state, cards.map((c) => c.id));
  // Who starts: highest roll of the two white dice, ties by seat.
  const rolls = state.players.map((p) => [R.die(state) + R.die(state), p.id]);
  rolls.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  state.order = rolls.map((r) => r[1]);
  state.queue.push({ t: 'turnStart' });
  run(state);
  return state;
}

// ---------------------------------------------------------------- core loop

function run(state) {
  let guard = 0;
  while (!state.winner && !state.pending) {
    const t = state.queue.shift();
    if (!t) { state.queue.push({ t: 'turnStart' }); continue; }
    const h = H[t.t];
    if (!h) throw new Error('unknown task ' + t.t);
    h(state, t);
    if (++guard > 200000) throw new Error('engine loop: ' + JSON.stringify(t));
  }
  if (state.winner) { state.pending = null; state.queue = []; }
}

const later = (state, tasks) => state.queue.unshift(...tasks);
const ask = (state, pending) => { state.pending = pending; };
const cur = (state) => state.players[state.order[state.cur]];
const alive = (state) => state.players.filter((p) => !p.bankrupt);

function endTurnNow(state) {
  const tr = state.turn;
  if (!tr || tr.over) return;
  tr.over = true;
  state.queue = state.queue.filter((t) => !t.bound);
  state.queue.push({ t: 'endTurn' });
}

H.turnStart = (state) => {
  let p = cur(state);
  let guard = 0;
  while (p.bankrupt && guard++ < 20) { state.cur = (state.cur + 1) % state.order.length; if (state.cur === 0) state.round++; p = cur(state); }
  state.turnNo++;
  if (p.subway === 'wait' && !p.jail) p.subway = 'ready';
  emit(state, { t: 'turn', p: p.id, n: state.turnNo });
  state.turn = { p: p.id, doubles: 0, over: false, again: false, dice: null, rollTotal: 0 };
  if (p.jail) later(state, [{ t: 'jailTurn', p: p.id, bound: true }]);
  else ask(state, { kind: 'turn', p: p.id, phase: 'pre', manage: true });
};

H.endTurn = (state) => {
  if (state.winner) return;
  const done = cur(state);
  if (done.subway === 'ready') done.subway = false; // the Subway ride is for the next turn only
  state.turn = null;
  do {
    state.cur = (state.cur + 1) % state.order.length;
    if (state.cur === 0) state.round++;
  } while (state.players[state.order[state.cur]].bankrupt);
  // Host setting: after a fixed number of rounds the richest player wins.
  if (state.options.roundLimit && state.round > state.options.roundLimit) {
    win(state, alive(state).reduce((a, q) => (C.netWorth(state, q) > C.netWorth(state, a) ? q : a)), 'limit');
    return;
  }
  state.queue.push({ t: 'turnStart' });
};

H.afterRoll = (state, t) => {
  const tr = state.turn;
  const p = state.players[t.p];
  if (tr.over || p.bankrupt) return;
  if (tr.again) { tr.again = false; ask(state, { kind: 'turn', p: p.id, phase: 'pre', reroll: true, manage: true }); return; }
  ask(state, { kind: 'turn', p: p.id, phase: 'post', manage: true });
};

H.endNow = (state) => endTurnNow(state);

// ---------------------------------------------------------------- money

function gain(state, p, amt, why = '', from = 'bank') {
  if (amt <= 0) return;
  p.cash += amt;
  emit(state, { t: 'cash', from, to: p.id, amt, why });
}
function win(state, p, reason) {
  if (state.winner) return;
  state.winner = { id: p.id, reason };
  emit(state, { t: 'win', p: p.id, reason });
}
function toPot(state, amt) { state.pot += amt; if (state.pot > state.stats.potPeak) state.stats.potPeak = state.pot; }
function payTask(p, parts, bad = true, why = '') { return { t: 'pay', p: p.id ?? p, parts, bad, why }; }

function useHeld(state, p, type) {
  const c = p.held[type].pop();
  if (c) state.decks[c.deck].push(c.id);
  return !!c;
}

H.pay = (state, t) => {
  const p = state.players[t.p];
  if (p.bankrupt) return;
  const total = t.parts.reduce((a, x) => a + x.amt, 0);
  if (total <= 0) return;
  if (t.bad && p.held.specialBoy.length) { useHeld(state, p, 'specialBoy'); emit(state, { t: 'blocked', p: p.id, what: t.why || 'payment', amt: total }); return; }
  if (p.cash >= total) {
    p.cash -= total;
    for (const part of t.parts) {
      if (typeof part.to === 'number' && !state.players[part.to].bankrupt) state.players[part.to].cash += part.amt;
      else if (part.to === 'pot' || typeof part.to === 'number') toPot(state, part.amt);
      if (part.amt > 0) emit(state, { t: 'cash', from: p.id, to: part.to, amt: part.amt, why: t.why || '' });
    }
    return;
  }
  if (C.liquidation(state, p) < total) {
    const credit = t.parts.filter((x) => typeof x.to === 'number').sort((a, b) => b.amt - a.amt)[0];
    later(state, [{ t: 'bankrupt', p: p.id, creditor: credit ? credit.to : null }]);
    return;
  }
  state.queue.unshift({ ...t, bad: false }); // retry after the player raises cash
  ask(state, { kind: 'debt', p: p.id, owe: total, why: t.why || '', to: t.parts[0].to, manage: true });
};

// ---------------------------------------------------------------- ownership and winning

function setOwner(state, id, pid) {
  const pr = state.props[id];
  const s = sq[id];
  if (pr.owner !== null) {
    const o = state.players[pr.owner];
    delete o.owned[id];
    if (s.board <= 2) o.count123--;
    if (s.kind === 'street' && s.board <= 2) o.streets[s.board]--;
  }
  pr.owner = pid;
  if (pid === null) return;
  const p = state.players[pid];
  p.owned[id] = 1;
  if (s.board <= 2) p.count123++;
  if (s.kind === 'street' && s.board <= 2) p.streets[s.board]++;
  checkWin(state, p);
}

function checkWin(state, p) {
  if (state.winner || p.bankrupt) return;
  if (p.count123 >= M.WIN_PROPERTIES) { win(state, p, 'properties'); return; }
  for (let b = 0; b < 3; b++) if (p.streets[b] === M.streetsOfBoard[b].length) { win(state, p, 'monopoly'); return; }
}

// ---------------------------------------------------------------- movement

const posOf = (p) => {
  const s = sq[p.loc];
  return s.kind === 'airport' ? M.boards[p.board].path.length : s.pos;
};

function passTrigger(state, p, id, total) {
  const k = sq[id].kind;
  if (k === 'payDay') gain(state, p, total % 2 ? RULES.payDay.odd : RULES.payDay.even, 'Pay Day');
  else if (k === 'bonus') gain(state, p, RULES.bonus.pass, 'Bonus');
}

function payGo(state, p, amt) {
  const a = amt ?? C.goPayout(state, p);
  gain(state, p, a, amt === undefined ? 'GO payout' : 'GO payout (50% out of jail)');
  state.stats.goPaid += a;
  state.stats.goCount++;
}

// Walk `steps` squares along a spiral board. Stops on the airport; spare pips are lost.
function stepSpiral(state, p, steps, total) {
  const path = M.boards[p.board].path;
  let pos = posOf(p);
  let rev = p.reverse;
  let left = steps;
  const from = p.loc;
  const walked = [];
  while (left > 0) {
    if (!rev) {
      pos++; left--;
      walked.push(pos >= path.length ? M.AIRPORT[p.board] : path[pos]);
      if (pos >= path.length) { pos = path.length; break; }
      if (left > 0) passTrigger(state, p, path[pos], total);
    } else {
      pos--; left--;
      walked.push(path[Math.max(0, pos)]);
      if (pos <= 0) {
        pos = 0;
        if (left > 0) { payGo(state, p); p.reverse = false; rev = false; } // ASSUMPTION: bounce off GO, spare pips go forward
        else break;
      } else if (left > 0) passTrigger(state, p, path[pos], total);
    }
  }
  p.loc = pos >= path.length ? M.AIRPORT[p.board] : path[pos];
  emit(state, { t: 'move', p: p.id, from, path: walked, how: 'walk' });
}

function resortOptions(p, steps) {
  const set = new Set(M.walkSet(p.loc, steps));
  if (p.loc !== M.RESORT_AIRPORT && M.resortDist[p.loc][M.RESORT_AIRPORT] <= steps) set.add(M.RESORT_AIRPORT); // ending on the airport is always your choice
  set.delete(undefined);
  return [...set];
}

H.move = (state, t) => {
  const p = state.players[t.p];
  if (p.bankrupt || p.jail || state.turn.over) return;
  state.turn.rollTotal = t.total ?? t.steps;
  if (p.board === 3) {
    const options = resortOptions(p, t.steps);
    ask(state, { kind: 'choose', p: p.id, purpose: 'resortMove', options, min: 1, max: 1 });
    return;
  }
  stepSpiral(state, p, t.steps, t.total ?? t.steps);
};

function teleport(state, p, id, how = 'jump') {
  const s = sq[id];
  if (s.board !== p.board || s.board > 2) p.reverse = false;
  emit(state, { t: 'move', p: p.id, from: p.loc, path: [id], how });
  p.board = s.board;
  p.loc = id;
}
H.teleport = (state, t) => {
  const p = state.players[t.p];
  if (p.bankrupt || p.jail || (state.turn && state.turn.over)) return;
  teleport(state, p, t.sq, t.how);
};

// Squares ahead of the player (spiral boards) in the player's direction of travel.
function aheadOf(p) {
  if (p.board > 2) return [];
  const path = M.boards[p.board].path;
  const pos = posOf(p);
  const out = [];
  if (!p.reverse) for (let i = pos + 1; i < path.length; i++) out.push({ id: path[i], steps: i - pos });
  else for (let i = pos - 1; i >= 0; i--) out.push({ id: path[i], steps: pos - i });
  return out;
}

// Find the nearest square ahead matching `test`; on the Resort board there is no "ahead", the player picks any match.
// Returns true if a move or a choice was queued.
function advanceTo(state, p, test, ctx = {}, bound = true) {
  if (p.board === 3) {
    const options = M.boards[3].neighbors ? Object.keys(M.boards[3].neighbors).filter((id) => test(sq[id]) && id !== p.loc) : [];
    if (!options.length) return false;
    ask(state, { kind: 'choose', p: p.id, purpose: 'goto', options, min: 1, max: 1, ctx });
    return true;
  }
  const hit = aheadOf(p).find((x) => test(sq[x.id]));
  if (!hit) return false;
  later(state, [{ t: 'move', p: p.id, steps: hit.steps, total: hit.steps, bound }, { t: 'landOn', p: p.id, ctx, bound }]);
  return true;
}

// ---------------------------------------------------------------- landing

H.landOn = (state, t) => {
  const p = state.players[t.p];
  if (p.bankrupt || p.jail || state.turn.over) return;
  const s = sq[p.loc];
  const ctx = t.ctx || {};
  switch (s.kind) {
    case 'go': p.reverse = false; payGo(state, p); break;
    case 'freeParking': state.stats.potPaidOut += state.pot; { const won = state.pot; state.pot = 0; gain(state, p, won, 'Free Parking pot', 'pot'); } break;
    case 'goToJail': later(state, [{ t: 'goJail', p: p.id }]); break;
    case 'airport': later(state, [{ t: 'spin', p: p.id }]); break;
    case 'auction': askAuctionPick(state, p); break;
    case 'casino': ask(state, { kind: 'casino', p: p.id }); break;
    case 'payDay': gain(state, p, (state.turn.rollTotal || 0) % 2 ? RULES.payDay.odd : RULES.payDay.even, 'Pay Day'); break;
    case 'bonus': gain(state, p, RULES.bonus.land, 'Bonus'); break;
    case 'birthday':
      if (state.tickets > 0) ask(state, { kind: 'birthday', p: p.id });
      else gain(state, p, RULES.birthday.cash, 'Birthday Gift');
      break;
    case 'subway': p.subway = 'wait'; emit(state, { t: 'note', p: p.id, text: 'may ride the Subway to any street next turn' }); break;
    case 'housingMarket': ask(state, { kind: 'housing', p: p.id, manage: false }); break;
    case 'special': Cards.draw(state, p, 'special'); break;
    case 'chance': Cards.draw(state, p, 'chance'); break;
    case 'chest': Cards.draw(state, p, 'chest'); break;
    case 'reverse': if (p.board <= 2) { p.reverse = true; emit(state, { t: 'note', p: p.id, text: 'now moves in reverse until GO' }); } break;
    case 'taxRefund': { const half = Math.floor(state.pot / 2); state.pot -= half; state.stats.potPaidOut += half; gain(state, p, half, 'Tax Refund', 'pot'); break; }
    case 'tax': {
      const tx = s.tax;
      const amt = tx.mode === 'flat' ? tx.amount : Math.max(tx.min, Math.floor((C.goPayout(state, p) * tx.percent) / 100));
      later(state, [payTask(p, [{ to: 'pot', amt }], true, s.name)]);
      break;
    }
    case 'busTicket': takeTicket(state, p); break;
    case 'jailEntrance': break;
    case 'mugged': jailMug(state, p); break;
    case 'prisonChance': Cards.draw(state, p, 'prison'); break;
    default:
      if (M.isProperty(s.id)) landOnProperty(state, p, s, ctx);
  }
};

function takeTicket(state, p) {
  if (state.tickets > 0) { state.tickets--; p.tickets++; emit(state, { t: 'ticket', p: p.id }); return true; }
  return false;
}

function diceFor(state) {
  const tr = state.turn;
  if (tr && tr.dice) return tr.dice;
  const a = R.die(state);
  const b = R.die(state);
  const d = { white: a + b, all: a + b };
  if (tr) tr.dice = d;
  return d;
}

function landOnProperty(state, p, s, ctx) {
  const pr = state.props[s.id];
  if (pr.owner === null) {
    if (C.liquidation(state, p) >= s.price) ask(state, { kind: 'buy', p: p.id, sq: s.id, price: s.price, manage: true });
    else if (s.kind !== 'resort') later(state, [{ t: 'auction', sq: s.id, seller: null, starter: p.id }]);
  } else if (pr.owner !== p.id) {
    const dice = diceFor(state);
    const opts = {};
    if (ctx.doubleRail) opts.doubleRail = true;
    if (ctx.utilityMult) { opts.utilityMult = ctx.utilityMult; opts.diceTotal = ctx.diceTotal; }
    const due = C.rentDue(state, s.id, p, dice, opts);
    if (due && due.total > 0) {
      const ownerPart = due.total - due.pot;
      state.stats.rentPaid += due.total;
      later(state, [payTask(p, [{ to: due.owner, amt: ownerPart }, ...(due.pot ? [{ to: 'pot', amt: due.pot }] : [])], true, 'Rent: ' + s.name)]);
    }
  }
  if (s.kind === 'transit' && !ctx.noRide) askRide(state, p);
}

function askRide(state, p) {
  if (p.board > 2) return;
  const list = M.transitList[p.board];
  const idx = list.indexOf(p.loc);
  if (idx < 0) return;
  const max = Math.min(RULES.transit.maxStops, list.length - idx);
  if (max < 1) return;
  // Queued after any buy/rent decision so the player resolves this station first.
  state.queue.unshift({ t: 'askRide', p: p.id, bound: true });
}
H.askRide = (state, t) => {
  const p = state.players[t.p];
  if (p.bankrupt || p.jail || state.turn.over) return;
  const list = M.transitList[p.board];
  const idx = list.indexOf(p.loc);
  if (idx < 0) return;
  const max = Math.min(RULES.transit.maxStops, list.length - idx);
  ask(state, { kind: 'ride', p: p.id, max });
};

function stationMultiplier(state, owner) {
  if (owner === null) return 1;
  const o = state.players[owner];
  let full = 0;
  for (let b = 0; b < 3; b++) if (M.transitList[b].every((id) => state.props[id].owner === o.id)) full++;
  return full === 3 ? 4 : full === 2 ? 3 : full === 1 ? 2 : 1;
}

function doRide(state, p, k) {
  const list = M.transitList[p.board];
  const idx = list.indexOf(p.loc);
  const toAirport = idx + k >= list.length;
  const end = toAirport ? M.AIRPORT[p.board] : list[idx + k];
  const fare = RULES.transit.farePerStop;
  let parts;
  if (toAirport) parts = [{ to: 'pot', amt: fare * k }];
  else {
    const owner = state.props[end].owner;
    if (owner === null) parts = [{ to: 'bank', amt: fare * k }];
    else if (owner === p.id) parts = [];
    else parts = [{ to: owner, amt: fare * k * stationMultiplier(state, owner) }];
  }
  later(state, [payTask(p, parts, false, 'Train fare'), { t: 'teleport', p: p.id, sq: end, how: 'train', bound: true }, { t: 'landOn', p: p.id, ctx: { noRide: true }, bound: true }]);
}

// ---------------------------------------------------------------- airport, jail

H.spin = (state, t) => {
  const p = state.players[t.p];
  if (p.bankrupt) return;
  const r = R.int(state, 3);
  let dest;
  if (p.board === 3) dest = r;
  else dest = [0, 1, 2, 3].filter((b) => b !== p.board)[r];
  fly(state, p, dest);
};

function fly(state, p, dest) {
  state.stats.flights++;
  emit(state, { t: 'spin', p: p.id, from: p.board, dest });
  emit(state, { t: 'move', p: p.id, from: p.loc, path: [dest === 3 ? M.RESORT_AIRPORT : M.goOf(dest)], how: 'fly' });
  p.jail = null;
  p.reverse = false;
  p.board = dest;
  p.loc = dest === 3 ? M.RESORT_AIRPORT : M.goOf(dest);
  payGo(state, p); // arriving from another board pays the GO payout (also on the Resort airport)
  if (state.turn && !state.turn.over) endTurnNow(state);
}

H.goJail = (state, t) => {
  const p = state.players[t.p];
  if (p.bankrupt || p.jail) return;
  if (p.held.specialBoy.length) { useHeld(state, p, 'specialBoy'); emit(state, { t: 'blocked', p: p.id, what: 'Going to jail' }); return; } // going to jail is a bad effect
  state.stats.jailTrips++;
  const godfather = p.held.godfather.length > 0;
  if (godfather) useHeld(state, p, 'godfather');
  p.jail = { from: p.board, turns: 0, extra: 0, idx: -1, godfather };
  emit(state, { t: 'jail', p: p.id, godfather });
  p.board = 4;
  p.loc = 'jail-mid';
  p.reverse = false;
  p.tripleStreak = 0;
  endTurnNow(state);
};

H.release = (state, t) => {
  const p = state.players[t.p];
  if (!p.jail) return;
  const from = p.jail.from;
  p.jail = null;
  p.board = from;
  p.reverse = false;
  const half = Math.floor(C.goPayout(state, p) * RULES.go.jailReleaseShare);
  emit(state, { t: 'release', p: p.id, to: from === 3 ? M.RESORT_AIRPORT : M.goOf(from) });
  if (from === 3) {
    p.loc = M.RESORT_AIRPORT;
    payGo(state, p, half);
    later(state, [{ t: 'spin', p: p.id }]); // ASSUMPTION: Resort release spins at once and flies, then the turn ends
  } else {
    p.loc = M.goOf(from);
    payGo(state, p, half);
  }
  endTurnNow(state);
};

H.jailTurn = (state, t) => {
  const p = state.players[t.p];
  if (!p.jail || p.bankrupt) return;
  if (p.jail.turns >= RULES.jail.turnsBeforeFine) {
    later(state, [payTask(p, [{ to: 'pot', amt: RULES.jail.fine }], false, 'Jail fine'), { t: 'release', p: p.id }]);
    return;
  }
  ask(state, { kind: 'jail', p: p.id, card: p.held.jailFree.length > 0 });
};

function jailRoll(state, p) {
  const j = p.jail;
  let a = R.die(state), b = R.die(state);
  emit(state, { t: 'roll', p: p.id, a, b, jail: true });
  if (a === b) { later(state, [{ t: 'release', p: p.id }]); return; }
  if (j.extra > 0) { j.extra--; a = R.die(state); b = R.die(state); emit(state, { t: 'roll', p: p.id, a, b, jail: true }); if (a === b) { later(state, [{ t: 'release', p: p.id }]); return; } }
  j.turns++;
  const steps = R.die(state);
  const walked = Array.from({ length: steps }, (_, k) => M.JAIL_PATH[(j.idx + 1 + k) % M.JAIL_LEN]);
  emit(state, { t: 'move', p: p.id, from: p.loc, path: walked, how: 'walk' });
  j.idx = (j.idx + steps) % M.JAIL_LEN; // from the middle, the first move steps onto the Jail Entrance (idx 0)
  p.loc = M.JAIL_PATH[j.idx];
  later(state, [{ t: 'landOn', p: p.id, bound: true }, { t: 'endNow' }]);
}

function jailMug(state, p) {
  if (p.held.news.length) { useHeld(state, p, 'news'); emit(state, { t: 'blocked', p: p.id, what: 'Mugging' }); return; }
  if (p.jail && p.jail.godfather) { emit(state, { t: 'blocked', p: p.id, what: 'Mugging' }); return; }
  const inmates = alive(state).filter((q) => q.jail && q.id !== p.id);
  if (inmates.length) {
    const mugger = R.pick(state, inmates);
    later(state, [payTask(p, [{ to: mugger.id, amt: RULES.jail.mugging }], true, 'Mugged')]);
  } else later(state, [payTask(p, [{ to: 'pot', amt: RULES.jail.mugging }], true, 'Mugged')]); // you are the mugger: the money goes to Free Parking
}

// ---------------------------------------------------------------- buying, auctions

function askAuctionPick(state, p) {
  let options = Object.keys(state.props).filter((id) => state.props[id].owner === null && sq[id].kind !== 'resort');
  let seller = null;
  if (!options.length) { options = Object.keys(p.owned).filter((id) => sq[id].kind !== 'resort' && !state.props[id].mortgaged && (sq[id].kind !== 'street' || C.ownerSetMembers(state, p.id, sq[id].group).every((m) => state.props[m].lvl === 0))); seller = p.id; }
  if (!options.length) return;
  ask(state, { kind: 'choose', p: p.id, purpose: 'auctionPick', options, min: 1, max: 1, seller });
}

// Open auction: everyone who may bid can raise at any time, in any order, until all but the highest
// bidder have passed. Jailed players sit it out ("nothing until you are out").
H.auction = (state, t) => {
  state.stats.auctions++;
  const n = state.order.length;
  const start = Math.max(0, state.order.indexOf(t.starter));
  const active = [];
  for (let k = 0; k < n; k++) {
    const q = state.players[state.order[(start + k) % n]];
    if (!q.bankrupt && !q.jail && q.id !== t.seller && q.cash > 0) active.push(q.id);
  }
  if (!active.length) return;
  emit(state, { t: 'auction', sq: t.sq, seller: t.seller });
  ask(state, { kind: 'auction', p: active[0], sq: t.sq, seller: t.seller, best: 0, bestBy: null, active });
};

function auctionAct(state, pd, p, action) {
  if (!pd.active.includes(p.id)) throw new Error('not in this auction');
  if (action.type === 'bid') {
    const amount = Math.floor(action.amount);
    if (p.id === pd.bestBy) throw new Error('you already have the highest bid');
    if (!(amount > pd.best) || amount > p.cash) throw new Error('illegal bid');
    pd.best = amount;
    pd.bestBy = p.id;
    emit(state, { t: 'bid', p: p.id, sq: pd.sq, amt: amount });
    pd.active = pd.active.filter((id) => id === p.id || state.players[id].cash > amount); // the rest are priced out
  } else if (action.type === 'pass') {
    if (p.id === pd.bestBy) throw new Error('the highest bidder cannot pass');
    pd.active = pd.active.filter((id) => id !== p.id);
  } else throw new Error('illegal auction action');
  const waiting = pd.active.filter((id) => id !== pd.bestBy);
  if (waiting.length) { pd.p = waiting[0]; return; }
  state.pending = null;
  if (pd.bestBy === null) { emit(state, { t: 'sold', p: null, sq: pd.sq, amt: 0 }); return; }
  const buyer = state.players[pd.bestBy];
  buyer.cash -= pd.best;
  if (pd.seller !== null) state.players[pd.seller].cash += pd.best;
  emit(state, { t: 'cash', from: buyer.id, to: pd.seller ?? 'bank', amt: pd.best, why: 'Auction: ' + sq[pd.sq].name });
  emit(state, { t: 'sold', p: buyer.id, sq: pd.sq, amt: pd.best });
  setOwner(state, pd.sq, buyer.id);
}

// ---------------------------------------------------------------- tickets and turn actions

function rollDice(state, p) {
  const tr = state.turn;
  const a = R.die(state), b = R.die(state);
  const face = SPEED[R.int(state, 6)];
  const pips = face === '1' || face === '2' || face === '3' ? Number(face) : 0;
  const white = a + b;
  tr.dice = { white, all: white + pips, a, b, face };
  state.lastRoll = tr.dice;
  emit(state, { t: 'roll', p: p.id, a, b, face });
  const isDouble = a === b;
  const isTriple = isDouble && pips > 0 && pips === a;
  if (isTriple) {
    p.tripleStreak++;
    tr.again = false;
    const options = a === 2
      ? M.byKind.rail.filter((id) => sq[id].board <= 2)
      : (p.board === 3 ? Object.keys(M.boards[3].neighbors) : [...M.boards[p.board].path, M.AIRPORT[p.board]]);
    const tasks = [{ t: 'afterRoll', p: p.id, bound: true }];
    if (p.tripleStreak >= 3) tasks.unshift({ t: 'goJail', p: p.id });
    later(state, tasks);
    ask(state, { kind: 'choose', p: p.id, purpose: 'goto', options, min: 1, max: 1, ctx: {} });
    return;
  }
  p.tripleStreak = 0;
  if (isDouble) {
    tr.doubles++;
    if (tr.doubles >= RULES.jail.doublesToJail) { later(state, [{ t: 'goJail', p: p.id }]); return; }
    tr.again = true;
  }
  const steps = face === 'mr' || face === 'bus' || face === 'blank' ? white : white + pips;
  const tasks = [{ t: 'move', p: p.id, steps, total: steps, bound: true }, { t: 'landOn', p: p.id, bound: true }];
  if (face === 'mr') tasks.push({ t: 'mrMove', p: p.id, bound: true });
  if (face === 'bus') tasks.push({ t: 'busFace', p: p.id, bound: true });
  tasks.push({ t: 'afterRoll', p: p.id, bound: true });
  later(state, tasks);
}

H.mrMove = (state, t) => {
  const p = state.players[t.p];
  if (p.bankrupt || p.jail || state.turn.over) return;
  const unowned = (s) => M.isProperty(s.id) && state.props[s.id].owner === null;
  const owes = (s) => M.isProperty(s.id) && C.rentDue(state, s.id, p, { white: 7, all: 7 }, {}) !== null;
  if (p.board === 3) {
    if (!advanceTo(state, p, unowned, {})) advanceTo(state, p, owes, {});
    return;
  }
  if (!advanceTo(state, p, unowned, {})) advanceTo(state, p, owes, {});
};

H.busFace = (state, t) => {
  const p = state.players[t.p];
  if (p.bankrupt || p.jail || state.turn.over) return;
  const isChance = (s) => s.kind === 'chance' || s.kind === 'chest';
  const canMove = p.board === 3 ? M.resortIds.some((id) => isChance(sq[id])) : aheadOf(p).some((x) => isChance(sq[x.id]));
  if (state.tickets > 0 && canMove) ask(state, { kind: 'busFace', p: p.id });
  else if (state.tickets > 0) takeTicket(state, p);
  else if (canMove) advanceTo(state, p, isChance);
};

function useTicketSpiral(state, p, steps) {
  p.tickets--;
  state.turn.again = false;
  later(state, [{ t: 'move', p: p.id, steps, total: steps, bound: true }, { t: 'landOn', p: p.id, bound: true }, { t: 'afterRoll', p: p.id, bound: true }]);
}

// ---------------------------------------------------------------- bankruptcy

H.bankrupt = (state, t) => {
  const p = state.players[t.p];
  if (p.bankrupt) return;
  const creditor = t.creditor === null || t.creditor === undefined ? null : state.players[t.creditor];
  state.stats.bankruptcies++;
  // Buildings are sold to the Bank at half price; the cash goes with the rest to the creditor.
  let cash = p.cash;
  for (const id of Object.keys(p.owned)) {
    const s = sq[id];
    const pr = state.props[id];
    if (s.kind === 'street' && pr.lvl > 0) {
      const half = RULES.building.sellBackShare;
      if (pr.lvl === 6) cash += s.cost.skyscraper * half;
      if (pr.lvl >= 5) cash += s.cost.hotel * half;
      cash += s.cost.house * Math.min(pr.lvl, 4) * half;
      pr.lvl = 0;
    }
    if (pr.depot) { cash += RULES.rail.depotSell; pr.depot = false; }
    if (pr.upgraded) { cash += RULES.resort.upgradeSell; pr.upgraded = false; }
  }
  p.cash = 0;
  emit(state, { t: 'bankrupt', p: p.id, to: creditor ? creditor.id : null });
  const ids = Object.keys(p.owned);
  if (creditor && !creditor.bankrupt) { // "they get everything of value"
    for (const k of ['jailFree', 'specialBoy', 'godfather']) creditor.held[k].push(...p.held[k].splice(0));
    creditor.tickets += p.tickets;
  }
  for (const k of ['jailFree', 'specialBoy', 'godfather', 'news']) while (p.held[k].length) useHeld(state, p, k);
  p.jail = null;
  p.tickets = 0;
  p.bankrupt = true;
  for (const id of ids) setOwner(state, id, null);
  if (creditor && !creditor.bankrupt) {
    creditor.cash += Math.floor(cash);
    for (const id of ids) {
      const pr = state.props[id];
      pr.mortgaged = state.props[id].mortgaged;
      setOwner(state, id, creditor.id);
      if (pr.mortgaged) { const fee = Math.min(creditor.cash, Math.ceil(C.mortgageValue(id) * RULES.building.mortgageInterest)); creditor.cash -= fee; }
      if (state.winner) break;
    }
  } else {
    for (const id of ids) state.props[id].mortgaged = false;
    toPot(state, 0);
    // The Bank auctions what it took (not buildings). Resorts stay unsold.
    const jobs = ids.filter((id) => sq[id].kind !== 'resort').map((id) => ({ t: 'auction', sq: id, seller: null, starter: alive(state)[0] ? alive(state)[0].id : 0 }));
    if (jobs.length) state.queue.push(...jobs);
  }
  const left = alive(state);
  if (left.length === 1) win(state, left[0], 'last');
  if (state.turn && state.turn.p === p.id) endTurnNow(state);
};

// ---------------------------------------------------------------- management actions (any time you may act)

function buildFor(state, p, id, discount = 1, housesOnly = false) {
  const nb = C.nextBuild(state, p, id, { housesOnly });
  if (!nb) throw new Error('cannot build on ' + id);
  const cost = Math.floor(nb.cost * discount);
  if (p.cash < cost) throw new Error('not enough cash');
  p.cash -= cost;
  state.props[id].lvl = nb.to;
  state.stats.built++;
  emit(state, { t: 'build', p: p.id, sq: id, lvl: nb.to, amt: cost });
}

const MANAGE = {
  build: (state, p, a) => { if (p.jail) throw new Error('in jail'); buildFor(state, p, a.sq); },
  sell: (state, p, a) => {
    const ns = C.nextSell(state, p, a.sq);
    if (!ns) throw new Error('cannot sell');
    state.props[a.sq].lvl = ns.to;
    p.cash += ns.refund;
    emit(state, { t: 'unbuild', p: p.id, sq: a.sq, lvl: ns.to, amt: ns.refund });
  },
  mortgage: (state, p, a) => {
    if (!C.canMortgage(state, p, a.sq)) throw new Error('cannot mortgage');
    state.props[a.sq].mortgaged = true;
    p.cash += C.mortgageValue(a.sq);
    emit(state, { t: 'mortgage', p: p.id, sq: a.sq, amt: C.mortgageValue(a.sq) });
  },
  unmortgage: (state, p, a) => {
    const pr = state.props[a.sq];
    const cost = C.unmortgageCost(a.sq);
    if (!pr || pr.owner !== p.id || !pr.mortgaged || p.cash < cost) throw new Error('cannot unmortgage');
    p.cash -= cost;
    pr.mortgaged = false;
    emit(state, { t: 'unmortgage', p: p.id, sq: a.sq, amt: cost });
  },
  depot: (state, p, a) => {
    const pr = state.props[a.sq];
    if (p.jail || !pr || pr.owner !== p.id || sq[a.sq].kind !== 'rail' || pr.depot || pr.mortgaged || p.cash < RULES.rail.depotCost) throw new Error('cannot build depot');
    p.cash -= RULES.rail.depotCost;
    pr.depot = true;
    emit(state, { t: 'build', p: p.id, sq: a.sq, depot: true, amt: RULES.rail.depotCost });
  },
  sellDepot: (state, p, a) => {
    const pr = state.props[a.sq];
    if (!pr || pr.owner !== p.id || !pr.depot) throw new Error('no depot');
    pr.depot = false;
    p.cash += RULES.rail.depotSell;
  },
  upgrade: (state, p, a) => {
    const pr = state.props[a.sq];
    if (p.jail || !pr || pr.owner !== p.id || sq[a.sq].kind !== 'resort' || pr.upgraded || pr.mortgaged || p.cash < RULES.resort.upgradeCost) throw new Error('cannot upgrade');
    p.cash -= RULES.resort.upgradeCost;
    pr.upgraded = true;
    emit(state, { t: 'build', p: p.id, sq: a.sq, upgraded: true, amt: RULES.resort.upgradeCost });
  },
  sellUpgrade: (state, p, a) => {
    const pr = state.props[a.sq];
    if (!pr || pr.owner !== p.id || !pr.upgraded) throw new Error('not upgraded');
    pr.upgraded = false;
    p.cash += RULES.resort.upgradeSell;
  },
};

function manageActions(state, p) {
  const out = [];
  for (const id of Object.keys(p.owned)) {
    const s = sq[id];
    const pr = state.props[id];
    if (s.kind === 'street') {
      if (!p.jail && C.nextBuild(state, p, id) && p.cash >= C.nextBuild(state, p, id).cost) out.push({ type: 'build', sq: id });
      if (C.nextSell(state, p, id)) out.push({ type: 'sell', sq: id });
    }
    if (C.canMortgage(state, p, id)) out.push({ type: 'mortgage', sq: id });
    if (pr.mortgaged && p.cash >= C.unmortgageCost(id)) out.push({ type: 'unmortgage', sq: id });
    if (s.kind === 'rail') {
      if (!pr.depot && !pr.mortgaged && !p.jail && p.cash >= RULES.rail.depotCost) out.push({ type: 'depot', sq: id });
      if (pr.depot) out.push({ type: 'sellDepot', sq: id });
    }
    if (s.kind === 'resort') {
      if (!pr.upgraded && !pr.mortgaged && !p.jail && p.cash >= RULES.resort.upgradeCost) out.push({ type: 'upgrade', sq: id });
      if (pr.upgraded) out.push({ type: 'sellUpgrade', sq: id });
    }
  }
  return out;
}

// ---------------------------------------------------------------- decisions

// Which players the engine is waiting for. Most decisions have one; auctions and casino bets have several.
function actors(state) {
  const pd = state.pending;
  if (!pd || state.winner) return [];
  if (pd.kind === 'auction') return pd.active.filter((id) => id !== pd.bestBy);
  if (pd.kind === 'casinoBet') return pd.waiting.slice();
  return [pd.p];
}

// `pid` is the acting player. Leave it out to act as the player the engine is waiting for.
function apply(state, action, pid) {
  const pd = state.pending;
  if (state.winner) throw new Error('game over');
  if (!pd) throw new Error('nothing pending');
  const p = state.players[pid ?? pd.p];
  if (!p || p.bankrupt) throw new Error('no such player');
  const type = action.type;

  if (Object.hasOwn(MANAGE, type)) {
    // Owners may build, sell and mortgage at any time, so other players can do it during someone's turn.
    if (!pd.manage || (p.id !== pd.p && (pd.kind !== 'turn' || p.jail))) throw new Error('cannot manage now');
    MANAGE[type](state, p, action);
    if (pd.kind === 'debt') { state.pending = null; run(state); }
    return state;
  }
  if (pd.kind === 'auction') { auctionAct(state, pd, p, action); run(state); return state; }
  if (pd.kind.startsWith('casino')) { Casino.act(state, pd, p, action); run(state); return state; }
  if (p.id !== pd.p) throw new Error('not your decision');

  switch (pd.kind) {
    case 'turn':
      if (type === 'roll' && pd.phase === 'pre') { state.pending = null; rollDice(state, p); }
      else if (type === 'ticket' && pd.phase === 'pre' && p.tickets > 0) {
        state.pending = null;
        if (p.board === 3) {
          if (!action.to || !(M.resortDist[p.loc][action.to] <= RULES.busTickets.maxRange) || action.to === p.loc) throw new Error('bad ticket target');
          p.tickets--;
          state.turn.again = false;
          emit(state, { t: 'move', p: p.id, from: p.loc, path: M.resortRoute(p.loc, action.to), how: 'walk' });
          p.loc = action.to;
          later(state, [{ t: 'landOn', p: p.id, bound: true }, { t: 'afterRoll', p: p.id, bound: true }]);
        } else {
          if (!(action.steps >= 1 && action.steps <= RULES.busTickets.maxRange)) throw new Error('bad ticket distance');
          useTicketSpiral(state, p, action.steps);
        }
      } else if (type === 'subway' && pd.phase === 'pre' && p.subway === 'ready') {
        const s = sq[action.to];
        if (!s || s.kind !== 'street' || s.board > 2) throw new Error('subway goes to a street on boards 1-3');
        state.pending = null;
        p.subway = false;
        state.turn.again = false;
        later(state, [{ t: 'teleport', p: p.id, sq: action.to, how: 'train', bound: true }, { t: 'landOn', p: p.id, bound: true }, { t: 'afterRoll', p: p.id, bound: true }]);
      } else if (type === 'end' && pd.phase === 'post') { state.pending = null; state.queue.push({ t: 'endTurn' }); }
      else throw new Error('illegal turn action ' + type);
      break;
    case 'jail':
      state.pending = null;
      if (type === 'jailCard' && p.held.jailFree.length) { useHeld(state, p, 'jailFree'); later(state, [{ t: 'release', p: p.id }]); }
      else if (type === 'jailRoll') jailRoll(state, p);
      else { state.pending = pd; throw new Error('illegal jail action'); }
      break;
    case 'buy': {
      state.pending = null;
      if (type === 'buy') {
        if (p.cash < pd.price) { state.pending = pd; throw new Error('not enough cash'); }
        p.cash -= pd.price;
        state.stats.buys++;
        emit(state, { t: 'cash', from: p.id, to: 'bank', amt: pd.price, why: 'Bought ' + sq[pd.sq].name });
        emit(state, { t: 'buy', p: p.id, sq: pd.sq, amt: pd.price });
        setOwner(state, pd.sq, p.id);
      } else if (type === 'decline') {
        if (sq[pd.sq].kind !== 'resort') later(state, [{ t: 'auction', sq: pd.sq, seller: null, starter: p.id }]);
      } else { state.pending = pd; throw new Error('illegal buy action'); }
      break;
    }
    case 'birthday':
      state.pending = null;
      if (type === 'ticket' && takeTicket(state, p)) { /* took a ticket */ } else gain(state, p, RULES.birthday.cash, 'Birthday Gift');
      break;
    case 'busFace':
      state.pending = null;
      if (type === 'ticket') takeTicket(state, p);
      else advanceTo(state, p, (s) => s.kind === 'chance' || s.kind === 'chest');
      break;
    case 'choose': {
      const ids = action.ids || [];
      if (type !== 'choose' || ids.length < (pd.min ?? 0) || ids.length > pd.max || !ids.every((x) => pd.options.includes(x)) || new Set(ids).size !== ids.length) throw new Error('illegal choice');
      state.pending = null;
      onChoose(state, p, pd, ids);
      break;
    }
    case 'ride':
      state.pending = null;
      if (type === 'ride' && action.stops >= 1 && action.stops <= pd.max) doRide(state, p, action.stops);
      else if (type !== 'stay') { state.pending = pd; throw new Error('illegal ride action'); }
      break;
    case 'choosePlayer':
      if (type !== 'choosePlayer' || !pd.options.includes(action.target)) throw new Error('illegal choice');
      state.pending = null;
      Cards.onChoosePlayer(state, p, pd, action.target);
      break;
    case 'housing':
      if (type === 'buildDiscount') buildFor(state, p, action.sq, RULES.building.housingMarketDiscount, true);
      else if (type === 'done') state.pending = null;
      else throw new Error('illegal housing action');
      break;
    case 'debt':
      if (type === 'bankrupt') {
        state.pending = null;
        const credit = state.queue[0] && state.queue[0].t === 'pay' ? state.queue[0].parts.filter((x) => typeof x.to === 'number').sort((a, b) => b.amt - a.amt)[0] : null;
        state.queue.shift();
        later(state, [{ t: 'bankrupt', p: p.id, creditor: credit ? credit.to : null }]);
      } else throw new Error('illegal debt action');
      break;
    default:
      throw new Error('unknown pending ' + pd.kind);
  }
  run(state);
  return state;
}

function onChoose(state, p, pd, ids) {
  switch (pd.purpose) {
    case 'goto':
      teleport(state, p, ids[0]);
      later(state, [{ t: 'landOn', p: p.id, ctx: pd.ctx || {}, bound: true }]);
      break;
    case 'resortMove':
      emit(state, { t: 'move', p: p.id, from: p.loc, path: M.resortRoute(p.loc, ids[0]), how: 'walk' });
      p.loc = ids[0];
      break;
    case 'auctionPick': later(state, [{ t: 'auction', sq: ids[0], seller: pd.seller ?? null, starter: p.id }]); break;
    default: Cards.onChoose(state, p, pd, ids);
  }
}

// ---------------------------------------------------------------- what may the waiting player do?

function legalActions(state, pid) {
  const pd = state.pending;
  if (!pd || state.winner) return [];
  const p = state.players[pid ?? pd.p];
  if (pd.kind.startsWith('casino')) return Casino.legal(state, pd, p);
  if (p.id !== pd.p && pd.kind !== 'auction') return pd.kind === 'turn' && !p.jail && !p.bankrupt ? manageActions(state, p) : [];
  const out = [];
  const manage = () => { if (pd.manage) out.push(...manageActions(state, p)); };
  switch (pd.kind) {
    case 'turn':
      if (pd.phase === 'pre') {
        out.push({ type: 'roll' });
        if (p.tickets > 0) {
          if (p.board === 3) for (const id of M.resortIds) { const d = M.resortDist[p.loc][id]; if (d >= 1 && d <= RULES.busTickets.maxRange) out.push({ type: 'ticket', to: id }); }
          else for (let k = 1; k <= RULES.busTickets.maxRange; k++) out.push({ type: 'ticket', steps: k });
        }
        if (p.subway === 'ready') for (const id of M.byKind.street) if (sq[id].board <= 2) out.push({ type: 'subway', to: id });
      } else out.push({ type: 'end' });
      manage();
      break;
    case 'jail': out.push({ type: 'jailRoll' }); if (pd.card) out.push({ type: 'jailCard' }); break;
    case 'buy': out.push({ type: 'decline' }); if (p.cash >= pd.price) out.push({ type: 'buy' }); manage(); break;
    case 'auction': if (p.id !== pd.bestBy && pd.active.includes(p.id)) { out.push({ type: 'pass' }); if (p.cash > pd.best) out.push({ type: 'bid', min: pd.best + 1, max: p.cash }); } break;
    case 'choosePlayer': for (const id of pd.options) out.push({ type: 'choosePlayer', target: id }); break;
    case 'birthday': out.push({ type: 'cash' }, { type: 'ticket' }); break;
    case 'busFace': out.push({ type: 'ticket' }, { type: 'chance' }); break;
    case 'choose': out.push({ type: 'choose', options: pd.options, min: pd.min ?? 0, max: pd.max }); break;
    case 'ride': out.push({ type: 'stay' }); for (let k = 1; k <= pd.max; k++) out.push({ type: 'ride', stops: k }); break;
    case 'housing': out.push({ type: 'done' }); for (const id of Object.keys(p.owned)) { const nb = C.nextBuild(state, p, id, { housesOnly: true }); if (nb && p.cash >= Math.floor(nb.cost * 0.5)) out.push({ type: 'buildDiscount', sq: id }); } break;
    case 'debt': out.push({ type: 'bankrupt' }); manage(); break;
  }
  return out;
}

const E = {
  state: null, run, later, ask, gain, payTask, toPot, useHeld, takeTicket, setOwner, teleport, advanceTo, aheadOf, diceFor,
  endTurnNow, payGo, buildFor, alive, cur, fly, askAuctionPick, posOf, SPEED, H, emit, win,
};
Cards = require('./cards')(E);
Casino = require('./casino')(E);
const Trade = require('./trade')(E);

module.exports = {
  createGame, apply, legalActions, actors, checkTrade: Trade.check, executeTrade: Trade.execute, tradable: Trade.tradable, run,
  manageActions, goPayout: C.goPayout, netWorth: C.netWorth, liquidation: C.liquidation, E,
};
