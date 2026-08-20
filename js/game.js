import * as THREE from 'three';

/* ============================================================
   Bioluminescent Deep Tower — Abyss Defense
   Tower-defense hybrid. Bioluminescent deep-sea climber.
   Hook: day / night cycle rewrites enemy rules.
   Visuals match design mockup (isometric trench columns,
   neon hex pads, Phantasm Leviathan, HUD chrome).
   ============================================================ */

const TAU = Math.PI * 2;
const WAVE_MAX = 20;
const DEPTH_MAX = 5000;
const HULL_MAX = 1000;
const SHIELD_MAX = 500;
const LEVI_HP = 10000;

const COL = {
  cyan: 0x00e8f4,
  cyanHot: 0x6af8ff,
  teal: 0x00e8b0,
  magenta: 0xe840c8,
  magentaHot: 0xff5ad8,
  gold: 0xf0c428,
  orange: 0xff7a18,
  blue: 0x2a9cff,
  navy: 0x0a1828,
  platform: 0x0c1c30,
  platformTop: 0x1a3a58,
  platformSide: 0x10243c,
  edge: 0x3af8f0,
  purple: 0x5a2080,
};

const TOWER_DEF = {
  1: { id: 1, name: 'PRISM SPIRE', cost: 150, range: 34, rate: 0.12, dmg: 16, kind: 'laser', color: 0x00e8f4 },
  2: { id: 2, name: 'BIO-COIL', cost: 240, range: 14, rate: 0.55, dmg: 42, kind: 'chain', color: 0xe840c8 },
  3: { id: 3, name: 'MAGMA PYLON', cost: 380, range: 18, rate: 0.9, dmg: 110, kind: 'torpedo', color: 0xff7a18 },
  4: { id: 4, name: 'CRYO-EMITTER', cost: 450, range: 11, rate: 0.4, dmg: 18, kind: 'stasis', color: 0x2a9cff },
  5: { id: 5, name: 'ABYSSAL NOVA', cost: 1000, range: 22, rate: 8.5, dmg: 720, kind: 'nova', color: 0xf0c428 },
};

const keys = Object.create(null);
const pointer = { x: 0, y: 0, ndcX: 0, ndcY: 0, down: false };

let renderer, scene, camera, clock;
let audioCtx = null;
let muted = false;
let fpsAvg = 60;
let radarCtx = null;
let ready = false;

const tex = {};
const pads = [];
const towers = [];
const enemies = [];
const shots = [];
const fx = [];
const floaters = [];
const motes = [];
const lasers = [];
const chains = [];

let ghost = null;
let laserBeam = null;
let leviathan = null;
let skyMat = null;
let fog = null;
let nightLight = null;
let dayLight = null;

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmp3 = new THREE.Vector3();
const ndc = new THREE.Vector2();
const raycaster = new THREE.Raycaster();
const camHome = new THREE.Vector3(27.2, 18.6, 25.5);
const camLook = new THREE.Vector3(-3.8, 8.4, -0.2);

const state = {
  mode: 'menu',
  t: 0,
  playT: 0,
  score: 0,
  combo: 1,
  comboT: 0,
  bestCombo: 1,
  wave: 1,
  waveT: 0,
  waveDur: 32,
  spawning: false,
  spawnAcc: 0,
  waveLeft: 0,
  hull: HULL_MAX,
  shield: SHIELD_MAX,
  bio: 640,
  bioRate: 18,
  depth: 420,
  climb: 2.1,
  kills: 0,
  selected: 1,
  night: true,
  phaseT: 98,
  phaseDur: 98,
  qCd: 12,
  eCd: 0,
  spaceCd: 0,
  spaceT: 0,
  flareT: 0,
  over: false,
  victory: false,
  paused: false,
  contacts: 0,
  tension: 0.62,
};

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function rand(a, b) { return a + Math.random() * (b - a); }
function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
function $(id) { return document.getElementById(id); }
function setTxt(id, v) { const el = $(id); if (el) el.textContent = v; }
function fmt(n) { return Math.floor(n).toLocaleString('en-US'); }
function pad2(n) { return String(Math.floor(Math.abs(n))).padStart(2, '0'); }
function fmtTime(s) { s = Math.max(0, s); return `${pad2(s / 60)}:${pad2(s % 60)}`; }

function loadTex(url) {
  return new Promise((resolve) => {
    new THREE.TextureLoader().load(
      url,
      (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        resolve(t);
      },
      undefined,
      () => resolve(null)
    );
  });
}

function glowCanvas(hex, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, hex);
  grd.addColorStop(0.35, hex + '99');
  grd.addColorStop(1, hex + '00');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function spriteMat(map, opts = {}) {
  return new THREE.SpriteMaterial({
    map: map || undefined,
    color: map ? 0xffffff : (opts.fallback ?? 0xffffff),
    transparent: true,
    depthWrite: false,
    blending: opts.add ? THREE.AdditiveBlending : THREE.NormalBlending,
    opacity: opts.opacity ?? 1,
    alphaTest: opts.alphaTest ?? 0.04,
  });
}

function makeSprite(map, w, h, centerY = 0.5, opts = {}) {
  if (map && map.image && map.image.width && map.image.height) {
    const ar = map.image.width / map.image.height;
    if (w && !h) h = w / ar;
    else if (h && !w) w = h * ar;
    else if (w && h) {
      const target = w / h;
      if (ar > target) h = w / ar;
      else w = h * ar;
    }
  }
  const s = new THREE.Sprite(spriteMat(map, opts));
  s.scale.set(w || 1, h || 1, 1);
  s.center.set(0.5, centerY);
  return s;
}

function ensureAudio() {
  if (audioCtx) return audioCtx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  audioCtx = new AC();
  return audioCtx;
}
function blip(freq, dur, type, gain, slide) {
  if (muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq, ctx.currentTime);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), ctx.currentTime + dur);
  g.gain.setValueAtTime(gain || 0.04, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g); g.connect(ctx.destination);
  o.start(); o.stop(ctx.currentTime + dur + 0.02);
}

/* -------------------- scene -------------------- */

function buildSea() {
  fog = new THREE.FogExp2(0x071a2e, 0.016);
  scene.fog = fog;
  scene.background = new THREE.Color(0x071a2e);

  scene.add(new THREE.HemisphereLight(0x1a6a9a, 0x020810, 0.55));
  dayLight = new THREE.DirectionalLight(0x8ae8ff, 1.05);
  dayLight.position.set(12, 30, 16);
  scene.add(dayLight);
  nightLight = new THREE.PointLight(0xc050ff, 0.0, 80, 1.6);
  nightLight.position.set(10, 14, 4);
  scene.add(nightLight);
  scene.add(new THREE.AmbientLight(0x1a4868, 0.7));
  const fill = new THREE.DirectionalLight(0x00e8f4, 0.35);
  fill.position.set(-20, 12, 8);
  scene.add(fill);
  const peakLight = new THREE.PointLight(0x7af8ff, 1.4, 28, 1.4);
  peakLight.position.set(-8.4, 20, -1.4);
  scene.add(peakLight);

  // no ground disc — mockup is open water / fog, a plane reads as a horizon ring

  // distant volume planes
  const vg = glowCanvas('#0a3a58', 256);
  for (let i = 0; i < 6; i++) {
    const p = new THREE.Mesh(
      new THREE.PlaneGeometry(rand(18, 32), rand(22, 36)),
      new THREE.MeshBasicMaterial({
        map: vg, transparent: true, opacity: rand(0.08, 0.18),
        depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      })
    );
    p.position.set(rand(8, 30), rand(4, 16), rand(-18, 10));
    p.rotation.y = rand(-0.4, 0.4);
    scene.add(p);
  }

  const n = 420;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = rand(-28, 34);
    pos[i * 3 + 1] = rand(0.4, 28);
    pos[i * 3 + 2] = rand(-24, 22);
    const k = Math.random();
    if (k < 0.62) { col[i * 3] = 0.55; col[i * 3 + 1] = 0.95; col[i * 3 + 2] = 1; }
    else if (k < 0.86) { col[i * 3] = 1; col[i * 3 + 1] = 0.4; col[i * 3 + 2] = 0.85; }
    else { col[i * 3] = 1; col[i * 3 + 1] = 1; col[i * 3 + 2] = 1; }
    motes.push({ i, y: pos[i * 3 + 1], s: rand(0.15, 0.7), ph: rand(0, TAU) });
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({
    size: 0.18, vertexColors: true, transparent: true, opacity: 0.92,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  }));
  pts.userData.pos = pos;
  scene.add(pts);
  scene.userData.motes = pts;
}

