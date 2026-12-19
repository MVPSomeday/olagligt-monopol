import * as THREE from 'three';
import { OrbitControls } from '/vendor/three/examples/jsm/controls/OrbitControls.js';
import { BOARD, START_MONEY, PASS_START_BONUS } from './board.js';

// ---------- constants ----------
const T = 1.3;            // tile size
const TABLE_Y = 3;        // table top height
const TILE_Y = TABLE_Y + 0.1;
const COLORS = ['#e63946', '#2a9df4', '#f4c430', '#3ddc84', '#b05cff', '#ff8c42'];
const $ = (id) => document.getElementById(id);

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#07070d');
scene.fog = new THREE.Fog('#07070d', 30, 70);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 200);
camera.position.set(0, 12, 22);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, TABLE_Y, 0);
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 4;
controls.maxDistance = 40;
controls.enabled = false;

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const std = (color, rough = 0.7, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
function box(w, h, d, mat, x, y, z, parent = scene) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

// ---------- room ----------
function buildRoom() {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), std('#14141c', 0.9));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  // rug
  const rug = new THREE.Mesh(new THREE.CircleGeometry(19, 64), std('#2a1530', 1));
  rug.rotation.x = -Math.PI / 2; rug.position.y = 0.01; rug.receiveShadow = true;
  scene.add(rug);
  const ring = new THREE.Mesh(new THREE.RingGeometry(18, 18.5, 64), new THREE.MeshBasicMaterial({ color: '#ff2fa0' }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02;
  scene.add(ring);

  // walls + ceiling
  const wallMat = std('#1b1b2b', 0.95);
  const S = 30, H = 20;
  box(2 * S, H, 0.5, wallMat, 0, H / 2, -S);
  box(2 * S, H, 0.5, wallMat, 0, H / 2, S);
  box(0.5, H, 2 * S, wallMat, -S, H / 2, 0);
  box(0.5, H, 2 * S, wallMat, S, H / 2, 0);
  box(2 * S, 0.5, 2 * S, std('#101018', 1), 0, H, 0);
  // neon strips on walls
  const neon = (c) => new THREE.MeshBasicMaterial({ color: c });
  box(2 * S - 1, 0.15, 0.1, neon('#00e5ff'), 0, 9, -S + 0.35);
  box(2 * S - 1, 0.15, 0.1, neon('#ff2fa0'), 0, 7.5, -S + 0.35);
  box(0.1, 0.15, 2 * S - 1, neon('#ff2fa0'), -S + 0.35, 9, 0);
  box(0.1, 0.15, 2 * S - 1, neon('#00e5ff'), S - 0.35, 9, 0);
  box(2 * S - 1, 0.15, 0.1, neon('#00e5ff'), 0, 9, S - 0.35);

  // table: round top, central pillar
  const top = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 0.25, 64), std('#5a3a22', 0.5, 0.1));
  top.position.y = TABLE_Y - 0.13; top.castShadow = top.receiveShadow = true;
  scene.add(top);
  const felt = new THREE.Mesh(new THREE.CylinderGeometry(10.4, 10.4, 0.04, 64), std('#12452c', 1));
  felt.position.y = TABLE_Y - 0.0; felt.receiveShadow = true;
  scene.add(felt);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.4, TABLE_Y - 0.3, 24), std('#3b2616', 0.6));
  pillar.position.y = (TABLE_Y - 0.3) / 2; pillar.castShadow = true;
  scene.add(pillar);

  // lights
  scene.add(new THREE.AmbientLight('#8a8aff', 0.45));
  scene.add(new THREE.HemisphereLight('#aab0ff', '#201020', 0.35));
  const lamp = new THREE.SpotLight('#fff1d6', 900, 60, Math.PI / 4, 0.5, 1.6);
  lamp.position.set(0, 17, 0);
  lamp.target.position.set(0, TABLE_Y, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  scene.add(lamp, lamp.target);
  const l1 = new THREE.PointLight('#00e5ff', 200, 40); l1.position.set(-22, 8, -22);
  const l2 = new THREE.PointLight('#ff2fa0', 200, 40); l2.position.set(22, 8, 22);
  scene.add(l1, l2);
}
buildRoom();

