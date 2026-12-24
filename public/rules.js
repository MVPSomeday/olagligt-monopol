// Pure rules helpers for the hotseat game. No DOM, no three.js.
// Source of truth for the full rules is RULES.md in the designer's project; this implements a subset
// on the placeholder 40-tile board. See README for what is and is not covered.
import { BOARD } from './board.js';

export const START_MONEY = 2500;
export const GO_BASE = 200;
export const GRANT = 300;            // per Government grant played
export const PER_RAIL_UTIL = 75;     // GO payout bonus per railroad/utility owned
export const JAIL_FINE = 50;
export const JAIL_TILE = BOARD.findIndex((t) => t.type === 'jail');
export const BUS_TICKETS_TOTAL = 32;
export const SPEED_FACES = [1, 2, 3, 'M', 'B', 0]; // 1,2,3, Mr. Monopoly, Bus, blank

export const groupTiles = (group) => BOARD.map((t, i) => (t.group === group ? i : -1)).filter((i) => i >= 0);
export const isProperty = (t) => t.type === 'prop' || t.type === 'station' || t.type === 'utility';
export const mortgageValue = (t) => t.price / 2;

// GO payout: $200 + $300 per grant + $75 per railroad/utility (houses/hotels/resorts not in this build).
export function goPayout(p, owners) {
  let total = GO_BASE + GRANT * p.grants;
  BOARD.forEach((t, i) => {
    if (owners[i] === p.index && (t.type === 'station' || t.type === 'utility')) total += PER_RAIL_UTIL;
  });
  return total;
}

export function taxAmount(tile, payout) {
  if (!tile.pct) return tile.amount || 75;
  return Math.max(tile.min, Math.round((payout * tile.pct) / 100));
}

export function rentFor(i, owners, mortgaged, diceTotal) {
  const t = BOARD[i];
  const o = owners[i];
  if (o == null || mortgaged[i]) return 0;
  if (t.type === 'station') {
    const n = BOARD.filter((x, k) => x.type === 'station' && owners[k] === o).length;
    return [0, 25, 50, 100, 200][Math.min(n, 4)];
  }
  if (t.type === 'utility') {
    const n = BOARD.filter((x, k) => x.type === 'utility' && owners[k] === o).length;
    return diceTotal * (n >= 2 ? 10 : 4);
  }
  const base = Math.max(2, Math.round((t.price * 0.1) / 2) * 2);
  const g = groupTiles(t.group);
  const full = g.every((k) => owners[k] === o); // "even if another is mortgaged"
  return full ? base * (g.length >= 5 ? 4 : 3) : base;
}

export function nextOfType(pos, pred) {
  for (let k = 1; k <= BOARD.length; k++) {
    const i = (pos + k) % BOARD.length;
    if (pred(BOARD[i], i)) return i;
  }
  return pos;
}

// Chance / Community Chest cards (shared deck for both squares, as in the rules).
export const CARDS = [
  { text: 'Du hittar en plånbok på gatan. Få $100.', fx: 'bank+', n: 100 },
  { text: 'Svartjobb som gick bra. Få $150.', fx: 'bank+', n: 150 },
  { text: 'En kompis betalar tillbaka en skuld. Få $50.', fx: 'bank+', n: 50 },
  { text: 'Polisen gör razzia. Böter $100 till Gratis parkering.', fx: 'pot-', n: 100 },
  { text: 'Din bil blir bärgad. Böter $60 till Gratis parkering.', fx: 'pot-', n: 60 },
  { text: 'Du bjuder alla på rundor. Betala $50 till varje spelare.', fx: 'payEach', n: 50 },
  { text: 'Det är din födelsedag. Alla betalar dig $25.', fx: 'eachPay', n: 25 },
  { text: 'Åk direkt till Start. Hämta Start-pengar.', fx: 'goto', n: 0 },
  { text: 'Åk till Hamnen. Passerar du Start får du Start-pengar.', fx: 'goto', n: 8 },
  { text: 'Åk till närmaste station.', fx: 'nearestStation' },
  { text: 'Gå direkt till fängelse.', fx: 'jail' },
  { text: 'Frikort från fängelset. Spara kortet.', fx: 'goojf' },
  { text: 'Bussbiljett. Spara den till senare.', fx: 'bus' },
  { text: 'JACKPOT! Du vinner hela potten på Gratis parkering.', fx: 'jackpot' },
  { text: 'Statligt bidrag: din Start-peng höjs med $300 resten av spelet.', fx: 'grant' },
];
