// Pure calculations on a game state: GO payout, rent, building rules, net worth.
// State shape (see engine.js): state.props[id] = { owner, mortgaged, lvl, depot, upgraded },
// player.owned = { [id]: 1 }. lvl: 0..4 houses, 5 hotel, 6 skyscraper.
const M = require('./model');
const { RULES, sq, groups } = M;

const RULES_RISE = 0.1;
const prop = (state, id) => state.props[id];
const ownedIds = (p) => Object.keys(p.owned);

function goPayout(state, p) {
  const g = RULES.go;
  let total = g.base + g.perGrant * p.grants;
  for (const id of ownedIds(p)) {
    const s = sq[id];
    const pr = state.props[id];
    if (s.kind === 'street') {
      if (pr.lvl === 6) total += g.perSkyscraper;
      else if (pr.lvl === 5) total += g.perHotel;
      else total += g.perHouse * pr.lvl;
    } else if (s.kind === 'rail' || s.kind === 'utility') total += g.perRailOrUtility;
    else if (s.kind === 'resort') total += g.perResort;
  }
  return total;
}

const mortgageValue = (id) => Math.floor(sq[id].price / 2);
const unmortgageCost = (id) => Math.ceil(mortgageValue(id) * (1 + RULES.building.mortgageInterest));

// Owner's properties of one kind on one board (mortgaged ones still count).
function countOwned(state, owner, kind, board) {
  let n = 0;
  for (const id of ownedIds(state.players[owner])) if (sq[id].kind === kind && sq[id].board === board) n++;
  return n;
}

function ownerSetMembers(state, owner, gid) {
  return groups[gid].members.filter((id) => state.props[id].owner === owner);
}
const ownsWholeGroup = (state, owner, gid) => ownerSetMembers(state, owner, gid).length === groups[gid].size;

// Resort rent bonus: +1 per resort owned, +2 per upgraded one.
function resortBonus(state, owner) {
  let b = 0;
  for (const id of ownedIds(state.players[owner])) {
    if (sq[id].kind !== 'resort') continue;
    b += state.props[id].upgraded ? RULES.resort.bonusPerUpgraded : RULES.resort.bonusPerResort;
  }
  return b;
}

// Host setting "rising rents": from round N on, every rent grows by 10% of its printed value per round.
const rentRise = (state) => (state.options && state.options.risingRents ? 1 + Math.max(0, state.round - state.options.risingRents) * RULES_RISE : 1);

// Rent due for landing on property `id`. dice = { white, all }. Returns { total, owner, pot } where pot is the
// part that goes into Free Parking (cabs and luxury services). Returns null if no rent is due.
function rentDue(state, id, lander, dice, opts = {}) {
  const s = sq[id];
  const pr = state.props[id];
  if (pr.owner === null || pr.owner === lander.id || pr.mortgaged) return null;
  const owner = state.players[pr.owner];
  if (owner.jail || owner.bankrupt) return null;
  let total = 0;
  let pot = 0;
  const rise = rentRise(state);
  switch (s.kind) {
    case 'street': {
      if (pr.lvl === 6) total = s.rent.skyscraper;
      else if (pr.lvl === 5) total = s.rent.hotel;
      else if (pr.lvl >= 1) total = s.rent.houses[pr.lvl - 1];
      else total = ownsWholeGroup(state, pr.owner, s.group) ? s.rent.set : s.rent.base;
      break;
    }
    case 'rail': {
      const n = Math.min(countOwned(state, pr.owner, 'rail', s.board), RULES.rail.rents.length);
      total = RULES.rail.rents[n - 1];
      const depot = ownedIds(owner).some((x) => sq[x].kind === 'rail' && sq[x].board === s.board && state.props[x].depot);
      if (depot) total *= RULES.rail.depotMultiplier;
      if (opts.doubleRail) total *= 2;
      break;
    }
    case 'utility': {
      const n = countOwned(state, pr.owner, 'utility', s.board);
      const u = RULES.utility;
      let mult = n <= 2 ? u.multipliers[n] : u.multipliers[2] + u.perExtraFromThree * (n - 2);
      mult = Math.min(mult, u.cap);
      if (opts.utilityMult) mult = opts.utilityMult;
      total = mult * (opts.diceTotal ?? dice.white);
      break;
    }
    case 'cab':
    case 'luxury': {
      const tbl = s.kind === 'cab' ? RULES.cab : RULES.luxury;
      const n = Math.min(countOwned(state, pr.owner, s.kind, s.board), Object.keys(tbl.goPercent).length);
      const pct = tbl.goPercent[n] ?? 0;
      total = tbl.base + Math.floor((goPayout(state, lander) * pct) / 100);
      const ownerShare = Math.ceil(total * RULES.cabOwnerShare);
      pot = total - ownerShare;
      break;
    }
    case 'resort': {
      const base = pr.upgraded ? RULES.resort.upgradedBaseRent : RULES.resort.baseRent;
      total = base * (dice.white + resortBonus(state, pr.owner));
      break;
    }
    default:
      return null; // transit stations: income comes from fares, not rent
  }
  return { total: Math.round(total * rise), owner: pr.owner, pot: Math.round(pot * rise) };
}

