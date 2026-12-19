// The 3D environment: noir penthouse, rosewood/green-felt table, emerald chairs, reflective black floor,
// skyline windows, hanging light bars, holo projector. No game logic here.
import * as THREE from 'three';
import { OrbitControls } from '/vendor/three/examples/jsm/controls/OrbitControls.js';
import { Reflector } from '/vendor/three/examples/jsm/objects/Reflector.js';
import { BOARD } from './board.js';

export const T = 1.3;            // tile size
export const TABLE_Y = 3;
export const TILE_Y = TABLE_Y + 0.1;
export const TABLE_HX = 17, TABLE_HZ = 11;
export const SLOT_X = [0, -5.5, 5.5, -11, 11];
export const BANK_POS = new THREE.Vector3(-13.2, TABLE_Y + 0.12, 0);
export const COLORS = ['#ff4b40', '#ff9a1f', '#ffd60a', '#34c759', '#00c7be', '#30b0ff', '#7a78f0', '#bf6bea', '#ff4fa3', '#e5e5ea'];

export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
export const scene = new THREE.Scene();
scene.background = new THREE.Color('#04050a');
export const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 500);
camera.position.set(0, 14, 24);
export const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, TABLE_Y, 0);
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 4; controls.maxDistance = 45;
controls.enabled = false;
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const std = (color, rough = 0.7, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
const basic = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra });
export function box(w, h, d, mat, x, y, z, parent = scene, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = shadow; parent.add(m); return m;
}
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

// ---------- materials ----------
function woodTexture() {
  const c = canvas(512, 512), g = c.getContext('2d');
  g.fillStyle = '#5a1f12'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = `rgba(${20 + Math.random() * 40},${5 + Math.random() * 15},5,${0.15 + Math.random() * 0.3})`;
    g.lineWidth = 1 + Math.random() * 3;
    const y = Math.random() * 512; g.beginPath(); g.moveTo(0, y);
    g.bezierCurveTo(170, y + (Math.random() - 0.5) * 20, 340, y + (Math.random() - 0.5) * 20, 512, y + (Math.random() - 0.5) * 10); g.stroke();
  }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 2); return t;
}
const WOOD = std('#ffffff', 0.35, 0.1, { map: woodTexture() });
const GOLD = std('#d4a93c', 0.25, 0.9);
const EMERALD = std('#0c5a3a', 0.45, 0.1);
function feltTexture() {
  const c = canvas(256, 256), g = c.getContext('2d');
  g.fillStyle = '#134d33'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; g.fillRect(Math.random() * 256, Math.random() * 256, 1, 1); }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 6); return t;
}
const FELT = std('#ffffff', 0.97, 0, { map: feltTexture() });

// ---------- room ----------
const HX = 38, HZ = 28, H = 15;
function chamferShape(hx, hz, c) {
  const s = new THREE.Shape();
  s.moveTo(-hx + c, -hz); s.lineTo(hx - c, -hz); s.lineTo(hx, -hz + c); s.lineTo(hx, hz - c);
  s.lineTo(hx - c, hz); s.lineTo(-hx + c, hz); s.lineTo(-hx, hz - c); s.lineTo(-hx, -hz + c); s.closePath();
  return s;
}
function flatExtrude(shape, depth, mat, y) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); // shape y -> -z, extrusion up
  const m = new THREE.Mesh(g, mat); m.position.y = y; m.castShadow = m.receiveShadow = true; scene.add(m); return m;
}

function windowTexture() {
  const c = canvas(256, 512), g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 512);
  const cols = ['#ffd9a0', '#ffe9c4', '#9fe8ff', '#ffb36b', '#fff4dd'];
  for (let y = 4; y < 512; y += 16) for (let x = 4; x < 256; x += 16) {
    if (Math.random() < 0.55) { g.fillStyle = cols[Math.floor(Math.random() * cols.length)]; g.globalAlpha = 0.5 + Math.random() * 0.5; g.fillRect(x, y, 8, 10); }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

function buildSkyline() {
  const wt = windowTexture();
  const mat = new THREE.MeshStandardMaterial({ color: '#06070c', roughness: 0.6, emissive: '#ffffff', emissiveMap: wt, emissiveIntensity: 0.9 });
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 230; i++) {
    const a = rnd() * Math.PI * 2, r = 52 + rnd() * 75;
    const w = 5 + rnd() * 10, d = 5 + rnd() * 10, h = 18 + Math.pow(rnd(), 2) * 120;
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * Math.max(1, w / 14), uv.getY(k) * Math.max(1, h / 28));
    const m = new THREE.Mesh(g, mat);
    m.position.set(Math.cos(a) * r * 1.25, h / 2 - 2, Math.sin(a) * r);
    scene.add(m);
  }
}

