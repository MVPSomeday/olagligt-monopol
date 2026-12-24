'use strict';
// How long each event takes to play out on the table, in milliseconds at normal speed. The room uses this to
// let the AI players wait for the animations, and the client uses the same numbers to play them.
const SPEEDS = { relaxed: 1.35, normal: 1, fast: 0.5, turbo: 0.18 };

function eventMs(e) {
  switch (e.t) {
    case 'turn': return 450;
    case 'roll': return e.jail ? 1500 : 2100;
    case 'move':
      if (e.how === 'walk') return Math.min(2800, 260 + e.path.length * 170);
      return e.how === 'fly' ? 2200 : e.how === 'train' ? 1300 : 1000;
    case 'cash': return 420;
    case 'buy': return 700;
    case 'build': return 480;
    case 'unbuild': case 'mortgage': case 'unmortgage': return 200;
    case 'card': return 3000;
    case 'spin': return 3200;
    case 'jail': return 1600;
    case 'release': return 900;
    case 'auction': return 700;
    case 'bid': return 250;
    case 'sold': return 1300;
    case 'bankrupt': return 2200;
    case 'trade': return 1300;
    case 'blocked': return 1100;
    case 'note': return 700;
    case 'casinoOpen': return 900;
    case 'casinoBet': return 250;
    case 'roulette': return 6800;
    case 'deal': return 1500;
    case 'bjAct': return 550;
    case 'blackjack': return 3200;
    default: return 0;
  }
}
const totalMs = (events) => events.reduce((a, e) => a + eventMs(e), 0);

module.exports = { SPEEDS, eventMs, totalMs };
