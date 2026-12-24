// Paints the board screens: parchment squares in the classic style, one canvas per board. The table itself is
// laid out in the same cell coordinates as the board data, so a square's x and y are its place on the table.
import { Model } from '/game.js';
import { BOARD_COLORS, BOARD_NAMES, makeCanvas, drawIcon, fitText, squareColor, squareIcon, inkOn, money } from './art.js';

const { data, sq } = Model;
export const AIRPORT_SIZE = 5;
export const sizeOf = (s) => (s.kind === 'airport' ? AIRPORT_SIZE : 1);
export const centerOf = (id) => { const s = sq[id]; const n = sizeOf(s) / 2; return [s.x + n, s.y + n]; };

// Where each screen sits, in cells.
export const SCREENS = [
  { board: 0, x: -0.4, y: -0.4, w: 17.8, h: 17.8 },
  { board: 1, x: 17.6, y: -0.4, w: 17.8, h: 17.8 },
  { board: 2, x: 35.6, y: -0.4, w: 17.8, h: 17.8 },
  { board: 3, x: 54.4, y: 11.4, w: 18.2, h: 18.2, round: true },
  { board: 4, x: 65.5, y: 0.5, w: 6.5, h: 6.5 },
];

const SERIF = "'Oranienbaum', Georgia, serif";
const PAPER = '#efe7d3';
const INK = '#1d1812';

function paper(g, w, h, seed) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  let s = seed + 11;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) { // soft mottling, like the old boards
    const x = rnd() * w, y = rnd() * h, r = (0.04 + rnd() * 0.12) * w;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rnd() < 0.5 ? 'rgba(150,120,70,.07)' : 'rgba(255,255,255,.12)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
}

// One square, drawn upright in a box centred on (0,0).
export function drawTile(g, s, u) {
  const h = u / 2;
  const street = s.kind === 'street';
  const color = squareColor(s);
  g.fillStyle = '#f7f1e2';
  g.fillRect(-h, -h, u, u);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const priced = s.price !== undefined;
  if (street) {
    g.fillStyle = color;
    g.fillRect(-h, -h, u, u * 0.25);
    g.fillStyle = INK;
    g.fillRect(-h, -h + u * 0.25, u, u * 0.018);
    const t = fitText(g, s.name, u * 0.9, u * 0.17, 3, `$px ${SERIF}`);
    t.lines.forEach((l, i) => g.fillText(l, 0, u * 0.06 + (i - (t.lines.length - 1) / 2) * t.size * 1.03));
    g.font = `${u * 0.15}px ${SERIF}`;
    g.fillText(money(s.price), 0, h - u * 0.11);
  } else {
    const corner = ['go', 'goToJail', 'freeParking', 'casino', 'jailEntrance', 'mugged', 'special'].includes(s.kind);
    if (corner) { g.fillStyle = color; g.fillRect(-h, -h, u, u); }
    const ink = corner ? inkOn(color) : INK;
    const name = s.kind === 'go' ? 'GO' : s.kind === 'chest' ? 'Community Chest' : s.name;
    drawIcon(g, squareIcon(s), 0, -h + u * 0.28, u * 0.4, corner ? ink : color);
    g.fillStyle = ink;
    const t = fitText(g, name, u * 0.92, s.kind === 'go' ? u * 0.34 : u * 0.155, priced ? 2 : 3, `$px ${SERIF}`);
    const mid = priced ? u * 0.16 : u * 0.27;
    t.lines.forEach((l, i) => g.fillText(l, 0, mid + (i - (t.lines.length - 1) / 2) * t.size * 1.02));
    if (priced) { g.font = `${u * 0.135}px ${SERIF}`; g.fillText(money(s.price), 0, h - u * 0.1); }
  }
  g.strokeStyle = INK;
  g.lineWidth = u * 0.022;
  g.strokeRect(-h, -h, u, u);
}

function drawAirport(g, board, u) {
  const h = (AIRPORT_SIZE * u) / 2;
  g.save();
  if (board === 3) { g.beginPath(); g.arc(0, 0, h, 0, 7); g.clip(); }
  g.fillStyle = '#12100d';
  g.fillRect(-h, -h, 2 * h, 2 * h);
  g.strokeStyle = 'rgba(212,169,60,.35)';
  g.lineWidth = u * 0.03;
  for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; g.beginPath(); g.moveTo(Math.cos(a) * h * 0.72, Math.sin(a) * h * 0.72); g.lineTo(Math.cos(a) * h * 1.5, Math.sin(a) * h * 1.5); g.stroke(); }
  // the spinner: where the plane may take you
  const dests = [0, 1, 2, 3].filter((b) => b !== board);
  dests.forEach((b, i) => {
    const a0 = -Math.PI / 2 + (i * Math.PI * 2) / 3, a1 = a0 + (Math.PI * 2) / 3;
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, h * 0.7, a0, a1); g.closePath();
    g.fillStyle = BOARD_COLORS[b]; g.globalAlpha = 0.9; g.fill(); g.globalAlpha = 1;
    g.strokeStyle = '#d4a93c'; g.lineWidth = u * 0.05; g.stroke();
    g.save(); g.rotate((a0 + a1) / 2 + Math.PI / 2);
    g.fillStyle = '#fff'; g.font = `${u * 0.33}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(BOARD_NAMES[b].toUpperCase(), 0, -h * 0.5);
    g.restore();
  });
  g.beginPath(); g.arc(0, 0, h * 0.27, 0, 7); g.fillStyle = '#12100d'; g.fill(); g.strokeStyle = '#d4a93c'; g.stroke();
  drawIcon(g, 'plane', 0, 0, h * 0.4, '#f2d98f');
  if (board !== 3) {
    g.fillStyle = '#f2d98f'; g.font = `${u * 0.36}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('AIRPORT', 0, h * 0.86);
    g.strokeStyle = '#d4a93c'; g.lineWidth = u * 0.07; g.strokeRect(-h + u * 0.05, -h + u * 0.05, 2 * h - u * 0.1, 2 * h - u * 0.1);
  } else { g.beginPath(); g.arc(0, 0, h - u * 0.05, 0, 7); g.strokeStyle = '#d4a93c'; g.lineWidth = u * 0.09; g.stroke(); }
  g.restore();
}