function buildRoom() {
  // reflective black floor
  const floor = new Reflector(new THREE.PlaneGeometry(2 * HX, 2 * HZ), {
    textureWidth: innerWidth * 0.6, textureHeight: innerHeight * 0.6, color: 0x7a7a80, clipBias: 0.003,
  });
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const tint = new THREE.Mesh(new THREE.PlaneGeometry(2 * HX, 2 * HZ), basic('#000000', { transparent: true, opacity: 0.62 }));
  tint.rotation.x = -Math.PI / 2; tint.position.y = 0.01; scene.add(tint);
  // gold line pattern on the floor
  const gl = basic('#c9a24a');
  for (const [rx, rz] of [[30, 20], [24, 15.5], [18, 11.5]]) {
    const pts = []; for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * rx, 0.03, Math.sin(a) * rz)); }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#b8903a' })); scene.add(line);
  }
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; const p1 = new THREE.Vector3(Math.cos(a) * 12, 0.03, Math.sin(a) * 9), p2 = new THREE.Vector3(Math.cos(a) * 31, 0.03, Math.sin(a) * 21);
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([p1, p2]), new THREE.LineBasicMaterial({ color: '#7d6228' }))); }

  // ceiling + glass-wall frames
  box(2 * HX, 0.5, 2 * HZ, std('#0a0a10', 0.9), 0, H + 0.25, 0, ceilingGroup, false);
  for (let x = -HX; x <= HX; x += 6.3) { box(0.35, H, 0.35, GOLD, x, H / 2, -HZ, scene, false); box(0.35, H, 0.35, GOLD, x, H / 2, HZ, scene, false); }
  for (let z = -HZ; z <= HZ; z += 7) { box(0.35, H, 0.35, GOLD, -HX, H / 2, z, scene, false); box(0.35, H, 0.35, GOLD, HX, H / 2, z, scene, false); }
  for (const y of [0.2, H * 0.45, H]) {
    box(2 * HX, 0.3, 0.3, GOLD, 0, y, -HZ, scene, false); box(2 * HX, 0.3, 0.3, GOLD, 0, y, HZ, scene, false);
    box(0.3, 0.3, 2 * HZ, GOLD, -HX, y, 0, scene, false); box(0.3, 0.3, 2 * HZ, GOLD, HX, y, 0, scene, false);
  }
  // glowing ceiling band
  const warm = basic('#ffcf8a');
  box(2 * HX - 6, 0.12, 0.2, warm, 0, H - 0.2, -HZ + 3, ceilingGroup, false); box(2 * HX - 6, 0.12, 0.2, warm, 0, H - 0.2, HZ - 3, ceilingGroup, false);
  box(0.2, 0.12, 2 * HZ - 6, warm, -HX + 3, H - 0.2, 0, ceilingGroup, false); box(0.2, 0.12, 2 * HZ - 6, warm, HX - 3, H - 0.2, 0, ceilingGroup, false);
  // hanging light bars (pink / cream / ice)
  const barCols = ['#ff7ab8', '#ffe4b8', '#bfefff', '#ff9ad0', '#fff2d6'];
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2 + Math.random() * 0.05;
    const x = Math.cos(a) * (HX - 4 - Math.random() * 5), z = Math.sin(a) * (HZ - 3 - Math.random() * 4);
    const len = 1.2 + Math.random() * 3.2;
    box(0.22, len, 0.22, basic(barCols[i % barCols.length]), x, H - 0.4 - len / 2, z, ceilingGroup, false);
  }
  buildSkyline();

  // lights
  scene.add(new THREE.AmbientLight('#6a6f9a', 0.5));
  scene.add(new THREE.HemisphereLight('#9fb0ff', '#20141a', 0.35));
  const lamp = new THREE.SpotLight('#ffe9c4', 1500, 60, Math.PI / 4.2, 0.6, 1.5);
  lamp.position.set(0, 14, 0); lamp.target.position.set(0, TABLE_Y, 0); lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048);
  scene.add(lamp, lamp.target);
  for (const [x, z, c] of [[-24, -14, '#ff7ab8'], [24, 14, '#7fe0ff'], [24, -14, '#ffcf8a'], [-24, 14, '#ffcf8a']]) {
    const l = new THREE.PointLight(c, 260, 50); l.position.set(x, 9, z); scene.add(l);
  }
}