function addEdges(mesh, color, opacity = 0.85) {
  const e = new THREE.EdgesGeometry(mesh.geometry);
  const lines = new THREE.LineSegments(e, new THREE.LineBasicMaterial({
    color, transparent: true, opacity,
  }));
  mesh.add(lines);
  return lines;
}

function zigLine(pts, color, opacity = 0.9) {
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  return new THREE.Line(g, new THREE.LineBasicMaterial({
    color, transparent: true, opacity,
  }));
}

const COLUMN_DEFS = [
  { x: -16.2, z: -9.4, w: 5.2, d: 5.0, h: 26.4 },
  { x: -12.4, z: -5.2, w: 4.6, d: 4.6, h: 22.0 },
  { x: -8.4, z: -1.4, w: 4.2, d: 4.2, h: 18.2 },
  { x: -5.0, z: 2.4, w: 3.8, d: 3.8, h: 13.6 },
  { x: -1.6, z: 5.6, w: 3.4, d: 3.4, h: 9.6 },
  { x: 1.6, z: 8.4, w: 3.0, d: 3.0, h: 6.4 },
  { x: -14.6, z: -1.8, w: 4.0, d: 4.0, h: 20.4 },
  { x: -10.2, z: 2.8, w: 3.6, d: 3.6, h: 15.2 },
  { x: -6.6, z: 6.4, w: 3.2, d: 3.2, h: 10.4 },
  { x: -18.4, z: -5.0, w: 4.4, d: 4.4, h: 23.6 },
];

const PAD_DEFS = [
  { x: -8.4, z: -1.4, pre: 1 },
  { x: -5.0, z: 2.4, pre: 2 },
  { x: -1.6, z: 5.6, pre: 3 },
  { x: 1.6, z: 8.4, pre: 4 },
  { x: -10.2, z: 2.8, pre: 4 },
  { x: -6.6, z: 6.4, pre: 5 },
  { x: -12.4, z: -5.2, pre: null },
  { x: -14.6, z: -1.8, pre: null },
  { x: -3.2, z: 8.8, pre: null, yOff: 6.2 },
  { x: 3.6, z: 6.2, pre: null, yOff: 4.8 },
  { x: -9.0, z: 5.4, pre: null, yOff: 9.2 },
  { x: 0.2, z: 3.2, pre: null, yOff: 8.4 },
];

function columnTop(x, z) {
  let best = 0;
  for (const c of COLUMN_DEFS) {
    if (Math.abs(c.x - x) < c.w * 0.55 && Math.abs(c.z - z) < c.d * 0.55) {
      best = Math.max(best, c.h);
    }
  }
  return best;
}

function makeHexGeom(rTop, rBot, h) {
  return new THREE.CylinderGeometry(rTop, rBot, h, 6);
}

function makeHexPadMesh(radius = 0.92) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    makeHexGeom(radius, radius * 1.08, 0.18),
    new THREE.MeshStandardMaterial({
      color: 0x0a1828, roughness: 0.72, metalness: 0.28,
      emissive: 0x042030, emissiveIntensity: 0.5,
    })
  );
  g.add(body);
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.02, radius * 1.1, 0.05, 6, 1, true),
    new THREE.MeshBasicMaterial({ color: COL.edge, transparent: true, opacity: 0.95 })
  );
  rim.position.y = 0.08;
  g.add(rim);
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.86, 6),
    new THREE.MeshBasicMaterial({ color: 0x081420, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
  );
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.1;
  g.add(top);
  return g;
}

function buildColumns() {
  const topMat = new THREE.MeshStandardMaterial({
    color: COL.platformTop, roughness: 0.72, metalness: 0.22,
    emissive: 0x0a3048, emissiveIntensity: 0.65,
  });
  const sideMat = new THREE.MeshStandardMaterial({
    color: COL.platformSide, roughness: 0.86, metalness: 0.12,
    emissive: 0x061828, emissiveIntensity: 0.5,
  });
  const mats = [sideMat, sideMat, topMat, sideMat, sideMat, sideMat];

  for (const c of COLUMN_DEFS) {
    const geo = new THREE.BoxGeometry(c.w, c.h, c.d);
    const mesh = new THREE.Mesh(geo, mats);
    mesh.position.set(c.x, c.h * 0.5, c.z);
    scene.add(mesh);
    addEdges(mesh, COL.edge, 0.95);

    // cyan vein on left face
    const x0 = c.x - c.w * 0.5 - 0.02;
    const yb = 0.4;
    const yt = c.h - 0.4;
    const z0 = c.z - c.d * 0.18;
    const zig = [];
    let y = yb, z = z0, dir = 1;
    while (y < yt) {
      zig.push(new THREE.Vector3(x0, y, z));
      y += rand(1.4, 2.6);
      z += dir * rand(0.5, 1.1);
      dir *= -1;
    }
    zig.push(new THREE.Vector3(x0, yt, z0 + 0.2));
    const vein = zigLine(zig, COL.cyanHot, 0.92);
    scene.add(vein);
  }
}

function buildRails() {
  const railMat = new THREE.MeshBasicMaterial({ color: 0x4a90b0 });
  const rungMat = new THREE.MeshBasicMaterial({ color: COL.cyanHot });
  const pairs = [
    [COLUMN_DEFS[0], COLUMN_DEFS[1]],
    [COLUMN_DEFS[1], COLUMN_DEFS[2]],
    [COLUMN_DEFS[2], COLUMN_DEFS[3]],
    [COLUMN_DEFS[3], COLUMN_DEFS[4]],
    [COLUMN_DEFS[4], COLUMN_DEFS[5]],
    [COLUMN_DEFS[6], COLUMN_DEFS[7]],
    [COLUMN_DEFS[7], COLUMN_DEFS[8]],
    [COLUMN_DEFS[1], COLUMN_DEFS[6]],
  ];
  for (const [a, b] of pairs) {
    const ax = a.x + a.w * 0.18, az = a.z + a.d * 0.18, ay = a.h + 0.08;
    const bx = b.x - b.w * 0.1, bz = b.z - b.d * 0.1, by = b.h + 0.08;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, len), railMat);
    rail.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    rail.lookAt(bx, by, bz);
    scene.add(rail);
    const rail2 = rail.clone();
    rail2.position.x += 0.55;
    rail2.position.z -= 0.12;
    scene.add(rail2);
    const steps = Math.max(4, Math.floor(len / 0.72));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.045, 0.045), rungMat);
      rung.position.set(ax + dx * t + 0.28, ay + dy * t, az + dz * t - 0.06);
      scene.add(rung);
      const node = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 8, 8),
        new THREE.MeshBasicMaterial({ color: COL.cyanHot })
      );
      node.position.copy(rung.position);
      scene.add(node);
    }
  }
}

function buildPads() {
  for (const pd of PAD_DEFS) {
    const y = (pd.yOff != null ? pd.yOff : columnTop(pd.x, pd.z)) + 0.12;
    const mesh = makeHexPadMesh(0.95);
    mesh.position.set(pd.x, y, pd.z);
    scene.add(mesh);
    const hit = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.05, 0.2, 6),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hit.position.copy(mesh.position);
    scene.add(hit);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.05, 1.18, 6),
      new THREE.MeshBasicMaterial({
        color: COL.cyan, transparent: true, opacity: 0.0, side: THREE.DoubleSide,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pd.x, y + 0.12, pd.z);
    scene.add(ring);
    pads.push({
      x: pd.x, z: pd.z, y, pre: pd.pre, used: false,
      mesh, hit, ring, tower: null,
    });
  }
}

