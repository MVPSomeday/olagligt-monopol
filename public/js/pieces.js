// Everything that moves or changes on the table: tokens, dice, deeds' owner marks, projected buildings, seats,
// the casino wheel and cards, and the little payments flying between players.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Model, Casino, Calc } from '/game.js';
import { THREE, at, SY, TY, seatSpot, BANK_SPOT } from './scene.js';
import { centerOf, sizeOf } from './boards.js';
import { drawIcon, fitText, makeCanvas, money, portraitCanvas, squareColor, squareIcon, inkOn } from './art.js';

const { data, sq, groups } = Model;
const SERIF = "'Oranienbaum', Georgia, serif";
const DECO = "'Limelight', 'Oranienbaum', serif";
const UP = new THREE.Vector3(0, 1, 0);
export const ease = (k) => k * k * (3 - 2 * k);
const easeOut = (k) => 1 - (1 - k) ** 3;

export function createPieces(stage) {
  const { scene, add, boxAt, materials: M, tex } = stage;
  const nx = (g) => (g.index ? g.toNonIndexed() : g);
  const join = (list) => mergeGeometries(list.map((g) => { const n = nx(g); for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; }));

  // ---------------------------------------------------------------- animation clock
  const tasks = new Set();
  let clock = 0;
  function tween(ms, fn) {
    if (ms <= 0) { fn(1); return Promise.resolve(); }
    return new Promise((resolve) => { const t0 = clock; const job = () => { const k = Math.min(1, (clock - t0) / ms); fn(k); if (k >= 1) { tasks.delete(job); resolve(); } }; tasks.add(job); });
  }

  const boardY = (id) => (sq[id] && sq[id].board === 3 ? SY + 0.22 : SY + 0.01);
  const flip = { v: false }; // true when this player sits on the far side
  const posOf = (id) => { const [x, y] = centerOf(id === 'jail-mid' ? 'jail-33' : id); return id === 'jail-mid' ? at(68.75, 3.75, SY) : at(x, y, boardY(id)); };

  // ---------------------------------------------------------------- owner marks and highlights
  const overlayGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const overlayMat = (highlight) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { time: { value: 0 } }, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'attribute float kind; varying vec2 vUv; varying vec3 vC; varying float vK; void main(){ vUv=uv; vK=kind; vC=instanceColor; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: highlight
      ? 'uniform float time; varying vec2 vUv; varying vec3 vC; varying float vK; void main(){ vec2 d=abs(vUv-.5); float e=max(d.x,d.y); float w=.5+.5*sin(time*4.); float a=smoothstep(.34,.5,e)*(.65+.35*w)+.16*w+.08; if(vK>1.5) a=smoothstep(.2,.5,e)+.35; gl_FragColor=vec4(vC*1.5,a); }'
      : 'varying vec2 vUv; varying vec3 vC; varying float vK; void main(){ vec2 d=abs(vUv-.5); float e=max(d.x,d.y); float edge=step(.435,e); vec3 c=vC; float a=mix(.13,.97,edge); if(vK>.5){ float s=step(.5,fract((vUv.x+vUv.y)*5.)); a=mix(.28+.3*s,.97,edge); c=mix(vec3(.12),vC,edge*.75); } gl_FragColor=vec4(c,a); }',
  });
  function overlay(n, highlight, lift) {
    const geo = overlayGeo.clone();
    const kinds = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    geo.setAttribute('kind', kinds);
    const m = new THREE.InstancedMesh(geo, overlayMat(highlight), n);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    m.count = 0; m.frustumCulled = false; m.renderOrder = highlight ? 3 : 2;
    scene.add(m);
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    return {
      mesh: m,
      set(list) { // [{ id, color, kind }]
        m.count = Math.min(n, list.length);
        list.slice(0, n).forEach((x, i) => {
          const s = sizeOf(sq[x.id]) * (sq[x.id].board === 4 ? 1.36 : 1);
          const p = posOf(x.id);
          m4.makeScale(s, 1, s); m4.setPosition(p.x, p.y + lift, p.z);
          m.setMatrixAt(i, m4);
          c.set(x.color); m.instanceColor.setXYZ(i, c.r, c.g, c.b);
          kinds.setX(i, x.kind || 0);
        });
        m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = kinds.needsUpdate = true;
      },
    };
  }
  const owners = overlay(320, false, 0.012);
  const marks = overlay(485, true, 0.03);

  // ---------------------------------------------------------------- projected buildings
  const holoMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, power: { value: 1 } }, side: THREE.DoubleSide,
    vertexShader: 'attribute float born; uniform float time; varying vec3 vN; varying vec3 vV; varying vec3 vL; varying vec3 vC; varying float vG; void main(){ vC=instanceColor; vL=position; vG=clamp((time-born)*1.6,0.,1.); vec3 p=position; p.y*=vG; mat4 mm=modelMatrix*instanceMatrix; vec4 w=mm*vec4(p,1.); vN=normalize(mat3(mm)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'uniform float time; uniform float power; varying vec3 vN; varying vec3 vV; varying vec3 vL; varying vec3 vC; varying float vG; void main(){ float f=pow(1.-abs(dot(normalize(vN),vV)),1.6); float g=step(.86,fract(vL.y*9.))+step(.9,fract((vL.x+vL.z)*7.)); float s=.5+.5*sin(vL.y*40.-time*5.); float a=.42+f*.5+g*.3+s*.05; vec3 c=vC*(.55+f*1.1+g*.6)+vec3(.12)*f; gl_FragColor=vec4(c, clamp(a*power*(.4+.6*vG),0.,.95)); }',
  });
  const HOUSE = join([boxAt(1, 0.62, 0.8, 0, 0.31, 0), new THREE.CylinderGeometry(0.001, 0.76, 0.46, 4, 1).rotateY(Math.PI / 4).scale(1.02, 1, 0.86).translate(0, 0.85, 0)]);
  const HOTEL = join([boxAt(1, 1, 0.72, 0, 0.5, 0), boxAt(0.7, 0.35, 0.5, 0, 1.17, 0), boxAt(0.08, 0.4, 0.08, 0, 1.5, 0)]);
  const TOWER = join([boxAt(1, 1.5, 1, 0, 0.75, 0), boxAt(0.76, 1.3, 0.76, 0, 2.15, 0), boxAt(0.5, 0.9, 0.5, 0, 3.25, 0), new THREE.CylinderGeometry(0.02, 0.05, 1, 6).translate(0, 4.2, 0)]);
  const PALM = join([boxAt(1, 0.5, 0.6, 0, 0.25, 0), boxAt(0.7, 0.5, 0.45, 0.1, 0.75, 0), boxAt(0.4, 0.5, 0.35, 0.18, 1.2, 0), new THREE.CylinderGeometry(0.55, 0.55, 0.05, 20).translate(-0.1, 0.03, 0.45)]);
  const DEPOT = join([boxAt(1.2, 0.4, 0.5, 0, 0.2, 0), new THREE.CylinderGeometry(0.32, 0.32, 1.2, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).translate(0, 0.4, 0)]);
  function holoSet(geo, n) {
    const g = geo.clone();
    const born = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    g.setAttribute('born', born);
    const m = new THREE.InstancedMesh(g, holoMat, n);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    m.count = 0; m.frustumCulled = false; m.renderOrder = 5;
    scene.add(m);
    return { m, born, n };
  }
  const holos = { house: holoSet(HOUSE, 800), hotel: holoSet(HOTEL, 200), tower: holoSet(TOWER, 200), palm: holoSet(PALM, 30), depot: holoSet(DEPOT, 32) };
  // The project's own Blender models replace the simple shapes when they load.
  for (const [file, key, h] of [['house', 'house', 1.08], ['skyscraper', 'tower', 4.6]]) {
    const model = window.STATIC_BUILD?.models[file]; // the single-file build carries them inside the page
    const ready = (gltf) => {
      const parts = [];
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => { if (o.isMesh) { const g = nx(o.geometry.clone()).applyMatrix4(o.matrixWorld); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); parts.push(g); } });
      const g = join(parts);
      g.computeBoundingBox();
      const b = g.boundingBox, k = h / (b.max.y - b.min.y);
      g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2).scale(k, k, k);
      if (key === 'tower') { g.computeBoundingBox(); const w = g.boundingBox.max.x - g.boundingBox.min.x; g.scale(1 / w, 1, 1 / w); }
      const old = holos[key].m.geometry;
      g.setAttribute('born', old.getAttribute('born'));
      holos[key].m.geometry = g;
    };
    if (model) new GLTFLoader().parse(Uint8Array.from(atob(model), (c) => c.charCodeAt(0)).buffer, '', ready, () => {});
    else new GLTFLoader().load(`/assets/${file}.glb`, ready, undefined, () => {});
  }
  const bornAt = new Map();
  function setBuildings(props) {
    const lists = { house: [], hotel: [], tower: [], palm: [], depot: [] };
    const alive = new Set();
    const put = (kind, key, id, dx, dz, s, color) => {
      alive.add(key);
      if (!bornAt.has(key)) bornAt.set(key, clock / 1000);
      const p = posOf(id), f = flip.v ? -1 : 1;
      lists[kind].push([p.x + dx * f, p.y + 0.02, p.z + dz * f, s, color, bornAt.get(key)]);
    };
    for (const [id, pr] of Object.entries(props)) {
      if (pr.owner === null) continue;
      if (pr.lvl > 0) {
        const c0 = groups[sq[id].group].color;
        const c = c0 === '#000000' ? '#8fa0ff' : c0;
        if (pr.lvl === 6) put('tower', id + 't', id, 0, -0.1, [0.62, 0.78, 0.62], c);
        else if (pr.lvl === 5) put('hotel', id + 'h', id, 0, -0.3, [0.72, 0.62, 0.5], '#ff4b4b');
        else for (let i = 0; i < pr.lvl; i++) put('house', id + i, id, -0.345 + i * 0.23, -0.36, [0.185, 0.24, 0.2], '#37e07a');
      }
      if (pr.upgraded) put('palm', id + 'p', id, 0, -0.1, [0.75, 0.7, 0.75], '#ff8ccf');
      if (pr.depot) put('depot', id + 'd', id, 0, -0.32, [0.6, 0.6, 0.6], '#8fe0ff');
    }
    for (const k of bornAt.keys()) if (!alive.has(k)) bornAt.delete(k);
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    for (const [kind, list] of Object.entries(lists)) {
      const { m, born, n } = holos[kind];
      m.count = Math.min(n, list.length);
      list.slice(0, n).forEach(([x, y, z, s, color, t], i) => {
        m4.makeScale(...s); m4.setPosition(x, y, z); m.setMatrixAt(i, m4);
        c.set(color); m.instanceColor.setXYZ(i, c.r, c.g, c.b); born.setX(i, t);
      });
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = born.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------- tokens
  const cyl = (r1, r2, h, x, y, z, seg = 18) => new THREE.CylinderGeometry(r1, r2, h, seg).translate(x, y, z);
  const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 18, 12).scale(sx, sy, sz).translate(x, y, z);
  const wheelG = (x, y, z, r = 0.09) => new THREE.CylinderGeometry(r, r, 0.06, 16).rotateX(Math.PI / 2).translate(x, y, z);
  const TOKEN_SHAPES = {
    car: () => [boxAt(0.8, 0.14, 0.3, 0, 0.18, 0), ball(0.2, -0.06, 0.3, 0, 1.25, 0.9, 0.7), boxAt(0.3, 0.1, 0.24, 0.24, 0.28, 0), wheelG(-0.24, 0.1, 0.17, 0.11), wheelG(-0.24, 0.1, -0.17, 0.11), wheelG(0.26, 0.1, 0.17, 0.11), wheelG(0.26, 0.1, -0.17, 0.11), boxAt(0.05, 0.14, 0.02, -0.42, 0.28, 0)],
    hat: () => [cyl(0.42, 0.42, 0.05, 0, 0.05, 0, 32), cyl(0.27, 0.23, 0.5, 0, 0.32, 0, 32), new THREE.TorusGeometry(0.245, 0.03, 8, 32).rotateX(Math.PI / 2).translate(0, 0.13, 0)],
    dog: () => [ball(0.2, 0, 0.32, 0, 1.6, 0.9, 0.8), ball(0.15, 0.32, 0.5, 0), ball(0.09, 0.45, 0.45, 0, 1.3, 0.8, 0.8), boxAt(0.05, 0.14, 0.04, 0.28, 0.64, 0.08), boxAt(0.05, 0.14, 0.04, 0.28, 0.64, -0.08), cyl(0.04, 0.05, 0.24, 0.2, 0.12, 0.1), cyl(0.04, 0.05, 0.24, 0.2, 0.12, -0.1), cyl(0.04, 0.05, 0.24, -0.2, 0.12, 0.1), cyl(0.04, 0.05, 0.24, -0.2, 0.12, -0.1), new THREE.CylinderGeometry(0.02, 0.04, 0.26, 8).rotateZ(0.7).translate(-0.38, 0.46, 0)],
    ship: () => [boxAt(0.8, 0.16, 0.24, 0, 0.12, 0), new THREE.ConeGeometry(0.16, 0.24, 4).rotateZ(-Math.PI / 2).translate(0.5, 0.13, 0), boxAt(0.42, 0.12, 0.18, -0.04, 0.26, 0), boxAt(0.2, 0.12, 0.14, 0.02, 0.37, 0), cyl(0.05, 0.06, 0.2, -0.14, 0.42, 0), cyl(0.015, 0.02, 0.4, 0.05, 0.6, 0), new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8).rotateZ(Math.PI / 2).translate(0.28, 0.27, 0)],
    boot: () => [cyl(0.15, 0.16, 0.44, -0.12, 0.42, 0), ball(0.17, 0.12, 0.16, 0, 1.7, 0.75, 0.95), boxAt(0.62, 0.06, 0.3, 0.04, 0.03, 0), boxAt(0.14, 0.12, 0.26, -0.2, 0.1, 0), new THREE.TorusGeometry(0.155, 0.025, 8, 24).rotateX(Math.PI / 2).translate(-0.12, 0.63, 0)],
    thimble: () => [cyl(0.2, 0.3, 0.52, 0, 0.28, 0, 28), ball(0.2, 0, 0.53, 0, 1, 0.6, 1), new THREE.TorusGeometry(0.3, 0.035, 8, 32).rotateX(Math.PI / 2).translate(0, 0.04, 0), new THREE.TorusGeometry(0.255, 0.02, 8, 32).rotateX(Math.PI / 2).translate(0, 0.3, 0)],
    plane: () => [ball(0.12, 0, 0.34, 0, 3.4, 1, 1), boxAt(0.2, 0.03, 0.9, 0.04, 0.33, 0), boxAt(0.12, 0.03, 0.36, -0.34, 0.37, 0), boxAt(0.12, 0.2, 0.03, -0.35, 0.47, 0), cyl(0.03, 0.05, 0.24, 0, 0.12, 0), new THREE.CylinderGeometry(0.15, 0.15, 0.015, 20).rotateZ(Math.PI / 2).translate(0.43, 0.34, 0)],
    cat: () => [ball(0.21, -0.02, 0.24, 0, 0.95, 1.2, 0.9), ball(0.15, 0.08, 0.58, 0), new THREE.ConeGeometry(0.055, 0.12, 4).translate(0.06, 0.74, 0.09), new THREE.ConeGeometry(0.055, 0.12, 4).translate(0.06, 0.74, -0.09), new THREE.TorusGeometry(0.2, 0.03, 8, 20, 3).rotateX(Math.PI / 2).translate(-0.12, 0.05, 0.08), cyl(0.04, 0.05, 0.22, 0.15, 0.1, 0.07), cyl(0.04, 0.05, 0.22, 0.15, 0.1, -0.07)],
    crown: () => [cyl(0.32, 0.28, 0.2, 0, 0.14, 0, 32), ...Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2; return new THREE.ConeGeometry(0.09, 0.32, 4).translate(Math.cos(a) * 0.27, 0.36, Math.sin(a) * 0.27); }), ...Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2; return ball(0.045, Math.cos(a) * 0.27, 0.54, Math.sin(a) * 0.27); })],
    duck: () => [ball(0.24, -0.04, 0.22, 0, 1.35, 0.85, 1), ball(0.16, 0.18, 0.5, 0), ball(0.08, 0.34, 0.47, 0, 1.2, 0.45, 1), new THREE.ConeGeometry(0.12, 0.24, 8).rotateZ(1.1).translate(-0.36, 0.32, 0)],
  };
  const pewter = new THREE.MeshStandardMaterial({ color: '#d5d8de', roughness: 0.22, metalness: 1, envMapIntensity: 1.7 });
  const tokens = new Map();
  function buildToken(m) {
    const g = new THREE.Group();
    const body = add(join((TOKEN_SHAPES[m.piece] || TOKEN_SHAPES.car)()), pewter, { parent: g, cast: true });
    body.position.y = 0.1; body.scale.setScalar(1.05);
    add(cyl(0.4, 0.44, 0.1, 0, 0.05, 0, 32), new THREE.MeshStandardMaterial({ color: m.color, roughness: 0.35, metalness: 0.2, emissive: m.color, emissiveIntensity: 0.35 }), { parent: g, cast: true });
    scene.add(g);
    return { g, id: null, slot: 0 };
  }
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.55, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: '#fff' }));
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.9, depthWrite: false }));
  arrow.visible = halo.visible = false; arrow.renderOrder = halo.renderOrder = 6;
  scene.add(arrow, halo);
  let activePid = null;

  const crowd = (id) => [...tokens.values()].filter((t) => t.id === id && t.g.visible).length;
  function spotFor(id, slot, n) {
    const p = posOf(id);
    if (id === 'jail-mid') { const a = slot * 1.26; return p.add(new THREE.Vector3(Math.cos(a) * 0.8, 0, Math.sin(a) * 0.8)); }
    if (n <= 1) return p.add(new THREE.Vector3(0, 0, flip.v ? -0.08 : 0.08));
    const wide = sizeOf(sq[id]) > 1 ? 1.5 : 0.27;
    const a = (slot / n) * Math.PI * 2 + 0.6;
    return p.add(new THREE.Vector3(Math.cos(a) * wide, 0, Math.sin(a) * wide));
  }
  const scaleFor = (id, n) => (id !== 'jail-mid' && sizeOf(sq[id]) > 1 ? 1.6 : id === 'jail-mid' ? 1.1 : n > 4 ? 0.46 : n > 1 ? 0.6 : 0.85);
  function arrange(id) {
    const here = [...tokens.values()].filter((t) => t.id === id && t.g.visible);
    here.forEach((t, i) => {
      const p = spotFor(id, i, here.length), s = scaleFor(id, here.length);
      const a = t.g.position.clone(), s0 = t.g.scale.x;
      tween(220, (k) => { if (t.id !== id || t.busy) return; t.g.position.lerpVectors(a, p, ease(k)); t.g.scale.setScalar(s0 + (s - s0) * k); });
    });
  }
  function setToken(pid, id, visible = true) {
    const t = tokens.get(pid);
    if (!t) return;
    const old = t.id;
    t.id = id; t.g.visible = visible; t.busy = false;
    t.g.position.copy(spotFor(id, 0, crowd(id))); t.g.scale.setScalar(scaleFor(id, crowd(id)));
    if (old && old !== id) arrange(old);
    arrange(id);
  }
  function face(t, from, to) { if (from.distanceToSquared(to) > 0.01) t.g.rotation.y = Math.atan2(-(to.z - from.z), to.x - from.x); }
  async function walk(pid, path, ms, onStep) {
    const t = tokens.get(pid);
    if (!t) return;
    const old = t.id; t.busy = true; t.id = null;
    if (old) arrange(old);
    const each = ms / path.length;
    for (const id of path) {
      const a = t.g.position.clone(), b = posOf(id), s0 = t.g.scale.x, s1 = scaleFor(id, 1);
      face(t, a, b);
      await tween(each, (k) => { t.g.position.lerpVectors(a, b, k); t.g.position.y += Math.sin(k * Math.PI) * 0.7; t.g.scale.setScalar(s0 + (s1 - s0) * k); });
      if (onStep) onStep(id);
    }
    t.busy = false; t.id = path[path.length - 1];
    arrange(t.id);
    stage.touchShadows();
  }
  async function leap(pid, id, ms, how) {
    const t = tokens.get(pid);
    if (!t) return;
    const old = t.id; t.busy = true; t.id = null;
    if (old) arrange(old);
    const a = t.g.position.clone(), b = posOf(id), s0 = t.g.scale.x, s1 = scaleFor(id, 1);
    const h = how === 'fly' ? 15 : how === 'train' ? 0.05 : 5;
    face(t, a, b);
    let plane = null;
    if (how === 'fly' || how === 'train') {
      plane = new THREE.Mesh(how === 'fly' ? join(TOKEN_SHAPES.plane()) : join([boxAt(1.2, 0.5, 0.5, 0, 0.4, 0), cyl(0.2, 0.2, 0.7, 0.5, 0.45, 0), boxAt(0.9, 0.42, 0.46, -1.15, 0.38, 0), boxAt(0.9, 0.42, 0.46, -2.15, 0.38, 0)]), M.gold);
      plane.scale.setScalar(how === 'fly' ? 5 : 1.1); plane.rotation.y = t.g.rotation.y; plane.castShadow = true; scene.add(plane);
      t.g.visible = false;
    }
    await tween(ms, (k) => {
      const e = ease(k);
      t.g.position.lerpVectors(a, b, e); t.g.position.y += Math.sin(e * Math.PI) * h; t.g.scale.setScalar(s0 + (s1 - s0) * k);
      if (plane) { plane.position.copy(t.g.position); plane.rotation.z = how === 'fly' ? Math.cos(e * Math.PI) * 0.5 : 0; }
      else t.g.rotation.y += 0.12;
    });
    if (plane) { scene.remove(plane); plane.geometry.dispose(); t.g.visible = true; }
    t.busy = false; t.id = id;
    arrange(id);
    stage.touchShadows();
  }

  // ---------------------------------------------------------------- dice
  const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
  function dieTexture(v, speed, holo) {
    const c = makeCanvas(256, 256), g = c.getContext('2d');
    const fg = holo ? '#ffffff' : speed ? '#fff' : '#16130f';
    if (holo) { g.fillStyle = speed ? 'rgba(255,70,80,.42)' : 'rgba(90,190,255,.32)'; g.fillRect(0, 0, 256, 256); g.strokeStyle = speed ? '#ffc4c8' : '#dff4ff'; g.lineWidth = 9; g.strokeRect(5, 5, 246, 246); }
    else { g.fillStyle = speed ? '#b3202a' : '#f6f0e2'; g.fillRect(0, 0, 256, 256); }
    g.fillStyle = fg;
    if (v === 'mr') { drawIcon(g, 'crown', 128, 86, 110, fg); g.font = `84px ${DECO}`; g.textAlign = 'center'; g.fillText('MR.', 128, 214); }
    else if (v === 'bus') drawIcon(g, 'bus', 128, 128, 170, fg);
    else if (v !== 'blank') for (const [x, y] of PIPS[v]) { g.beginPath(); g.arc(128 + x * 62, 128 + y * 62, 24, 0, 7); g.fill(); }
    return tex(c);
  }
  const NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((n) => new THREE.Vector3(...n));
  const WHITE = [3, 4, 1, 6, 2, 5], SPEED = ['1', '2', '3', 'mr', 'bus', 'blank'];
  const speedVal = (f) => (f === '1' || f === '2' || f === '3' ? Number(f) : f);
  const mats = (speed, holo) => (speed ? SPEED.map(speedVal) : WHITE).map((v) => (holo ? new THREE.MeshBasicMaterial({ map: dieTexture(v, speed, true), transparent: true, depthWrite: false, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ map: dieTexture(v, speed, false), roughness: 0.3 })));
  const holoW = mats(false, true), holoS = mats(true, true), realW = mats(false, false), realS = mats(true, false);
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const holoDice = [holoW, holoW, holoS].map((m) => { const d = new THREE.Mesh(cube, m); d.visible = false; d.renderOrder = 8; scene.add(d); return d; });
  const trayDice = [realW, realW, realS].map((m, i) => { const d = new THREE.Mesh(cube, m); d.scale.setScalar(1.15); d.castShadow = true; d.position.copy(at(57 + i * 2.6, 7.8, TY + 0.95)); scene.add(d); return d; });
  const faceIndex = (i, v) => (i === 2 ? SPEED.indexOf(String(v)) : WHITE.indexOf(v));
  const toward = (i, v, dir) => new THREE.Quaternion().setFromUnitVectors(NORMALS[faceIndex(i, v)], dir);
  async function rollDice(a, b, face, center, ms) {
    const vals = face === undefined || face === null ? [a, b] : [a, b, face];
    trayDice[2].visible = vals.length === 3;
    const cam = stage.camera;
    const dist = cam.position.distanceTo(center);
    const size = Math.max(1.1, dist * 0.062);
    const spin = ms * 0.62;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const jobs = vals.map((v, i) => {
      const d = holoDice[i], axis = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), turns = 14 + Math.random() * 8;
      const slot = (i - (vals.length - 1) / 2) * size * 1.65;
      d.visible = true;
      return tween(ms, (k) => {
        const t = Math.min(1, (k * ms) / spin), e = easeOut(t), out = Math.max(0, (k - 0.9) / 0.1);
        d.position.copy(center).addScaledVector(right, slot * (0.3 + 0.7 * e));
        d.position.y += size * (0.9 + (1 - e) * 3.2 + Math.abs(Math.cos(t * 9)) * (1 - t) * 1.6);
        d.scale.setScalar(size * Math.min(1, k * 8) * (1 - out));
        const settle = toward(i, v, new THREE.Vector3(0, 0, 1)).premultiply(cam.quaternion);
        d.quaternion.setFromAxisAngle(axis, turns * (1 - e)).multiply(settle);
      }).then(() => { d.visible = false; });
    });
    trayDice.forEach((d, i) => {
      if (!vals[i] && vals[i] !== 0) return;
      const from = at(56 + i, 3 + Math.random() * 2, TY + 5), to = at(56.6 + i * 2.7 + Math.random() * 0.8, 6.8 + Math.random() * 2.4, TY + 0.95);
      const q = new THREE.Quaternion().setFromAxisAngle(UP, Math.random() * 6).multiply(toward(i, vals[i], UP)), axis = new THREE.Vector3(1, 0.3, 0.5).normalize();
      jobs.push(tween(spin, (k) => { d.position.lerpVectors(from, to, k); d.position.y = to.y + (from.y - to.y) * (1 - k) ** 2 * Math.abs(Math.cos(k * 7)); d.quaternion.setFromAxisAngle(axis, (1 - easeOut(k)) * 16).multiply(q); }));
    });
    await Promise.all(jobs);
    stage.touchShadows();
  }

  // ---------------------------------------------------------------- fixed furniture on the casino side
  const plate = (w, h, canvas, x, y, lift = 0.02, opts = {}) => {
    const m = add(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex(canvas), roughness: 0.75, transparent: !!opts.transparent, envMapIntensity: 0.3 }), {});
    m.position.copy(at(x, y, TY + lift));
    return m;
  };
  const trayAt = (x, y, w, h, base = M.felt) => { // a shallow rosewood tray
    const g = join([boxAt(w, 0.35, 0.3, 0, 0.17, -h / 2), boxAt(w, 0.35, 0.3, 0, 0.17, h / 2), boxAt(0.3, 0.35, h + 0.3, -w / 2, 0.17, 0), boxAt(0.3, 0.35, h + 0.3, w / 2, 0.17, 0)]);
    const t = add(g, M.wood, { cast: true }); t.position.copy(at(x, y, TY));
    const b = add(new THREE.BoxGeometry(w - 0.2, 0.06, h - 0.2), base, {}); b.position.copy(at(x, y, TY + 0.04));
  };
  trayAt(59.5, 7.8, 9.6, 5);
  const deckMeshes = {};
  function cardBack(title, color, iconName) {
    const c = makeCanvas(300, 420), g = c.getContext('2d');
    g.fillStyle = color; g.fillRect(0, 0, 300, 420);
    g.strokeStyle = '#f1dda4'; g.lineWidth = 6; g.strokeRect(14, 14, 272, 392); g.lineWidth = 2; g.strokeRect(26, 26, 248, 368);
    drawIcon(g, iconName, 150, 180, 150, '#f8efd6');
    g.fillStyle = '#f8efd6'; g.textAlign = 'center'; const t = fitText(g, title, 230, 44, 2, `$px ${DECO}`);
    t.lines.forEach((l, i) => g.fillText(l, 150, 318 + i * t.size));
    return c;
  }
  trayAt(59.5, 1.7, 9.6, 4.9);
  for (const [k, title, color, ic, x] of [['chance', 'Chance', '#c9601c', 'question', 56.6], ['chest', 'Community Chest', '#2c659b', 'chest', 59.5], ['special', 'Special', '#6b34a0', 'spark', 62.4]]) {
    const side = new THREE.MeshStandardMaterial({ color: '#efe6d0', roughness: 0.8 });
    const m = add(new THREE.BoxGeometry(2.4, 0.7, 3.4), [side, side, new THREE.MeshStandardMaterial({ map: tex(cardBack(title, color, ic)), roughness: 0.5 }), side, side, side], { cast: true });
    m.position.copy(at(x, 1.7, TY + 0.42)); deckMeshes[k] = m;
  }

  // roulette
  const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  const rouletteColor = (n) => (n === 0 ? '#118045' : Casino.RED.has(n) ? '#b3202a' : '#121214');
  const rotor = new THREE.Group();
  const wheelPos = at(78, 12, TY);
  {
    const bowl = add(new THREE.LatheGeometry([[0, 0], [4.3, 0], [4.6, 0.35], [4.5, 0.85], [4.15, 0.95], [3.6, 0.55], [3.5, 0.4], [0, 0.4]].map((p) => new THREE.Vector2(...p)), 72), M.wood, { cast: true });
    bowl.position.copy(wheelPos);
    add(new THREE.TorusGeometry(4.35, 0.07, 10, 80).rotateX(Math.PI / 2), M.gold).position.copy(wheelPos).setY(TY + 0.95);
    const c = makeCanvas(1024, 1024), g = c.getContext('2d'); g.translate(512, 512);
    WHEEL.forEach((n, i) => {
      const a = (i / 37) * Math.PI * 2, w = Math.PI / 37;
      g.fillStyle = rouletteColor(n); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 508, a - w, a + w); g.fill();
      g.save(); g.rotate(a + Math.PI / 2); g.fillStyle = '#fff'; g.font = `58px ${SERIF}`; g.textAlign = 'center'; g.fillText(n, 0, -440); g.restore();
      g.strokeStyle = '#d9a93f'; g.lineWidth = 4; g.beginPath(); g.moveTo(Math.cos(a - w) * 300, Math.sin(a - w) * 300); g.lineTo(Math.cos(a - w) * 508, Math.sin(a - w) * 508); g.stroke();
    });
    g.fillStyle = '#5e1d0e'; g.beginPath(); g.arc(0, 0, 300, 0, 7); g.fill(); g.lineWidth = 8; g.stroke();
    for (let i = 0; i < 12; i++) { g.rotate(Math.PI / 6); g.lineWidth = 3; g.beginPath(); g.moveTo(80, 0); g.lineTo(290, 0); g.stroke(); }
    const top = new THREE.Mesh(new THREE.CircleGeometry(3.5, 72).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.35 }));
    top.position.y = 0.46; top.receiveShadow = true; rotor.add(top);
    const hub = new THREE.Mesh(join([cyl(0.35, 0.6, 0.6, 0, 0.7, 0), ball(0.32, 0, 1.15, 0), ...[0, 1, 2, 3].map((i) => new THREE.CylinderGeometry(0.07, 0.07, 1.8, 8).rotateZ(Math.PI / 2).translate(0.9, 0.85, 0).rotateY((i * Math.PI) / 2))]), M.gold); hub.castShadow = true; rotor.add(hub);
    rotor.position.copy(wheelPos); scene.add(rotor);
  }
  const ballMesh = add(new THREE.SphereGeometry(0.17, 18, 14), new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.2, emissive: '#fff', emissiveIntensity: 0.25 }), { cast: true });
  ballMesh.position.copy(wheelPos).add(new THREE.Vector3(2.75, 0.65, 0));
  async function spinRoulette(number, ms) {
    const idx = WHEEL.indexOf(number), r0 = rotor.rotation.y, rEnd = r0 + Math.PI * 2 * 2.5, slot = (idx / 37) * Math.PI * 2;
    const b1 = -(rEnd) + 0; // rotor.rotation.y turns the texture; the slot's world angle is -(rotation) + slot
    const endAngle = b1 + slot, startAngle = endAngle + Math.PI * 2 * 7;
    await tween(ms, (k) => {
      const e = 1 - (1 - k) ** 2.2;
      rotor.rotation.y = r0 + (rEnd - r0) * e;
      const drop = Math.max(0, Math.min(1, (k - 0.55) / 0.3));
      const world = k < 0.85 ? startAngle + (endAngle - startAngle) * (1 - (1 - k / 0.85) ** 2) + (rEnd - rotor.rotation.y) * 1 : slot - rotor.rotation.y;
      const rad = 3.95 - ease(drop) * 1.2;
      ballMesh.position.set(wheelPos.x + Math.cos(world) * rad, TY + 0.95 - ease(drop) * 0.32 + (drop > 0 && drop < 1 ? Math.abs(Math.sin(drop * 14)) * 0.25 * (1 - drop) : 0), wheelPos.z + Math.sin(world) * rad);
    });
  }
  // betting layout: zero, 3 rows of 12, dozens, columns and the even-money boxes
  const BET = { x: 73, y: 17.4, w: 12.4, h: 5 };
  export_layout();
  function export_layout() {
    const U = 90, c = makeCanvas(Math.round(BET.w * U), Math.round(BET.h * U)), g = c.getContext('2d');
    g.fillStyle = '#0f4a30'; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = '#ead9a8'; g.lineWidth = 4; g.textAlign = 'center'; g.textBaseline = 'middle';
    const cell = (x, y, w, h, t, bg, size = 40) => { g.fillStyle = bg || '#0f4a30'; g.fillRect(x * U, y * U, w * U, h * U); g.strokeRect(x * U, y * U, w * U, h * U); g.fillStyle = '#fff'; g.font = `${size}px ${SERIF}`; g.fillText(t, (x + w / 2) * U, (y + h / 2) * U); };
    for (const b of betBoxes()) cell(b.x, b.y, b.w, b.h, b.label, b.color, b.size);
    plate(BET.w, BET.h, c, BET.x + BET.w / 2, BET.y + BET.h / 2, 0.03);
  }
  function betBoxes() {
    const out = [{ k: 'number', n: 0, x: 0.05, y: 0.05, w: 0.85, h: 2.9, label: '0', color: '#118045' }];
    for (let n = 1; n <= 36; n++) out.push({ k: 'number', n, x: 0.9 + Math.floor((n - 1) / 3) * 0.86, y: 0.05 + (2 - ((n - 1) % 3)) * 0.967, w: 0.86, h: 0.967, label: String(n), color: rouletteColor(n) });
    for (let n = 1; n <= 3; n++) out.push({ k: 'column', n, x: 0.9 + 12 * 0.86, y: 0.05 + (3 - n) * 0.967, w: 1.1, h: 0.967, label: '2 to 1', size: 30 });
    for (let n = 1; n <= 3; n++) out.push({ k: 'dozen', n, x: 0.9 + (n - 1) * 3.44, y: 2.95, w: 3.44, h: 0.95, label: ['1st 12', '2nd 12', '3rd 12'][n - 1], size: 38 });
    [['low', '1 to 18'], ['even', 'Even'], ['red', 'Red', '#b3202a'], ['black', 'Black', '#121214'], ['odd', 'Odd'], ['high', '19 to 36']].forEach(([k, label, color], i) => out.push({ k, x: 0.9 + i * 1.72, y: 3.9, w: 1.72, h: 1, label, color, size: 36 }));
    return out;
  }
  // blackjack half-moon
  const BJ = { x: 80, y: 24.4, r: 7.4 };
  {
    const c = makeCanvas(1400, 720), g = c.getContext('2d');
    g.save(); g.beginPath(); g.moveTo(10, 10); g.lineTo(1390, 10); g.arc(700, 10, 690, 0, Math.PI); g.closePath(); g.clip();
    g.fillStyle = '#0d3f2a'; g.fillRect(0, 0, 1400, 720);
    g.strokeStyle = '#d9a93f'; g.lineWidth = 8; g.beginPath(); g.arc(700, 10, 684, 0, Math.PI); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.arc(700, 10, 330, 0.1, Math.PI - 0.1); g.stroke(); g.beginPath(); g.arc(700, 10, 390, 0.1, Math.PI - 0.1); g.stroke();
    g.fillStyle = '#ead9a8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `42px ${DECO}`;
    const s = 'BLACKJACK PAYS 3 TO 2'; const span = 1.9;
    [...s].forEach((ch, i) => { const a = Math.PI / 2 + span / 2 - (i / (s.length - 1)) * span; g.save(); g.translate(700 + Math.cos(a) * 360, 10 + Math.sin(a) * 360); g.rotate(a - Math.PI / 2); g.fillText(ch, 0, 0); g.restore(); });
    g.restore();
    plate(14.8, 7.6, c, BJ.x, BJ.y + 3.7, 0.03, { transparent: true });
  }
  // playing cards
  const SUITS = ['M12 21C6 16 2 12.5 2 8.500A4.8 4.8 0 0 1 12 6a4.8 4.8 0 0 1 10 2.500C22 12.5 18 16 12 21z', 'M12 2 20 12 12 22 4 12z', 'M12 2C14 6 21 9.5 21 14a4.5 4.5 0 0 1-7.8 3L14.5 22h-5L10.8 17A4.5 4.5 0 0 1 3 14C3 9.5 10 6 12 2z', 'M12 2a4.5 4.5 0 0 1 3.8 7A4.5 4.5 0 1 1 13.3 16.500L14.5 22h-5L10.7 16.500A4.5 4.5 0 1 1 8.2 9 4.5 4.5 0 0 1 12 2z'].map((d) => new Path2D(d));
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const cardTex = new Map();
  function cardCanvas(n) {
    const c = makeCanvas(200, 280), g = c.getContext('2d');
    if (n === null) { g.fillStyle = '#7a1420'; g.fillRect(0, 0, 200, 280); g.strokeStyle = '#f1dda4'; g.lineWidth = 6; g.strokeRect(12, 12, 176, 256); drawIcon(g, 'crown', 100, 140, 110, '#f1dda4'); return c; }
    const suit = Math.floor(n / 13), col = suit < 2 ? '#b3202a' : '#17171b';
    g.fillStyle = '#fbf7ec'; g.fillRect(0, 0, 200, 280); g.strokeStyle = '#bbb'; g.lineWidth = 3; g.strokeRect(1, 1, 198, 278);
    g.fillStyle = col; g.font = `64px ${SERIF}`; g.textAlign = 'center'; g.fillText(RANKS[n % 13], 42, 64);
    const s = (x, y, k) => { g.save(); g.translate(x - 12 * k, y - 12 * k); g.scale(k, k); g.fill(SUITS[suit]); g.restore(); };
    s(42, 98, 1.8); s(118, 180, 5);
    return c;
  }
  const cardMat = (n) => { if (!cardTex.has(n)) cardTex.set(n, new THREE.MeshStandardMaterial({ map: tex(cardCanvas(n)), color: '#b9b4a8', roughness: 0.9 })); return cardTex.get(n); };
  const casinoGroup = new THREE.Group();
  scene.add(casinoGroup);
  const cardGeo = new THREE.PlaneGeometry(1.25, 1.75).rotateX(-Math.PI / 2), chipGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.1, 24);
  const chipMats = new Map();
  const chipMat = (color) => { if (!chipMats.has(color)) chipMats.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.4 })); return chipMats.get(color); };
  function chips(x, y, amt, color) {
    const n = Math.max(1, Math.min(8, Math.ceil(Math.log2(amt / 25 + 1))));
    for (let i = 0; i < n; i++) { const m = new THREE.Mesh(chipGeo, chipMat(i % 2 ? '#f4ecd8' : color)); m.position.copy(at(x, y, TY + 0.1 + i * 0.105)); m.castShadow = true; casinoGroup.add(m); }
  }
  function setCasino(c, members) { // redraw chips and cards from the casino state (null clears the tables)
    casinoGroup.clear();
    if (!c) return;
    const color = (pid) => (members.find((m) => m.pid === pid) || { color: '#fff' }).color;
    if (c.game === 'roulette') {
      const boxes = betBoxes(), used = {};
      for (const [pid, bets] of Object.entries(c.bets)) for (const b of bets) {
        const box = boxes.find((q) => q.k === b.k && (q.n ?? null) === (b.n ?? null));
        if (!box) continue;
        const key = b.k + b.n, k = (used[key] = (used[key] || 0) + 1);
        chips(BET.x + box.x + box.w / 2 + (k - 1) * 0.3 - 0.1, BET.y + box.y + box.h / 2 + 0.12 * k, b.amt, color(Number(pid)));
      }
    } else {
      const lay = (cards, x, y) => cards.forEach((n, i) => { const m = new THREE.Mesh(cardGeo, cardMat(n)); m.position.copy(at(x + (i - (cards.length - 1) / 2) * 0.72, y - i * 0.05, TY + 0.06 + i * 0.012)); m.castShadow = true; m.receiveShadow = true; casinoGroup.add(m); });
      if (c.dealer.length) lay(c.dealer, BJ.x, BJ.y + 1.1);
      const hands = c.hands.length ? c.hands : Object.entries(c.bets).map(([p, bet]) => ({ p: Number(p), bet, cards: [] }));
      hands.forEach((h, i) => {
        const a = Math.PI / 2 - (i - (hands.length - 1) / 2) * Math.min(0.75, 2.1 / hands.length);
        const x = BJ.x + Math.cos(a) * 5.4, y = BJ.y + Math.sin(a) * 5.1;
        lay(h.cards, x, y); chips(x + (h.cards.length ? 1.35 : 0), y - 0.6, h.bet, color(h.p));
      });
    }
    stage.touchShadows();
  }

  // ---------------------------------------------------------------- the Bank's terminal
  const bankCanvas = makeCanvas(512, 384), bankTex = tex(bankCanvas);
  {
    const p = at(BANK_SPOT.x + 3, BANK_SPOT.y, TY);
    const g = new THREE.Group(); g.position.copy(p); g.rotation.y = Math.PI / 2; scene.add(g);
    add(join([boxAt(4.4, 0.35, 3.4, 0, 0.17, 0)]), M.wood, { parent: g, cast: true });
    add(join([boxAt(4.1, 0.1, 3.1, 0, 0.36, 0)]), M.gold, { parent: g });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 2.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: bankTex })); s.position.y = 0.42; g.add(s);
  }
  function drawBank(pot, ticketsLeft) {
    const g = bankCanvas.getContext('2d');
    g.fillStyle = '#0b0c10'; g.fillRect(0, 0, 512, 384); g.strokeStyle = '#d9a93f'; g.lineWidth = 6; g.strokeRect(14, 14, 484, 356);
    g.textAlign = 'center'; g.fillStyle = '#f1dda4'; g.font = `62px ${DECO}`; g.fillText('THE BANK', 256, 90);
    g.fillStyle = '#9b9486'; g.font = `34px ${SERIF}`; g.fillText('Free Parking pot', 256, 160);
    g.fillStyle = '#7ce3a1'; g.font = `84px ${SERIF}`; g.fillText(money(pot), 256, 245);
    g.fillStyle = '#9b9486'; g.font = `34px ${SERIF}`; g.fillText(`${ticketsLeft} bus tickets left`, 256, 318);
    bankTex.needsUpdate = true;
  }

  // ---------------------------------------------------------------- seats: portrait, deed tray, balance screen, credit card
  const seats = new Map(); // pid -> seat
  const seatGroup = new THREE.Group();
  scene.add(seatGroup);
  function buildSeat(m, i) {
    const s = seatSpot(i), g = new THREE.Group();
    seatGroup.add(g);
    const turn = s.dir > 0 ? 0 : Math.PI;
    const flat = (w, h, cnv, [x, y], lift) => { const t = tex(cnv); const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t })); p.position.copy(at(x, y, TY + lift)); p.rotation.y = turn; g.add(p); return t; };
    // tray with the deeds
    const tray = new THREE.Mesh(join([boxAt(8.6, 0.4, 2.3, 0, 0.2, 0)]), M.wood); tray.position.copy(at(...s.tray, TY)); tray.castShadow = true; g.add(tray);
    const trayC = makeCanvas(1024, 256); const trayT = flat(8.1, 2.02, trayC, s.tray, 0.41);
    // recessed screen with a gold frame
    const fr = new THREE.Mesh(boxAt(6, 0.16, 2.3, 0, 0.08, 0), M.gold); fr.position.copy(at(...s.screen, TY)); g.add(fr);
    const scrC = makeCanvas(768, 280); const scrT = flat(5.7, 2.05, scrC, s.screen, 0.17);
    // credit card
    const cc = makeCanvas(400, 252), q = cc.getContext('2d'), gr = q.createLinearGradient(0, 0, 400, 252);
    gr.addColorStop(0, '#101014'); gr.addColorStop(1, m.color); q.fillStyle = gr; q.fillRect(0, 0, 400, 252);
    q.fillStyle = '#f1dda4'; q.font = `30px ${DECO}`; q.fillText('OLAGLIGT BANK', 24, 48); q.fillRect(24, 82, 62, 46);
    q.fillStyle = '#fff'; q.font = '26px monospace'; q.fillText(`**** **** **** ${String(1931 + i * 137).slice(-4)}`, 24, 176); q.font = `26px ${SERIF}`; q.fillText(m.name.toUpperCase().slice(0, 20), 24, 222);
    const side = new THREE.MeshStandardMaterial({ color: '#222' });
    const card = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.05, 1.2), [side, side, new THREE.MeshStandardMaterial({ map: tex(cc), roughness: 0.35, metalness: 0.2 }), side, side, side]);
    const home = at(s.screen[0] + 4.2 * s.dir, s.screen[1], TY + 0.05); card.position.copy(home); card.rotation.y = turn; card.castShadow = true; g.add(card);
    // portrait panel standing at the chair
    const pc = makeCanvas(384, 512); const pt = tex(pc);
    const panel = new THREE.Group();
    const face = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 6), new THREE.MeshBasicMaterial({ map: pt })); face.position.z = 0.09;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(4.85, 6.35, 0.16), new THREE.MeshBasicMaterial({ color: m.color }));
    panel.add(frame, face); panel.position.copy(at(s.x, s.y + s.dir * 2.6, TY + 5.5)); g.add(panel);
    const seat = { m, i, spot: s, g, panel, frame, card, home, tray: [trayC, trayT], screen: [scrC, scrT], port: [pc, pt], sig: '', tsig: '' };
    seats.set(m.pid, seat);
  }
  function drawSeat(seat, state) {
    const p = state.players[seat.m.pid], m = seat.m;
    const props = Object.keys(p.owned), bld = props.reduce((a, id) => a + (state.props[id].lvl === 5 ? 0 : state.props[id].lvl === 6 ? 0 : state.props[id].lvl), 0);
    const sig = [p.cash, props.length, p.jail ? 1 : 0, p.bankrupt, m.auto, m.connected].join();
    if (sig !== seat.sig) {
      seat.sig = sig;
      const [sc, st] = seat.screen, g = sc.getContext('2d');
      g.fillStyle = '#08090c'; g.fillRect(0, 0, 768, 280); g.fillStyle = m.color; g.fillRect(0, 0, 768, 26);
      g.textAlign = 'center'; g.fillStyle = '#ede6d6'; g.font = `50px ${SERIF}`; g.fillText(m.name.toUpperCase(), 384, 92);
      g.fillStyle = p.bankrupt ? '#d2555a' : '#f1d48a'; g.font = `96px ${SERIF}`; g.fillText(p.bankrupt ? 'BANKRUPT' : money(p.cash), 384, 188);
      g.fillStyle = '#938c7d'; g.font = `34px ${SERIF}`; g.fillText(p.jail ? 'In jail' : `${props.length} propert${props.length === 1 ? 'y' : 'ies'}`, 384, 246);
      st.needsUpdate = true;
      const [pc, pt] = seat.port, h = pc.getContext('2d');
      h.drawImage(portraitCanvas(m), 0, 0, 384, 384);
      if (p.jail) { h.fillStyle = 'rgba(10,10,16,.35)'; h.fillRect(0, 0, 384, 384); h.fillStyle = '#2a2c33'; for (let x = 24; x < 384; x += 60) h.fillRect(x, 0, 16, 384); }
      if (p.bankrupt) { h.fillStyle = 'rgba(6,6,10,.72)'; h.fillRect(0, 0, 384, 384); h.save(); h.translate(192, 200); h.rotate(-0.35); h.fillStyle = '#e4484e'; h.font = `76px ${DECO}`; h.textAlign = 'center'; h.fillText('BUSTED', 0, 0); h.restore(); }
      h.fillStyle = '#0b0b10'; h.fillRect(0, 384, 384, 128); h.fillStyle = m.color; h.fillRect(0, 384, 384, 7);
      h.textAlign = 'center'; h.fillStyle = '#f4ecd8'; const t = fitText(h, m.name, 360, 44, 1, `$px ${SERIF}`); h.fillText(t.lines[0], 192, 436);
      h.fillStyle = '#f1d48a'; h.font = `46px ${SERIF}`; h.fillText(p.bankrupt ? 'Out' : money(p.cash), 192, 490);
      pt.needsUpdate = true;
    }
    // tray: one card per colour or kind, houses on the right
    const tally = new Map();
    for (const id of props) { const c = squareColor(sq[id]); tally.set(c, (tally.get(c) || 0) + 1); }
    const tsig = [...tally].map((e) => e.join()).join() + bld;
    if (tsig !== seat.tsig) {
      seat.tsig = tsig;
      const [c, t] = seat.tray, g = c.getContext('2d');
      g.fillStyle = '#3a130a'; g.fillRect(0, 0, 1024, 256);
      const list = [...tally].sort((a, b) => b[1] - a[1]).slice(0, 14), w = Math.min(112, 860 / Math.max(1, list.length));
      list.forEach(([color, n], i) => {
        const x = 20 + i * w, cw = Math.max(w - 8, 40);
        g.fillStyle = color === '#000000' ? '#25252b' : color; g.fillRect(x, 26, cw, 204); g.fillStyle = '#f4ecd8'; g.fillRect(x + cw * 0.12, 74, cw * 0.76, 92);
        g.fillStyle = '#1b1712'; g.textAlign = 'center'; g.font = `${Math.min(66, cw * 0.7)}px ${SERIF}`; g.fillText(n, x + cw / 2, 142);
        g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 3; g.strokeRect(x, 26, cw, 204);
      });
      for (let i = 0; i < Math.min(8, Math.ceil(bld / 2)); i++) { g.fillStyle = '#2fbf5f'; g.fillRect(900 + (i % 2) * 54, 26 + Math.floor(i / 2) * 52, 44, 40); g.fillStyle = '#1f8a43'; g.fillRect(900 + (i % 2) * 54, 26 + Math.floor(i / 2) * 52, 44, 12); }
      t.needsUpdate = true;
    }
  }
  const seatPos = (e, h = 1) => { if (typeof e === 'number' && seats.has(e)) return seats.get(e).home.clone().setY(TY + h); if (e === 'pot') return at(BANK_SPOT.x + 3, BANK_SPOT.y, TY + h); return at(BANK_SPOT.x + 3, BANK_SPOT.y, TY + h); };

  // ---------------------------------------------------------------- payments
  const coinGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.09, 24).rotateX(Math.PI / 2);
  const coinPool = [];
  function flyCoins(from, to, amt, ms) {
    const n = Math.max(2, Math.min(14, Math.round(Math.log2(amt / 10 + 2) * 1.6)));
    const a = seatPos(from), b = seatPos(to);
    for (let i = 0; i < n; i++) {
      const c = coinPool.pop() || new THREE.Mesh(coinGeo, M.gold);
      scene.add(c);
      const off = new THREE.Vector3((Math.random() - 0.5) * 1.6, 0, (Math.random() - 0.5) * 1.6), h = 5 + Math.random() * 3 + a.distanceTo(b) * 0.1, d = (i / n) * 0.45;
      c.visible = false;
      tween(ms * 1.9, (k) => { const t = Math.max(0, Math.min(1, (k - d) / (1 - 0.45))); c.visible = t > 0 && t < 1; c.position.lerpVectors(a, b, ease(t)).addScaledVector(off, 1 - t); c.position.y += Math.sin(t * Math.PI) * h; c.rotation.y += 0.25; }).then(() => { scene.remove(c); coinPool.push(c); });
    }
    // the payer taps their credit card on the way
    const seat = typeof from === 'number' && seats.get(from);
    if (seat && !seat.tapping) { seat.tapping = true; tween(ms * 1.7, (k) => { seat.card.position.copy(seat.home); seat.card.position.y += Math.sin(k * Math.PI) * 2; seat.card.rotation.z = Math.sin(k * Math.PI) * 0.6; }).then(() => { seat.tapping = false; }); }
  }

  // ---------------------------------------------------------------- a burst of light for big moments
  const burstGeo = new THREE.BufferGeometry(), BN = 260;
  burstGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BN * 3), 3));
  burstGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(BN * 3), 3));
  const burst = new THREE.Points(burstGeo, new THREE.PointsMaterial({ size: 0.55, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  burst.visible = false; burst.frustumCulled = false; scene.add(burst);
  function celebrate(p, colors = ['#ffd77a', '#ffffff', '#ff8ac4', '#8fe0ff'], ms = 1800, power = 1) {
    const pos = burstGeo.attributes.position, col = burstGeo.attributes.color, vel = [], c = new THREE.Color();
    for (let i = 0; i < BN; i++) { const a = Math.random() * 6.283, u = Math.random(); vel.push([Math.cos(a) * u * 7 * power, (4 + Math.random() * 9) * power, Math.sin(a) * u * 7 * power]); c.set(colors[i % colors.length]); col.setXYZ(i, c.r, c.g, c.b); }
    col.needsUpdate = true; burst.visible = true;
    tween(ms, (k) => { const t = (k * ms) / 1000; vel.forEach((v, i) => pos.setXYZ(i, p.x + v[0] * t, p.y + v[1] * t - 5.5 * t * t, p.z + v[2] * t)); pos.needsUpdate = true; burst.material.opacity = 1 - k * k; }).then(() => { burst.visible = false; });
  }

  // ---------------------------------------------------------------- public
  function seatPlayers(members) {
    for (const t of tokens.values()) scene.remove(t.g);
    tokens.clear(); seats.clear(); seatGroup.clear();
    const list = members.filter((m) => m.pid !== null).sort((a, b) => a.pid - b.pid);
    list.forEach((m) => { buildSeat(m, m.pid); tokens.set(m.pid, buildToken(m)); });
  }
  function updateMembers(members) { for (const m of members) { const s = seats.get(m.pid); if (s) { s.m = m; } } }

  function sync(state, members, { moveTokens = true } = {}) {
    updateMembers(members);
    const col = (pid) => members.find((m) => m.pid === pid)?.color || '#fff';
    owners.set(Object.entries(state.props).filter(([, p]) => p.owner !== null).map(([id, p]) => ({ id, color: col(p.owner), kind: p.mortgaged ? 1 : 0 })));
    setBuildings(state.props);
    for (const s of seats.values()) drawSeat(s, state);
    drawBank(state.pot, state.tickets);
    if (moveTokens) for (const p of state.players) { const t = tokens.get(p.id); if (t && !t.busy && (t.id !== p.loc || t.g.visible === p.bankrupt)) setToken(p.id, p.loc, !p.bankrupt); }
    stage.touchShadows();
  }
  function setActive(pid) {
    activePid = pid;
    const s = seats.get(pid);
    if (s) { arrow.material.color.set(s.m.color); halo.material.color.set(s.m.color); }
  }
  let hiddenSeat = null;
  function hidePortrait(pid) { hiddenSeat = pid; }

  function update(now, dt) {
    clock += Math.min(dt, 0.1) * 1000;
    for (const job of [...tasks]) job();
    const t = clock / 1000;
    marks.mesh.material.uniforms.time.value = t;
    holoMat.uniforms.time.value = t;
    if (!tasks.size) rotor.rotation.y += dt * 0.15, ballMesh.position.applyMatrix4(ballSpin(dt * 0.15));
    const a = tokens.get(activePid);
    arrow.visible = halo.visible = !!a && a.g.visible;
    if (arrow.visible) {
      const s = Math.max(1, stage.camera.position.distanceTo(a.g.position) / 32);
      arrow.position.copy(a.g.position); arrow.position.y += 1.3 * a.g.scale.x + 0.6 * s + Math.sin(t * 4) * 0.15; arrow.rotation.y = t * 2; arrow.scale.setScalar(s);
      halo.position.copy(a.g.position); halo.position.y = Math.max(SY + 0.05, a.g.position.y + 0.03); halo.scale.setScalar(a.g.scale.x * (1 + Math.sin(t * 5) * 0.06));
    }
    const cam = stage.camera.position;
    for (const [pid, s] of seats) { s.panel.visible = pid !== hiddenSeat && s.panel.position.distanceTo(cam) > 17; s.panel.rotation.y = Math.atan2(cam.x - s.panel.position.x, cam.z - s.panel.position.z); s.frame.material.color.set(s.m.color).multiplyScalar(pid === activePid ? 1.5 + Math.sin(t * 4) * 0.5 : 0.7); }
  }
  const spinM = new THREE.Matrix4(), back = new THREE.Matrix4();
  function ballSpin(a) { return spinM.makeTranslation(wheelPos.x, 0, wheelPos.z).multiply(back.makeRotationY(a)).multiply(back.makeTranslation(-wheelPos.x, 0, -wheelPos.z)); }

  return {
    tween, posOf, sync, seatPlayers, setActive, hidePortrait, setToken, walk, leap, rollDice, spinRoulette, setCasino, flyCoins, celebrate, update, seatPos,
    setFlip(v) { flip.v = v; }, marks, betBoxes, cardCanvas, deckMeshes, tokenPos: (pid) => tokens.get(pid)?.g.position.clone() ?? null,
    wheelPos, bjPos: at(BJ.x, BJ.y + 3.6, TY), betPos: at(BET.x + BET.w / 2, BET.y + BET.h / 2, TY),
    panelPos: (pid) => seats.get(pid)?.panel.position.clone() ?? null, busy: () => tasks.size > 0, Calc, squareIcon, inkOn,
  };
}