// ---------- table ----------
function buildTable() {
  const outer = chamferShape(TABLE_HX, TABLE_HZ, 2.2);
  flatExtrude(outer, 0.4, WOOD, TABLE_Y - 0.4);
  const felt = chamferShape(TABLE_HX - 0.6, TABLE_HZ - 0.6, 1.8);
  flatExtrude(felt, 0.06, FELT, TABLE_Y);
  // raised rosewood rail with brass line
  const rail = chamferShape(TABLE_HX, TABLE_HZ, 2.2);
  rail.holes.push(chamferShape(TABLE_HX - 0.6, TABLE_HZ - 0.6, 1.8));
  flatExtrude(rail, 0.14, WOOD, TABLE_Y);
  const pts = chamferShape(TABLE_HX - 0.62, TABLE_HZ - 0.62, 1.8).getPoints(1).map((p) => new THREE.Vector3(p.x, TABLE_Y + 0.08, -p.y));
  scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#e0b24a' })));
  // warm under-rail glow
  const under = chamferShape(TABLE_HX - 0.3, TABLE_HZ - 0.3, 2).getPoints(1).map((p) => new THREE.Vector3(p.x, TABLE_Y - 0.42, -p.y));
  scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(under), new THREE.LineBasicMaterial({ color: '#ffb868' })));
  // turned pedestals
  for (const x of [-9, 9]) {
    for (const [y0, y1, r] of [[0, 0.3, 2.4], [0.3, 0.55, 2.0], [0.55, 1.2, 1.1], [1.2, 2.0, 1.6], [2.0, 2.6, 1.2]]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, y1 - y0, 32), WOOD); m.position.set(x, (y0 + y1) / 2, 0); m.castShadow = true; scene.add(m);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.05, 8, 40), GOLD); ring.rotation.x = Math.PI / 2; ring.position.set(x, 0.3, 0); scene.add(ring);
  }
  // board base: smoky glass slab in a brass frame
  const size = 11 * T + 0.5;
  box(size + 0.5, 0.05, size + 0.5, GOLD, 0, TABLE_Y + 0.08, 0);
  box(size, 0.08, size, std('#06080c', 0.3, 0.3), 0, TABLE_Y + 0.12, 0);
  // right end: roulette wheel + chips, left end: bank terminal plate
  const rc = canvas(512, 512), g = rc.getContext('2d');
  for (let i = 0; i < 37; i++) { g.fillStyle = i === 0 ? '#1a8a3a' : i % 2 ? '#c0271f' : '#111'; g.beginPath(); g.moveTo(256, 256); g.arc(256, 256, 250, (i / 37) * 6.283, ((i + 1) / 37) * 6.283); g.fill(); }
  g.fillStyle = '#5a1f12'; g.beginPath(); g.arc(256, 256, 150, 0, 7); g.fill(); g.fillStyle = '#d4a93c'; g.beginPath(); g.arc(256, 256, 40, 0, 7); g.fill();
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 0.3, 48), [std('#5a1f12', 0.4), new THREE.MeshStandardMaterial({ map: tex(rc), roughness: 0.4 }), std('#5a1f12')]);
  wheel.position.set(13.2, TABLE_Y + 0.2, 0); wheel.castShadow = true; scene.add(wheel);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 6; k++) {
    const chip = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 20), std(['#c0271f', '#222', '#d4a93c', '#1c5fb0'][i], 0.4));
    chip.position.set(11.4 + i * 0.6, TABLE_Y + 0.1 + k * 0.055, 4 + (i % 2) * 0.5); scene.add(chip);
  }
}