/* -------------------- towers -------------------- */

function makePrismSpire() {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(
    new THREE.ConeGeometry(0.42, 1.85, 4),
    new THREE.MeshStandardMaterial({
      color: 0x0a1c2c, roughness: 0.55, metalness: 0.4,
      emissive: 0x042838, emissiveIntensity: 0.5,
    })
  );
  shaft.position.y = 1.05;
  g.add(shaft);
  addEdges(shaft, COL.edge, 0.7);
  const cap = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.32),
    new THREE.MeshStandardMaterial({
      color: 0x7af8ff, emissive: 0x00e8ff, emissiveIntensity: 1.15,
      roughness: 0.2, metalness: 0.6,
    })
  );
  cap.position.y = 2.08;
  g.add(cap);
  const glow = new THREE.Sprite(spriteMat(tex.glowCyan || glowCanvas('#00e8ff'), { add: true, opacity: 0.55, alphaTest: 0 }));
  glow.scale.set(1.6, 1.6, 1);
  glow.position.y = 2.1;
  g.add(glow);
  g.userData.muzzle = new THREE.Vector3(0, 2.15, 0);
  return g;
}

function makeBioCoil() {
  const g = new THREE.Group();
  const cyl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.28, 1.35, 10),
    new THREE.MeshStandardMaterial({
      color: 0x101018, roughness: 0.5, metalness: 0.45, emissive: 0x180818, emissiveIntensity: 0.4,
    })
  );
  cyl.position.y = 0.85;
  g.add(cyl);
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.34, 0.045, 8, 20),
      new THREE.MeshStandardMaterial({
        color: 0xff4ad0, emissive: 0xe840c8, emissiveIntensity: 0.95, roughness: 0.3,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.45 + i * 0.38;
    g.add(ring);
  }
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 12, 10),
    new THREE.MeshStandardMaterial({
      color: 0xd0c8e0, emissive: 0x8860a0, emissiveIntensity: 0.4, roughness: 0.35,
    })
  );
  cap.position.y = 1.62;
  g.add(cap);
  const aim = new THREE.Mesh(
    new THREE.TorusGeometry(0.72, 0.025, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0xff4ad0, transparent: true, opacity: 0.85 })
  );
  aim.position.y = 1.55;
  g.add(aim);
  g.userData.muzzle = new THREE.Vector3(0, 1.6, 0);
  return g;
}

function makeMagmaPylon() {
  const g = new THREE.Group();
  const cube = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 0.72, 0.72),
    new THREE.MeshStandardMaterial({
      color: 0xff7a18, emissive: 0xff5510, emissiveIntensity: 0.7, roughness: 0.35, metalness: 0.4,
    })
  );
  cube.position.y = 0.58;
  g.add(cube);
  addEdges(cube, 0xffc070, 0.85);
  const glow = new THREE.Sprite(spriteMat(tex.glowOrange || glowCanvas('#ff7a18'), { add: true, opacity: 0.5, alphaTest: 0 }));
  glow.scale.set(1.5, 1.5, 1);
  glow.position.y = 0.6;
  g.add(glow);
  g.userData.muzzle = new THREE.Vector3(0, 1.05, 0);
  return g;
}

function makeCryoEmitter() {
  const g = new THREE.Group();
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.48, 1.15, 4),
    new THREE.MeshStandardMaterial({
      color: 0x00d0e8, emissive: 0x0088aa, emissiveIntensity: 0.7, roughness: 0.3, metalness: 0.5,
    })
  );
  cone.position.y = 0.78;
  g.add(cone);
  addEdges(cone, COL.cyanHot, 0.8);
  for (let i = 0; i < 2; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.55 + i * 0.22, 0.018, 6, 24),
      new THREE.MeshBasicMaterial({ color: COL.cyan, transparent: true, opacity: 0.55 - i * 0.15 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.2;
    g.add(ring);
  }
  g.userData.muzzle = new THREE.Vector3(0, 1.15, 0);
  return g;
}

function makeAbyssalNova() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.38),
    new THREE.MeshStandardMaterial({
      color: 0xffe05a, emissive: 0xf0c428, emissiveIntensity: 1.1, roughness: 0.22, metalness: 0.55,
    })
  );
  core.position.y = 0.85;
  g.add(core);
  for (let i = 0; i < 4; i++) {
    const spike = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.7, 4),
      new THREE.MeshStandardMaterial({
        color: 0xffc020, emissive: 0xffaa00, emissiveIntensity: 0.8, roughness: 0.3,
      })
    );
    spike.position.y = 0.85;
    spike.rotation.z = i * Math.PI * 0.5;
    spike.translateY(0.42);
    g.add(spike);
  }
  const glow = new THREE.Sprite(spriteMat(tex.glowGold || glowCanvas('#ffe05a'), { add: true, opacity: 0.55, alphaTest: 0 }));
  glow.scale.set(1.8, 1.8, 1);
  glow.position.y = 0.85;
  g.add(glow);
  g.userData.muzzle = new THREE.Vector3(0, 0.9, 0);
  return g;
}

function buildTowerMesh(id) {
  if (id === 1) return makePrismSpire();
  if (id === 2) return makeBioCoil();
  if (id === 3) return makeMagmaPylon();
  if (id === 4) return makeCryoEmitter();
  return makeAbyssalNova();
}

function placeTower(pad, id, free) {
  if (!pad || pad.used) return false;
  const def = TOWER_DEF[id];
  if (!def) return false;
  if (!free && state.bio < def.cost) {
    blip(140, 0.12, 'square', 0.03);
    return false;
  }
  if (!free) state.bio -= def.cost;
  const mesh = buildTowerMesh(id);
  mesh.position.set(pad.x, pad.y, pad.z);
  scene.add(mesh);
  const t = {
    id, def, pad, mesh,
    cd: 0,
    origin: new THREE.Vector3(pad.x, pad.y + (mesh.userData.muzzle?.y || 1.2), pad.z),
  };
  pad.used = true;
  pad.tower = t;
  towers.push(t);
  blip(420 + id * 40, 0.1, 'triangle', 0.04, 780);
  return true;
}

function buildGhost() {
  ghost = new THREE.Group();
  const hex = makeHexPadMesh(0.95);
  hex.traverse((o) => {
    if (o.material) {
      o.material = o.material.clone();
      o.material.transparent = true;
      o.material.opacity = 0.45;
      o.material.depthWrite = false;
    }
  });
  ghost.add(hex);
  const range = new THREE.Mesh(
    new THREE.RingGeometry(5.8, 6.05, 48),
    new THREE.MeshBasicMaterial({
      color: COL.cyan, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false,
    })
  );
  range.rotation.x = -Math.PI / 2;
  range.position.y = 0.14;
  ghost.add(range);
  ghost.userData.range = range;
  ghost.visible = false;
  scene.add(ghost);
}

function setGhostKind(id) {
  const keep = new Set([ghost.children[0], ghost.userData.range]);
  for (let i = ghost.children.length - 1; i >= 0; i--) {
    const ch = ghost.children[i];
    if (keep.has(ch)) continue;
    ghost.remove(ch);
  }
  const m = buildTowerMesh(id);
  m.traverse((o) => {
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((mat) => {
        mat.transparent = true;
        mat.opacity = 0.4;
        mat.depthWrite = false;
      });
    }
  });
  ghost.add(m);
  const def = TOWER_DEF[id];
  if (ghost.userData.range && def) {
    const vis = Math.min(4.2, 1.6 + def.range * 0.08);
    ghost.userData.range.geometry.dispose();
    ghost.userData.range.geometry = new THREE.RingGeometry(vis * 0.88, vis, 48);
  }
}

/* -------------------- enemies -------------------- */

