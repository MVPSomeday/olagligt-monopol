// Placeholder board (classic 40-tile ring). SWAP THIS FILE when the real board is ready.
// Contract: BOARD = array of tiles in play order; tile 0 is GO.
// type: start | prop | station | utility | tax | chance | chest | busticket | birthday | jail | goto | parking
// prop: { group, price }   station/utility: { price }   tax: { pct, min }
export const GROUP_COLORS = {
  brown: '#8d5a3b', lblue: '#7ec8e3', pink: '#d6479b', orange: '#f08a24',
  red: '#d6342c', yellow: '#f2d23c', green: '#2fa05a', blue: '#2b57c4',
};
const P = (name, group, price) => ({ name, type: 'prop', group, price, color: GROUP_COLORS[group] });
const ST = (name) => ({ name, type: 'station', price: 200, color: '#333333' });
const UT = (name) => ({ name, type: 'utility', price: 150, color: '#555555' });

export const BOARD = [
  { name: 'Start', type: 'start', color: '#3aa655' },
  P('Bakgatan', 'brown', 60), { name: 'Allmänning', type: 'chest', color: '#e8e0c8' }, P('Smugglargränd', 'brown', 60),
  { name: 'Inkomstskatt', type: 'tax', pct: 10, min: 100, color: '#bbbbbb' }, ST('Station Nord'),
  P('Neonvägen', 'lblue', 100), { name: 'Chans', type: 'chance', color: '#f3c969' }, P('Hamnen', 'lblue', 100), P('Torget', 'lblue', 120),
  { name: 'Fängelse', type: 'jail', color: '#888888' },
  P('Svarta Börsen', 'pink', 140), UT('El-bolaget'), P('Skuggparken', 'pink', 140), P('Taggargatan', 'pink', 160),
  ST('Station Öst'),
  P('Kasinot', 'orange', 180), { name: 'Bussbiljett', type: 'busticket', color: '#7ad0c8' }, P('Grönan', 'orange', 180), P('Takvåningen', 'orange', 200),
  { name: 'Gratis parkering', type: 'parking', color: '#cccccc' },
  P('Rökgränd', 'red', 220), { name: 'Chans', type: 'chance', color: '#f3c969' }, P('Lagret', 'red', 220), P('Hackerhubben', 'red', 240),
  ST('Station Syd'),
  P('Klubben', 'yellow', 260), P('Bankvalvet', 'yellow', 260), UT('Vattenverket'), P('Guldkanten', 'yellow', 280),
  { name: 'Gå till fängelse', type: 'goto', color: '#555555' },
  P('Skrotvägen', 'green', 300), P('Fabriken', 'green', 300), { name: 'Födelsedagspresent', type: 'birthday', color: '#f58fb0' }, P('Docksidan', 'green', 320),
  ST('Station Väst'),
  { name: 'Chans', type: 'chance', color: '#f3c969' }, P('Tornet', 'blue', 350),
  { name: 'Lyxskatt', type: 'tax', pct: 20, min: 75, color: '#bbbbbb' }, P('Kronan', 'blue', 400),
];