// ---------- holo projector ----------
export const holoGroup = new THREE.Group(); scene.add(holoGroup);
export const ceilingGroup = new THREE.Group(); scene.add(ceilingGroup);
function buildProjector() {
  const g = new THREE.Group(); g.position.set(0, 12.8, 0); ceilingGroup.add(g);
  box(2.6, 1.0, 2.6, std('#0d0e14', 0.5, 0.6), 0, 0, 0, g, false);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.12, 12, 32), basic('#ffe45c')); ring.rotation.x = Math.PI / 2; ring.position.y = -0.55; g.add(ring);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.2, 8), std('#222', 0.5, 0.8)); rod.position.y = 1.5; g.add(rod);
  const s = 11 * T / 2, y0 = TILE_Y + 0.1, p0 = new THREE.Vector3(0, 12.2, 0);
  const lines = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) lines.push(p0, new THREE.Vector3(sx * s, y0, sz * s));
  ceilingGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), new THREE.LineBasicMaterial({ color: '#5fd8ff', transparent: true, opacity: 0.35 })));
}

buildRoom(); buildTable(); buildProjector();

// ---------- board ----------
export function layoutTile(i) {
  let gx, gy, rot;
  if (i < 10) { gx = 10 - i; gy = 10; rot = 0; }
  else if (i < 20) { gx = 0; gy = 10 - (i - 10); rot = -Math.PI / 2; }
  else if (i < 30) { gx = i - 20; gy = 0; rot = Math.PI; }
  else { gx = 10; gy = i - 30; rot = Math.PI / 2; }
  return { x: (gx - 5) * T, z: (gy - 5) * T, rot };
}
export const tilePos = (i) => { const l = layoutTile(i); return new THREE.Vector3(l.x, TILE_Y + 0.07, l.z); };
function wrapText(ctx, text, maxW) {
  const lines = []; let line = '';
  for (const w of text.split(' ')) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  lines.push(line); return lines;
}
function tileTexture(tile, i) {
  const c = canvas(256, 256), g = c.getContext('2d');
  g.fillStyle = '#efe8d6'; g.fillRect(0, 0, 256, 256);
  const colored = tile.type === 'prop';
  if (colored) { g.fillStyle = tile.color; g.fillRect(0, 0, 256, 70); }
  else if (['start', 'goto', 'jail', 'parking', 'busticket', 'birthday', 'chance', 'chest'].includes(tile.type)) { g.fillStyle = tile.color; g.fillRect(0, 0, 256, 256); }
  const darkBg = ['start', 'goto', 'jail'].includes(tile.type) || tile.type === 'station' || tile.type === 'utility';
  if (tile.type === 'station' || tile.type === 'utility') { g.fillStyle = tile.color; g.fillRect(0, 0, 256, 256); }
  g.fillStyle = darkBg ? '#fff' : '#111'; g.textAlign = 'center'; g.font = 'bold 36px system-ui, sans-serif';
  const lines = wrapText(g, tile.name, 224);
  const y0 = colored ? 120 : 118 - (lines.length - 1) * 20;
  lines.forEach((l, k) => g.fillText(l, 128, y0 + k * 40));
  if (tile.price) { g.font = '32px system-ui, sans-serif'; g.fillText('$' + tile.price, 128, 235); }
  if (tile.pct) { g.font = '28px system-ui, sans-serif'; g.fillText(tile.pct + '% av Start-peng', 128, 220); }
  g.font = '20px system-ui, sans-serif'; g.fillStyle = '#7778'; g.textAlign = 'left'; g.fillText(String(i), 8, 246);
  return tex(c);
}
export const tileMeshes = [];
function buildBoard() {
  BOARD.forEach((tile, i) => {
    const l = layoutTile(i), side = std('#1a1a1a');
    const m = new THREE.Mesh(new THREE.BoxGeometry(T * 0.97, 0.1, T * 0.97), [side, side, new THREE.MeshStandardMaterial({ map: tileTexture(tile, i), roughness: 0.5 }), side, side, side]);
    m.position.set(l.x, TILE_Y + 0.03, l.z); m.rotation.y = l.rot; m.receiveShadow = true; scene.add(m); tileMeshes.push(m);
  });
  const c = canvas(1024, 256), g = c.getContext('2d');
  g.textAlign = 'center'; g.font = 'bold 120px system-ui'; g.fillStyle = '#ffcf5a'; g.fillText('OLAGLIGT', 512, 120); g.fillStyle = '#7fe0ff'; g.fillText('MONOPOL', 512, 235);
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.75), new THREE.MeshBasicMaterial({ map: tex(c), transparent: true }));
  logo.rotation.x = -Math.PI / 2; logo.position.set(0, TILE_Y + 0.09, -2.6); scene.add(logo);
}
buildBoard();