// ---------- board ----------
function layoutTile(i) {
  let gx, gy, rot;
  if (i < 10) { gx = 10 - i; gy = 10; rot = 0; }
  else if (i < 20) { gx = 0; gy = 10 - (i - 10); rot = -Math.PI / 2; }
  else if (i < 30) { gx = i - 20; gy = 0; rot = Math.PI; }
  else { gx = 10; gy = i - 30; rot = Math.PI / 2; }
  return { x: (gx - 5) * T, z: (gy - 5) * T, rot };
}
const tilePos = (i) => { const l = layoutTile(i); return new THREE.Vector3(l.x, TILE_Y, l.z); };

function wrapText(ctx, text, maxW) {
  const lines = []; let line = '';
  for (const w of text.split(' ')) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  lines.push(line);
  return lines;
}
function tileTexture(tile, i) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f1ead8'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = tile.color;
  if (tile.type === 'property') g.fillRect(0, 176, 256, 80); else g.fillRect(0, 0, 256, 256);
  const dark = ['start', 'goto', 'jail'].includes(tile.type) || tile.color === '#333333';
  g.fillStyle = tile.type === 'property' && tile.color !== '#333333' ? '#111' : (dark ? '#fff' : '#111');
  if (tile.type === 'property' && tile.color === '#333333') g.fillStyle = '#fff';
  g.font = 'bold 38px system-ui, sans-serif'; g.textAlign = 'center';
  const lines = wrapText(g, tile.name, 220);
  const y0 = tile.type === 'property' ? 70 : 118 - (lines.length - 1) * 20;
  lines.forEach((l, k) => g.fillText(l, 128, y0 + k * 42));
  if (tile.type === 'property') {
    g.font = '30px system-ui, sans-serif'; g.fillStyle = tile.color === '#333333' ? '#fff' : '#111';
    g.fillText('$' + tile.price, 128, 238);
  }
  g.font = '20px system-ui, sans-serif'; g.fillStyle = '#7774'; g.textAlign = 'left'; g.fillText(String(i), 8, 24);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}
const tileMeshes = [];
function buildBoard() {
  const size = 11 * T + 0.5;
  box(size, 0.1, size, std('#0e2a1c', 1), 0, TABLE_Y + 0.05, 0);
  BOARD.forEach((tile, i) => {
    const l = layoutTile(i);
    const side = std('#222');
    const mats = [side, side, new THREE.MeshStandardMaterial({ map: tileTexture(tile, i), roughness: 0.6 }), side, side, side];
    const m = new THREE.Mesh(new THREE.BoxGeometry(T * 0.97, 0.1, T * 0.97), mats);
    m.position.set(l.x, TILE_Y - 0.05 + 0.05, l.z);
    m.rotation.y = l.rot; m.receiveShadow = true;
    scene.add(m); tileMeshes.push(m);
  });
  // centre logo
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const g = c.getContext('2d'); g.clearRect(0, 0, 1024, 256);
  g.fillStyle = '#ff2fa0'; g.font = 'bold 120px system-ui'; g.textAlign = 'center'; g.fillText('OLAGLIGT', 512, 120);
  g.fillStyle = '#00e5ff'; g.fillText('MONOPOL', 512, 235);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.75), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  logo.rotation.x = -Math.PI / 2; logo.position.set(0, TILE_Y + 0.01, -2.6);
  scene.add(logo);
}
buildBoard();

