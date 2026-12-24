// The room: penthouse, night city, the long rosewood table with its glass screens, chairs, light bars and the
// ceiling projector. Everything is placed in table cells (see boards.js); at() turns a cell into a world position.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SCREENS, paintBoard } from './boards.js';
import { makeCanvas } from './art.js';

export { THREE };
export const TY = 8.5;               // height of the felt
export const SY = TY + 0.22;         // height of the glass screens
const CX = 43, CZ = 15;
export const at = (x, y, h = SY) => new THREE.Vector3(x - CX, h, y - CZ);
export const cellOf = (v) => [v.x + CX, v.z + CZ];

export const SEAT_X = [4, 14, 24, 34, 44];
const EDGE_N = -7.5, EDGE_S = 25;
// Seat i alternates sides so that small games sit face to face.
export function seatSpot(i) {
  const order = [2, 1, 3, 0, 4];
  const x = SEAT_X[order[Math.floor(i / 2) % 5]];
  const south = i % 2 === 0;
  return { x, y: south ? EDGE_S : EDGE_N, dir: south ? 1 : -1, tray: [x, south ? 19.9 : -2.4], screen: [x, south ? 22.7 : -5.2] };
}
export const BANK_SPOT = { x: -5.5, y: 8.5 };

export function createStage(canvasEl, quality) {
  const renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: quality !== 'low', powerPreference: 'high-performance' });
  const Q = { high: { px: 2, shadow: 2048, board: 3072, mirror: 0.75, bloom: true }, medium: { px: 1.5, shadow: 1024, board: 2048, mirror: 0, bloom: false }, low: { px: 1, shadow: 0, board: 1536, mirror: 0, bloom: false } }[quality];
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.px));
  renderer.shadowMap.enabled = Q.shadow > 0;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.92;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#05060c');
  scene.fog = new THREE.Fog('#080a14', 130, 420);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.3, 700);
  camera.position.set(0, 60, 80);

  const tex = (c, repeat) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
    return t;
  };

  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ---------------------------------------------------------------- materials
  function woodCanvas() {
    const c = makeCanvas(1024, 256), g = c.getContext('2d');
    const base = g.createLinearGradient(0, 0, 0, 256);
    base.addColorStop(0, '#6e2412'); base.addColorStop(0.5, '#7d2c16'); base.addColorStop(1, '#65200f');
    g.fillStyle = base; g.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 420; i++) {
      const y = rnd() * 256, dark = rnd() < 0.72;
      g.strokeStyle = dark ? `rgba(28,6,2,${0.08 + rnd() * 0.3})` : `rgba(205,96,48,${0.05 + rnd() * 0.16})`;
      g.lineWidth = 0.6 + rnd() * 3.4;
      const w = (rnd() - 0.5) * 26;
      g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(340, y + w, 680, y - w, 1024, y); g.stroke();
    }
    return c;
  }
  const woodMap = tex(woodCanvas(), [0.09, 0.35]);
  const M = {
    wood: new THREE.MeshStandardMaterial({ map: woodMap, roughness: 0.28, metalness: 0.05, envMapIntensity: 0.9 }),
    gold: new THREE.MeshStandardMaterial({ color: '#d9a93f', roughness: 0.24, metalness: 1, envMapIntensity: 1.5 }),
    emerald: new THREE.MeshStandardMaterial({ color: '#0d5a3b', roughness: 0.55, envMapIntensity: 0.6 }),
    black: new THREE.MeshStandardMaterial({ color: '#0b0c10', roughness: 0.35, metalness: 0.7 }),
    glow: new THREE.MeshBasicMaterial({ color: '#ffd49a' }),
    dark: new THREE.MeshStandardMaterial({ color: '#0a0a0e', roughness: 0.9 }),
  };
  function feltCanvas() {
    const c = makeCanvas(512, 512), g = c.getContext('2d');
    g.fillStyle = '#124a31'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 26000; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.06)'; g.fillRect(rnd() * 512, rnd() * 512, 1.6, 1.6); }
    return c;
  }
  M.felt = new THREE.MeshStandardMaterial({ map: tex(feltCanvas(), [0.1, 0.1]), roughness: 0.95, envMapIntensity: 0.25 });

  // Reflections for gold, wood and glass: a tiny dark room with warm strips.
  {
    const env = new THREE.Scene();
    env.background = new THREE.Color('#0b0d16');
    const lightBox = (w, h, d, x, y, z, color, k) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) })); m.position.set(x, y, z); env.add(m); };
    lightBox(16, 0.4, 0.8, 0, 6, -6, '#ffd9a0', 9); lightBox(16, 0.4, 0.8, 0, 6, 6, '#ffd9a0', 9);
    lightBox(0.8, 0.4, 12, -8, 6, 0, '#ff9ad0', 5); lightBox(0.8, 0.4, 12, 8, 6, 0, '#a8e6ff', 5);
    lightBox(6, 0.3, 4, 0, 7.5, 0, '#fff1d8', 7); lightBox(18, 5, 0.2, 0, 1, -10, '#26304e', 1.6); lightBox(18, 5, 0.2, 0, 1, 10, '#26304e', 1.6);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(env, 0.03).texture;
    pm.dispose();
  }

  // ---------------------------------------------------------------- helpers
  const add = (geo, mat, opts = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = !!opts.cast; m.receiveShadow = opts.receive !== false;
    (opts.parent || scene).add(m);
    return m;
  };
  const boxAt = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const merged = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
  // Move every edge of a polygon inwards by d (negative: outwards).
  function inset(pts, d) {
    const n = pts.length;
    return pts.map((p, i) => {
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
      const n1 = norm(p[0] - a[0], p[1] - a[1]), n2 = norm(b[0] - p[0], b[1] - p[1]);
      const k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
      return [p[0] - ((n1[1] + n2[1]) * d) / k, p[1] + ((n1[0] + n2[0]) * d) / k];
    });
  }
  const norm = (x, y) => { const l = Math.hypot(x, y); return [x / l, y / l]; };
  const shapeOf = (pts) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x - CX, -(y - CZ))));
  function slab(pts, y, depth, mat, hole, opts) {
    const s = shapeOf(pts);
    if (hole) s.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x - CX, -(z - CZ)))));
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
    g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
    return add(g, mat, { cast: true, ...opts });
  }

  // ---------------------------------------------------------------- the night city
  const RX = 92, RZ = 66, RH = 46; // half width, half depth and height of the room
  function windowsCanvas() {
    const c = makeCanvas(512, 1024), g = c.getContext('2d');
    g.fillStyle = '#04050a'; g.fillRect(0, 0, 512, 1024);
    const cols = ['#ffd59a', '#ffe7c0', '#ffc37a', '#7fe6dd', '#5fc9d6', '#fff3da'];
    for (let y = 6; y < 1024; y += 16) {
      const floorLit = 0.12 + rnd() ** 2 * 0.6;
      for (let x = 6; x < 512; x += 16) if (rnd() < floorLit) { g.globalAlpha = 0.35 + rnd() * 0.65; g.fillStyle = cols[Math.floor(rnd() * cols.length)]; g.fillRect(x, y, 9, 8); }
    }
    return c;
  }
  {
    const wt = tex(windowsCanvas(), [1, 1]);
    wt.magFilter = THREE.LinearFilter;
    const list = [], beacons = [], signs = [];
    for (let i = 0; i < 330; i++) {
      const a = rnd() * Math.PI * 2, far = rnd();
      const r = 125 + far * 210;
      const w = 12 + rnd() * 22, d = 12 + rnd() * 22, h = 40 + rnd() ** 2 * 190 + far * 40;
      const x = Math.cos(a) * r * 1.2, z = Math.sin(a) * r;
      const g = new THREE.BoxGeometry(w, h, d);
      const uv = g.attributes.uv, ou = rnd(), ov = rnd();
      const lum = (0.3 + rnd() * 0.7) * (1 - far * 0.45), warm = rnd();
      const tint = [lum * (0.75 + warm * 0.35), lum * 0.9, lum * (1.15 - warm * 0.4)], colors = [];
      for (let k = 0; k < uv.count; k++) colors.push(...tint);
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      for (let k = 0; k < uv.count; k++) { const side = k < 8 ? d : w; uv.setXY(k, ou + uv.getX(k) * (side / 42), ov + uv.getY(k) * (h / 95)); if (k >= 8 && k < 16) uv.setXY(k, 0, 0); }
      g.translate(x, h / 2 - 85, z);
      list.push(g);
      if (rnd() < 0.3) beacons.push(new THREE.Vector3(x, h - 84, z));
      if (rnd() < 0.13) { const s = new THREE.PlaneGeometry(6 + rnd() * 16, 1.4 + rnd() * 5); s.rotateY(Math.atan2(-x, -z)); s.translate(x * 0.9, (rnd() * 0.75) * h - 40, z * 0.9); signs.push([s, ['#ff5fae', '#5fd4ff', '#ffb35e', '#ff4b5c', '#9b7bff'][Math.floor(rnd() * 5)]]); }
    }
    add(mergeGeometries(list), new THREE.MeshBasicMaterial({ map: wt, vertexColors: true }), { receive: false });
    for (const color of new Set(signs.map((s) => s[1]))) add(mergeGeometries(signs.filter((s) => s[1] === color).map((s) => s[0])), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }), { receive: false });
    scene.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(beacons), new THREE.PointsMaterial({ color: '#ff4040', size: 2.4 })));
  }

  // ---------------------------------------------------------------- floor, windows and ceiling
  {
    if (Q.mirror) {
      const mirror = new Reflector(new THREE.PlaneGeometry(2 * RX, 2 * RZ), { textureWidth: Math.round(innerWidth * Q.mirror), textureHeight: Math.round(innerHeight * Q.mirror), color: 0x8a8a94, clipBias: 0.003 });
      mirror.rotation.x = -Math.PI / 2;
      scene.add(mirror);
    }
    const c = makeCanvas(2048, 1468), g = c.getContext('2d'); // gold lines: arcs and rays around the table
    g.fillStyle = Q.mirror ? 'rgba(3,3,6,.72)' : '#07070b'; g.fillRect(0, 0, 2048, 1468);
    g.translate(1024, 734);
    g.strokeStyle = 'rgba(214,165,66,.75)';
    for (const [rx, ry, w] of [[620, 425, 3], [650, 452, 1.5], [840, 590, 3], [862, 610, 1.5]]) { g.lineWidth = w; g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 7); g.stroke(); }
    g.lineWidth = 1.6;
    for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2; g.globalAlpha = i % 3 ? 0.35 : 0.9; g.beginPath(); g.moveTo(Math.cos(a) * 650, Math.sin(a) * 452); g.lineTo(Math.cos(a) * (i % 3 ? 740 : 840), Math.sin(a) * (i % 3 ? 520 : 590)); g.stroke(); }
    g.globalAlpha = 1; g.lineWidth = 3; g.strokeRect(-990, -700, 1980, 1400);
    const floor = add(new THREE.PlaneGeometry(2 * RX, 2 * RZ), new THREE.MeshBasicMaterial({ map: tex(c), transparent: !!Q.mirror }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.02;
  }
  {
    const bars = [];
    const post = (x, z) => bars.push(boxAt(0.7, RH, 0.7, x, RH / 2, z));
    for (let i = 0; i <= 14; i++) { const x = -RX + (i / 14) * 2 * RX; post(x, -RZ); post(x, RZ); }
    for (let i = 1; i < 10; i++) { const z = -RZ + (i / 10) * 2 * RZ; post(-RX, z); post(RX, z); }
    for (const y of [0.5, 15, 34, RH - 0.4]) { bars.push(boxAt(2 * RX, 0.6, 0.6, 0, y, -RZ), boxAt(2 * RX, 0.6, 0.6, 0, y, RZ), boxAt(0.6, 0.6, 2 * RZ, -RX, y, 0), boxAt(0.6, 0.6, 2 * RZ, RX, y, 0)); }
    add(mergeGeometries(bars), M.gold, { receive: false });
  }
  const ceiling = new THREE.Group();
  scene.add(ceiling);
  {
    add(new THREE.BoxGeometry(2 * RX, 1, 2 * RZ).translate(0, RH + 0.5, 0), M.dark, { parent: ceiling });
    const ringBox = (hx, hz, y, h, t) => [boxAt(2 * hx, h, t, 0, y, -hz), boxAt(2 * hx, h, t, 0, y, hz), boxAt(t, h, 2 * hz, -hx, y, 0), boxAt(t, h, 2 * hz, hx, y, 0)];
    add(mergeGeometries([...ringBox(RX - 8, RZ - 8, RH - 1, 2, 1.2), ...ringBox(RX - 26, RZ - 24, RH - 1.4, 2.8, 1)]), M.black, { parent: ceiling });
    add(mergeGeometries([...ringBox(RX - 8.8, RZ - 8.8, RH - 1.9, 0.25, 0.7), ...ringBox(RX - 25, RZ - 23, RH - 2.5, 0.3, 0.6), ...ringBox(RX - 27, RZ - 25, RH - 2.5, 0.3, 0.6)]), new THREE.MeshBasicMaterial({ color: '#ffc27a' }), { parent: ceiling, receive: false });
    // hanging light bars in pink, cream and ice
    const n = 430, inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.5).translate(0, -0.5, 0), new THREE.MeshBasicMaterial(), n);
    const cols = ['#ff86c6', '#ffb7dc', '#ffe6bd', '#fff4de', '#a9e8ff', '#d5f5ff'].map((x) => new THREE.Color(x));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < n; i++) {
      const per = 2 * (2 * RX + 2 * RZ), t = (i / n) * per, band = 11 + (i % 5) * 3;
      const hx = RX - band, hz = RZ - band;
      const f = (t / per) * 4, side = Math.floor(f), k = (f - side) * 2 - 1;
      const x = side === 0 ? k * hx : side === 2 ? -k * hx : side === 1 ? hx : -hx;
      const z = side === 1 ? k * hz : side === 3 ? -k * hz : side === 0 ? -hz : hz;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), side % 2 ? Math.PI / 2 : 0);
      m4.compose(new THREE.Vector3(x, RH - 1, z), q, new THREE.Vector3(0.28 + rnd() * 0.75, 2.5 + rnd() * 7.5, 1));
      inst.setMatrixAt(i, m4);
      inst.setColorAt(i, cols[Math.floor(rnd() * cols.length)]);
    }
    ceiling.add(inst);
  }

  // ---------------------------------------------------------------- table
  const OUT = [[-1, -7.5], [86.5, -7.5], [89.5, -5], [92, -2.5], [92, 32.5], [89, 35.5], [86, 38], [59, 38], [56, 35.5], [53, 32.5], [53, 28], [50, 25], [-1, 25], [-4, 22.5], [-6.5, 19.5], [-6.5, -2], [-4, -5]];
  {
    const rim = inset(OUT, 1.15), under = inset(OUT, 0.7);
    slab(OUT, TY - 1.5, 1.62, M.wood, inset(OUT, 1.1));
    slab(inset(OUT, 1), TY - 1.3, 1.3, M.felt);
    slab(under, TY - 2.3, 0.8, M.wood);
    slab(inset(OUT, 1.02), TY - 0.1, 0.27, M.gold, inset(OUT, 1.2), { cast: false }); // brass line inside the rail
    slab(inset(OUT, -0.07), TY - 0.42, 0.14, M.glow, inset(OUT, 0.3), { cast: false, receive: false }); // warm edge light
    slab(inset(OUT, 0.45), TY - 1.62, 0.13, M.glow, inset(OUT, 0.8), { cast: false, receive: false });
    void rim;
    // stepped pedestals
    const legs = [], rings = [];
    for (const [x, y] of [[8, 8.5], [40, 8.5], [72, 15.5]]) {
      const p = at(x, y, 0);
      for (const [y0, y1, r] of [[0, 0.7, 7], [0.7, 1.5, 5.8], [1.5, 5.4, 3.4], [5.4, 6.4, 5.4]]) legs.push(new THREE.CylinderGeometry(r, r, y1 - y0, 8).rotateY(Math.PI / 8).translate(p.x, (y0 + y1) / 2, p.z));
      for (const [yy, r] of [[0.72, 6.9], [1.52, 5.7], [5.4, 5.3]]) rings.push(new THREE.CylinderGeometry(r + 0.12, r + 0.12, 0.12, 8).rotateY(Math.PI / 8).translate(p.x, yy, p.z));
    }
    add(mergeGeometries(legs), M.wood, { cast: true });
    add(mergeGeometries(rings), M.gold);
  }

  // ---------------------------------------------------------------- glass screens
  // One black sheet of glass under boards 1 to 3 and separate ones for the Resort and the Jail. They stay dark
  // until the host starts the game.
  const glass = new THREE.MeshPhysicalMaterial({ color: '#04050a', roughness: 0.08, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 });
  {
    const frame = (x, y, w, h, t = 0.55) => {
      const p = [[x - t, y - t], [x + w + t, y - t], [x + w + t, y + h + t], [x - t, y + h + t]];
      const q = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
      slab(p, TY, 0.42, M.wood, q);
      slab(inset(q, -0.07), TY, 0.36, M.gold, inset(q, 0.05), { cast: false });
      add(new THREE.BoxGeometry(w, 0.1, h), glass, {}).position.copy(at(x + w / 2, y + h / 2, SY - 0.09));
    };
    frame(-0.7, -0.7, 54.4, 18.4);
    frame(65.2, 0.2, 7.1, 7.1, 0.45);
    const c = at(63.5, 20.5, 0);
    add(new THREE.CylinderGeometry(9.75, 9.85, 0.42, 96), M.wood, { cast: true }).position.set(c.x, TY + 0.2, c.z);
    add(new THREE.TorusGeometry(9.3, 0.09, 10, 120).rotateX(Math.PI / 2), M.gold).position.set(c.x, TY + 0.42, c.z);
    add(new THREE.CylinderGeometry(9.25, 9.25, 0.1, 96), glass).position.set(c.x, SY + 0.15, c.z);
  }
  const boardY = (i) => (i === 3 ? SY + 0.215 : SY);
  const screens = SCREENS.map((s, i) => {
    const mat = new THREE.MeshStandardMaterial({ color: '#000', roughness: 0.42, metalness: 0, emissive: '#fff3df', emissiveIntensity: 0, envMapIntensity: 0.12, transparent: true, opacity: 0 });
    const geo = s.round ? new THREE.CircleGeometry(s.w / 2, 96) : new THREE.PlaneGeometry(s.w, s.h);
    const m = add(geo.rotateX(-Math.PI / 2), mat, {});
    m.position.copy(at(s.x + s.w / 2, s.y + s.h / 2, boardY(i)));
    m.visible = false;
    return m;
  });
  const LIT = 0.86;
  let painted = null;
  function paintScreens(flip) {
    if (painted === flip) return;
    painted = flip;
    screens.forEach((m, i) => {
      const t = tex(paintBoard(i, i === 4 ? Q.board / 3 : Q.board, flip));
      t.generateMipmaps = true;
      if (m.material.emissiveMap) m.material.emissiveMap.dispose();
      m.material.emissiveMap = t;
      m.material.needsUpdate = true;
    });
  }
  function lightScreen(i, k) {
    const m = screens[i];
    m.visible = k > 0;
    m.material.opacity = Math.min(1, k * 3);
    m.material.emissiveIntensity = k * LIT;
  }

  // ---------------------------------------------------------------- chairs
  {
    const back = new THREE.Shape(); // art-deco crown top
    for (const [i, [x, y]] of [[-1.75, 0], [-2.35, 5.4], [-2.35, 6.1], [-1.85, 6.1], [-1.85, 6.75], [-1.1, 6.75], [-1.1, 7.3], [1.1, 7.3], [1.1, 6.75], [1.85, 6.75], [1.85, 6.1], [2.35, 6.1], [2.35, 5.4], [1.75, 0]].entries()) i ? back.lineTo(x, y) : back.moveTo(x, y);
    const face = new THREE.Shape();
    for (const [i, [x, y]] of [[-1.4, 0.45], [-1.95, 5.3], [-1.95, 5.72], [-1.48, 5.72], [-1.48, 6.37], [-0.75, 6.37], [-0.75, 6.9], [0.75, 6.9], [0.75, 6.37], [1.48, 6.37], [1.48, 5.72], [1.95, 5.72], [1.95, 5.3], [1.4, 0.45]].entries()) i ? face.lineTo(x, y) : face.moveTo(x, y);
    const ex = (s, d, y, z) => new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, y, z);
    // Local space: the sitter faces -z, the back is at +z.
    const wood = [ex(back, 0.55, 4.6, 1.8), boxAt(4.3, 0.45, 4.1, 0, 4.25, 0)];
    for (const sx of [-1, 1]) { wood.push(boxAt(0.5, 0.35, 3.8, sx * 2.35, 6.5, 0.1), boxAt(0.4, 2.2, 0.4, sx * 2.35, 5.4, -1.5)); }
    const green = [ex(face, 0.75, 4.6, 1.7), boxAt(3.9, 0.7, 3.8, 0, 4.75, -0.05)];
    const gold = [new THREE.CylinderGeometry(2.1, 2.3, 0.3, 32).translate(0, 0.15, 0), new THREE.CylinderGeometry(1.2, 1.7, 0.35, 32).translate(0, 0.45, 0), new THREE.CylinderGeometry(0.35, 0.4, 3.6, 16).translate(0, 2.4, 0)];
    for (const x of [-0.5, 0, 0.5]) for (const z of [1.67, 2.48]) gold.push(boxAt(0.09, 4.6 - Math.abs(x) * 1.2, 0.06, x, 8.1, z));
    const chairSpots = [];
    for (let i = 0; i < 10; i++) { const s = seatSpot(i); chairSpots.push([s.x, s.y + s.dir * 3.2, s.dir > 0 ? 0 : Math.PI]); }
    chairSpots.push([BANK_SPOT.x - 4.4, BANK_SPOT.y, -Math.PI / 2]);
    for (const [x, y, r] of [[80, 41, 0], [87, 41, 0], [73, 41, 0]]) chairSpots.push([x, y, r]);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    for (const [list, mat] of [[wood, M.wood], [green, M.emerald], [gold, M.gold]]) {
      const inst = new THREE.InstancedMesh(merged(list), mat, chairSpots.length);
      chairSpots.forEach(([x, y, r], i) => inst.setMatrixAt(i, m4.compose(at(x, y, 0), q.setFromAxisAngle(up, r), one)));
      inst.castShadow = true; inst.receiveShadow = true;
      scene.add(inst);
    }
  }

  // ---------------------------------------------------------------- ceiling projector
  const projector = new THREE.Group();
  scene.add(projector);
  const beamMat = new THREE.MeshBasicMaterial({ color: '#4fc4ff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const beamEdge = new THREE.LineBasicMaterial({ color: '#7fdcff', transparent: true, opacity: 0, depthWrite: false });
  {
    const p = at(26.5, 8.5, 0), top = 35;
    const g = new THREE.Group(); g.position.set(p.x, top, p.z); ceiling.add(g);
    add(mergeGeometries([boxAt(6, 1.6, 6, 0, 0, 0), boxAt(4.4, 1.2, 4.4, 0, 1.3, 0), boxAt(8, 0.5, 2.2, 0, 0.1, 0), boxAt(2.2, 0.5, 8, 0, 0.1, 0), new THREE.CylinderGeometry(0.5, 0.5, 10, 12).toNonIndexed().translate(0, 6.5, 0)].map((x) => (x.index ? x.toNonIndexed() : x))), M.black, { parent: g });
    add(new THREE.TorusGeometry(1.15, 0.32, 14, 40).rotateX(Math.PI / 2).translate(0, -1, 0), new THREE.MeshBasicMaterial({ color: '#fff08a' }), { parent: g, receive: false });
    add(mergeGeometries([[-2.6, 0], [2.6, 0], [0, -2.6], [0, 2.6]].map(([x, z]) => new THREE.SphereGeometry(0.42, 16, 12).translate(x, -0.8, z))), new THREE.MeshBasicMaterial({ color: '#bfeaff' }), { parent: g, receive: false });
    const y0 = SY + 0.05, corners = [at(-0.7, -0.7, y0), at(53.7, -0.7, y0), at(53.7, 17.7, y0), at(-0.7, 17.7, y0)], tip = new THREE.Vector3(p.x, top - 1.2, p.z);
    const pos = [];
    corners.forEach((c, i) => { const d = corners[(i + 1) % 4]; for (const v of [tip, c, d]) pos.push(v.x, v.y, v.z); });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    projector.add(new THREE.Mesh(geo, beamMat));
    projector.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(corners.flatMap((c) => [tip, c])), beamEdge));
  }
  const setBeam = (k) => { beamMat.opacity = 0.02 * k; beamEdge.opacity = 0.28 * k; };

  // ---------------------------------------------------------------- light
  scene.add(new THREE.HemisphereLight('#aab4ff', '#2a1712', 0.55));
  const key = new THREE.SpotLight('#ffe3bd', 2500, 130, 0.98, 0.65, 1.7);
  key.position.set(-6, 52, 6); key.target.position.set(-4, TY, 0);
  if (Q.shadow) { key.castShadow = true; key.shadow.mapSize.set(Q.shadow, Q.shadow); key.shadow.camera.near = 20; key.shadow.camera.far = 90; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.05; }
  const cas = new THREE.SpotLight('#ffd9a8', 520, 100, 0.62, 0.7, 1.7);
  cas.position.set(38, 48, 12); cas.target.position.set(34, TY, 8);
  scene.add(key, key.target, cas, cas.target);
  for (const [x, y, z, c, p] of [[-66, 22, -38, '#ff7ab8', 700], [66, 22, 42, '#7fd8ff', 700], [66, 22, -42, '#ffc27a', 600], [-66, 22, 42, '#ffc27a', 600]]) { const l = new THREE.PointLight(c, p, 110, 1.8); l.position.set(x, y, z); scene.add(l); }

  // ---------------------------------------------------------------- drawing
  const controls = new OrbitControls(camera, canvasEl);
  controls.enabled = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 8; controls.maxDistance = 95;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.screenSpacePanning = false;

  let composer = null;
  if (Q.bloom) {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.26, 0.5, 1.0));
    composer.addPass(new OutputPass());
  }
  function resize(w = innerWidth, h = innerHeight) {
    renderer.setSize(w, h, false);
    if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
    camera.aspect = w / h;
    camera.fov = w / h < 0.9 ? 62 : 48;
    camera.updateProjectionMatrix();
  }
  resize();
  if (Q.shadow) renderer.shadowMap.autoUpdate = false;
  const touchShadows = () => { renderer.shadowMap.needsUpdate = true; };
  touchShadows();
  const render = () => (composer ? composer.render() : renderer.render(scene, camera));

  return { THREE, renderer, scene, camera, controls, ceiling, projector, screens, boardY, paintScreens, lightScreen, setBeam, resize, render, touchShadows, tex, materials: M, add, merged, boxAt, slab, inset, quality, M4: THREE.Matrix4 };
}
