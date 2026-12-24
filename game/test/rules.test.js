'use strict';
// Targeted rule tests. Run: node game/test/rules.test.js
const assert = require('assert');
const Engine = require('../engine');
const M = require('../model');
const C = require('../calc');
const { E } = Engine;
const sq = M.sq;

function fresh(n = 4, seed = 7) {
  const g = Engine.createGame({ players: Array.from({ length: n }, (_, i) => 'P' + i), seed });
  g.pending = null; g.queue = [];
  g.turn = { p: g.order[0], doubles: 0, over: false, again: false, dice: null, rollTotal: 0 };
  return g;
}
const give = (g, pid, id) => E.setOwner(g, id, pid);
const ofKind = (kind, board, n = 1) => M.data.squares.filter((s) => s.kind === kind && s.board === board).slice(0, n).map((s) => s.id);
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok  ' + name); };

test('GO payout example from the rules = $810', () => {
  const g = fresh();
  const p = g.players[0];
  const streets = M.data.squares.filter((s) => s.kind === 'street' && s.board === 0).slice(0, 2).map((s) => s.id);
  streets.forEach((id) => give(g, 0, id));
  g.props[streets[0]].lvl = 3; g.props[streets[1]].lvl = 5;
  ofKind('rail', 0, 2).forEach((id) => give(g, 0, id));
  give(g, 0, ofKind('resort', 3)[0]);
  assert.strictEqual(C.goPayout(g, p), 200 + 60 + 100 + 150 + 300);
});

test('utility rent: x4, x10, then x15', () => {
  const g = fresh();
  const u = ofKind('utility', 0, 4);
  give(g, 1, u[0]);
  const lander = g.players[0];
  assert.strictEqual(C.rentDue(g, u[0], lander, { white: 7 }).total, 28);
  give(g, 1, u[1]); assert.strictEqual(C.rentDue(g, u[0], lander, { white: 7 }).total, 70);
  give(g, 1, u[2]); assert.strictEqual(C.rentDue(g, u[0], lander, { white: 7 }).total, 105);
});

test('railroad rent $25/$50/$100/$200, depot doubles', () => {
  const g = fresh();
  const r = ofKind('rail', 0, 5);
  const want = [25, 50, 100, 200, 200];
  r.forEach((id, i) => { give(g, 1, id); assert.strictEqual(C.rentDue(g, r[0], g.players[0], { white: 7 }).total, want[i]); });
  g.props[r[0]].depot = true;
  assert.strictEqual(C.rentDue(g, r[1], g.players[0], { white: 7 }).total, 400);
});

test('cab rent splits 60/40 with the odd dollar to the owner', () => {
  const g = fresh();
  const cabs = ofKind('cab', 0, 3);
  give(g, 1, cabs[0]);
  let d = C.rentDue(g, cabs[0], g.players[0], { white: 7 });
  assert.deepStrictEqual([d.total, d.pot], [50, 20]);
  give(g, 1, cabs[1]);
  d = C.rentDue(g, cabs[0], g.players[0], { white: 7 });
  assert.strictEqual(d.total, 50 + Math.floor(C.goPayout(g, g.players[0]) * 0.10));
  assert.strictEqual(d.total - d.pot, Math.ceil(d.total * 0.6));
});

test('resort rent: $150 x (roll + bonus), example $1,650', () => {
  const g = fresh();
  const rs = ofKind('resort', 3, 3);
  rs.forEach((id) => give(g, 1, id));
  g.props[rs[0]].upgraded = true; // base 200 for the upgraded one itself
  assert.strictEqual(C.rentDue(g, rs[1], g.players[0], { white: 7 }).total, 150 * (7 + 1 + 1 + 2));
  g.props[rs[0]].upgraded = false;
  g.props[rs[2]].upgraded = true;
  assert.strictEqual(C.rentDue(g, rs[1], g.players[0], { white: 7 }).total, 150 * (7 + 1 + 1 + 2));
});