// ---------- dice ----------
const PIP_FACES = [3, 4, 1, 6, 2, 5];
const FACE_NORMALS = { 3: [1, 0, 0], 4: [-1, 0, 0], 1: [0, 1, 0], 6: [0, -1, 0], 2: [0, 0, 1], 5: [0, 0, -1] };
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
function dieFace(sym, speed) {
  const c = canvas(128, 128), g = c.getContext('2d');
  g.fillStyle = speed ? '#c0271f' : '#fafafa'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = speed ? '#7a140f' : '#bbb'; g.lineWidth = 6; g.strokeRect(3, 3, 122, 122);
  g.fillStyle = speed ? '#fff' : '#111';
  if (typeof sym === 'number' && sym > 0) { for (const [px, py] of PIPS[sym]) { g.beginPath(); g.arc(64 + px * 30, 64 + py * 30, 12, 0, 7); g.fill(); } }
  else if (sym === 'M') { g.font = 'bold 84px serif'; g.textAlign = 'center'; g.fillText('M', 64, 92); g.fillRect(34, 24, 60, 8); g.fillRect(46, 10, 36, 18); }
  else if (sym === 'B') { g.fillRect(24, 40, 80, 40); g.fillStyle = '#c0271f'; g.fillRect(32, 48, 18, 14); g.fillRect(56, 48, 18, 14); g.fillRect(80, 48, 14, 14); g.fillStyle = '#fff'; g.beginPath(); g.arc(44, 86, 9, 0, 7); g.arc(84, 86, 9, 0, 7); g.fill(); }
  return tex(c);
}
const SPEED = [1, 2, 3, 'M', 'B', 0];
const whiteMats = PIP_FACES.map((n) => new THREE.MeshStandardMaterial({ map: dieFace(n, false), roughness: 0.4, emissive: '#fff', emissiveMap: dieFace(n, false), emissiveIntensity: 0.3 }));
const speedMats = PIP_FACES.map((n) => new THREE.MeshStandardMaterial({ map: dieFace(SPEED[n - 1], true), roughness: 0.4, emissive: '#fff', emissiveMap: dieFace(SPEED[n - 1], true), emissiveIntensity: 0.3 }));
const DIE = 0.8;
export const dice = [whiteMats, whiteMats, speedMats].map((mats, k) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(DIE, DIE, DIE), mats);
  m.castShadow = true; m.position.set(-1.6 + k * 1.6, TILE_Y + DIE / 2 + 0.05, 1.5); scene.add(m); return m;
});
dice[2].visible = true;
const faceUpQuat = (v) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...FACE_NORMALS[v]), new THREE.Vector3(0, 1, 0));