// ---------- dice ----------
const PIP_FACES = [3, 4, 1, 6, 2, 5]; // +x,-x,+y,-y,+z,-z (opposites sum to 7)
const FACE_NORMALS = { 3: [1, 0, 0], 4: [-1, 0, 0], 1: [0, 1, 0], 6: [0, -1, 0], 2: [0, 0, 1], 5: [0, 0, -1] };
function pipTexture(n) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#fafafa'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#bbb'; g.lineWidth = 6; g.strokeRect(3, 3, 122, 122);
  const P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
  g.fillStyle = n === 1 ? '#d6342c' : '#111';
  for (const [px, py] of P[n]) { g.beginPath(); g.arc(64 + px * 30, 64 + py * 30, n === 1 ? 17 : 12, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const pipMats = PIP_FACES.map((n) => new THREE.MeshStandardMaterial({ map: pipTexture(n), roughness: 0.4, emissive: "#ffffff", emissiveMap: pipTexture(n), emissiveIntensity: 0.35 }));
const DIE = 0.8;
const dice = [0, 1].map((k) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(DIE, DIE, DIE), pipMats);
  m.castShadow = true; m.position.set(-1 + k * 2, TILE_Y + DIE / 2, 1.2);
  scene.add(m); return m;
});
function faceUpQuat(v) {
  const n = new THREE.Vector3(...FACE_NORMALS[v]);
  return new THREE.Quaternion().setFromUnitVectors(n, new THREE.Vector3(0, 1, 0));
}

// ---------- animation helpers ----------
const tasks = [];
function tween(ms, fn) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    tasks.push((now) => {
      const k = Math.min(1, (now - t0) / ms);
      fn(k);
      if (k >= 1) { resolve(); return true; }
      return false;
    });
  });
}
const ease = (k) => k * k * (3 - 2 * k);

async function animateDice(vals, fromPos) {
  const jobs = dice.map((d, i) => {
    const from = fromPos.clone().add(new THREE.Vector3(i * 0.6 - 0.3, 0, 0));
    const to = new THREE.Vector3(-1.2 + i * 2.4 + (Math.random() - 0.5) * 0.8, TILE_Y + DIE / 2, 0.8 + (Math.random() - 0.5) * 1.6);
    const axis = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const total = Math.PI * (6 + Math.random() * 4);
    const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2);
    const qFinal = yaw.multiply(faceUpQuat(vals[i]));
    const dur = 1300 + i * 200;
    return tween(dur, (k) => {
      const p = from.clone().lerp(to, ease(k));
      p.y = Math.max(to.y, from.y * (1 - k) + to.y * k + Math.sin(k * Math.PI) * 3.2 * (1 - k * 0.3));
      d.position.copy(p);
      const spin = new THREE.Quaternion().setFromAxisAngle(axis, total * (1 - k) * (1 - k));
      d.quaternion.copy(qFinal).premultiply(spin);
    });
  });
  await Promise.all(jobs);
}

// ---------- players & tokens ----------
let players = [];
let cur = 0;
let camMode = 'seat';
let phase = 'setup'; // setup | roll | moving | act | over
let owners = new Array(BOARD.length).fill(null);
const ownerMarks = [];
const tokenGroup = new THREE.Group(); scene.add(tokenGroup);
const seatGroup = new THREE.Group(); scene.add(seatGroup);
const SEAT_R = 13.5;
const seatAngle = (i, n) => Math.PI / 2 + (i * Math.PI * 2) / n;

function tokenOffset(i, n) {
  const a = (i / Math.max(n, 1)) * Math.PI * 2;
  return new THREE.Vector3(Math.cos(a) * 0.28, 0, Math.sin(a) * 0.28);
}
function tokenPos(p, tileIdx) {
  return tilePos(tileIdx).add(tokenOffset(p.index, players.length)).add(new THREE.Vector3(0, 0.05, 0));
}