test('moving past the end of a board stops on the airport', () => {
  const g = fresh();
  const p = g.players[0];
  p.loc = M.boards[0].path[129];
  E.H.move(g, { p: 0, steps: 9, total: 9 });
  assert.strictEqual(p.loc, M.AIRPORT[0]);
});

test('airport spin flies to another board GO and pays the GO payout', () => {
  const g = fresh();
  const p = g.players[0];
  p.loc = M.AIRPORT[0];
  const before = p.cash;
  E.H.spin(g, { p: 0 });
  assert.notStrictEqual(p.board, 0);
  assert.strictEqual(p.cash, before + 200);
  assert.strictEqual(g.turn.over, true);
});

test('Resort: leaving the airport reaches 1..n steps, no direction', () => {
  const g = fresh();
  const p = g.players[0];
  p.board = 3; p.loc = M.RESORT_AIRPORT;
  g.queue = [];
  E.H.move(g, { p: 0, steps: 1, total: 1 });
  assert.strictEqual(g.pending.purpose, 'resortMove');
  assert.strictEqual(g.pending.options.length, 4); // the four lane ends
  assert(!g.pending.options.includes(M.RESORT_AIRPORT));
  g.pending = null;
  p.loc = g.pending ? p.loc : M.boards[3].lanes[0][4];
  E.H.move(g, { p: 0, steps: 2, total: 2 });
  assert(g.pending.options.includes(M.RESORT_AIRPORT), 'can walk back into the airport');
});

test('reverse direction bounces off GO and carries on forward', () => {
  const g = fresh();
  const p = g.players[0];
  p.loc = M.boards[0].path[3]; p.reverse = true;
  const before = p.cash;
  E.H.move(g, { p: 0, steps: 5, total: 5 });
  assert.strictEqual(p.reverse, false);
  assert.strictEqual(p.loc, M.boards[0].path[2]);
  assert(p.cash > before);
});

test('building needs all but one of the group and builds evenly', () => {
  const g = fresh();
  const grp = M.data.groups.find((x) => x.board === 0 && x.size === 3);
  const [a, b, c] = grp.members;
  give(g, 0, a); give(g, 0, b); // 2 of 3
  g.players[0].cash = 5000;
  assert(C.nextBuild(g, g.players[0], a));
  g.props[a].lvl = 1;
  assert.strictEqual(C.nextBuild(g, g.players[0], a), null, 'a is ahead of b');
  assert(C.nextBuild(g, g.players[0], b));
  assert.strictEqual(C.nextBuild(g, g.players[0], c), null, 'not owned');
});

test('Special boy cancels a tax', () => {
  const g = fresh();
  const p = g.players[0];
  p.held.specialBoy.push({ deck: 'special', id: 'cyoeki31' });
  g.decks.special = g.decks.special.filter((x) => x !== 'cyoeki31');
  E.H.pay(g, { p: 0, parts: [{ to: 'pot', amt: 75 }], bad: true });
  assert.strictEqual(p.cash, 2500);
  assert.strictEqual(p.held.specialBoy.length, 0);
  assert(g.decks.special.includes('cyoeki31'));
});

test('bankruptcy to a player hands over cash and properties', () => {
  const g = fresh();
  const [a, b] = ofKind('rail', 0, 2);
  give(g, 0, a); give(g, 0, b);
  g.players[0].cash = 100;
  E.H.bankrupt(g, { p: 0, creditor: 1 });
  assert(g.players[0].bankrupt);
  assert.strictEqual(g.props[a].owner, 1);
  assert.strictEqual(g.players[1].cash, 2600);
});

test('winning: 75% of the properties on boards 1-3', () => {
  const g = fresh();
  const skip = new Set(M.streetsOfBoard.map((l) => l[0])); // leave one street per board so it is not a monopoly
  M.propsOnBoards123.filter((id) => !skip.has(id)).slice(0, M.WIN_PROPERTIES).forEach((id) => give(g, 0, id));
  assert.deepStrictEqual(g.winner, { id: 0, reason: 'properties' });
});