// ---------- animation ----------
const tasks = [];
export function tween(ms, fn) {
  return new Promise((resolve) => { const t0 = performance.now(); tasks.push((now) => { const k = Math.min(1, (now - t0) / ms); fn(k); if (k >= 1) { resolve(); return true; } return false; }); });
}
export const ease = (k) => k * k * (3 - 2 * k);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// vals: face values 1..6 per die (speed die uses same 1..6 face index)
export async function animateDice(vals, from, show = [true, true, true]) {
  dice.forEach((d, i) => { d.visible = show[i]; });
  const jobs = vals.map((v, i) => {
    const d = dice[i]; if (!show[i]) return Promise.resolve();
    const f = from.clone().add(new THREE.Vector3(i * 0.6 - 0.6, 0, 0));
    const to = new THREE.Vector3(-1.9 + i * 1.9 + (Math.random() - 0.5) * 0.6, TILE_Y + DIE / 2 + 0.05, 0.6 + (Math.random() - 0.5) * 1.8);
    const axis = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const total = Math.PI * (6 + Math.random() * 4);
    const qFinal = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6.283).multiply(faceUpQuat(v));
    return tween(1300 + i * 180, (k) => {
      const p = f.clone().lerp(to, ease(k));
      p.y = Math.max(to.y, f.y * (1 - k) + to.y * k + Math.sin(k * Math.PI) * 3.2 * (1 - k * 0.3));
      d.position.copy(p);
      d.quaternion.copy(qFinal).premultiply(new THREE.Quaternion().setFromAxisAngle(axis, total * (1 - k) * (1 - k)));
    });
  });
  await Promise.all(jobs);
}

