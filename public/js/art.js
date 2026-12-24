// Shared drawing: icons, colours, money, and the illustrated player portraits. Used by the 3D table and the HUD.
import { Model } from '/game.js';

const { sq, groups } = Model;

export const BOARD_NAMES = ['Board 1', 'Board 2', 'Board 3', 'Resort', 'Jail'];
export const BOARD_COLORS = ['#3e8fff', '#2fbf71', '#e5484d', '#ff7ac0', '#ff9a3d'];
export const money = (n) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const COLOR_NAMES = {
  '#ffa8a8': 'Salmon', '#5a0a3c': 'Plum', '#80ff80': 'Lime', '#87a5d8': 'Steel blue', '#ffe680': 'Cream', '#a84300': 'Rust', '#ee3375': 'Raspberry',
  '#f58220': 'Orange', '#ffffff': 'White', '#800a3c': 'Burgundy', '#008066': 'Teal', '#e00000': 'Red', '#ffcc00': 'Yellow', '#808080': 'Grey',
  '#008a3c': 'Green', '#ad8a00': 'Bronze', '#000000': 'Black', '#ffb080': 'Peach', '#7a0000': 'Maroon', '#2750a0': 'Navy',
  '#b9f2ff': 'Diamond', '#e5e4e2': 'Platinum', '#00e5c8': 'Aqua', '#ff5fd2': 'Pink',
};
export const groupName = (gid) => `${COLOR_NAMES[groups[gid].color] || 'Colour'} set`;

export const KIND_NAMES = {
  street: 'Street', rail: 'Railroad', utility: 'Utility', cab: 'Cab company', luxury: 'Luxury service', transit: 'Transit station', resort: 'Luxury resort',
};
const KIND_COLORS = {
  rail: '#2b2b30', utility: '#5d7f94', cab: '#d9a400', luxury: '#7b4fa3', transit: '#0f7f8c', resort: '#d4588f', go: '#c8372d', chance: '#e0792b',
  chest: '#3b78b5', payDay: '#2c8a4f', busTicket: '#4a8d3c', birthday: '#cf4f86', auction: '#8a5a2b', freeParking: '#b5332e', tax: '#6b6458', subway: '#1f5fa8',
  housingMarket: '#3c8a5a', special: '#7a3fb0', reverse: '#8d3a3a', bonus: '#c79a1c', taxRefund: '#3c8a5a', casino: '#a01f33', goToJail: '#1f2b45',
  airport: '#1c4f86', jailEntrance: '#b3541e', prisonChance: '#e0792b', mugged: '#5b2430',
};
export const squareColor = (s) => (s.kind === 'street' ? groups[s.group].color : KIND_COLORS[s.kind] || '#666');
export const inkOn = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? '#17130c' : '#fff'; };