function enemyStats(kind, wave) {
  const w = 1 + wave * 0.12;
  if (kind === 'ray') return { hp: 260 * w, spd: 1.25, dmg: 22, r: 0.7, score: 40, bio: 8 };
  if (kind === 'starC') return { hp: 140 * w, spd: 1.65, dmg: 14, r: 0.55, score: 28, bio: 5 };
  if (kind === 'starP') return { hp: 170 * w, spd: 1.45, dmg: 18, r: 0.6, score: 36, bio: 7 };
  if (kind === 'dart') return { hp: 80 * w, spd: 1.9, dmg: 10, r: 0.38, score: 16, bio: 3 };
  if (kind === 'jelly') return { hp: 320 * w, spd: 0.85, dmg: 30, r: 0.9, score: 70, bio: 14 };
  if (kind === 'levi') return { hp: LEVI_HP * (0.55 + wave * 0.04), spd: 0.42, dmg: 90, r: 1.6, score: 2400, bio: 220 };
  return { hp: 90, spd: 1.4, dmg: 12, r: 0.5, score: 20, bio: 4 };
}

function spawnPoint() {
  return {
    x: rand(8, 16),
    y: rand(6.5, 14),
    z: rand(-6, 8),
  };
}

function makeEnemy(kind) {
  const st = enemyStats(kind, state.wave);
  const e = {
    kind, hp: st.hp, max: st.hp, spd: st.spd, dmg: st.dmg, r: st.r,
    score: st.score, bio: st.bio, alive: true,
    x: 0, y: 0, z: 0, t: 0, slow: 1, hitT: 0,
    group: new THREE.Group(),
    segs: [],
  };
  const sp = spawnPoint();
  if (kind === 'levi') {
    e.x = 10.4; e.y = 12.8; e.z = -1.2;
    e.path = makeLeviPath();
    e.u = 0.22;
    buildLeviathan(e);
    leviathan = e;
    $('boss-plate')?.classList.remove('hidden');
  } else {
    e.x = sp.x; e.y = sp.y; e.z = sp.z;
    let map = null;
    let sc = 1.15;
    if (kind === 'ray') { map = tex.ray; sc = 1.85; }
    else if (kind === 'starC') { map = tex.starC; sc = 1.45; }
    else if (kind === 'starP') { map = tex.starP; sc = 1.55; }
    else if (kind === 'dart') { map = tex.dart; sc = 1.05; }
    else if (kind === 'jelly') { map = tex.jelly; sc = 2.4; }
    const spr = makeSprite(map, sc, sc, 0.5, { fallback: kind === 'starP' ? COL.magenta : COL.cyan });
    e.group.add(spr);
    e.sprite = spr;
    const glow = new THREE.Sprite(spriteMat(
      kind === 'starP' || kind === 'jelly' ? (tex.glowMag || glowCanvas('#e840c8')) : (tex.glowCyan || glowCanvas('#00e8ff')),
      { add: true, opacity: 0.32, alphaTest: 0 }
    ));
    glow.scale.set(sc * 0.85, sc * 0.85, 1);
    glow.material.opacity = 0.22;
    e.group.add(glow);
  }
  if (kind !== 'levi') e.group.position.set(e.x, e.y, e.z);
  else e.group.position.set(0, 0, 0);
  scene.add(e.group);
  enemies.push(e);
  return e;
}

function makeLeviPath() {
  const pts = [
    new THREE.Vector3(13.2, 14.0, -4.8),
    new THREE.Vector3(10.4, 12.8, -1.2),
    new THREE.Vector3(7.8, 11.8, 2.0),
    new THREE.Vector3(5.6, 10.8, 4.6),
    new THREE.Vector3(4.0, 9.6, 6.8),
    new THREE.Vector3(3.0, 8.4, 8.6),
  ];
  return new THREE.CatmullRomCurve3(pts);
}

function buildLeviathan(e) {
  const n = 12;
  for (let i = 0; i < n; i++) {
    const isHead = i === 0;
    const map = isHead ? tex.leviHead : tex.leviSeg;
    const sc = isHead ? 3.1 : 2.05;
    const spr = makeSprite(map, isHead ? sc * 1.2 : sc, sc, 0.5, { fallback: 0x5a2080 });
    e.group.add(spr);
    e.segs.push(spr);
    if (!isHead && i % 3 === 0 && tex.leviNode) {
      const node = makeSprite(tex.leviNode, 0.55, 0.85, 0.1);
      node.position.y = 0.62;
      spr.add(node);
    }
  }
  e.group.position.set(0, 0, 0);
}

function updateLeviathan(e, dt) {
  e.u = clamp(e.u + dt * 0.018 * e.spd * e.slow * nightMul(), 0, 0.97);
  const curve = e.path;
  const n = e.segs.length;
  for (let i = 0; i < n; i++) {
    const u = clamp(e.u - i * 0.028, 0, 1);
    curve.getPointAt(u, tmp);
    e.segs[i].position.copy(tmp);
    const u2 = clamp(u + 0.02, 0, 1);
    curve.getPointAt(u2, tmp2);
    e.segs[i].position.y += Math.sin(state.t * 1.4 + i * 0.45) * 0.12;
  }
  curve.getPointAt(e.u, tmp);
  e.x = tmp.x; e.y = tmp.y; e.z = tmp.z;
}

function nightMul() {
  return state.night ? 1.5 : 1;
}
function critChance() {
  return state.night ? 0.38 : 0.12;
}
function harvestMul() {
  return state.night ? 2 : 1;
}

function damageEnemy(e, amount, kind, worldPos) {
  if (!e.alive) return;
  let dmg = amount;
  let crit = false;
  if (Math.random() < critChance()) {
    dmg = Math.floor(dmg * (state.night ? 1.3 : 1.2) * 1.85);
    crit = true;
  }
  e.hp -= dmg;
  e.hitT = 0.12;
  spawnFloater(
    worldPos || tmp.set(e.x, e.y + 0.8, e.z),
    crit ? `CRIT -${fmt(dmg)}!` : (kind === 'shock' ? `SHOCK -${fmt(dmg)}` : kind === 'chain' ? `CHAIN -${fmt(dmg)}` : `-${fmt(dmg)}`),
    crit ? 'crit' : (kind === 'shock' ? 'shock' : kind === 'chain' ? 'chain' : 'dmg')
  );
  if (crit) spawnBurst(e.x, e.y, e.z, 'crit');
  if (e.hp <= 0) killEnemy(e);
}

function killEnemy(e) {
  if (!e.alive) return;
  e.alive = false;
  state.kills++;
  state.combo = Math.min(9.9, state.combo + 0.15);
  state.comboT = 3.2;
  state.bestCombo = Math.max(state.bestCombo, state.combo);
  const sc = Math.floor(e.score * state.combo);
  state.score += sc;
  const bioGain = Math.floor(e.bio * harvestMul());
  state.bio += bioGain;
  spawnFloater(tmp.set(e.x, e.y + 1.1, e.z), `+${bioGain} BIO`, 'bio');
  spawnBurst(e.x, e.y, e.z, e.kind === 'starP' ? 'mag' : 'cyan');
  blip(e.kind === 'levi' ? 90 : 240, 0.16, 'sawtooth', 0.035, 60);
  scene.remove(e.group);
  if (e.kind === 'levi') {
    leviathan = null;
    $('boss-plate')?.classList.add('hidden');
  }
}

function leakDamage(amount) {
  let a = amount;
  if (state.spaceT > 0) a *= 0.55;
  if (state.shield > 0) {
    const take = Math.min(state.shield, a);
    state.shield -= take;
    a -= take;
  }
  if (a > 0) state.hull -= a;
  if (state.hull <= 0) {
    state.hull = 0;
    endGame(false);
  }
}

/* -------------------- combat -------------------- */