// ---------- seats ----------
export function seatInfo(i) {
  const slot = Math.floor(i / 2), side = i % 2 === 0 ? 1 : -1, x = SLOT_X[slot] ?? 0;
  return { x, side, chair: new THREE.Vector3(x, 0, side * 12.9), cam: new THREE.Vector3(x * 0.85, 6.9, side * 11.2),
    screen: new THREE.Vector3(x, TABLE_Y + 0.12, side * 9.6), tray: new THREE.Vector3(x, TABLE_Y + 0.12, side * 8.35) };
}
function buildChair(x, z, faceAngle, gold = false) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = faceAngle; scene.add(g);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.12, 24), GOLD); m.position.y = 0.06; g.add(m);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.7, 12), GOLD); pole.position.y = 0.9; g.add(pole);
  const seat = box(1.7, 0.3, 1.6, EMERALD, 0, 1.85, 0, g); seat.castShadow = true;
  box(1.8, 0.14, 1.7, WOOD, 0, 1.66, 0, g);
  box(1.7, 2.3, 0.28, EMERALD, 0, 3.15, -0.8, g);
  box(1.9, 0.16, 0.36, WOOD, 0, 4.36, -0.8, g);
  for (const sx of [-0.45, 0, 0.45]) box(0.05, 1.9, 0.05, GOLD, sx, 3.2, -0.64, g, false);
  for (const sx of [-0.95, 0.95]) { box(0.18, 0.14, 1.4, WOOD, sx, 2.65, 0, g); box(0.14, 0.8, 0.14, WOOD, sx, 2.2, 0.55, g); }
  return g;
}
const seatGroup = new THREE.Group(); scene.add(seatGroup);
let bankChair = null;
export function clearSeats() { seatGroup.clear(); }
export function buildSeats(players) {
  seatGroup.clear();
  if (!bankChair) { bankChair = buildChair(-19.8, 0, Math.PI / 2); }
  // banker avatar + terminal
  const banker = new THREE.Group(); banker.position.set(-19.5, 0, 0);
  const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 1.7, 20), std('#d4a93c', 0.4, 0.5)); bt.position.set(0.2, 3.0, 0); banker.add(bt);
  const bh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 16), std('#e8c4a0', 0.7)); bh.position.set(0.2, 4.2, 0); banker.add(bh);
  scene.add(banker); seatGroup.add(banker);
  players.forEach((p, i) => {
    const s = seatInfo(i);
    const chair = buildChair(s.x, s.chair.z, s.side > 0 ? Math.PI : 0); seatGroup.add(chair);
    const av = new THREE.Group(); av.position.set(s.x, 0, s.chair.z - s.side * 0.2);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 1.7, 20), std(p.color, 0.6)); torso.position.y = 3.0; torso.castShadow = true;
    const hd = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 20), std('#e8c4a0', 0.7)); hd.position.y = 4.2; hd.castShadow = true;
    av.add(torso, hd); seatGroup.add(av); p.avatar = av;
    // screen recessed in the table edge
    const c = canvas(512, 256); const t = tex(c);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), new THREE.MeshBasicMaterial({ map: t }));
    scr.rotation.x = -Math.PI / 2; scr.rotation.z = s.side > 0 ? 0 : Math.PI; scr.position.copy(s.screen); scr.position.y += 0.01; scr.rotation.y = 0;
    scene.add(scr); seatGroup.add(scr);
    const frame = box(2.8, 0.05, 1.5, GOLD, s.screen.x, s.screen.y - 0.05, s.screen.z, seatGroup, false);
    p.screen = { canvas: c, tex: t };
    // credit card on the tray
    p.cardHome = s.tray.clone();
    const cc = canvas(512, 320), g = cc.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 512, 320); gr.addColorStop(0, '#111'); gr.addColorStop(1, p.color); g.fillStyle = gr; g.fillRect(0, 0, 512, 320);
    g.fillStyle = '#d4a93c'; g.font = 'bold 34px system-ui'; g.fillText('OLAGLIGT BANK', 28, 60); g.fillRect(28, 110, 80, 58);
    g.fillStyle = '#fff'; g.font = '30px monospace'; g.fillText('•••• •••• •••• ' + String(1000 + i * 137).slice(-4), 28, 240); g.font = 'bold 30px system-ui'; g.fillText(p.name.toUpperCase(), 28, 290);
    const side = new THREE.MeshStandardMaterial({ color: '#222' });
    const card = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.03, 0.7), [side, side, new THREE.MeshStandardMaterial({ map: tex(cc), roughness: 0.3, metalness: 0.2 }), side, side, side]);
    card.position.copy(p.cardHome); card.rotation.y = s.side > 0 ? 0 : Math.PI; card.castShadow = true; scene.add(card); seatGroup.add(card); p.card = card;
    p.seat = s;
  });
}
export function entityPos(e, players) {
  if (e === 'bank') return BANK_POS.clone();
  if (e === 'pot') return new THREE.Vector3(0, TILE_Y + 0.4, 0);
  return players[e].cardHome.clone();
}
// card flies from payer's tray to payee, then home
export async function swipeCard(from, to, players) {
  const p = typeof from === 'number' ? players[from] : null;
  const card = p ? p.card : null; if (!card) { await sleep(250); return; }
  const a = card.position.clone(), b = entityPos(to, players);
  b.y = TABLE_Y + 0.3;
  await tween(380, (k) => { card.position.lerpVectors(a, b, ease(k)); card.position.y += Math.sin(k * Math.PI) * 1.2; });
  await tween(380, (k) => { card.position.lerpVectors(b, a, ease(k)); card.position.y += Math.sin(k * Math.PI) * 1.2; });
}
export function drawScreen(p, info) {
  const g = p.screen.canvas.getContext('2d');
  g.fillStyle = '#0f0d0b'; g.fillRect(0, 0, 512, 256);
  g.fillStyle = p.color; g.fillRect(0, 0, 22, 256);
  g.fillStyle = '#ede6d6'; g.font = 'bold 34px system-ui'; g.fillText(p.name.toUpperCase(), 44, 52);
  g.fillStyle = p.alive ? '#e8c877' : '#a33'; g.font = 'bold 80px system-ui'; g.fillText(p.alive ? '$' + p.money.toLocaleString('sv-SE') : 'UTE', 44, 150);
  g.fillStyle = '#9b9486'; g.font = '28px system-ui'; g.fillText(info, 44, 205);
  g.fillStyle = '#6b6558'; g.font = '22px system-ui'; g.fillText('OLAGLIGT BANK', 44, 240);
  p.screen.tex.needsUpdate = true;
}
// Bank screen: pot + total paid out
const bankCanvas = canvas(512, 256), bankTex = tex(bankCanvas);
const bankPlate = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), new THREE.MeshBasicMaterial({ map: bankTex }));
bankPlate.rotation.x = -Math.PI / 2; bankPlate.rotation.z = -Math.PI / 2; bankPlate.position.set(-14.4, TABLE_Y + 0.13, 0); scene.add(bankPlate);
box(2.8, 0.05, 1.5, GOLD, -14.4, TABLE_Y + 0.08, 0, scene, false).rotation.y = Math.PI / 2;
export function drawBank(pot, paid) {
  const g = bankCanvas.getContext('2d');
  g.fillStyle = '#0f0d0b'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#d4a93c'; g.fillRect(0, 0, 512, 22);
  g.fillStyle = '#ede6d6'; g.font = 'bold 40px system-ui'; g.fillText('BANKEN', 36, 78);
  g.fillStyle = '#e8c877'; g.font = '34px system-ui'; g.fillText('Pott: $' + pot.toLocaleString('sv-SE'), 36, 140);
  g.fillStyle = '#9b9486'; g.font = '28px system-ui'; g.fillText('Utbetalt: $' + paid.toLocaleString('sv-SE'), 36, 190);
  bankTex.needsUpdate = true;
}
drawBank(0, 0);