function buildPlayers(names) {
  tokenGroup.clear(); seatGroup.clear();
  ownerMarks.forEach((m) => scene.remove(m)); ownerMarks.length = 0;
  players = names.map((name, i) => ({ index: i, name, color: COLORS[i], pos: 0, money: START_MONEY, skip: 0, alive: true }));
  const n = players.length;
  players.forEach((p, i) => {
    // token
    const tok = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.14, 24), std(p.color, 0.3, 0.3));
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 24), std(p.color, 0.3, 0.3));
    body.position.y = 0.32;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 16), std(p.color, 0.3, 0.3));
    head.position.y = 0.66;
    [base, body, head].forEach((m) => { m.castShadow = true; tok.add(m); });
    tok.position.copy(tokenPos(p, 0));
    tokenGroup.add(tok); p.token = tok;
    // chair + avatar
    const a = seatAngle(i, n);
    const seat = new THREE.Group();
    seat.position.set(Math.cos(a) * SEAT_R, 0, Math.sin(a) * SEAT_R);
    seat.rotation.y = -a + Math.PI / 2 + Math.PI; // local +z faces centre
    const wood = std('#3a2a20', 0.6);
    box(1.8, 0.2, 1.8, wood, 0, 1.9, 0, seat);
    box(1.8, 2.2, 0.2, wood, 0, 3.0, 0.9, seat);
    [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]].forEach(([x, z]) => box(0.18, 1.8, 0.18, wood, x, 0.9, z, seat));
    const av = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 1.7, 20), std(p.color, 0.6));
    torso.position.y = 3.0 + 0.0; torso.position.z = 0.25; torso.castShadow = true;
    const hd = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 20), std('#e8c4a0', 0.7));
    hd.position.set(0, 4.2, 0.25); hd.castShadow = true;
    av.add(torso, hd);
    seat.add(av); p.avatar = av; p.head = hd;
    seatGroup.add(seat);
  });
  owners = new Array(BOARD.length).fill(null);
}

function updateOwnerMark(i) {
  if (ownerMarks[i]) { scene.remove(ownerMarks[i]); ownerMarks[i] = null; }
  if (owners[i] == null) return;
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.4), std(players[owners[i]].color, 0.3, 0.2));
  const l = layoutTile(i);
  m.position.set(l.x * 0.82, TILE_Y + 0.1, l.z * 0.82);
  m.castShadow = true;
  scene.add(m); ownerMarks[i] = m;
}

// ---------- cameras ----------
const camPos = new THREE.Vector3(0, 12, 22), camLook = new THREE.Vector3(0, TABLE_Y, 0);
const wantPos = camPos.clone(), wantLook = camLook.clone();
const mouse = { x: 0, y: 0 };
addEventListener('pointermove', (e) => { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5; });

function setCamMode(m) {
  camMode = m;
  controls.enabled = m === 'free';
  document.querySelectorAll('#cams button').forEach((b) => b.classList.toggle('on', b.dataset.cam === m));
  if (m === 'free') { controls.target.copy(camLook); }
  refreshSeatVisibility();
}
function refreshSeatVisibility() {
  players.forEach((p, i) => { p.avatar.visible = !(camMode === 'seat' && i === cur); });
}
function updateCamTargets() {
  if (camMode === 'top') {
    const a = seatAngle(cur, Math.max(players.length, 1));
    wantPos.set(Math.cos(a) * 0.3, 15.5, Math.sin(a) * 0.3); wantLook.set(0, TABLE_Y, 0);
  } else if (camMode === 'seat' && players.length) {
    const a = seatAngle(cur, players.length);
    wantPos.set(Math.cos(a) * 10.6, 6.6, Math.sin(a) * 10.6);
    wantLook.set(Math.cos(a) * -1.5 + mouse.x * 3, TABLE_Y, Math.sin(a) * -1.5 + mouse.y * 2);
  }
}
document.querySelectorAll('#cams button').forEach((b) => b.addEventListener('click', () => setCamMode(b.dataset.cam)));