function nearestEnemy(x, y, z, range, pred) {
  let best = null, bd = range * range;
  for (const e of enemies) {
    if (!e.alive) continue;
    if (pred && !pred(e)) continue;
    const d = (e.x - x) ** 2 + (e.y - y) ** 2 + (e.z - z) ** 2;
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function enemiesInRange(x, y, z, range) {
  const r2 = range * range;
  const out = [];
  for (const e of enemies) {
    if (!e.alive) continue;
    const d = (e.x - x) ** 2 + (e.y - y) ** 2 + (e.z - z) ** 2;
    if (d <= r2) out.push(e);
  }
  return out;
}

function ensureLaser() {
  if (laserBeam) return;
  const geo = new THREE.CylinderGeometry(0.09, 0.09, 1, 8, 1, true);
  geo.translate(0, 0.5, 0);
  geo.rotateX(Math.PI / 2);
  laserBeam = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color: 0x4af8e8, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  laserBeam.visible = false;
  scene.add(laserBeam);
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 1, 6, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xb8ffff, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  core.geometry.translate(0, 0.5, 0);
  core.geometry.rotateX(Math.PI / 2);
  laserBeam.add(core);
  laserBeam.userData.core = core;
}

function aimBeam(beam, from, to) {
  const dir = tmp.copy(to).sub(from);
  const len = dir.length();
  beam.position.copy(from);
  beam.lookAt(to);
  beam.scale.set(1, 1, len);
  if (beam.userData.core) beam.userData.core.scale.set(1, 1, 1);
}

function spawnShot(kind, from, e, dmg) {
  const g = new THREE.Group();
  let spr;
  if (kind === 'torpedo') spr = makeSprite(tex.torpedo || tex.glowOrange, 0.55, 0.28, 0.5, { add: true, fallback: COL.orange, alphaTest: 0 });
  else spr = makeSprite(tex.glowGold || tex.glowCyan, 0.28, 0.28, 0.5, { add: true, fallback: COL.gold, alphaTest: 0 });
  g.add(spr);
  g.position.copy(from);
  scene.add(g);
  shots.push({
    kind, mesh: g, e, dmg,
    x: from.x, y: from.y, z: from.z,
    spd: kind === 'torpedo' ? 14 : 18,
    life: 2.4,
  });
}

function spawnBurst(x, y, z, kind) {
  const map = kind === 'crit' ? tex.crit : (kind === 'mag' ? tex.shock : tex.glowCyan);
  const s = makeSprite(map || glowCanvas(kind === 'mag' ? '#ff4ad0' : '#7af8ff'), 1.4, 1.4, 0.5, { add: true, alphaTest: 0 });
  s.position.set(x, y, z);
  scene.add(s);
  fx.push({ mesh: s, t: 0, life: 0.35, s0: 0.6, s1: 2.2 });
}

function spawnFloater(pos, text, cls) {
  const el = document.createElement('div');
  el.className = `floater ${cls}`;
  el.textContent = text;
  $('float-layer').appendChild(el);
  floaters.push({ el, x: pos.x, y: pos.y, z: pos.z, t: 0, life: 1.15 });
}

function projectFloater(f) {
  tmp.set(f.x, f.y + f.t * 1.4, f.z).project(camera);
  const x = (tmp.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-tmp.y * 0.5 + 0.5) * window.innerHeight;
  f.el.style.left = `${x}px`;
  f.el.style.top = `${y}px`;
  f.el.style.opacity = String(1 - f.t / f.life);
}

function fireTower(t, dt) {
  t.cd -= dt;
  const o = t.origin;
  o.set(t.pad.x, t.pad.y + (t.mesh.userData.muzzle?.y || 1.2), t.pad.z);
  const e = nearestEnemy(o.x, o.y, o.z, t.def.range);
  if (!e) {
    if (t.id === 1) laserBeam.visible = false;
    return;
  }
  if (t.id === 1) {
    ensureLaser();
    tmp2.set(e.x, e.y, e.z);
    aimBeam(laserBeam, o, tmp2);
    laserBeam.visible = true;
    if (t.cd <= 0) {
      t.cd = t.def.rate;
      damageEnemy(e, t.def.dmg, 'laser', tmp2);
      t._oc = (t._oc || 0) + t.def.rate;
      if (t._oc > 1.15) {
        t._oc = 0;
        spawnFloater(tmp.set(lerp(o.x, e.x, 0.72), lerp(o.y, e.y, 0.72) + 0.4, lerp(o.z, e.z, 0.72)), 'LASER OVERCHARGE', 'overcharge');
      }
      blip(880, 0.04, 'square', 0.02);
    }
    return;
  }
  if (t.cd > 0) return;
  t.cd = t.def.rate;
  if (t.id === 2) {
    const list = enemiesInRange(o.x, o.y, o.z, t.def.range);
    list.sort((a, b) => ((a.x - o.x) ** 2 + (a.z - o.z) ** 2) - ((b.x - o.x) ** 2 + (b.z - o.z) ** 2));
    const chain = list.slice(0, 5);
    const pts = [o.clone()];
    chain.forEach((en, i) => {
      damageEnemy(en, t.def.dmg * (1 - i * 0.12), i === 0 ? 'shock' : 'chain', tmp.set(en.x, en.y, en.z));
      pts.push(new THREE.Vector3(en.x, en.y, en.z));
    });
    if (pts.length > 1) {
      const lg = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(lg, new THREE.LineBasicMaterial({
        color: 0xff4ad0, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      scene.add(line);
      chains.push({ mesh: line, t: 0, life: 0.18 });
    }
    blip(520, 0.08, 'sawtooth', 0.03, 180);
  } else if (t.id === 3) {
    spawnShot('torpedo', o, e, t.def.dmg);
    blip(180, 0.1, 'square', 0.03, 90);
  } else if (t.id === 4) {
    const list = enemiesInRange(o.x, o.y, o.z, t.def.range);
    for (const en of list) {
      en.slow = Math.min(en.slow, 0.42);
      damageEnemy(en, t.def.dmg, 'laser', tmp.set(en.x, en.y, en.z));
    }
    spawnBurst(o.x, o.y + 0.4, o.z, 'cyan');
    blip(640, 0.08, 'sine', 0.025, 420);
  } else if (t.id === 5) {
    const list = enemiesInRange(o.x, o.y, o.z, t.def.range);
    for (const en of list) damageEnemy(en, t.def.dmg, 'laser', tmp.set(en.x, en.y, en.z));
    spawnBurst(o.x, o.y + 1, o.z, 'crit');
    const nova = makeSprite(tex.crit || tex.glowGold, 2, 2, 0.5, { add: true, alphaTest: 0 });
    nova.position.copy(o);
    scene.add(nova);
    fx.push({ mesh: nova, t: 0, life: 0.55, s0: 1.2, s1: 8 });
    blip(80, 0.35, 'sawtooth', 0.05, 40);
  }
}

/* -------------------- waves -------------------- */

function waveRoster(w) {
  const n = 8 + w * 3;
  const list = [];
  for (let i = 0; i < n; i++) {
    let k = 'dart';
    const r = Math.random();
    if (w >= 3 && r < 0.28) k = 'ray';
    else if (r < 0.42) k = 'starC';
    else if (r < 0.62) k = 'starP';
    else if (w >= 6 && r < 0.74) k = 'jelly';
    else k = 'dart';
    list.push(k);
  }
  if (w === 1 || w === 5 || w === 10 || w === 14 || w === 18 || w === 20) list.unshift('levi');
  return list;
}

function startWave(w) {
  state.wave = w;
  state.waveT = 0;
  state.waveDur = 26 + w * 1.1;
  state.spawning = true;
  state.spawnAcc = 0;
  state.roster = waveRoster(w);
  state.waveLeft = state.roster.length;
  if (state.roster[0] === 'levi') makeEnemy(state.roster.shift());
  if (state.roster.length) makeEnemy(state.roster.shift());
  blip(220, 0.18, 'square', 0.04, 440);
}

function updateWaves(dt) {
  if (state.spawning && state.roster.length) {
    state.spawnAcc += dt;
    const gap = Math.max(0.28, 0.62 - state.wave * 0.02);
    if (state.spawnAcc >= gap) {
      state.spawnAcc = 0;
      makeEnemy(state.roster.shift());
    }
  } else if (state.spawning && !state.roster.length) {
    state.spawning = false;
  }
  const live = enemies.some((e) => e.alive);
  if (!state.spawning && !live && !state.over) {
    if (state.wave >= WAVE_MAX) {
      endGame(true);
    } else {
      state.waveT += dt;
      if (state.waveT > 3.2) startWave(state.wave + 1);
    }
  }
}

/* -------------------- skills -------------------- */

function useAnchor() {
  if (state.spaceCd > 0) return;
  state.spaceCd = 14;
  state.spaceT = 4.5;
  state.climb = 3.4;
  blip(160, 0.2, 'sine', 0.04, 80);
  for (const p of pads) spawnBurst(p.x, p.y + 0.2, p.z, 'cyan');
}

function useFlare() {
  if (state.qCd > 0) return;
  state.qCd = 12;
  state.flareT = 0.6;
  for (const e of enemies) {
    if (!e.alive) continue;
    e.slow = Math.min(e.slow, 0.35);
    damageEnemy(e, 55 + state.wave * 4, 'shock', tmp.set(e.x, e.y, e.z));
  }
  blip(980, 0.25, 'sine', 0.045, 220);
}

function useRepair() {
  if (state.eCd > 0) return;
  state.eCd = 16;
  state.hull = clamp(state.hull + 160, 0, HULL_MAX);
  state.shield = clamp(state.shield + 180, 0, SHIELD_MAX);
  spawnFloater(tmp.set(-6, 12, 0), '+REPAIR SWARM', 'heal');
  blip(360, 0.22, 'sine', 0.04, 720);
}

/* -------------------- HUD -------------------- */

function drawRadar() {
  if (!radarCtx) return;
  const c = radarCtx;
  const w = c.canvas.width, h = c.canvas.height;
  const cx = w / 2, cy = h / 2, R = w * 0.42;
  c.clearRect(0, 0, w, h);
  c.strokeStyle = '#00e8f4';
  c.globalAlpha = 0.85;
  c.lineWidth = 2;
  for (let i = 1; i <= 4; i++) {
    c.beginPath(); c.arc(cx, cy, R * (i / 4), 0, TAU); c.stroke();
  }
  c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy);
  c.moveTo(cx, cy - R); c.lineTo(cx, cy + R); c.stroke();
  const sweep = state.t * 1.4;
  c.strokeStyle = 'rgba(0,232,244,0.35)';
  c.beginPath(); c.moveTo(cx, cy);
  c.lineTo(cx + Math.cos(sweep) * R, cy + Math.sin(sweep) * R); c.stroke();
  c.globalAlpha = 1;
  for (const e of enemies) {
    if (!e.alive) continue;
    const rx = cx + (e.x + 4) * 2.1;
    const ry = cy - (e.z) * 2.1;
    if (Math.hypot(rx - cx, ry - cy) > R) continue;
    c.fillStyle = e.kind === 'levi' ? '#ff4ad0' : (e.kind === 'starP' ? '#e840c8' : '#ffb020');
    c.beginPath(); c.arc(rx, ry, e.kind === 'levi' ? 4.5 : 2.6, 0, TAU); c.fill();
  }
  c.fillStyle = '#00e8f4';
  c.beginPath(); c.arc(cx, cy, 3, 0, TAU); c.fill();
}

function updateHUD() {
  setTxt('hud-depth', `${fmt(state.depth)} m`);
  setTxt('hud-hull', `${Math.floor(state.hull)}/${HULL_MAX}`);
  setTxt('hud-shield', `${Math.floor(state.shield)}/${SHIELD_MAX}`);
  const hb = $('bar-hull'); if (hb) hb.style.width = `${(state.hull / HULL_MAX) * 100}%`;
  const sb = $('bar-shield'); if (sb) sb.style.width = `${(state.shield / SHIELD_MAX) * 100}%`;
  setTxt('hud-bio', fmt(state.bio));
  const rate = Math.floor(state.bioRate * harvestMul() + (state.spaceT > 0 ? 20 : 0));
  setTxt('hud-bio-rate', `(+${rate}/s)`);
  setTxt('hud-score', fmt(state.score));
  setTxt('hud-combo', `[ x${state.combo.toFixed(1)} COMBO ]`);
  setTxt('hud-wave', `WAVE ${String(state.wave).padStart(2, '0')}`);
  setTxt('hud-wave-max', `/ ${WAVE_MAX} [SURVIVAL]`);
  setTxt('hud-climb', `${state.climb.toFixed(1)} m/s`);
  setTxt('hud-tension', `${Math.floor(state.tension * 100)}%`);
  const p = 18 + (state.depth / DEPTH_MAX) * 42;
  setTxt('hud-pressure', `${p.toFixed(1)} MPa`);
  setTxt('hud-temp', `${(2.8 - state.depth / DEPTH_MAX).toFixed(1)} °C`);
  const nLive = enemies.filter((e) => e.alive).length;
  state.contacts = nLive;
  setTxt('hud-contacts', `${nLive} CONTACTS`);
  setTxt('hud-scan', nLive ? '[ACTIVE SCANNING]' : '[CLEAR]');

  const night = state.night;
  setTxt('phase-title', night ? 'NIGHT PHASE: BLOOD ABYSS' : 'DAY PHASE: PHOTON DRIFT');
  setTxt('hud-phase-t', fmtTime(state.phaseT));
  const mods = $('phase-mods');
  if (mods) {
    mods.innerHTML = night
      ? `<li class="warn">△ SWARM FRENZIED (+50% SPD)</li>
         <li class="ok">▲ TOWER CRIT OVERCHARGE (+30%)</li>
         <li class="ok">⬡ BIOMASS HARVEST x2.0</li>`
      : `<li class="info">▽ SWARM CALM (−20% SPD)</li>
         <li class="ok">▲ SHIELD REGEN (+12/s)</li>
         <li class="info">⬡ BIOMASS HARVEST x1.0</li>`;
  }
  const pie = $('cycle-pie');
  if (pie) {
    const frac = 1 - state.phaseT / state.phaseDur;
    const ang = night ? 180 + frac * 180 : frac * 180;
    if (night) {
      pie.style.background = `conic-gradient(#2ee0c8 0deg, #2ee0c8 180deg, #c84cff 180deg, #c84cff 360deg)`;
    } else {
      pie.style.background = `conic-gradient(#2ee0c8 0deg, #2ee0c8 360deg)`;
    }
    const needle = $('cycle-needle');
    if (needle) needle.style.transform = `translate(-50%, -100%) rotate(${ang}deg)`;
  }

  if (leviathan && leviathan.alive) {
    $('boss-plate')?.classList.remove('hidden');
    setTxt('boss-hp-txt', `${fmt(Math.max(0, leviathan.hp))} / ${fmt(leviathan.max)}`);
    const bb = $('bar-boss');
    if (bb) bb.style.width = `${clamp(leviathan.hp / leviathan.max, 0, 1) * 100}%`;
    tmp.set(leviathan.x, leviathan.y + 1.6, leviathan.z).project(camera);
    const plate = $('boss-plate');
    if (plate) {
      plate.style.left = `${(tmp.x * 0.5 + 0.5) * 100}%`;
      plate.style.top = `${(-tmp.y * 0.5 + 0.5) * 100 - 6}%`;
    }
  } else {
    $('boss-plate')?.classList.add('hidden');
  }

  for (let i = 1; i <= 5; i++) {
    const card = $(`card-${i}`);
    if (!card) continue;
    card.classList.toggle('selected', state.selected === i);
    card.classList.toggle('locked', state.bio < TOWER_DEF[i].cost);
    const r = $(`ready-${i}`);
    if (r) r.textContent = state.bio >= TOWER_DEF[i].cost ? 'READY' : 'LOW BIO';
  }
  setTxt('ready-space', state.spaceCd > 0 ? `${state.spaceCd.toFixed(0)}s CD` : 'READY');
  setTxt('ready-q', state.qCd > 0 ? `${state.qCd.toFixed(0)}s CD` : 'READY');
  setTxt('ready-e', state.eCd > 0 ? `${state.eCd.toFixed(0)}s CD` : 'READY');
  $('ready-q')?.classList.toggle('cd', state.qCd > 0);
  $('ready-space')?.classList.toggle('cd', state.spaceCd > 0);
  $('ready-e')?.classList.toggle('cd', state.eCd > 0);

  drawRadar();
}

function endGame(win) {
  if (state.over) return;
  state.over = true;
  state.victory = win;
  state.mode = 'results';
  $('hud').classList.add('hidden');
  $('results').classList.remove('hidden');
  setTxt('res-head', win ? 'TRENCH HOLDS' : 'HULL BREACH');
  setTxt('res-sub', win ? 'ABYSS DEFENSE COMPLETE' : 'STATION LOST TO THE ABYSS');
  setTxt('res-score', fmt(state.score));
  setTxt('res-combo', `x${state.bestCombo.toFixed(1)}`);
  setTxt('res-waves', `${state.wave}/${WAVE_MAX}`);
  setTxt('res-kills', fmt(state.kills));
  setTxt('res-depth', `${fmt(state.depth)} m`);
  setTxt('res-bio', fmt(state.bio));
  blip(win ? 420 : 80, 0.4, win ? 'sine' : 'sawtooth', 0.05, win ? 880 : 40);
}

/* -------------------- loop -------------------- */

function tickEnemies(dt) {
  const target = tmp3.set(-4.5, 9.5, 2.5);
  for (const e of enemies) {
    if (!e.alive) continue;
    if (e.kind === 'levi') {
      updateLeviathan(e, dt);
      if (e.u > 0.92) {
        leakDamage(e.dmg * dt * 2.2);
      }
      continue;
    }
    const spd = e.spd * e.slow * nightMul();
    const dx = target.x - e.x, dy = (target.y + Math.sin(e.t * 1.3) * 0.8) - e.y, dz = target.z - e.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    e.x += (dx / len) * spd * dt;
    e.y += (dy / len) * spd * dt * 0.6;
    e.z += (dz / len) * spd * dt;
    e.t += dt;
    e.slow = lerp(e.slow, 1, dt * 0.35);
    e.group.position.set(e.x, e.y, e.z);
    if (e.sprite) {
      const s = e.sprite.scale.x;
      e.sprite.material.opacity = e.hitT > 0 ? 0.55 : 1;
      e.group.rotation.z = Math.sin(state.t * 2 + e.x) * 0.12;
    }
    e.hitT = Math.max(0, e.hitT - dt);
    if (len < 2.4) {
      leakDamage(e.dmg);
      killEnemy(e);
    }
  }
  for (let i = enemies.length - 1; i >= 0; i--) {
    if (!enemies[i].alive) enemies.splice(i, 1);
  }
}

function tickShots(dt) {
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i];
    s.life -= dt;
    if (!s.e.alive || s.life <= 0) {
      scene.remove(s.mesh);
      shots.splice(i, 1);
      continue;
    }
    tmp.set(s.e.x - s.x, s.e.y - s.y, s.e.z - s.z);
    const len = tmp.length() || 1;
    const step = s.spd * dt;
    if (len < 0.55 + step) {
      damageEnemy(s.e, s.dmg, 'laser', tmp2.set(s.e.x, s.e.y, s.e.z));
      spawnBurst(s.e.x, s.e.y, s.e.z, 'crit');
      scene.remove(s.mesh);
      shots.splice(i, 1);
      continue;
    }
    tmp.multiplyScalar(step / len);
    s.x += tmp.x; s.y += tmp.y; s.z += tmp.z;
    s.mesh.position.set(s.x, s.y, s.z);
    s.mesh.lookAt(s.e.x, s.e.y, s.e.z);
  }
}

function tickFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.t += dt;
    if (f.bubble) {
      f.mesh.position.y = f.y0 + (f.t * 0.35) % 14;
      continue;
    }
    const k = f.t / f.life;
    const sc = lerp(f.s0, f.s1, k);
    f.mesh.scale.set(sc, sc, 1);
    f.mesh.material.opacity = 1 - k;
    if (f.t >= f.life) {
      scene.remove(f.mesh);
      fx.splice(i, 1);
    }
  }
  for (let i = chains.length - 1; i >= 0; i--) {
    const c = chains[i];
    c.t += dt;
    c.mesh.material.opacity = 1 - c.t / c.life;
    if (c.t >= c.life) {
      scene.remove(c.mesh);
      c.mesh.geometry.dispose();
      chains.splice(i, 1);
    }
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i];
    f.t += dt;
    projectFloater(f);
    if (f.t >= f.life) {
      f.el.remove();
      floaters.splice(i, 1);
    }
  }
}