// ---------- tokens & holo markers ----------
export const tokenGroup = new THREE.Group(); scene.add(tokenGroup);
export function makeToken(color) {
  const tok = new THREE.Group();
  const mat = std(color, 0.3, 0.3);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.14, 24), mat);
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 24), mat); body.position.y = 0.32;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 16), mat); head.position.y = 0.66;
  [base, body, head].forEach((m) => { m.castShadow = true; tok.add(m); });
  tokenGroup.add(tok); return tok;
}
const holoMarks = [];
export function setHolo(i, color, mortgaged) {
  if (holoMarks[i]) { holoGroup.remove(holoMarks[i]); holoMarks[i] = null; }
  if (color == null) return;
  const l = layoutTile(i);
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.9, 0.55), new THREE.MeshBasicMaterial({ color: mortgaged ? '#888888' : color, transparent: true, opacity: mortgaged ? 0.25 : 0.5, depthWrite: false }));
  m.position.set(l.x * 0.86, TILE_Y + 0.7, l.z * 0.86);
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: '#d8f6ff' })); m.add(e);
  holoGroup.add(m); holoMarks[i] = m;
}
export function spinHolo(t) { holoMarks.forEach((m) => { if (m) m.position.y = TILE_Y + 0.7 + Math.sin(t * 1.5 + m.position.x) * 0.05; }); }

// ---------- cameras ----------
export const camState = { mode: 'seat', viewer: 0, nPlayers: 2, mouse: { x: 0, y: 0 } };
addEventListener('pointermove', (e) => { camState.mouse.x = e.clientX / innerWidth - 0.5; camState.mouse.y = e.clientY / innerHeight - 0.5; });
const camPos = new THREE.Vector3(0, 14, 26), camLook = new THREE.Vector3(0, TABLE_Y, 0);
const wantPos = camPos.clone(), wantLook = camLook.clone();
camera.position.copy(camPos); camera.lookAt(camLook);
export function setCamMode(m) {
  camState.mode = m; controls.enabled = m === 'free';
  if (m === 'free') controls.target.copy(camLook);
}
export function frame(now, dt) {
  for (let i = tasks.length - 1; i >= 0; i--) if (tasks[i](now)) tasks.splice(i, 1);
  spinHolo(now / 1000);
  const { mode, viewer, mouse } = camState;
  ceilingGroup.visible = mode !== 'top';
  if (mode === 'free') { controls.update(); camPos.copy(camera.position); camLook.copy(controls.target); }
  else {
    const s = seatInfo(viewer);
    if (mode === 'top') { wantPos.set(s.x * 0.02, 19, s.side * 0.4); wantLook.set(0, TABLE_Y, 0); }
    else if (mode === 'seat') { wantPos.copy(s.cam); wantLook.set(mouse.x * 4, TABLE_Y, mouse.y * 2); }
    else if (mode === 'bank') { wantPos.set(-12, 9, 0); wantLook.set(0, TABLE_Y, 0); }
    const f = 1 - Math.exp(-dt * 3);
    camPos.lerp(wantPos, f); camLook.lerp(wantLook, f);
    camera.position.copy(camPos);
    if (mode === 'top') camera.up.set(0, 0, -s.side); else camera.up.set(0, 1, 0);
    camera.lookAt(camLook);
  }
  renderer.render(scene, camera);
}