test('open auction: anyone may raise, the last bidder standing pays', () => {
  const g = fresh();
  const id = ofKind('street', 0)[0];
  E.later(g, [{ t: 'auction', sq: id, seller: null, starter: 0 }]);
  Engine.run(g);
  Engine.apply(g, { type: 'bid', amount: 50 }, 2);
  Engine.apply(g, { type: 'pass' }, 0);
  Engine.apply(g, { type: 'bid', amount: 90 }, 3);
  assert.throws(() => Engine.apply(g, { type: 'bid', amount: 90 }, 2), /illegal bid/);
  assert.throws(() => Engine.apply(g, { type: 'bid', amount: 100 }, 0), /not in this auction/);
  Engine.apply(g, { type: 'pass' }, 1);
  Engine.apply(g, { type: 'pass' }, 2);
  assert.strictEqual(g.props[id].owner, 3);
  assert.strictEqual(g.players[3].cash, 2500 - 90);
});

test('trading: swaps property and cash, 10% due on mortgaged land, nothing built on', () => {
  const g = fresh();
  g.pending = { kind: 'turn', p: g.order[0], phase: 'pre', manage: true };
  const [r1, r2] = ofKind('rail', 0, 2);
  give(g, 0, r1); give(g, 1, r2);
  g.props[r2].mortgaged = true;
  Engine.executeTrade(g, { from: 0, to: 1, give: { sqs: [r1], cash: 100 }, get: { sqs: [r2] } });
  assert.strictEqual(g.props[r1].owner, 1);
  assert.strictEqual(g.props[r2].owner, 0);
  assert.strictEqual(g.players[0].cash, 2500 - 100 - Math.ceil(C.mortgageValue(r2) * 0.1));
  g.props[r1].depot = true;
  assert.throws(() => Engine.executeTrade(g, { from: 0, to: 1, give: { cash: 1 }, get: { sqs: [r1] } }), /cannot be traded/);
  g.players[1].jail = { from: 0, turns: 0, extra: 0, idx: -1 };
  assert.throws(() => Engine.executeTrade(g, { from: 0, to: 1, give: { cash: 1 }, get: {} }), /in jail/);
});

test('owners may build during somebody else\'s turn, but not from jail', () => {
  const g = fresh();
  g.pending = { kind: 'turn', p: 0, phase: 'pre', manage: true };
  const pair = M.data.groups.find((x) => x.board === 0 && x.size === 2).members;
  pair.forEach((id) => give(g, 1, id));
  Engine.apply(g, { type: 'build', sq: pair[0] }, 1);
  assert.strictEqual(g.props[pair[0]].lvl, 1);
  g.players[1].jail = { from: 0, turns: 0, extra: 0, idx: -1 };
  assert.throws(() => Engine.apply(g, { type: 'build', sq: pair[1] }, 1), /cannot manage/);
});

function casino(game, joiner) {
  const g = fresh();
  E.ask(g, { kind: 'casino', p: 0 });
  Engine.apply(g, { type: 'play', game }, 0);
  if (joiner !== undefined) {
    Engine.apply(g, { type: 'request' }, joiner);
    Engine.apply(g, { type: 'approve', target: joiner }, 0);
  }
  Engine.apply(g, { type: 'start' }, 0);
  return g;
}

test('roulette: 3 spins, a joiner plays too, losses go to Free Parking', () => {
  const g = casino('roulette', 2);
  let spins = 0;
  let lost = 0;
  while (g.casino) {
    const before = g.players.map((p) => p.cash);
    const potBefore = g.pot;
    for (const pid of Engine.actors(g)) Engine.apply(g, { type: 'bet', bets: [{ k: 'number', n: pid + 1, amt: 60 }] }, pid);
    spins++;
    for (const pid of [0, 2]) { const d = g.players[pid].cash - before[pid]; assert(d === -60 || d === 60 * 35); if (d < 0) lost += 60; }
    assert(g.pot - potBefore <= 120);
  }
  assert.strictEqual(spins, 3);
  assert.strictEqual(g.pot, lost);
});

