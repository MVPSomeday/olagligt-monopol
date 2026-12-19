// Placeholder board. SWAP THIS FILE when the real board (snake / Night City) is designed.
// Contract: BOARD is an array of tiles in play order. Tile 0 is the start tile.
// Each tile: { name, color, type, amount? }
//   type: 'start' | 'property' | 'event' | 'jail' | 'free' | 'goto'
// The 3D layout is a 40-tile square ring; change layoutTile() in play.js for other shapes.
export const START_MONEY = 1500;
export const PASS_START_BONUS = 200;

const groups = ['#8d5a3b', '#7ec8e3', '#d6479b', '#f08a24', '#d6342c', '#f2d23c', '#2fa05a', '#2b57c4'];
const names = [
  'Start', 'Bakgatan', 'Händelse', 'Smugglargränd', 'Skatt', 'Station Nord', 'Neonvägen', 'Händelse', 'Hamnen', 'Torget',
  'Fängelse', 'Svarta Börsen', 'El-bolaget', 'Skuggparken', 'Taggargatan', 'Station Öst', 'Kasinot', 'Händelse', 'Grönan', 'Takvåningen',
  'Gratis parkering', 'Rökgränd', 'Händelse', 'Lagret', 'Hackerhubben', 'Station Syd', 'Klubben', 'Bankvalvet', 'Vattenverket', 'Guldkanten',
  'Gå till fängelse', 'Skrotvägen', 'Fabriken', 'Händelse', 'Docksidan', 'Station Väst', 'Händelse', 'Torndäck', 'Lyxskatt', 'Kronan',
];

export const BOARD = names.map((name, i) => {
  if (i === 0) return { name, color: '#3aa655', type: 'start' };
  if (i === 10) return { name, color: '#888888', type: 'jail' };
  if (i === 20) return { name, color: '#cccccc', type: 'free' };
  if (i === 30) return { name, color: '#555555', type: 'goto' };
  if (name === 'Händelse') return { name, color: '#e0e0e0', type: 'event' };
  if (name === 'Skatt' || name === 'Lyxskatt') return { name, color: '#bbbbbb', type: 'event', amount: -100 };
  if (name.startsWith('Station') || ['El-bolaget', 'Vattenverket'].includes(name)) return { name, color: '#333333', type: 'property', price: 200 };
  return { name, color: groups[Math.floor(i / 5) % groups.length], type: 'property', price: 60 + i * 5 };
});