// ---- Building ----
function groupOf(id) { return sq[id].group; }

function buildGate(state, p, id) {
  const s = sq[id];
  if (s.kind !== 'street' || state.props[id].owner !== p.id) return null;
  const g = groups[s.group];
  const mine = ownerSetMembers(state, p.id, s.group);
  const gap = g.buildGap;
  if (mine.length < g.size - gap) return null;
  if (mine.some((m) => state.props[m].mortgaged)) return null;
  const lv = mine.map((m) => state.props[m].lvl);
  return { mine, min: Math.min(...lv), max: Math.max(...lv), whole: mine.length === g.size };
}

// Next building purchase on street `id`: { to, cost } or null.
function nextBuild(state, p, id, opts = {}) {
  const gate = buildGate(state, p, id);
  if (!gate) return null;
  const s = sq[id];
  const lvl = state.props[id].lvl;
  if (lvl < 4 && lvl === gate.min) return { to: lvl + 1, cost: s.cost.house, kind: 'house' };
  if (opts.housesOnly) return null;
  if (lvl === 4 && gate.min === 4) return { to: 5, cost: s.cost.hotel, kind: 'hotel' };
  if (lvl === 5 && gate.min === 5 && gate.whole) return { to: 6, cost: s.cost.skyscraper, kind: 'skyscraper' };
  return null;
}

// One step of selling buildings back: { to, refund } or null. Sells from the highest level in the group.
function nextSell(state, p, id) {
  const s = sq[id];
  if (s.kind !== 'street' || state.props[id].owner !== p.id) return null;
  const lvl = state.props[id].lvl;
  if (lvl === 0) return null;
  const mine = ownerSetMembers(state, p.id, s.group);
  // A skyscraper from "Touch the sky" is exempt from even building, so it never blocks its neighbours.
  const lvls = mine.map((m) => state.props[m].lvl).filter((l) => l !== 6);
  if (lvl !== 6 && lvl !== Math.max(...lvls)) return null;
  const half = RULES.building.sellBackShare;
  if (lvl === 6) return { to: 5, refund: Math.floor(s.cost.skyscraper * half) };
  if (lvl === 5) return { to: 4, refund: Math.floor(s.cost.hotel * half) };
  return { to: lvl - 1, refund: Math.floor(s.cost.house * half) };
}

function canMortgage(state, p, id) {
  const pr = state.props[id];
  if (!pr || pr.owner !== p.id || pr.mortgaged) return false;
  const s = sq[id];
  if (s.kind === 'street') return ownerSetMembers(state, p.id, s.group).every((m) => state.props[m].lvl === 0);
  if (s.kind === 'rail') return !pr.depot;
  if (s.kind === 'resort') return !pr.upgraded;
  return true;
}

// Cash the player could raise by selling every building and mortgaging everything (for bankruptcy checks).
function liquidation(state, p) {
  let total = p.cash;
  for (const id of ownedIds(p)) {
    const s = sq[id];
    const pr = state.props[id];
    if (s.kind === 'street') {
      const c = s.cost;
      const half = RULES.building.sellBackShare;
      if (pr.lvl === 6) total += c.skyscraper * half;
      if (pr.lvl >= 5) total += c.hotel * half;
      total += c.house * Math.min(pr.lvl, 4) * half;
    }
    if (s.kind === 'rail' && pr.depot) total += RULES.rail.depotSell;
    if (s.kind === 'resort' && pr.upgraded) total += RULES.resort.upgradeSell;
    if (!pr.mortgaged) total += mortgageValue(id);
  }
  return total;
}

function netWorth(state, p) {
  let total = p.cash;
  for (const id of ownedIds(p)) {
    const s = sq[id];
    const pr = state.props[id];
    total += pr.mortgaged ? 0 : s.price;
    if (s.kind === 'street') {
      const c = s.cost;
      if (pr.lvl === 6) total += c.skyscraper + c.hotel;
      else if (pr.lvl === 5) total += c.hotel;
      else total += c.house * pr.lvl;
    }
    if (pr.upgraded) total += RULES.resort.upgradeCost;
    if (pr.depot) total += RULES.rail.depotCost;
  }
  return total;
}

module.exports = {
  goPayout, rentRise, mortgageValue, unmortgageCost, countOwned, ownerSetMembers, ownsWholeGroup, resortBonus,
  rentDue, buildGate, nextBuild, nextSell, canMortgage, liquidation, netWorth, ownedIds, prop, groupOf,
};