function tickMotes(dt) {
  const pts = scene.userData.motes;
  if (!pts) return;
  const pos = pts.userData.pos;
  for (const m of motes) {
    pos[m.i * 3 + 1] = m.y + Math.sin(state.t * m.s + m.ph) * 0.35;
    pos[m.i * 3] += Math.sin(state.t * 0.2 + m.ph) * dt * 0.15;
  }
  pts.geometry.attributes.position.needsUpdate = true;
}

function tickPhase(dt) {
  state.phaseT -= dt;
  if (state.phaseT <= 0) {
    state.night = !state.night;
    state.phaseDur = state.night ? 98 : 72;
    state.phaseT = state.phaseDur;
    blip(state.night ? 140 : 320, 0.22, 'triangle', 0.04);
  }
  const n = state.night ? 1 : 0;
  if (fog) fog.color.lerpColors(new THREE.Color(0x0a2438), new THREE.Color(0x140828), n);
  if (scene.background) scene.background.lerpColors(new THREE.Color(0x071a2e), new THREE.Color(0x12081c), n);
  if (nightLight) nightLight.intensity = n * 1.35;
  if (dayLight) dayLight.intensity = lerp(0.7, 0.28, n);
  if (!state.night) state.shield = clamp(state.shield + 12 * dt, 0, SHIELD_MAX);
}