// ---------- HUD ----------
const msg = (t) => { $('msg').textContent = t; };
function renderPlayers() {
  $('players').innerHTML = '';
  players.forEach((p, i) => {
    const d = document.createElement('div');
    d.className = 'pl' + (i === cur ? ' cur' : '');
    d.style.borderColor = p.color;
    const props = owners.filter((o) => o === i).length;
    d.textContent = `${p.name}: $${p.money} · ${props} fastigheter` + (p.alive ? '' : ' (ute)') + (p.skip ? ' (fängelse)' : '');
    $('players').appendChild(d);
  });
}
function setButtons(roll, buy, end) {
  $('roll').disabled = !roll; $('buy').hidden = !buy; $('end').hidden = !end;
}

// ---------- game flow ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rollDice() {
  if (phase !== 'roll') return;
  phase = 'moving'; setButtons(false, false, false);
  const p = players[cur];
  const vals = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
  const a = seatAngle(cur, players.length);
  msg(`${p.name} kastar…`);
  await animateDice(vals, new THREE.Vector3(Math.cos(a) * 7, TILE_Y + 2.2, Math.sin(a) * 7));
  const steps = vals[0] + vals[1];
  msg(`${p.name} slog ${vals[0]} + ${vals[1]} = ${steps}`);
  await sleep(500);
  await moveToken(p, steps);
  await landOn(p);
}

async function moveToken(p, steps) {
  for (let s = 0; s < steps; s++) {
    const next = (p.pos + 1) % BOARD.length;
    await hop(p, p.pos, next);
    p.pos = next;
    if (next === 0) { p.money += PASS_START_BONUS; renderPlayers(); msg(`${p.name} passerar Start: +$${PASS_START_BONUS}`); }
  }
}
function hop(p, from, to) {
  const a = tokenPos(p, from), b = tokenPos(p, to);
  return tween(260, (k) => {
    p.token.position.lerpVectors(a, b, k);
    p.token.position.y += Math.sin(k * Math.PI) * 0.6;
  });
}
async function teleport(p, to) {
  const a = p.token.position.clone(), b = tokenPos(p, to);
  await tween(700, (k) => { p.token.position.lerpVectors(a, b, ease(k)); p.token.position.y += Math.sin(k * Math.PI) * 3; });
  p.pos = to;
}

const EVENTS = [
  ['Du hittar en plånbok på gatan.', 100], ['Polisen gör razzia. Böter!', -100],
  ['En kompis betalar tillbaka en skuld.', 50], ['Du köper rundor till alla på baren.', -75],
  ['Svartjobb som gick bra.', 150], ['Din bil blir bärgad.', -60],
];

async function landOn(p) {
  const t = BOARD[p.pos];
  let canBuy = false;
  if (t.type === 'property') {
    const o = owners[p.pos];
    if (o == null) { canBuy = p.money >= t.price; msg(`${p.name} landar på ${t.name} ($${t.price}).` + (canBuy ? ' Köpa?' : ' Inte råd.')); }
    else if (o === p.index) msg(`${p.name} äger redan ${t.name}.`);
    else { const rent = Math.round(t.price / 5); p.money -= rent; players[o].money += rent; msg(`${p.name} betalar $${rent} i hyra till ${players[o].name}.`); }
  } else if (t.type === 'event') {
    if (t.amount) { p.money += t.amount; msg(`${t.name}: ${t.amount < 0 ? 'betala' : 'få'} $${Math.abs(t.amount)}.`); }
    else { const [txt, amt] = EVENTS[Math.floor(Math.random() * EVENTS.length)]; p.money += amt; msg(`Händelse: ${txt} (${amt > 0 ? '+' : ''}$${amt})`); }
  } else if (t.type === 'goto') {
    msg(`${p.name} åker i fängelse!`); await sleep(600); await teleport(p, 10); p.skip = 1;
  } else msg(`${p.name} är på ${t.name}.`);
  renderPlayers();
  if (p.money < 0) { await bankrupt(p); return endTurn(); }
  phase = 'act'; setButtons(false, canBuy, true);
}

