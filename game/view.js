'use strict';
// What clients get to see. packView() strips everything secret (dice seed, card order, the blackjack shoe and
// the dealer's hidden card) and squeezes the deeds; unpackView() rebuilds a state the pure rules functions accept,
// so the client can work out rents, legal moves and trades with the same code as the server.
const M = require('./model');

const PUBLIC = ['turnNo', 'round', 'order', 'cur', 'turn', 'pot', 'tickets', 'winner', 'options', 'stats', 'lastRoll', 'pending'];

function packView(s) {
  const v = {};
  for (const k of PUBLIC) v[k] = s[k] ?? null;
  v.players = s.players.map(({ owned, count123, streets, ...rest }) => rest);
  v.props = {};
  for (const [id, p] of Object.entries(s.props)) if (p.owner !== null) v.props[id] = [p.owner, p.lvl, (p.mortgaged ? 1 : 0) | (p.depot ? 2 : 0) | (p.upgraded ? 4 : 0)];
  v.decks = Object.fromEntries(Object.entries(s.decks).map(([k, d]) => [k, d.length]));
  v.casino = null;
  if (s.casino) {
    const { shoe, ...c } = s.casino;
    v.casino = { ...c, dealer: c.hole ? [c.dealer[0], null] : c.dealer };
  }
  return v;
}

function unpackView(v) {
  const s = { ...v, queue: [], events: null, props: {}, players: v.players.map((p) => ({ ...p, owned: {}, count123: 0, streets: [0, 0, 0] })) };
  for (const x of M.data.squares) if (M.isProperty(x.id)) s.props[x.id] = { owner: null, mortgaged: false, lvl: 0, depot: false, upgraded: false };
  for (const [id, [owner, lvl, flags]] of Object.entries(v.props)) {
    s.props[id] = { owner, lvl, mortgaged: !!(flags & 1), depot: !!(flags & 2), upgraded: !!(flags & 4) };
    const p = s.players[owner];
    p.owned[id] = 1;
    const x = M.sq[id];
    if (x.board <= 2) { p.count123++; if (x.kind === 'street') p.streets[x.board]++; }
  }
  return s;
}

module.exports = { packView, unpackView };