// 24 x 24 silhouettes, filled with the even-odd rule.
const ICONS = {
  rail: 'M7 2h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3l2.5 4h-3L15 19H9l-1.5 3h-3L7 18a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3zM6.5 5v5h4.700V5zM12.8 5v5h4.700V5zM7.5 12.500a1.5 1.5 0 1 0 .01 0zM16.5 12.500a1.5 1.5 0 1 0 .01 0z',
  bulb: 'M12 1.500a7 7 0 0 1 4 12.700V17H8v-2.800a7 7 0 0 1 4-12.700zM8.5 18.200h7v1.600h-7zM9.5 20.800h5L13.5 22.500h-3zM11.3 6h1.400v7h-1.400z',
  drop: 'M12 1.500C15 6 18.5 10 18.5 14.500a6.5 6.5 0 0 1-13 0C5.5 10 9 6 12 1.500zM8.2 14.500c0 2.3 1.6 3.9 3.6 4.100v-1.500c-1.2-.2-2.1-1.2-2.1-2.600z',
  signal: 'M11 10.500h2L16 22h-2.200l-.6-2.500h-2.400L10.2 22H8zM12 7a1.8 1.8 0 1 0 .01 0zM6.5 3.5 7.7 4.700a6 6 0 0 0 0 8.300L6.5 14.200a7.7 7.7 0 0 1 0-10.700zM17.5 3.500a7.7 7.7 0 0 1 0 10.700l-1.2-1.200a6 6 0 0 0 0-8.300z',
  flame: 'M12.5 1.500c.5 4 5.5 6.5 5.5 12a6 6 0 0 1-12 .5c0-3 1.5-4.5 2.5-6.5.8 1 1.2 1.8 1.3 3C11.5 8.5 13 5 12.5 1.500zM12 14c-1.5 1.5-2 2.3-2 3.500a2 2 0 0 0 4 0c0-1.2-.7-2-2-3.500z',
  recycle: 'M4 6h16v2H4zM9 3h6v2H9zM5.5 9h13L17.5 22h-11zM9 11v9h1.300v-9zM13.7 11v9H15v-9z',
  bolt: 'M13.5 1.5 5 13.500h6l-1.5 9L19 9.500h-6z',
  taxi: 'M9 3h6v2.500h2l2.5 5.500a2 2 0 0 1 1.5 2V18h-2.500v2.500H15.500V18h-7v2.500H5.500V18H3v-5a2 2 0 0 1 1.5-2L7 5.500h2zM8.2 7.2 6.8 10.800h10.400L15.8 7.200zM6 13a1.3 1.3 0 1 0 .01 0zM18 13a1.3 1.3 0 1 0 .01 0z',
  limo: 'M1.5 12.5 4 11l3-4h9l4 4 2.5 1.200V16h-2a2.5 2.5 0 0 1-5 0h-7a2.5 2.5 0 0 1-5 0h-2zM8 8.5 6.2 11H10V8.500zM11.3 8.500V11h6L15 8.500z',
  heli: 'M3 3h15v1.500h-6.700V6.500h1.500a6.5 6.5 0 0 1 6.5 6.500v2.500H11L7.5 11.500H3.500L2 8h1.500l1 1.800h5V4.500H3zM13.5 8.500V13h4a4.5 4.5 0 0 0-4-4.500zM8 18h13v1.500H8z',
  yacht: 'M12 2v12H4.500zM13.5 5l5.5 9h-5.500zM2.5 15.500h19L18.5 20h-13z',
  metro: 'M12 1.500a10.5 10.5 0 1 0 .01 0zM6.5 17V7h2.300l3.2 5 3.2-5h2.300v10h-2.200v-6L12 16l-3.3-5v6z',
  palm: 'M12.5 8.500C10 4 6 4 3.5 7c2.5-.5 4.5 0 6 1.500C6 8.5 4 10.5 4 14c2-2.5 4.5-3.5 7-4-.3 4-1.2 7.5-3 11h4c1.2-3.5 1.7-7 1.5-11 2.5.7 4 2 5 4.5.8-3.5-.8-5.8-4-6.300C16.5 7 18.5 7 20.5 8c-1.7-3.5-5.5-4-8 .5z',
  go: 'M2.5 9.500h11V4.500L22 12l-8.5 7.500v-5h-11z',
  question: 'M7 8a5 5 0 1 1 7.5 4.300c-1 .6-1.3 1-1.3 2.700h-2.600c0-2.8.8-3.8 2.2-4.700A2.3 2.3 0 1 0 9.7 8zM10.4 17h3v3h-3z',
  chest: 'M5 4h14a3 3 0 0 1 3 3v3h-8V9h-4v1H2V7a3 3 0 0 1 3-3zM2 11.500h8V13.500h4v-2h8V20H2zM11.2 10.200h1.600v2.200h-1.600z',
  coin: 'M12 1.500a10.5 10.5 0 1 0 .01 0zM11 4.500h2v1.700c1.8.3 3 1.4 3.2 3h-2.200c-.2-.8-.9-1.3-2-1.3-1.3 0-2 .5-2 1.3 0 .9.8 1.2 2.7 1.6 2.3.5 3.7 1.3 3.7 3.3 0 1.7-1.3 3-3.4 3.300v2.100h-2v-2.100c-2.1-.3-3.5-1.5-3.6-3.400h2.200c.2 1 1 1.6 2.4 1.600s2.2-.5 2.2-1.400c0-1-.9-1.3-2.9-1.7-2.2-.5-3.5-1.3-3.5-3.2 0-1.6 1.2-2.8 3.2-3.100z',
  bus: 'M5 3h14a2 2 0 0 1 2 2v13h-2v2.500h-3V18H8v2.500H5V18H3V5a2 2 0 0 1 2-2zM5 6v6h14V6zM6.5 13.800a1.2 1.2 0 1 0 .01 0zM17.5 13.800a1.2 1.2 0 1 0 .01 0z',
  cake: 'M11.2 2h1.600v4h-1.600zM4 11a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v3c-1.5 0-1.5 1.3-2.7 1.300S15.8 14 14.7 14 13.2 15.3 12 15.3 10.5 14 9.3 14 7.9 15.3 6.7 15.3 5.5 14 4 14zM4 16c1 0 1.5 1.3 2.7 1.300S8.2 16 9.3 16s1.5 1.3 2.7 1.300S13.5 16 14.7 16s1.4 1.3 2.6 1.300S19 16 20 16v5.500H4z',
  gavel: 'M13.5 2 20 8.5 18.5 10l-1-.5-3.8 3.8 7.3 7.2-2 2-7.2-7.300L8.5 18.5 9 19.5 7.5 21 1 14.5 2.5 13l1 .5L12.5 4.5 12 3.500zM2 21.500h8V23H2z',
  car: 'M6.5 5h11l2.5 5.5 1.5 1.300V18H19v2h-3v-2H8v2H5v-2H2.500v-6.200L4 10.500zM8 7 6.5 10.500h11L16 7zM6 12.800a1.4 1.4 0 1 0 .01 0zM18 12.800a1.4 1.4 0 1 0 .01 0z',
  percent: 'M6.5 3a4 4 0 1 0 .01 0zM6.5 5.200a1.8 1.8 0 1 1-.01 0zM17.5 13a4 4 0 1 0 .01 0zM17.5 15.200a1.8 1.8 0 1 1-.01 0zM17.5 3H20L6.5 21H4z',
  house: 'M12 2.5 22 11.500h-3V21h-5.500v-6h-3v6H5v-9.500H2z',
  star: 'M12 1.800l3 6.6 7.2.8-5.4 4.9 1.5 7.100L12 17.600l-6.3 3.6 1.5-7.100L1.8 9.2 9 8.400z',
  uturn: 'M8 21.500V10a4 4 0 0 1 8 0v4h3.500L14.5 20l-5-6H13v-4a1 1 0 0 0-2 0v11.500z',
  refund: 'M12 3a9 9 0 1 1-8.7 6.700l2.5.7A6.4 6.4 0 1 0 12 5.600V9L6 4.5 12 0z',
  dice: 'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM7.5 5.700a1.8 1.8 0 1 0 .01 0zM16.5 5.700a1.8 1.8 0 1 0 .01 0zM12 10.200a1.8 1.8 0 1 0 .01 0zM7.5 14.700a1.8 1.8 0 1 0 .01 0zM16.5 14.700a1.8 1.8 0 1 0 .01 0z',
  cuffs: 'M7 9.500a5.5 5.5 0 1 0 4.9 8h.2A5.5 5.5 0 1 0 17 9.500c-.8 0-1.5.2-2.2.5L12 3.5 9.2 10A5 5 0 0 0 7 9.500zM7 12a3 3 0 1 1-.01 0zM17 12a3 3 0 1 1-.01 0z',
  plane: 'M12 1.500c1 0 1.7 1.5 1.7 3.500v4.500l8.3 5V17l-8.3-2.500V19l2.5 1.800v1.700L12 21.500l-4.2 1v-1.700L10.3 19v-4.500L2 17v-2.500l8.3-5V5c0-2 .7-3.5 1.7-3.500z',
  bars: 'M3 3h18v2.500H3zM3 18.500h18V21H3zM4.5 5.500h2.200v13H4.500zM8.8 5.500H11v13H8.800zM13 5.500h2.200v13H13zM17.3 5.500h2.200v13h-2.200z',
  mask: 'M2 7c3.5 0 6.5 1 10 1s6.5-1 10-1c0 6-2 10-6 10-2 0-2.8-1.7-4-1.700S10 17 8 17c-4 0-6-4-6-10zM5.5 10c.3 2 1.6 3.2 4.3 3-.2-1.8-1.8-2.8-4.3-3zM18.5 10c-2.5.2-4.1 1.2-4.3 3 2.7.2 4-1 4.3-3z',
  chat: 'M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-6 5v-5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
  swap: 'M7 3 2 8l5 5V9.500h9v-3H7zM17 11v3.500H8v3h9V21l5-5z',
  sound: 'M3 9h4l6-5v16l-6-5H3zM16 8a5.5 5.5 0 0 1 0 8zM18.5 4.500a9.5 9.5 0 0 1 0 15l-1-1.500a8 8 0 0 0 0-12z',
  mute: 'M3 9h4l6-5v16l-6-5H3zM15.5 9.5 17 8l2 2.300L21 8l1.5 1.500L20.3 12l2.2 2.500L21 16l-2-2.300L17 16l-1.5-1.5 2.2-2.500z',
  gear: 'M10.3 1.800h3.400l.5 2.7 1.9.8 2.3-1.6 2.4 2.4-1.6 2.3.8 1.9 2.7.5v3.400l-2.7.5-.8 1.9 1.6 2.3-2.4 2.4-2.3-1.6-1.9.8-.5 2.700h-3.400l-.5-2.7-1.9-.8-2.3 1.6-2.4-2.4 1.6-2.3-.8-1.9-2.7-.5v-3.400l2.7-.5.8-1.9-1.6-2.3 2.4-2.4 2.3 1.6 1.9-.8zM12 8.500a3.5 3.5 0 1 0 .01 0z',
  book: 'M3 4c3-1 6-1 8.2 1v15.500C9 18.7 6 18.5 3 19.500zM21 4c-3-1-6-1-8.2 1v15.500c2.2-1.8 5.2-2 8.2-1z',
  crown: 'M2 7l5.5 4L12 4l4.5 7L22 7l-2 11H4zM4 19.500h16V21H4z',
  eye: 'M12 5c5 0 8.5 4 10 7-1.5 3-5 7-10 7S3.5 15 2 12c1.5-3 5-7 10-7zM12 8a4 4 0 1 0 .01 0zM12 10a2 2 0 1 1-.01 0z',
  exit: 'M3 3h10v3h-2V5H5v14h6v-1h2v3H3zM15 7l5.5 5L15 17v-3.500H8v-3h7z',
  spark: 'M12 1.5 14 9l7.5 3L14 15l-2 7.500L10 15l-7.5-3L10 9z',
  bank: 'M12 2 22 7.500V9.500H2v-2zM4 11h3v7H4zM10.5 11h3v7h-3zM17 11h3v7h-3zM2.5 19.500h19V22h-19z',
};
const UTILITY_ICON = [[/water|sewage|hydro|tidal/i, 'drop'], [/cable|internet|broadband|tele|fibre|satellite|data|radio|mobile|cloud|smart/i, 'signal'], [/gas|fuel|steam|fire|geothermal|coal|incinerator/i, 'flame'], [/trash|recycl|sanitation|biogas/i, 'recycle'], [/power|electric|solar|wind|nuclear|substation|grid/i, 'bolt']];
const KIND_ICON = {
  rail: 'rail', cab: 'taxi', transit: 'metro', resort: 'palm', go: 'go', chance: 'question', prisonChance: 'question', chest: 'chest', payDay: 'coin', busTicket: 'bus',
  birthday: 'cake', auction: 'gavel', freeParking: 'car', tax: 'percent', subway: 'metro', housingMarket: 'house', special: 'spark', reverse: 'uturn', bonus: 'star',
  taxRefund: 'refund', casino: 'dice', goToJail: 'cuffs', airport: 'plane', jailEntrance: 'bars', mugged: 'mask',
};
export function squareIcon(s) {
  if (s.kind === 'utility') return (UTILITY_ICON.find(([re]) => re.test(s.name)) || [0, 'bulb'])[1];
  if (s.kind === 'luxury') return /heli/i.test(s.name) ? 'heli' : /jet/i.test(s.name) ? 'plane' : /yacht/i.test(s.name) ? 'yacht' : 'limo';
  return KIND_ICON[s.kind] || null;
}
const paths = {};
export function drawIcon(g, name, cx, cy, size, color) {
  if (!ICONS[name]) return;
  const p = (paths[name] ||= new Path2D(ICONS[name]));
  g.save();
  g.translate(cx - size / 2, cy - size / 2);
  g.scale(size / 24, size / 24);
  g.fillStyle = color;
  g.fill(p, 'evenodd');
  g.restore();
}
export const icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${ICONS[name] || ''}"/></svg>`;