function hoverPad() {
  ndc.set(pointer.ndcX, pointer.ndcY);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(pads.map((p) => p.hit), false);
  for (const p of pads) p.ring.material.opacity = p.used ? 0 : 0.08;
  if (!hits.length) {
    if (ghost) ghost.visible = false;
    return null;
  }
  const pad = pads.find((p) => p.hit === hits[0].object);
  if (!pad) return null;
  if (!pad.used) {
    pad.ring.material.opacity = 0.7;
    if (ghost) {
      ghost.visible = true;
      ghost.position.set(pad.x, pad.y, pad.z);
    }
  } else if (ghost) ghost.visible = false;
  return pad;
}

function onClick() {
  if (state.mode !== 'play' || state.paused) return;
  const pad = hoverPad();
  if (pad && !pad.used) placeTower(pad, state.selected, false);
}

function resetRun() {
  for (const e of enemies) scene.remove(e.group);
  enemies.length = 0;
  for (const s of shots) scene.remove(s.mesh);
  shots.length = 0;
  for (let i = fx.length - 1; i >= 0; i--) {
    if (fx[i].persist) continue;
    scene.remove(fx[i].mesh);
    fx.splice(i, 1);
  }
  for (const c of chains) scene.remove(c.mesh);
  chains.length = 0;
  for (const f of floaters) f.el.remove();
  floaters.length = 0;
  for (const t of towers) scene.remove(t.mesh);
  towers.length = 0;
  for (const p of pads) { p.used = false; p.tower = null; }
  leviathan = null;
  if (laserBeam) laserBeam.visible = false;

  Object.assign(state, {
    mode: 'play', t: 0, playT: 0, score: 0, combo: 1, comboT: 0, bestCombo: 1,
    wave: 1, waveT: 0, spawning: false, spawnAcc: 0, waveLeft: 0,
    hull: HULL_MAX, shield: 370, bio: 840, bioRate: 18,
    depth: 480, climb: 2.1, kills: 0, selected: 1,
    night: true, phaseT: 98, phaseDur: 98,
    qCd: 0, eCd: 0, spaceCd: 0, spaceT: 0, flareT: 0,
    over: false, victory: false, paused: false,
  });
  for (const p of pads) {
    if (p.pre) placeTower(p, p.pre, true);
  }
  setGhostKind(state.selected);
  startWave(1);
  $('menu').classList.add('hidden');
  $('results').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('hud').classList.remove('hidden');
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  state.t += dt;
  fpsAvg = lerp(fpsAvg, 1 / Math.max(0.0001, dt), 0.08);

  const parX = pointer.ndcX * 1.6;
  const parY = pointer.ndcY * 1.1;
  camera.position.set(camHome.x + parX, camHome.y + parY * 0.6, camHome.z - parX * 0.3);
  camera.lookAt(camLook.x + parX * 0.2, camLook.y, camLook.z);

  if (state.mode === 'play' && !state.paused && !state.over) {
    state.playT += dt;
    state.depth = clamp(state.depth + state.climb * dt * 2.4, 0, DEPTH_MAX);
    if (state.depth >= DEPTH_MAX && state.wave >= WAVE_MAX) endGame(true);
    state.comboT -= dt;
    if (state.comboT <= 0) state.combo = lerp(state.combo, 1, dt * 0.8);
    state.qCd = Math.max(0, state.qCd - dt);
    state.eCd = Math.max(0, state.eCd - dt);
    state.spaceCd = Math.max(0, state.spaceCd - dt);
    state.spaceT = Math.max(0, state.spaceT - dt);
    if (state.spaceT <= 0) state.climb = lerp(state.climb, 2.1, dt);
    state.bio += state.bioRate * harvestMul() * dt;
    state.tension = lerp(state.tension, 0.55 + enemies.length * 0.03 + (state.night ? 0.2 : 0), dt * 0.4);

    tickPhase(dt);
    updateWaves(dt);
    tickEnemies(dt);
    for (const t of towers) fireTower(t, dt);
    if (!towers.some((t) => t.id === 1) && laserBeam) laserBeam.visible = false;
    tickShots(dt);
    tickFx(dt);
    hoverPad();
    updateHUD();
  } else {
    tickFx(dt);
  }
  tickMotes(dt);

  if (ghost && ghost.visible) ghost.rotation.y += dt * 0.4;
  renderer.render(scene, camera);
}

