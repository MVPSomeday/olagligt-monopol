'use strict';
// Card effects for the Chance, Community Chest, Prison Chance and Special decks.
// Cards are matched by title (some titles repeat across decks with the same effect).
const R = require('./rng');
const M = require('./model');
const C = require('./calc');
const { RULES, sq } = M;

module.exports = function makeCards(E) {
  const { later, ask, gain, payTask, toPot, takeTicket, setOwner, teleport, advanceTo, endTurnNow } = E;
  const cardInfo = {};
  for (const [deck, list] of Object.entries(M.data.decks)) for (const c of list) cardInfo[c.id] = { ...c, deck };

  const goTo = (state, p, id, ctx = {}) => later(state, [{ t: 'teleport', p: p.id, sq: id, bound: true }, { t: 'landOn', p: p.id, ctx, bound: true }]);
  const others = (state, p) => state.players.filter((q) => !q.bankrupt && q.id !== p.id);
  const pot = (p, amt) => payTask(p, [{ to: 'pot', amt }], true, 'Card');
  const roll = (state, n) => { let t = 0; for (let i = 0; i < n; i++) t += R.die(state); return t; };
  const mine = (state, p, kind) => Object.keys(p.owned).filter((id) => sq[id].kind === kind);
  function buildings(state, p) {
    let houses = 0, hotels = 0, skys = 0;
    for (const id of Object.keys(p.owned)) {
      if (sq[id].kind !== 'street') continue;
      const l = state.props[id].lvl;
      if (l === 6) skys++; else if (l === 5) hotels++; else houses += l;
    }
    return { houses, hotels, skys };
  }
  const nearest = (kind) => (state, p, ctx) => { advanceTo(state, p, (s) => s.kind === kind, ctx); };
  const collect = (amt) => (state, p) => gain(state, p, amt, 'Card');
  const jail = (state, p) => later(state, [{ t: 'goJail', p: p.id }]);

  function topStreet(state, p) {
    if (p.board > 3) return null;
    const pool = p.board === 3 ? M.data.squares.filter((s) => s.kind === 'street' && s.board === 3) : M.streetsOfBoard[p.board].map((id) => sq[id]);
    return pool.reduce((a, s) => (!a || s.price > a.price ? s : a), null);
  }

  const effects = {
    'Advance to GO': (state, p) => { if (p.board <= 2) goTo(state, p, M.goOf(p.board)); },
    'Top of the street': (state, p) => { const s = topStreet(state, p); if (s) goTo(state, p, s.id); },
    'Nearest railroad': (state, p) => advanceTo(state, p, (s) => s.kind === 'rail', { doubleRail: true }),
    'Nearest utility': (state, p) => advanceTo(state, p, (s) => s.kind === 'utility', { utilityMult: 10, diceTotal: roll(state, 3) }),
    'Nearest transit station': nearest('transit'),
    // "Nearest resort on any board": the one ahead, or else the resort of the next board.
    'Nearest resort': (state, p) => {
      if (advanceTo(state, p, (s) => s.kind === 'resort') || p.board > 2) return;
      goTo(state, p, M.data.squares.find((s) => s.kind === 'resort' && s.board === (p.board + 1) % 3).id);
    },
    'Casino night': nearest('casino'),
    'Fly away': (state, p) => goTo(state, p, M.AIRPORT[p.board]),
    'Pay Day': nearest('payDay'),
    'Reverse direction': (state, p) => { if (p.board <= 2) p.reverse = true; },
    'Go back 3 spaces': (state, p) => {
      if (p.board === 3) {
        ask(state, { kind: 'choose', p: p.id, purpose: 'goto', options: M.walkSet(p.loc, 3).filter((x) => x !== p.loc), min: 1, max: 1, ctx: {} });
        return;
      }
      const path = M.boards[p.board].path;
      goTo(state, p, path[Math.max(0, E.posOf(p) - 3)]);
    },
    'Go to jail': jail,
    'Caught at the casino': jail,
    Arrested: jail,
    'Caught red-handed': jail,
    'Free bus ticket': (state, p) => { takeTicket(state, p); },
    'Jackpot': (state, p) => { const won = state.pot; state.stats.potPaidOut += won; state.pot = 0; gain(state, p, won, 'Jackpot', 'pot'); },
    'Bank dividend': collect(150),
    'Building loan matures': collect(200),
    'Lucky streak': collect(250),
    'Free train depot': (state, p) => {
      const rail = mine(state, p, 'rail').find((id) => !state.props[id].depot);
      if (rail) state.props[rail].depot = true; else gain(state, p, 100, 'Card');
    },
    'Speeding fine': (state, p) => later(state, [pot(p, 75)]),
    'Charity dinner': (state, p) => later(state, [pot(p, 100)]),
    'Chairman of the board': (state, p) => later(state, [payTask(p, others(state, p).map((q) => ({ to: q.id, amt: 50 })), true, 'Card')]),
    'Property repairs': (state, p) => { const b = buildings(state, p); later(state, [pot(p, 30 * b.houses + 120 * b.hotels + 300 * b.skys)]); },
    'Bank error in your favour': collect(200),
    'Sale of stock': collect(150),
    'Holiday fund matures': collect(200),
    'Tax refund': collect(100),
    'Life insurance matures': collect(150),
    Inheritance: collect(250),
    'Casino tournament': collect(100),
    'Resort tax rebate': (state, p) => gain(state, p, 50 * mine(state, p, 'resort').length, 'Card'),
    'Railroad dividend': (state, p) => gain(state, p, 40 * mine(state, p, 'rail').length, 'Card'),
    'Transit refund': (state, p) => gain(state, p, 25 * mine(state, p, 'transit').length, 'Card'),
    Birthday: (state, p) => later(state, others(state, p).map((q) => payTask(q, [{ to: p.id, amt: 50 }], true, 'Birthday'))),
    'Street upkeep': (state, p) => { const b = buildings(state, p); const t = roll(state, 2); later(state, [pot(p, t * (5 * b.houses + 20 * b.hotels + 50 * b.skys))]); },
    'Building inspection': (state, p) => {
      const d = roll(state, 1);
      const b = buildings(state, p);
      if (d <= 3) later(state, [pot(p, 100 * (b.hotels + b.skys))]); else gain(state, p, 50 * b.houses, 'Card');
    },
    'Utility bills': (state, p) => { const b = buildings(state, p); const t = roll(state, 3); later(state, [pot(p, 5 * t * (b.houses + b.hotels + b.skys))]); },
    "Doctor's fee": (state, p) => later(state, [pot(p, 50)]),
    'Hospital fees': (state, p) => later(state, [pot(p, 100)]),
    'School fees': (state, p) => later(state, [pot(p, 150)]),
    'Lost at the tables': (state, p) => later(state, [pot(p, 150)]),
    'Charity gala': (state, p) => later(state, [payTask(p, others(state, p).map((q) => ({ to: q.id, amt: 25 })), true, 'Card')]),
    'Consultancy fee': collect(75),

    // Prison Chance
    'Prison lunch': (state, p) => later(state, [pot(p, 50)]),
    'Early release': (state, p) => later(state, [{ t: 'release', p: p.id }]),
    'Inmate gambling': (state, p) => { if (R.next(state) < 0.5) gain(state, p, 100, 'Card'); else later(state, [pot(p, 100)]); },
    'Deported to another board': (state, p) => { p.jail = null; E.fly(state, p, R.int(state, 3)); },
    'Chill day in the cell': (state, p) => { if (p.jail) p.jail.extra++; endTurnNow(state); },
    'Rob another inmate': (state, p) => {
      const inmates = others(state, p).filter((q) => q.jail);
      if (!inmates.length) return;
      ask(state, { kind: 'choosePlayer', p: p.id, purpose: 'rob', options: inmates.map((q) => q.id) });
    },

    // Special
    'Housing crisis': (state, p) => {
      const options = Object.keys(p.owned).filter((id) => sq[id].kind === 'street' && state.props[id].lvl === 0 && !state.props[id].mortgaged);
      if (options.length) ask(state, { kind: 'choose', p: p.id, purpose: 'housingCrisis', options, min: 0, max: 5 });
    },
    Schmovement: (state, p) => {
      const options = M.data.squares.filter((s) => s.board <= 3 && s.id !== p.loc).map((s) => s.id);
      ask(state, { kind: 'choose', p: p.id, purpose: 'goto', options, min: 1, max: 1, ctx: {} });
    },
    'Touch the sky': (state, p) => {
      const options = Object.keys(p.owned).filter((id) => sq[id].kind === 'street' && state.props[id].lvl >= 1 && state.props[id].lvl <= 5);
      if (options.length) ask(state, { kind: 'choose', p: p.id, purpose: 'sky', options, min: 1, max: 1 });
    },
    'Government grant': (state, p) => { p.grants++; },
    Welfare: (state, p) => {
      const pool = others(state, p);
      const broke = pool.find((q) => q.cash < 500);
      const recipient = broke || p;
      const payers = state.players.filter((q) => !q.bankrupt && q.id !== recipient.id);
      later(state, payers.map((q) => payTask(q, [{ to: recipient.id, amt: 500 }], true, 'Welfare')));
    },
    'Gamba time': (state, p) => {
      const options = M.data.squares.filter((s) => s.board === 3 && s.kind === 'casino').map((s) => s.id);
      ask(state, { kind: 'choose', p: p.id, purpose: 'gamba', options, min: 1, max: 1 });
    },
    'In with the bankers': (state, p) => {
      const options = Object.keys(p.owned).filter((id) => state.props[id].mortgaged);
      if (options.length) ask(state, { kind: 'choose', p: p.id, purpose: 'bankers', options, min: 0, max: 4 });
    },
    Insider: (state, p) => {
      const options = Object.keys(state.props).filter((id) => state.props[id].owner === null && Math.floor(sq[id].price / 2) <= p.cash);
      if (options.length) ask(state, { kind: 'choose', p: p.id, purpose: 'insider', options, min: 0, max: 1 });
    },
  };

  // Cards kept face up until used. Value: which held list they go to.
  const HELD = { 'Get Out of Jail Free': 'jailFree', 'Special boy': 'specialBoy', 'The godfather': 'godfather', 'News from the outside': 'news' };

  function draw(state, p, deckKey) {
    const id = state.decks[deckKey].shift();
    const card = cardInfo[id];
    const held = HELD[card.title];
    if (held) p.held[held].push({ deck: deckKey, id });
    else state.decks[deckKey].push(id);
    E.emit(state, { t: 'card', p: p.id, deck: deckKey, title: card.title, text: card.text, held: !!held });
    if (!held) {
      const fx = effects[card.title];
      if (!fx) throw new Error('no effect for card ' + card.title);
      // A bad card effect is cancelled by Special boy; Advance/collect cards are good, so only wrap known bad ones.
      fx(state, p);
    }
    state.lastCard = card.title;
  }

  function onChoose(state, p, pd, ids) {
    switch (pd.purpose) {
      case 'housingCrisis':
        for (const id of ids) { state.props[id].lvl = 1; state.stats.built++; E.emit(state, { t: 'build', p: p.id, sq: id, lvl: 1, amt: 0 }); }
        break;
      case 'sky': state.props[ids[0]].lvl = 6; E.emit(state, { t: 'build', p: p.id, sq: ids[0], lvl: 6, amt: 0 }); break;
      case 'gamba':
        teleport(state, p, ids[0]);
        later(state, [{ t: 'landOn', p: p.id, bound: true }, { t: 'endNow' }]);
        break;
      case 'bankers': for (const id of ids) state.props[id].mortgaged = false; break;
      case 'insider':
        if (ids.length) {
          const price = Math.floor(sq[ids[0]].price / 2);
          if (p.cash >= price) {
            p.cash -= price;
            E.emit(state, { t: 'cash', from: p.id, to: 'bank', amt: price, why: 'Insider deal' });
            E.emit(state, { t: 'buy', p: p.id, sq: ids[0], amt: price });
            setOwner(state, ids[0], p.id);
          }
        }
        break;
      default: throw new Error('unknown choose purpose ' + pd.purpose);
    }
  }

  function onChoosePlayer(state, p, pd, target) {
    if (pd.purpose === 'rob') later(state, [payTask(state.players[target], [{ to: p.id, amt: 100 }], true, 'Robbed in jail')]);
  }

  return { draw, onChoose, onChoosePlayer, cardInfo };
};