export function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// Wrap text to a width; the font size shrinks until everything fits in `maxLines`.
export function fitText(g, text, maxW, size, maxLines, font) {
  for (let s = size; ; s -= 1) {
    g.font = font.replace('$', s);
    const lines = [];
    let line = '';
    for (const w of text.split(' ')) {
      const t = line ? line + ' ' + w : w;
      if (line && g.measureText(t).width > maxW) { lines.push(line); line = w; } else line = t;
    }
    lines.push(line);
    if (s <= 8 || (lines.length <= maxLines && lines.every((l) => g.measureText(l).width <= maxW))) return { lines, size: s };
  }
}

// ---------------------------------------------------------------- portraits

const LOOKS = {
  shark: { skin: '#e2b48c', hair: '#1d1d22', style: 'slick', top: '#23304d', shirt: '#e8e8ee', tie: '#b3202a', face: 'grin', brow: 'sharp', bg: ['#2b3f73', '#0c1226'] },
  banker: { skin: '#f0cfb4', hair: '#c9c6c0', style: 'bun', top: '#3c2a4a', shirt: '#f3eee4', pearls: true, glasses: 'half', face: 'flat', bg: ['#4d3a63', '#150f1f'] },
  gambler: { skin: '#d9a47a', hair: '#5a3a22', style: 'visor', top: '#8c1f2c', shirt: '#f4ead8', tie: '#1b1b1f', stache: '#5a3a22', face: 'smile', bg: ['#7a2230', '#1e090d'] },
  architect: { skin: '#b9835b', hair: '#17141a', style: 'bob', top: '#17181d', shirt: '#17181d', glasses: 'round', face: 'smile', lips: '#a8343c', bg: ['#1f6a5b', '#081f1b'] },
  baron: { skin: '#d8a37c', hair: '#2a2320', style: 'fedora', hat: '#3a3f4b', top: '#4a4030', shirt: '#e9dfc7', tie: '#c69a2c', stache: '#2a2320', face: 'smirk', bg: ['#7d6121', '#201705'] },
  professor: { skin: '#f1cfb0', hair: '#f1f0ec', style: 'wild', top: '#5b6b4a', shirt: '#efe6cf', bow: '#7a2230', glasses: 'round', stache: '#f1f0ec', face: 'smile', bg: ['#3a6480', '#0c1b26'] },
  madame: { skin: '#eec1a2', hair: '#7d3a1e', style: 'sunhat', hat: '#f3ead6', top: '#c93f73', shirt: '#c93f73', glasses: 'big', pearls: true, lips: '#c81f3c', face: 'smile', bg: ['#c2608c', '#3a1026'] },
  chaos: { skin: '#f3c9a5', hair: '#36d1c4', hair2: '#ff5fa8', style: 'spikes', top: '#f2b92c', shirt: '#24212b', face: 'crazy', bg: ['#6a35a8', '#1a0a30'] },
  dealer: { skin: '#f4cdb0', hair: '#f0c955', style: 'big', top: '#1f7d57', shirt: '#1f7d57', lips: '#d92b45', pearls: true, face: 'grin', bg: ['#2d8a63', '#07251a'] },
};
const HUMAN_SKINS = ['#f3cfb3', '#e0ac82', '#c68a5e', '#9a6440', '#6f452c'];
const HUMAN_HAIR = ['#2a1c14', '#6b3e1e', '#c98b3a', '#17141a', '#a33b1f', '#d8d2c6'];
const HUMAN_STYLES = ['short', 'bob', 'long', 'cap', 'curly', 'bun', 'slick'];
function lookOf(m) {
  if (m.ai && LOOKS[m.ai]) return LOOKS[m.ai];
  let h = 7;
  for (const ch of m.name + m.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pick = (arr, k) => arr[Math.floor(h / 7 ** k) % arr.length];
  return { skin: pick(HUMAN_SKINS, 0), hair: pick(HUMAN_HAIR, 1), style: pick(HUMAN_STYLES, 2), hat: m.color, top: m.color, shirt: '#efe7d6', face: pick(['smile', 'grin', 'smirk'], 3), glasses: pick([null, null, 'round'], 4), bg: [m.color, '#0d0d12'] };
}

export function drawPortrait(g, m, S = 256) {
  const L = lookOf(m);
  g.save();
  g.scale(S / 256, S / 256);
  const bg = g.createRadialGradient(128, 110, 20, 128, 128, 190);
  bg.addColorStop(0, L.bg[0]); bg.addColorStop(1, L.bg[1]);
  g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
  g.globalAlpha = 0.16; g.strokeStyle = '#ffe9b8'; g.lineWidth = 2;
  for (let i = -6; i <= 6; i++) { g.beginPath(); g.moveTo(128, 300); g.lineTo(128 + i * 46, -10); g.stroke(); }
  g.globalAlpha = 1;
  const E = (x, y, rx, ry, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
  const P = (c, f) => { g.fillStyle = c; g.beginPath(); f(); g.fill(); };
  const line = (c, w, f) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); f(); g.stroke(); };
  const dark = 'rgba(0,0,0,.16)';
  // hair behind the head
  if (L.style === 'long') P(L.hair, () => { g.moveTo(66, 110); g.bezierCurveTo(50, 20, 206, 20, 190, 110); g.lineTo(200, 220); g.lineTo(56, 220); });
  if (L.style === 'big') { for (const [x, y, r] of [[70, 90, 42], [62, 140, 40], [80, 180, 34], [186, 90, 42], [194, 140, 40], [176, 180, 34], [100, 52, 44], [156, 52, 44], [128, 40, 40]]) E(x, y, r, r, L.hair); }
  if (L.style === 'bob') P(L.hair, () => { g.moveTo(64, 160); g.bezierCurveTo(40, 10, 216, 10, 192, 160); g.lineTo(168, 172); g.lineTo(88, 172); });
  if (L.style === 'bun') { E(128, 34, 28, 24, L.hair); E(128, 96, 66, 62, L.hair); }
  if (L.style === 'wild') { for (const [x, y, r] of [[66, 100, 30], [60, 74, 26], [80, 48, 28], [190, 100, 30], [196, 74, 26], [176, 48, 28], [128, 36, 34], [104, 40, 28], [152, 40, 28]]) E(x, y, r, r, L.hair); }
  if (L.style === 'sunhat') P(L.hair, () => { g.moveTo(70, 100); g.lineTo(60, 200); g.lineTo(196, 200); g.lineTo(186, 100); });
  // shoulders
  P(L.top, () => { g.moveTo(16, 262); g.bezierCurveTo(24, 206, 70, 200, 104, 190); g.lineTo(152, 190); g.bezierCurveTo(186, 200, 232, 206, 240, 262); });
  P(L.shirt, () => { g.moveTo(98, 192); g.lineTo(158, 192); g.lineTo(128, 250); });
  P(dark, () => { g.moveTo(98, 192); g.lineTo(128, 250); g.lineTo(104, 262); g.lineTo(76, 200); });
  P(L.skin, () => { g.moveTo(104, 150); g.lineTo(152, 150); g.lineTo(154, 198); g.bezierCurveTo(140, 214, 116, 214, 102, 198); });
  P(dark, () => { g.moveTo(104, 168); g.bezierCurveTo(118, 188, 138, 188, 152, 168); g.lineTo(152, 182); g.bezierCurveTo(138, 198, 118, 198, 104, 182); });
  if (L.tie) P(L.tie, () => { g.moveTo(120, 206); g.lineTo(136, 206); g.lineTo(133, 220); g.lineTo(140, 262); g.lineTo(116, 262); g.lineTo(123, 220); });
  if (L.bow) P(L.bow, () => { g.moveTo(128, 212); g.lineTo(98, 200); g.lineTo(98, 226); g.lineTo(128, 212); g.lineTo(158, 200); g.lineTo(158, 226); });
  if (L.pearls) for (let i = 0; i < 9; i++) { const a = Math.PI * (0.14 + 0.72 * (i / 8)); E(128 + Math.cos(a) * 36, 190 + Math.sin(a) * 24, 5, 5, '#fdf6e8'); }
  // head
  E(74, 116, 10, 15, L.skin); E(182, 116, 10, 15, L.skin);
  P(L.skin, () => { g.moveTo(74, 96); g.bezierCurveTo(74, 36, 182, 36, 182, 96); g.bezierCurveTo(184, 150, 156, 176, 128, 176); g.bezierCurveTo(100, 176, 72, 150, 74, 96); });
  g.globalAlpha = 0.25; E(92, 134, 13, 8, '#e2605a'); E(164, 134, 13, 8, '#e2605a'); g.globalAlpha = 1;
  // eyes
  const eyes = L.glasses !== 'big';
  if (eyes) {
    const crazy = L.face === 'crazy';
    E(104, 112, crazy ? 13 : 9, crazy ? 13 : 8, '#fff'); E(152, 112, crazy ? 9 : 9, 8, '#fff');
    E(105, 113, 4.5, 5, '#1c1512'); E(152, 113, 4.5, 5, '#1c1512');
    const browDip = L.brow === 'sharp' ? 7 : 0;
    line(L.style === 'wild' ? '#dcd9d2' : L.hair, 5, () => { g.moveTo(90, 95 - (L.face === 'smirk' ? 4 : 0)); g.quadraticCurveTo(103, 88 + browDip, 117, 95 + browDip); });
    line(L.style === 'wild' ? '#dcd9d2' : L.hair, 5, () => { g.moveTo(139, 95 + browDip); g.quadraticCurveTo(153, 88 + browDip, 166, 95); });
  }
  line('rgba(90,40,20,.45)', 3.5, () => { g.moveTo(128, 116); g.quadraticCurveTo(137, 134, 126, 137); });
  // mouth
  const lip = L.lips || '#8f3b32';
  if (L.face === 'grin' || L.face === 'crazy') {
    P(lip, () => { g.moveTo(102, 146); g.quadraticCurveTo(128, L.face === 'crazy' ? 178 : 172, 154, 146); g.quadraticCurveTo(128, 154, 102, 146); });
    P('#fff', () => { g.moveTo(108, 149); g.quadraticCurveTo(128, 163, 148, 149); g.quadraticCurveTo(128, 155, 108, 149); });
  } else if (L.face === 'flat') line(lip, 5, () => { g.moveTo(112, 154); g.lineTo(144, 154); });
  else if (L.face === 'smirk') line(lip, 5, () => { g.moveTo(110, 154); g.quadraticCurveTo(134, 160, 148, 148); });
  else line(lip, 5, () => { g.moveTo(108, 150); g.quadraticCurveTo(128, 166, 148, 150); });
  if (L.stache) P(L.stache, () => { g.moveTo(128, 140); g.bezierCurveTo(112, 132, 100, 142, 92, 152); g.bezierCurveTo(108, 152, 120, 152, 128, 147); g.bezierCurveTo(136, 152, 148, 152, 164, 152); g.bezierCurveTo(156, 142, 144, 132, 128, 140); });
  // glasses
  if (L.glasses === 'round') { line('#c9a24a', 4, () => { g.arc(104, 112, 18, 0, 7); g.moveTo(170, 112); g.arc(152, 112, 18, 0, 7); g.moveTo(122, 110); g.lineTo(134, 110); }); }
  if (L.glasses === 'half') { line('#c9a24a', 3.5, () => { g.moveTo(88, 116); g.lineTo(120, 116); g.arc(104, 116, 16, 0, Math.PI); g.moveTo(136, 116); g.lineTo(168, 116); g.arc(152, 116, 16, 0, Math.PI); g.moveTo(120, 116); g.lineTo(136, 116); }); }
  if (L.glasses === 'big') { E(102, 112, 25, 21, '#1b1118'); E(154, 112, 25, 21, '#1b1118'); line('#1b1118', 6, () => { g.moveTo(122, 106); g.lineTo(134, 106); }); g.globalAlpha = 0.35; E(94, 104, 8, 5, '#fff'); E(146, 104, 8, 5, '#fff'); g.globalAlpha = 1; }
  // hair and hats in front
  const cap = (c) => P(c, () => { g.moveTo(70, 104); g.bezierCurveTo(66, 26, 190, 26, 186, 104); g.bezierCurveTo(176, 72, 150, 66, 128, 66); g.bezierCurveTo(104, 66, 80, 74, 70, 104); });
  if (['short', 'long', 'big', 'bun', 'wild'].includes(L.style)) cap(L.hair);
  if (L.style === 'slick') P(L.hair, () => { g.moveTo(70, 100); g.bezierCurveTo(60, 20, 196, 18, 186, 100); g.bezierCurveTo(180, 76, 168, 64, 150, 58); g.bezierCurveTo(120, 62, 88, 66, 70, 100); });
  if (L.style === 'bob') P(L.hair, () => { g.moveTo(66, 118); g.bezierCurveTo(60, 22, 196, 22, 190, 118); g.lineTo(178, 92); g.bezierCurveTo(150, 84, 106, 84, 78, 92); });
  if (L.style === 'curly') for (const [x, y] of [[76, 84], [84, 62], [102, 48], [124, 42], [146, 46], [166, 58], [180, 82]]) E(x, y, 19, 18, L.hair);
  if (L.style === 'spikes') { for (let i = 0; i < 7; i++) { const x = 66 + i * 18; P(i % 2 ? L.hair2 : L.hair, () => { g.moveTo(x - 4, 92 - Math.abs(3 - i) * -5); g.lineTo(x + 4 + (i - 3) * 7, 8 + Math.abs(3 - i) * 9); g.lineTo(x + 24, 88 - Math.abs(3 - i) * -5); }); } cap(L.hair); }
  if (L.style === 'visor') { cap(L.hair); P('#1f9a5a', () => { g.moveTo(66, 82); g.bezierCurveTo(96, 64, 160, 64, 190, 82); g.lineTo(206, 98); g.bezierCurveTo(160, 82, 96, 82, 50, 98); }); P('#12663a', () => { g.rect(70, 66, 116, 12); }); }
  if (L.style === 'cap') { P(L.hat, () => { g.moveTo(70, 82); g.bezierCurveTo(70, 20, 186, 20, 186, 82); }); P('rgba(0,0,0,.25)', () => { g.moveTo(64, 82); g.quadraticCurveTo(128, 60, 192, 82); g.quadraticCurveTo(128, 94, 64, 82); }); }
  if (L.style === 'fedora') { P(L.hat, () => { g.moveTo(80, 74); g.bezierCurveTo(78, 10, 112, 22, 128, 26); g.bezierCurveTo(144, 22, 178, 10, 176, 74); }); P('#14161b', () => { g.rect(79, 58, 98, 16); }); E(128, 78, 82, 12, L.hat); }
  if (L.style === 'sunhat') { P(L.hat, () => { g.moveTo(82, 72); g.bezierCurveTo(82, 14, 174, 14, 174, 72); }); P('#c93f73', () => { g.rect(82, 58, 92, 15); }); E(128, 76, 104, 15, L.hat); }
  g.restore();
}
const portraitCache = new Map();
export function portraitCanvas(m) {
  const key = [m.ai, m.name, m.id, m.color].join('|');
  if (!portraitCache.has(key)) { const c = makeCanvas(256, 256); drawPortrait(c.getContext('2d'), m); portraitCache.set(key, c); }
  return portraitCache.get(key);
}
const urlCache = new Map();
export function portraitURL(m) {
  const key = [m.ai, m.name, m.id, m.color].join('|');
  if (!urlCache.has(key)) { const c = makeCanvas(128, 128); c.getContext('2d').drawImage(portraitCanvas(m), 0, 0, 128, 128); urlCache.set(key, c.toDataURL()); }
  return urlCache.get(key);
}
export { sq };