/* -------------------- boot -------------------- */

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function bindInput() {
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'KeyM') muted = !muted;
    if (e.code === 'KeyP') {
      if (state.mode === 'play') {
        state.paused = !state.paused;
        $('pause').classList.toggle('hidden', !state.paused);
      }
    }
    if (state.mode !== 'play' || state.paused) return;
    if (e.code === 'Digit1' || e.code === 'Numpad1') { state.selected = 1; setGhostKind(1); }
    if (e.code === 'Digit2' || e.code === 'Numpad2') { state.selected = 2; setGhostKind(2); }
    if (e.code === 'Digit3' || e.code === 'Numpad3') { state.selected = 3; setGhostKind(3); }
    if (e.code === 'Digit4' || e.code === 'Numpad4') { state.selected = 4; setGhostKind(4); }
    if (e.code === 'Digit5' || e.code === 'Numpad5') { state.selected = 5; setGhostKind(5); }
    if (e.code === 'Space') { e.preventDefault(); useAnchor(); }
    if (e.code === 'KeyQ') useFlare();
    if (e.code === 'KeyE') useRepair();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('pointermove', (e) => {
    pointer.x = e.clientX; pointer.y = e.clientY;
    pointer.ndcX = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.ndcY = -(e.clientY / window.innerHeight) * 2 + 1;
  });
  window.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pointer.down = true;
    ensureAudio();
    onClick();
  });
  window.addEventListener('pointerup', () => { pointer.down = false; });
  $('btn-play')?.addEventListener('click', () => { ensureAudio(); resetRun(); });
  $('btn-again')?.addEventListener('click', () => { ensureAudio(); resetRun(); });
  $('btn-resume')?.addEventListener('click', () => {
    state.paused = false; $('pause').classList.add('hidden');
  });
  for (let i = 1; i <= 5; i++) {
    $(`card-${i}`)?.addEventListener('click', () => {
      state.selected = i; setGhostKind(i);
    });
  }
  $('card-space')?.addEventListener('click', useAnchor);
  $('card-q')?.addEventListener('click', useFlare);
  $('card-e')?.addEventListener('click', useRepair);
}

async function loadAll() {
  const pairs = [
    ['leviHead', 'assets/sprites/leviathan_head.png'],
    ['leviSeg', 'assets/sprites/leviathan_seg.png'],
    ['leviNode', 'assets/sprites/leviathan_node.png'],
    ['ray', 'assets/sprites/enemy_ray.png'],
    ['starC', 'assets/sprites/enemy_star_cyan.png'],
    ['starP', 'assets/sprites/enemy_star_purple.png'],
    ['dart', 'assets/sprites/enemy_dart.png'],
    ['jelly', 'assets/sprites/jelly_far.png'],
    ['glowCyan', 'assets/fx/glow_cyan.png'],
    ['glowMag', 'assets/fx/glow_magenta.png'],
    ['glowGold', 'assets/fx/glow_gold.png'],
    ['glowOrange', 'assets/fx/glow_orange.png'],
    ['crit', 'assets/fx/crit_burst.png'],
    ['shock', 'assets/fx/shock_bolt.png'],
    ['torpedo', 'assets/fx/proj_torpedo.png'],
    ['bubble', 'assets/fx/bubble.png'],
  ];
  await Promise.all(pairs.map(async ([k, p]) => { tex[k] = await loadTex(p); }));
  if (!tex.glowCyan) tex.glowCyan = glowCanvas('#00e8ff');
  if (!tex.glowMag) tex.glowMag = glowCanvas('#e840c8');
  if (!tex.glowGold) tex.glowGold = glowCanvas('#ffe05a');
  if (!tex.glowOrange) tex.glowOrange = glowCanvas('#ff7a18');
}

function placeDecorJellies() {
  if (tex.jelly) {
    const spots = [
      [10, 9.5, 4.2, 2.8], [13, 12.4, -2.2, 2.2], [8.5, 7.2, 7.4, 1.8], [15, 14.5, -6.0, 3.2],
    ];
    for (const [x, y, z, s] of spots) {
      const spr = makeSprite(tex.jelly, s, s, 0.5);
      spr.position.set(x, y, z);
      spr.material.opacity = 0.55;
      scene.add(spr);
    }
  }
  if (tex.bubble) {
    for (let i = 0; i < 40; i++) {
      const s = rand(0.08, 0.28);
      const spr = makeSprite(tex.bubble, s, s, 0.5);
      spr.position.set(rand(-18, 28), rand(1, 22), rand(-16, 16));
      spr.material.opacity = rand(0.25, 0.7);
      scene.add(spr);
      fx.push({ mesh: spr, t: rand(0, 4), life: 9999, s0: s, s1: s, bubble: true, persist: true, y0: spr.position.y });
    }
  }
}

async function main() {
  const canvas = $('c');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.toneMappingExposure = 1.0;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 250);
  camera.position.copy(camHome);
  camera.lookAt(camLook);

  clock = new THREE.Clock();
  radarCtx = $('radar')?.getContext('2d');

  await loadAll();
  buildSea();
  buildColumns();
  buildRails();
  buildPads();
  buildGhost();
  ensureLaser();
  placeDecorJellies();

  bindInput();
  window.addEventListener('resize', onResize);
  ready = true;
  frame();
}

main().catch((err) => {
  console.error(err);
});