// `flip` turns the lettering round for players who sit on the far side of the table.
export function paintBoard(index, px, flip) {
  const scr = SCREENS[index];
  const u = px / scr.w;
  const c = makeCanvas(px, Math.round((px * scr.h) / scr.w));
  const g = c.getContext('2d');
  const color = BOARD_COLORS[index];
  g.save();
  if (scr.round) { g.beginPath(); g.arc(c.width / 2, c.height / 2, c.width / 2, 0, 7); g.clip(); }
  paper(g, c.width, c.height, index * 97);
  g.restore();
  const at = (x, y) => [(x - scr.x) * u, (y - scr.y) * u];

  if (index < 3) { // direction arrows in the lanes between the rings, and the board name
    const path = data.boards[index].path;
    g.save();
    g.strokeStyle = color; g.globalAlpha = 0.28; g.lineWidth = u * 0.08; g.lineCap = 'round'; g.lineJoin = 'round';
    for (let i = 5; i < path.length - 1; i += 9) {
      const a = sq[path[i]], b = sq[path[i + 1]];
      const dx = b.x - a.x, dy = b.y - a.y;
      if (Math.abs(dx) + Math.abs(dy) !== 1) continue;
      // the empty lane is on the inner side of the direction of travel
      const [x, y] = at(a.x + 0.5 - dy, a.y + 0.5 + dx);
      if (x < u || y < u || x > c.width - u || y > c.height - u) continue;
      for (const k of [-0.25, 0.15]) {
        g.beginPath();
        g.moveTo(x + (dx * k - dx * 0.18 - dy * 0.2) * u, y + (dy * k - dy * 0.18 + dx * 0.2) * u);
        g.lineTo(x + dx * k * u, y + dy * k * u);
        g.lineTo(x + (dx * k - dx * 0.18 + dy * 0.2) * u, y + (dy * k - dy * 0.18 - dx * 0.2) * u);
        g.stroke();
      }
    }
    g.restore();
  }
  if (index === 3) {
    g.save();
    g.strokeStyle = 'rgba(180,140,60,.35)'; g.lineWidth = u * 0.05;
    for (const r of [6.55, 5.2, 3.6]) { g.beginPath(); g.arc(c.width / 2, c.height / 2, r * u, 0, 7); g.stroke(); }
    g.restore();
  }
  if (index === 4) {
    const [x, y] = at(68.75, 3.75);
    g.fillStyle = '#1f2126'; g.fillRect(x - 1.65 * u, y - 1.65 * u, 3.3 * u, 3.3 * u);
    drawIcon(g, 'bars', x, y - 0.25 * u, 1.9 * u, '#8d8f98');
    g.save(); g.translate(x, y); if (flip) g.rotate(Math.PI);
    g.fillStyle = '#ffb35e'; g.font = `${0.6 * u}px 'Limelight', serif`; g.textAlign = 'center'; g.fillText('JAIL', 0, 1.35 * u);
    g.restore();
  }

  for (const s of data.squares) {
    if (s.board !== index) continue;
    const [cx, cy] = at(...centerOf(s.id));
    g.save();
    g.translate(cx, cy);
    if (flip) g.rotate(Math.PI);
    if (s.kind === 'airport') drawAirport(g, index, u);
    else drawTile(g, s, u * (index === 3 ? 1 : index === 4 ? 1.36 : 1));
    g.restore();
  }

  // frame in the board's own colour
  g.strokeStyle = color;
  g.lineWidth = u * 0.16;
  if (scr.round) { g.beginPath(); g.arc(c.width / 2, c.height / 2, c.width / 2 - u * 0.1, 0, 7); g.stroke(); }
  else g.strokeRect(u * 0.1, u * 0.1, c.width - u * 0.2, c.height - u * 0.2);
  return c;
}

// Which square is at table cell (x, y)?
export function squareAt(x, y) {
  let hit = null;
  let best = 0.62;
  for (const s of data.squares) {
    const [cx, cy] = centerOf(s.id);
    const half = s.board === 4 ? 0.7 : sizeOf(s) / 2;
    const d = Math.max(Math.abs(x - cx), Math.abs(y - cy)) / (half * 2);
    if (d <= 0.5 && d < best) { best = d; hit = s.id; }
  }
  return hit;
}