test('casino: minimum bet is $50 and nobody can bet more than they have', () => {
  const g = casino('blackjack');
  assert.throws(() => Engine.apply(g, { type: 'bet', amount: 49 }, 0), /illegal bet/);
  assert.throws(() => Engine.apply(g, { type: 'bet', amount: 2501 }, 0), /illegal bet/);
});

test('blackjack: 4 hands, money changes by exactly the result of each hand', () => {
  for (let seed = 1; seed < 30; seed++) {
    const g = fresh(4, seed);
    g.events = [];
    E.ask(g, { kind: 'casino', p: 0 });
    Engine.apply(g, { type: 'play', game: 'blackjack' }, 0);
    Engine.apply(g, { type: 'start' }, 0);
    while (g.casino) {
      const legal = Engine.legalActions(g).map((a) => a.type);
      Engine.apply(g, g.pending.kind === 'casinoBet' ? { type: 'bet', amount: 100 } : { type: ['split', 'double', 'hit', 'stand'].find((t) => legal.includes(t) && (t !== 'hit' || seed % 2)) });
    }
    const rounds = g.events.filter((e) => e.t === 'blackjack');
    assert.strictEqual(rounds.length, 4);
    const net = rounds.flatMap((r) => r.results).reduce((a, r) => a + r.net, 0);
    assert.strictEqual(g.players[0].cash, 2500 + net);
  }
});

test('Subway ride is for the next turn only', () => {
  const g = fresh();
  const p = g.players[0];
  p.loc = ofKind('subway', 0)[0];
  E.H.landOn(g, { p: 0 });
  assert.strictEqual(p.subway, 'wait');
  g.cur = g.order.indexOf(0);
  E.H.turnStart(g);
  assert(Engine.legalActions(g).some((a) => a.type === 'subway'));
  E.H.endTurn(g);
  assert.strictEqual(p.subway, false);
});

test('round limit: the richest player wins when the host sets one', () => {
  const g = Engine.createGame({ players: ['a', 'b'], seed: 3, roundLimit: 1 });
  g.players[1].cash = 9000;
  for (let i = 0; i < 2 && !g.winner; i++) { g.queue = [{ t: 'endTurn' }]; g.pending = null; Engine.run(g); }
  assert.deepStrictEqual(g.winner, { id: 1, reason: 'limit' });
});

test('determinism: same seed and same choices give the same game', () => {
  const play = () => {
    const g = Engine.createGame({ players: ['a', 'b', 'c', 'd'], seed: 99 });
    for (let i = 0; i < 400 && !g.winner; i++) {
      const pd = g.pending;
      let a;
      if (pd.kind === 'turn') a = { type: pd.phase === 'pre' ? 'roll' : 'end' };
      else if (pd.kind === 'jail') a = { type: 'jailRoll' };
      else if (pd.kind === 'buy') a = { type: g.players[pd.p].cash >= pd.price ? 'buy' : 'decline' };
      else if (pd.kind === 'auction') a = pd.best ? { type: 'pass' } : { type: 'bid', amount: 10 };
      else if (pd.kind === 'birthday') a = { type: 'cash' };
      else if (pd.kind === 'busFace') a = { type: 'ticket' };
      else if (pd.kind === 'choose') { const l = Engine.legalActions(g)[0]; a = { type: 'choose', ids: l.options.slice(0, l.min) }; }
      else if (pd.kind === 'ride') a = { type: 'stay' };
      else if (pd.kind === 'casino') a = { type: 'skip' };
      else if (pd.kind === 'housing') a = { type: 'done' };
      else a = { type: 'bankrupt' };
      Engine.apply(g, a);
    }
    return JSON.stringify(g);
  };
  assert.strictEqual(play(), play());
});

console.log(`\n${passed} tests passed`);