async function bankrupt(p) {
  msg(`${p.name} är pank och åker ur spelet!`);
  p.alive = false; p.token.visible = false; p.avatar.visible = false;
  owners.forEach((o, i) => { if (o === p.index) { owners[i] = null; updateOwnerMark(i); } });
  renderPlayers(); await sleep(1500);
}

function buy() {
  if (phase !== 'act') return;
  const p = players[cur], t = BOARD[p.pos];
  if (t.type !== 'property' || owners[p.pos] != null || p.money < t.price) return;
  p.money -= t.price; owners[p.pos] = cur; updateOwnerMark(p.pos);
  msg(`${p.name} köpte ${t.name} för $${t.price}.`);
  $('buy').hidden = true; renderPlayers();
}

function endTurn() {
  if (phase !== 'act' && phase !== 'moving') return;
  const alive = players.filter((p) => p.alive);
  if (alive.length <= 1) {
    phase = 'over'; setButtons(false, false, false);
    msg(`${alive[0].name} vinner! 🎉 (ladda om sidan för nytt spel)`); return;
  }
  do { cur = (cur + 1) % players.length; } while (!players[cur].alive);
  renderPlayers(); refreshSeatVisibility();
  const p = players[cur];
  if (p.skip > 0) { p.skip--; msg(`${p.name} sitter i fängelse och hoppar över sin tur.`); phase = 'moving'; setButtons(false, false, false); setTimeout(() => { phase = 'act'; endTurn(); }, 1800); return; }
  phase = 'roll'; setButtons(true, false, false);
  msg(`${p.name}s tur. Kasta tärningarna!`);
}

$('roll').addEventListener('click', rollDice);
$('buy').addEventListener('click', buy);
$('end').addEventListener('click', endTurn);
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') { e.preventDefault(); if (phase === 'roll') rollDice(); else if (phase === 'act') endTurn(); }
  if (e.key === '1') setCamMode('seat');
  if (e.key === '2') setCamMode('top');
  if (e.key === '3') setCamMode('free');
  if (e.key.toLowerCase() === 'b') buy();
});

// ---------- setup screen ----------
const nameBox = $('names');
for (let i = 0; i < 6; i++) {
  const inp = document.createElement('input');
  inp.placeholder = `Spelare ${i + 1}`; inp.maxLength = 16;
  if (i < 2) inp.value = i === 0 ? 'Benjamin' : 'Kompis';
  nameBox.appendChild(inp);
}
$('go').addEventListener('click', () => {
  const names = [...nameBox.querySelectorAll('input')].map((i) => i.value.trim().replace(/[<>]/g, '')).filter(Boolean);
  if (names.length < 2) { alert('Minst två spelare.'); return; }
  $('setup').style.display = 'none';
  buildPlayers(names);
  cur = 0; phase = 'roll';
  setCamMode('seat'); renderPlayers(); setButtons(true, false, false);
  msg(`${players[0].name}s tur. Kasta tärningarna!`);
});

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  for (let i = tasks.length - 1; i >= 0; i--) if (tasks[i](now)) tasks.splice(i, 1);
  if (camMode === 'free') {
    controls.update();
    camPos.copy(camera.position); camLook.copy(controls.target);
  } else {
    updateCamTargets();
    const f = 1 - Math.exp(-dt * 3);
    camPos.lerp(wantPos, f); camLook.lerp(wantLook, f);
    camera.position.copy(camPos);
    if (camMode === 'top' && players.length) { const a = seatAngle(cur, players.length); camera.up.set(-Math.cos(a), 0, -Math.sin(a)); } else camera.up.set(0, 1, 0);
    camera.lookAt(camLook);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// initial overview before start
camPos.set(0, 14, 24); camera.position.copy(camPos); camera.lookAt(camLook);
window.__game = { get players() { return players; }, setCamMode, rollDice };
