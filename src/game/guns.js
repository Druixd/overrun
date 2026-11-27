// First-person guns: multi-part procedural models with moving parts (mag,
// bolt / slide / pump) and anchors the viewmodel uses for hands, sights,
// muzzle and ejection port. Every Forge card adds a visible part.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ---------------------------------------------------------------- materials
// Procedural textures, drawn once: blued steel with brushing and edge wear,
// stippled polymer, wood grain. Each gives a colour map (sRGB), a roughness
// map and a bump map so light catches the surface.
const TEX = {};
function canvasTex(size, draw, srgb) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function noise(g, n, a, b, alpha, sizeMax = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() < 0.5 ? a : b;
    g.globalAlpha = alpha * Math.random();
    const s = 1 + Math.random() * sizeMax;
    g.fillRect(Math.random() * 128, Math.random() * 128, s, s);
  }
  g.globalAlpha = 1;
}
function texSet(kind) {
  if (TEX[kind]) return TEX[kind];
  let set;
  if (kind === 'steel') {
    set = {
      map: canvasTex(128, (g) => {
        g.fillStyle = '#2b3038';
        g.fillRect(0, 0, 128, 128);
        for (let y = 0; y < 128; y++) {
          g.fillStyle = `rgba(${150 + Math.random() * 60},${160 + Math.random() * 60},${190},${0.03 + Math.random() * 0.05})`;
          g.fillRect(0, y, 128, 1); // brushing
        }
        noise(g, 500, '#0d0f13', '#5a6270', 0.5);
        // edge wear: bright scuffs near the borders
        g.strokeStyle = 'rgba(190,196,206,0.35)';
        g.lineWidth = 2;
        g.strokeRect(1, 1, 126, 126);
      }, true),
      rough: canvasTex(128, (g) => {
        g.fillStyle = '#5a5a5a';
        g.fillRect(0, 0, 128, 128);
        noise(g, 900, '#2a2a2a', '#9a9a9a', 0.6);
        g.strokeStyle = '#303030';
        g.lineWidth = 3;
        g.strokeRect(1, 1, 126, 126);
      }),
    };
  } else if (kind === 'polymer') {
    set = {
      map: canvasTex(128, (g) => {
        g.fillStyle = '#23252a';
        g.fillRect(0, 0, 128, 128);
        noise(g, 1600, '#15171a', '#3a3d44', 0.7, 1.5); // stipple
      }, true),
      rough: canvasTex(128, (g) => {
        g.fillStyle = '#c8c8c8';
        g.fillRect(0, 0, 128, 128);
        noise(g, 1200, '#8a8a8a', '#ffffff', 0.6, 1.5);
      }),
    };
  } else {
    set = {
      map: canvasTex(128, (g) => {
        g.fillStyle = '#6b4325';
        g.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 40; i++) {
          g.strokeStyle = `rgba(${40 + Math.random() * 30},${20 + Math.random() * 15},10,${0.25 + Math.random() * 0.3})`;
          g.lineWidth = 0.5 + Math.random() * 2;
          g.beginPath();
          const y = Math.random() * 128;
          g.moveTo(0, y);
          for (let x = 0; x <= 128; x += 16) g.lineTo(x, y + Math.sin(x * 0.05 + i) * 3);
          g.stroke(); // grain
        }
        noise(g, 300, '#3a2210', '#8a5a32', 0.4);
      }, true),
      rough: canvasTex(128, (g) => {
        g.fillStyle = '#9a9a9a';
        g.fillRect(0, 0, 128, 128);
        noise(g, 600, '#6a6a6a', '#c0c0c0', 0.5);
      }),
    };
  }
  set.bump = set.rough;
  TEX[kind] = set;
  return set;
}

let ENV = null;
export function setGunEnvironment(env) {
  ENV = env;
}

const std = (color, metal = 0.6, rough = 0.45, extra = {}) => new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, envMap: ENV, envMapIntensity: 0.8, ...extra });
const textured = (kind, color, metal, rough, bump) => {
  const t = texSet(kind);
  return std(color, metal, rough, { map: t.map, roughnessMap: t.rough, bumpMap: t.bump, bumpScale: bump });
};
const M = {
  steel: () => textured('steel', 0xffffff, 0.85, 0.55, 0.6),
  dark: () => textured('steel', 0x9aa0aa, 0.7, 0.7, 0.6),
  polymer: () => textured('polymer', 0xffffff, 0.05, 1.0, 1.2),
  wood: () => textured('wood', 0xffffff, 0.0, 0.9, 0.8),
  brass: () => std(0xc9963a, 0.9, 0.3),
  red: () => std(0x9a1a14, 0.1, 0.5),
};

function cyl(r, len, mat, segs = 12) {
  const g = new THREE.CylinderGeometry(r, r, len, segs);
  g.rotateX(Math.PI / 2);
  return new THREE.Mesh(g, mat);
}

// bevelled boxes: every block gets chamfered edges that catch the light
const boxCache = new Map();
function bevelBox(w, h, d) {
  const key = `${w}|${h}|${d}`;
  if (!boxCache.has(key)) {
    const r = Math.min(w, h, d) * 0.22;
    boxCache.set(key, r > 0.002 ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d));
  }
  return boxCache.get(key);
}

function b(parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(bevelBox(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function c(parent, r, len, mat, x, y, z, segs) {
  const m = cyl(r, len, mat, segs);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function anchor(parent, x, y, z) {
  const o = new THREE.Object3D();
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}

const ACCENT = { hornet: 0xb8bcc4, wasp: 0xffc83a, mule: 0xc0602a, longreach: 0x3a8acc, sawtooth: 0x8a4acc, thumper: 0x3acc7a, magpie: 0x7a94ac, kestrel: 0xb08a4a, ox: 0x8a4a2a, hound: 0x5a8a3a, shrike: 0x3a9acc, heron: 0x6ab0d0, ram: 0xcc3a3a, gale: 0x3accaa, anvil: 0x8a8e96, hailstorm: 0xcc8a2a };

// ------------------------------------------------------------- element parts
// Arc Coil and Cinder Core are real parts on the gun, kept on the side you can
// see (-x) and below the sight line so they never block aiming. The viewmodel
// drives their glow, the pilot flame, embers and the spark-gap arc.
const BARREL_R = { hornet: 0.019, wasp: 0.023, mule: 0.018, longreach: 0.014, sawtooth: 0.021, thumper: 0.05, magpie: 0.02, kestrel: 0.014, ox: 0.035, hound: 0.018, shrike: 0.016, heron: 0.028, ram: 0.021, gale: 0.023, anvil: 0.022, hailstorm: 0.042 };
let FLAME_TEX = null;
let GLOW_TEX = null;
function spriteTex(draw) {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 128;
  draw(cv.getContext('2d'));
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function flameTexture() {
  if (!FLAME_TEX) {
    FLAME_TEX = spriteTex((g) => {
      // a teardrop: white-hot base, yellow body, orange tip fading out
      const grad = g.createRadialGradient(32, 96, 2, 32, 80, 60);
      grad.addColorStop(0, 'rgba(255,255,235,1)');
      grad.addColorStop(0.25, 'rgba(255,214,90,0.95)');
      grad.addColorStop(0.6, 'rgba(255,110,20,0.6)');
      grad.addColorStop(1, 'rgba(255,60,0,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(32, 4);
      g.bezierCurveTo(46, 40, 60, 70, 56, 100);
      g.bezierCurveTo(52, 124, 12, 124, 8, 100);
      g.bezierCurveTo(4, 70, 18, 40, 32, 4);
      g.fill();
    });
  }
  return FLAME_TEX;
}
function glowTexture() {
  if (!GLOW_TEX) {
    GLOW_TEX = spriteTex((g) => {
      const grad = g.createRadialGradient(32, 64, 0, 32, 64, 30);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.3, 'rgba(160,240,255,0.8)');
      grad.addColorStop(1, 'rgba(60,200,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 128);
    });
  }
  return GLOW_TEX;
}

function addElementParts(g, id, element, muz, fx) {
  const r = BARREL_R[id] ?? 0.02;
  const len = Math.min(0.14, Math.abs(muz.z) * 0.45);
  const zc = muz.z + 0.05 + len / 2;
  const shell = std(0x2a2826, 0.8, 0.5);
  fx.kind = element;
  if (element === 'fire') {
    fx.color = 0xff7a2a;
    // fuel cell: a glowing core behind a steel cage, capped at both ends
    const x = -(r + 0.024);
    const y = muz.y - 0.012;
    const cr = 0.014;
    const core = new THREE.MeshStandardMaterial({ color: 0x2a0c00, emissive: 0xff5a10, emissiveIntensity: 1.2, roughness: 0.35, metalness: 0 });
    c(g, cr * 0.8, len, core, x, y, zc, 14);
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      b(g, 0.0045, 0.0045, len, shell, x + Math.cos(a) * cr, y + Math.sin(a) * cr, zc);
    }
    for (const e of [-1, 1]) c(g, cr + 0.003, 0.014, shell, x, y, zc + (e * len) / 2, 14);
    b(g, Math.abs(x) - r * 0.5, 0.006, 0.024, shell, x / 2, y, zc); // bracket to the barrel
    // feed line from the cell to a hot collar at the muzzle
    const copper = std(0xb8642a, 0.95, 0.35);
    const feedLen = Math.max(0.02, zc - len / 2 - muz.z - 0.02);
    c(g, 0.003, feedLen, copper, x * 0.75, y + 0.004, muz.z + 0.02 + feedLen / 2, 6);
    const hot = new THREE.MeshStandardMaterial({ color: 0x3a3634, metalness: 0.8, roughness: 0.4, emissive: 0xff4a10, emissiveIntensity: 0.15 });
    c(g, r + 0.005, 0.032, hot, 0, muz.y, muz.z + 0.016, 16);
    // pilot flame under the muzzle
    const pilot = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTexture(), color: 0xffb060, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    pilot.center.set(0.5, 0.1);
    pilot.position.set(0, muz.y - r - 0.012, muz.z + 0.004);
    pilot.scale.set(0.016, 0.03, 1);
    g.add(pilot);
    Object.assign(fx, { core, hot, pilot, emit: new THREE.Vector3(0, muz.y + r * 0.6, muz.z + 0.02) });
  } else {
    fx.color = 0x5de0ff;
    // copper coil wound round the front of the barrel
    const coil = std(0xb8642a, 0.95, 0.3, { emissive: 0x5de0ff, emissiveIntensity: 0 });
    const n = Math.max(5, Math.round(len / 0.016));
    const torus = new THREE.TorusGeometry(r + 0.005, 0.0033, 6, 18);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(torus, coil);
      m.position.set(0, muz.y, zc - len / 2 + (i * len) / (n - 1));
      g.add(m);
    }
    // capacitor with a three-bar charge meter on the side you can see
    const x = -(r + 0.02);
    const cy = muz.y - 0.012;
    b(g, 0.022, 0.03, len * 0.8, shell, x, cy, zc);
    const bars = [];
    for (let i = 0; i < 3; i++) {
      const bm = new THREE.MeshStandardMaterial({ color: 0x08202a, emissive: 0x5de0ff, emissiveIntensity: 1.6, roughness: 0.3 });
      b(g, 0.003, 0.018, (len * 0.8) / 4.2, bm, x - 0.0115, cy, zc + len * 0.27 - i * len * 0.27);
      bars.push(bm);
    }
    // spark gap: two prongs either side of the muzzle with an arc between them
    const gapX = r + 0.011;
    for (const sx of [-1, 1]) b(g, 0.005, 0.007, 0.036, shell, sx * gapX, muz.y, muz.z - 0.008);
    const tipZ = muz.z - 0.024;
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
    const arc = new THREE.Line(arcGeo, new THREE.LineBasicMaterial({ color: 0xbff6ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    arc.frustumCulled = false;
    g.add(arc);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x7fe8ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.position.set(0, muz.y, tipZ);
    glow.scale.set(0.03, 0.06, 1);
    g.add(glow);
    Object.assign(fx, { coil, bars, arc, glow, gapA: new THREE.Vector3(-gapX, muz.y, tipZ), gapB: new THREE.Vector3(gapX, muz.y, tipZ) });
  }
}

// An open red-dot housing: base, two side walls, a top bar, a faint tinted
// pane and the dot. Returns the sight height (the dot) for ADS alignment.
function redDot(g, baseY, z, dark, w = 0.044) {
  b(g, w, 0.008, 0.05, dark, 0, baseY, z);
  b(g, 0.006, 0.036, 0.05, dark, -w / 2 + 0.003, baseY + 0.02, z);
  b(g, 0.006, 0.036, 0.05, dark, w / 2 - 0.003, baseY + 0.02, z);
  b(g, w, 0.006, 0.05, dark, 0, baseY + 0.039, z);
  const y = baseY + 0.02;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.012, 0.032), new THREE.MeshPhysicalMaterial({ color: 0x9fffe0, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0, depthWrite: false, envMap: ENV, envMapIntensity: 1.5, side: THREE.DoubleSide }));
  glass.position.set(0, y, z);
  glass.renderOrder = 10;
  g.add(glass);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0016, 12), new THREE.MeshBasicMaterial({ color: 0xff2a1a, depthWrite: false, side: THREE.DoubleSide }));
  dot.position.set(0, y, z - 0.001);
  dot.renderOrder = 11;
  g.add(dot);
  return y;
}

// Gun space: -z is forward (muzzle), +y up, origin roughly at the trigger.
export function buildGun(id, { cards = [], element = null } = {}) {
  const g = new THREE.Group();
  const steel = M.steel();
  const dark = M.dark();
  const poly = M.polymer();
  const accent = std(ACCENT[id] || 0x999999, 0.3, 0.45);
  const a = {}; // anchors and moving parts
  let mag;
  let bolt;
  switch (id) {
    case 'hornet': {
      bolt = new THREE.Group(); // the slide
      g.add(bolt);
      b(bolt, 0.034, 0.034, 0.19, steel, 0, 0.036, -0.07);
      for (let i = 0; i < 5; i++) b(bolt, 0.036, 0.022, 0.004, dark, 0, 0.036, 0.0 + i * 0.008);
      b(bolt, 0.006, 0.008, 0.008, dark, 0, 0.057, -0.155);
      b(bolt, 0.022, 0.008, 0.008, dark, 0, 0.057, 0.015);
      b(bolt, 0.036, 0.006, 0.12, accent, 0, 0.054, -0.07);
      b(g, 0.03, 0.026, 0.16, poly, 0, 0.006, -0.075);
      c(g, 0.007, 0.02, dark, 0, 0.036, -0.17);
      b(g, 0.03, 0.11, 0.046, poly, 0, -0.055, 0.025, 0.22);
      b(g, 0.006, 0.03, 0.03, dark, 0, -0.012, -0.03); // trigger guard
      b(g, 0.004, 0.018, 0.004, steel, 0, -0.006, -0.018);
      mag = new THREE.Group();
      b(mag, 0.026, 0.11, 0.036, dark, 0, -0.055, 0);
      b(mag, 0.032, 0.012, 0.042, poly, 0, -0.112, 0);
      mag.position.set(0, -0.005, 0.03);
      mag.rotation.x = 0.22;
      g.add(mag);
      a.sight = new THREE.Vector3(0, 0.061, 0); // top of the front post, level with the rear notch
      a.muzzle = anchor(g, 0, 0.036, -0.18);
      a.port = anchor(g, 0.02, 0.045, -0.04);
      a.grip = new THREE.Vector3(0.005, -0.05, 0.035);
      a.support = new THREE.Vector3(-0.025, -0.06, 0.02);
      break;
    }
    case 'wasp': {
      b(g, 0.05, 0.062, 0.3, steel, 0, 0.02, -0.06);
      b(g, 0.03, 0.012, 0.24, dark, 0, 0.058, -0.06);
      for (let i = 0; i < 10; i++) b(g, 0.034, 0.006, 0.008, dark, 0, 0.066, -0.17 + i * 0.024);
      c(g, 0.022, 0.13, dark, 0, 0.022, -0.27, 10);
      for (let i = 0; i < 4; i++) b(g, 0.046, 0.008, 0.012, steel, 0, 0.022, -0.23 - i * 0.025);
      c(g, 0.01, 0.06, steel, 0, 0.022, -0.36);
      b(g, 0.03, 0.1, 0.035, poly, 0, -0.06, -0.19, 0.15); // foregrip
      b(g, 0.034, 0.1, 0.045, poly, 0, -0.06, 0.04, 0.25);
      b(g, 0.008, 0.035, 0.035, dark, 0, -0.025, -0.01);
      // red dot
      // a hollow housing you look through, a clear tinted pane and an emissive dot
      b(g, 0.044, 0.008, 0.05, dark, 0, 0.066, -0.03); // base
      b(g, 0.006, 0.036, 0.05, dark, -0.019, 0.086, -0.03);
      b(g, 0.006, 0.036, 0.05, dark, 0.019, 0.086, -0.03);
      b(g, 0.044, 0.006, 0.05, dark, 0, 0.105, -0.03);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.032, 0.032), new THREE.MeshPhysicalMaterial({ color: 0x9fffe0, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0, depthWrite: false, envMap: ENV, envMapIntensity: 1.5 }));
      glass.position.set(0, 0.086, -0.03);
      glass.material.side = THREE.DoubleSide;
      glass.renderOrder = 10;
      g.add(glass);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0016, 12), new THREE.MeshBasicMaterial({ color: 0xff2a1a, depthWrite: false, side: THREE.DoubleSide }));
      dot.position.set(0, 0.086, -0.031);
      dot.renderOrder = 11;
      g.add(dot);
      // stock frame
      b(g, 0.012, 0.012, 0.18, dark, 0.016, 0.03, 0.17);
      b(g, 0.012, 0.012, 0.18, dark, -0.016, 0.03, 0.17);
      b(g, 0.04, 0.09, 0.02, poly, 0, 0.0, 0.26);
      bolt = new THREE.Group();
      b(bolt, 0.012, 0.014, 0.03, accent, 0.032, 0.035, -0.08);
      g.add(bolt);
      mag = new THREE.Group();
      b(mag, 0.032, 0.17, 0.042, accent, 0, -0.085, 0);
      b(mag, 0.036, 0.014, 0.046, dark, 0, -0.17, 0);
      mag.position.set(0, -0.01, -0.08);
      mag.rotation.x = -0.12;
      g.add(mag);
      a.sight = new THREE.Vector3(0, 0.086, 0);
      a.muzzle = anchor(g, 0, 0.022, -0.39);
      a.port = anchor(g, 0.028, 0.04, -0.03);
      a.grip = new THREE.Vector3(0.005, -0.05, 0.05);
      a.support = new THREE.Vector3(0, -0.08, -0.19);
      break;
    }
    case 'mule': {
      c(g, 0.017, 0.58, steel, 0, 0.04, -0.33);
      c(g, 0.015, 0.42, dark, 0, 0.005, -0.27);
      b(g, 0.052, 0.07, 0.2, steel, 0, 0.025, -0.0);
      b(g, 0.006, 0.01, 0.01, M.brass(), 0, 0.062, -0.61);
      b(g, 0.04, 0.12, 0.05, M.wood(), 0, -0.055, 0.09, 0.35);
      b(g, 0.05, 0.075, 0.24, M.wood(), 0, -0.01, 0.24, -0.08);
      b(g, 0.054, 0.08, 0.02, poly, 0, -0.02, 0.36);
      for (let i = 0; i < 4; i++) c(g, 0.009, 0.05, M.red(), 0.032, 0.015 - i * 0.0, 0.01 + i * 0.022 - 0.05, 8).rotation.set(0, 0, Math.PI / 2);
      bolt = new THREE.Group(); // pump forend
      b(bolt, 0.05, 0.045, 0.17, M.wood(), 0, 0.0, -0.3);
      for (let i = 0; i < 5; i++) b(bolt, 0.052, 0.006, 0.01, dark, 0, -0.024, -0.36 + i * 0.03);
      g.add(bolt);
      mag = new THREE.Group(); // a shell in the hand while loading
      c(mag, 0.011, 0.06, M.red(), 0, 0, 0, 8);
      mag.position.set(0, -0.05, 0.0);
      mag.visible = false;
      g.add(mag);
      a.sight = new THREE.Vector3(0, 0.067, 0); // the brass bead
      a.muzzle = anchor(g, 0, 0.04, -0.63);
      a.port = anchor(g, 0.03, 0.04, -0.02);
      a.grip = new THREE.Vector3(0.005, -0.06, 0.1);
      a.support = new THREE.Vector3(0, -0.035, -0.3);
      a.shotgun = true;
      break;
    }
    case 'longreach': {
      b(g, 0.05, 0.06, 0.26, steel, 0, 0.02, -0.04);
      c(g, 0.013, 0.6, steel, 0, 0.03, -0.46);
      b(g, 0.04, 0.03, 0.06, dark, 0, 0.03, -0.77); // brake
      for (let i = 0; i < 3; i++) b(g, 0.044, 0.006, 0.008, steel, 0, 0.03, -0.75 - i * 0.015);
      b(g, 0.045, 0.06, 0.32, M.wood(), 0, 0.0, -0.3); // forend
      b(g, 0.04, 0.12, 0.05, M.wood(), 0, -0.06, 0.07, 0.3);
      b(g, 0.05, 0.09, 0.28, M.wood(), 0, 0.0, 0.25);
      b(g, 0.04, 0.035, 0.12, M.wood(), 0, 0.05, 0.25); // cheek riser
      // scope
      c(g, 0.021, 0.28, dark, 0, 0.1, -0.06);
      c(g, 0.03, 0.05, dark, 0, 0.1, -0.21);
      c(g, 0.027, 0.04, dark, 0, 0.1, 0.09);
      b(g, 0.016, 0.03, 0.016, dark, 0, 0.13, -0.05);
      b(g, 0.03, 0.016, 0.016, dark, 0.03, 0.1, -0.05);
      b(g, 0.012, 0.04, 0.014, dark, 0, 0.065, -0.12);
      b(g, 0.012, 0.04, 0.014, dark, 0, 0.065, 0.02);
      const lens = c(g, 0.022, 0.004, new THREE.MeshBasicMaterial({ color: 0x5dd6ff, transparent: true, opacity: 0.55 }), 0, 0.1, 0.112);
      lens.renderOrder = 2;
      bolt = new THREE.Group();
      c(bolt, 0.006, 0.05, steel, 0.035, 0.035, 0.02).rotation.set(0, Math.PI / 2, 0);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), steel);
      knob.position.set(0.06, 0.035, 0.02);
      bolt.add(knob);
      g.add(bolt);
      mag = new THREE.Group();
      b(mag, 0.034, 0.06, 0.07, dark, 0, -0.03, 0);
      mag.position.set(0, -0.01, -0.06);
      g.add(mag);
      a.sight = new THREE.Vector3(0, 0.1, 0);
      a.scope = true;
      a.muzzle = anchor(g, 0, 0.03, -0.8);
      a.port = anchor(g, 0.03, 0.04, 0.0);
      a.grip = new THREE.Vector3(0.005, -0.05, 0.08);
      a.support = new THREE.Vector3(0, -0.04, -0.3);
      break;
    }
    case 'sawtooth': {
      b(g, 0.08, 0.09, 0.34, steel, 0, 0.02, -0.04);
      c(g, 0.02, 0.42, dark, 0, 0.03, -0.42);
      for (let i = 0; i < 7; i++) c(g, 0.032, 0.012, steel, 0, 0.03, -0.27 - i * 0.04, 10);
      b(g, 0.02, 0.05, 0.2, dark, 0, 0.1, -0.05); // carry handle
      b(g, 0.02, 0.02, 0.24, dark, 0, 0.13, -0.05);
      b(g, 0.04, 0.12, 0.05, poly, 0, -0.07, 0.08, 0.3);
      b(g, 0.06, 0.1, 0.28, poly, 0, 0.0, 0.28);
      b(g, 0.012, 0.012, 0.2, dark, 0.02, -0.06, -0.48, 0.6); // folded bipod
      b(g, 0.012, 0.012, 0.2, dark, -0.02, -0.06, -0.48, 0.6);
      for (let i = 0; i < 6; i++) b(g, 0.012, 0.03, 0.014, M.brass(), 0.05, 0.02 - i * 0.012, -0.05, 0, 0, 0.5 + i * 0.2);
      bolt = new THREE.Group();
      b(bolt, 0.012, 0.02, 0.04, accent, 0.05, 0.045, -0.12);
      g.add(bolt);
      mag = new THREE.Group();
      b(mag, 0.09, 0.11, 0.11, accent, 0, -0.06, 0);
      b(mag, 0.092, 0.02, 0.112, dark, 0, -0.01, 0);
      mag.position.set(0, -0.03, -0.06);
      g.add(mag);
      // rear aperture on the carry handle, front post on the barrel
      b(g, 0.016, 0.018, 0.006, dark, 0, 0.149, 0.06);
      b(g, 0.004, 0.03, 0.004, dark, 0, 0.13, -0.58);
      a.sight = new THREE.Vector3(0, 0.145, 0);
      a.muzzle = anchor(g, 0, 0.03, -0.64);
      a.port = anchor(g, 0.045, 0.04, -0.02);
      a.grip = new THREE.Vector3(0.005, -0.06, 0.09);
      a.support = new THREE.Vector3(-0.01, -0.03, -0.3);
      break;
    }
    case 'thumper': {
      c(g, 0.046, 0.42, accent, 0, 0.04, -0.2, 14);
      for (let i = 0; i < 5; i++) c(g, 0.05, 0.015, dark, 0, 0.04, -0.06 - i * 0.07, 14);
      c(g, 0.05, 0.05, dark, 0, 0.04, -0.42, 14);
      b(g, 0.05, 0.08, 0.12, steel, 0, 0.0, 0.06);
      b(g, 0.04, 0.12, 0.05, poly, 0, -0.07, 0.07, 0.3);
      b(g, 0.035, 0.1, 0.04, poly, 0, -0.06, -0.24, 0.1);
      b(g, 0.05, 0.08, 0.22, poly, 0, 0.0, 0.25);
      b(g, 0.03, 0.05, 0.006, dark, 0, 0.11, -0.05); // ladder sight
      bolt = new THREE.Group(); // breech
      c(bolt, 0.048, 0.06, steel, 0, 0.04, 0.02, 14);
      g.add(bolt);
      mag = new THREE.Group();
      c(mag, 0.036, 0.08, M.brass(), 0, 0, 0, 12);
      mag.position.set(0, -0.06, 0.0);
      mag.visible = false;
      g.add(mag);
      a.sight = new THREE.Vector3(0, 0.12, 0);
      a.muzzle = anchor(g, 0, 0.04, -0.45);
      a.port = anchor(g, 0.04, 0.04, 0.02);
      a.grip = new THREE.Vector3(0.005, -0.06, 0.08);
      a.support = new THREE.Vector3(0, -0.06, -0.24);
      a.breech = true;
      break;
    }
    case 'magpie': {
      // machine pistol: long slide, ported compensator, extended mag, foregrip
      bolt = new THREE.Group();
      g.add(bolt);
      b(bolt, 0.034, 0.034, 0.21, steel, 0, 0.036, -0.08);
      for (let i = 0; i < 6; i++) b(bolt, 0.036, 0.022, 0.004, dark, 0, 0.036, 0.0 + i * 0.008);
      b(bolt, 0.036, 0.006, 0.14, accent, 0, 0.054, -0.08);
      b(g, 0.038, 0.032, 0.045, dark, 0, 0.036, -0.205);
      for (let i = 0; i < 3; i++) b(g, 0.04, 0.004, 0.006, steel, 0, 0.053, -0.192 - i * 0.012);
      b(g, 0.03, 0.026, 0.18, poly, 0, 0.006, -0.085);
      b(g, 0.03, 0.11, 0.046, poly, 0, -0.055, 0.025, 0.22);
      b(g, 0.022, 0.07, 0.024, poly, 0, -0.03, -0.13); // foregrip
      b(g, 0.006, 0.03, 0.03, dark, 0, -0.012, -0.03);
      b(g, 0.006, 0.008, 0.008, dark, 0, 0.057, -0.17);
      b(g, 0.022, 0.008, 0.008, dark, 0, 0.057, 0.015);
      mag = new THREE.Group();
      b(mag, 0.026, 0.2, 0.036, accent, 0, -0.1, 0);
      b(mag, 0.032, 0.014, 0.042, poly, 0, -0.205, 0);
      mag.position.set(0, -0.005, 0.03);
      mag.rotation.x = 0.22;
      g.add(mag);
      a.sight = new THREE.Vector3(0, 0.061, 0);
      a.muzzle = anchor(g, 0, 0.036, -0.235);
      a.port = anchor(g, 0.02, 0.045, -0.04);
      a.grip = new THREE.Vector3(0.005, -0.05, 0.035);
      a.support = new THREE.Vector3(0, -0.065, -0.13);
      break;
    }
    case 'kestrel': {
      // revolver: heavy barrel with a top rib, fluted cylinder, wood grip
      c(g, 0.012, 0.2, steel, 0, 0.04, -0.16);
      b(g, 0.016, 0.014, 0.2, dark, 0, 0.056, -0.16);
      b(g, 0.02, 0.01, 0.2, steel, 0, 0.025, -0.16); // ejector shroud
      b(g, 0.034, 0.06, 0.09, steel, 0, 0.032, -0.02);
      b(g, 0.032, 0.11, 0.045, M.wood(), 0, -0.05, 0.045, 0.35);
      b(g, 0.008, 0.022, 0.016, dark, 0, 0.068, 0.03); // hammer
      b(g, 0.006, 0.03, 0.03, dark, 0, -0.01, -0.01);
      b(g, 0.004, 0.014, 0.016, dark, 0, 0.069, -0.25); // front blade
      b(g, 0.004, 0.008, 0.01, dark, -0.006, 0.066, 0.012);
      b(g, 0.004, 0.008, 0.01, dark, 0.006, 0.066, 0.012); // rear notch
      bolt = new THREE.Group(); // the cylinder swings out to load
      c(bolt, 0.027, 0.056, dark, 0, 0, 0, 12);
      for (let i = 0; i < 6; i++) {
        const an = (i / 6) * Math.PI * 2;
        b(bolt, 0.006, 0.006, 0.058, steel, Math.cos(an) * 0.026, Math.sin(an) * 0.026, 0);
      }
      bolt.position.set(0, 0.032, -0.03);
      g.add(bolt);
      mag = new THREE.Group(); // a speed-loader in the hand
      for (let i = 0; i < 6; i++) {
        const an = (i / 6) * Math.PI * 2;
        c(mag, 0.005, 0.03, M.brass(), Math.cos(an) * 0.015, Math.sin(an) * 0.015, 0, 6);
      }
      mag.position.set(0, -0.04, 0);
      mag.visible = false;
      g.add(mag);
      a.sight = new THREE.Vector3(0, 0.068, 0);
      a.muzzle = anchor(g, 0, 0.04, -0.265);
      a.port = anchor(g, 0.02, 0.04, -0.03);
      a.grip = new THREE.Vector3(0.005, -0.05, 0.045);
      a.support = new THREE.Vector3(-0.025, -0.06, 0.03);
      a.breech = true;
      break;
    }
    case 'ox': {
      // double barrel: side-by-side tubes, rib and bead, a lever, all wood
      for (const sx of [-0.017, 0.017]) c(g, 0.016, 0.56, steel, sx, 0.04, -0.33);
      b(g, 0.012, 0.008, 0.56, dark, 0, 0.058, -0.33);
      b(g, 0.006, 0.008, 0.008, M.brass(), 0, 0.064, -0.6);
      b(g, 0.06, 0.07, 0.14, steel, 0, 0.025, 0.0);
      b(g, 0.05, 0.04, 0.2, M.wood(), 0, 0.006, -0.2);
      b(g, 0.04, 0.11, 0.05, M.wood(), 0, -0.05, 0.085, 0.35);
      b(g, 0.05, 0.075, 0.26, M.wood(), 0, -0.01, 0.23, -0.1);
      b(g, 0.054, 0.08, 0.02, poly, 0, -0.02, 0.36);
      b(g, 0.006, 0.03, 0.03, dark, 0, -0.015, 0.03);
      bolt = new THREE.Group(); // top lever
      b(bolt, 0.012, 0.01, 0.05, dark, 0.008, 0.064, 0.04);
      g.add(bolt);
      mag = new THREE.Group();
      for (const sx of [-0.017, 0.017]) c(mag, 0.011, 0.06, M.red(), sx, 0, 0, 8);
      mag.position.set(0, -0.04, 0.0);
      mag.visible = false;
      g.add(mag);
      a.sight = new THREE.Vector3(0, 0.068, 0);
      a.muzzle = anchor(g, 0, 0.04, -0.62);
      a.port = anchor(g, 0.03, 0.04, 0.0);
      a.grip = new THREE.Vector3(0.005, -0.06, 0.09);
      a.support = new THREE.Vector3(0, -0.02, -0.2);
      a.breech = true;
      break;
    }
    case 'hound': {
      // assault rifle: slotted handguard, flash hider, rail, red dot, curved mag
      b(g, 0.05, 0.07, 0.32, steel, 0, 0.02, -0.05);
      b(g, 0.055, 0.055, 0.22, poly, 0, 0.02, -0.31);
      for (let i = 0; i < 5; i++) b(g, 0.057, 0.008, 0.02, dark, 0, 0.032, -0.23 - i * 0.04);
      c(g, 0.011, 0.14, dark, 0, 0.022, -0.47);
      c(g, 0.016, 0.04, dark, 0, 0.022, -0.55, 6);
      b(g, 0.022, 0.008, 0.46, dark, 0, 0.06, -0.15); // rail
      for (let i = 0; i < 14; i++) b(g, 0.026, 0.004, 0.006, steel, 0, 0.065, 0.05 - i * 0.03);
      const sy = redDot(g, 0.068, -0.04, dark);
      b(g, 0.045, 0.08, 0.22, poly, 0, 0.0, 0.22);
      b(g, 0.03, 0.03, 0.12, dark, 0, 0.03, 0.12); // buffer tube
      b(g, 0.034, 0.1, 0.045, poly, 0, -0.06, 0.05, 0.25);
      b(g, 0.008, 0.035, 0.035, dark, 0, -0.025, -0.01);
      bolt = new THREE.Group();
      b(bolt, 0.012, 0.014, 0.03, accent, 0.03, 0.04, -0.06);
      g.add(bolt);
      mag = new THREE.Group();
      b(mag, 0.03, 0.09, 0.05, dark, 0, -0.045, 0);
      const lower = b(mag, 0.03, 0.08, 0.05, dark, 0, -0.12, 0.018);
      lower.rotation.x = -0.35;
      mag.position.set(0, -0.01, -0.1);
      g.add(mag);
      a.sight = new THREE.Vector3(0, sy, 0);
      a.muzzle = anchor(g, 0, 0.022, -0.575);
      a.port = anchor(g, 0.028, 0.04, -0.03);
      a.grip = new THREE.Vector3(0.005, -0.05, 0.055);
      a.support = new THREE.Vector3(0, -0.05, -0.3);
      break;
    }
    case 'shrike': {
      // bullpup burst rifle: long body with the mag behind the grip, built-in optic
      b(g, 0.06, 0.09, 0.5, poly, 0, 0.01, 0.04);
      b(g, 0.062, 0.02, 0.48, accent, 0, -0.03, 0.04);
      b(g, 0.045, 0.05, 0.16, dark, 0, 0.02, -0.28);
      c(g, 0.01, 0.1, steel, 0, 0.02, -0.4);
      c(g, 0.014, 0.03, dark, 0, 0.02, -0.45, 8);
      const sy = redDot(g, 0.06, -0.06, dark, 0.05);
      b(g, 0.03, 0.02, 0.1, dark, 0, 0.065, 0.06); // carry rib
      b(g, 0.034, 0.1, 0.045, poly, 0, -0.06, -0.07, 0.25);
      b(g, 0.008, 0.035, 0.05, dark, 0, -0.03, -0.11);
      b(g, 0.058, 0.08, 0.05, poly, 0, 0.0, 0.31); // butt pad
      bolt = new THREE.Group();
      b(bolt, 0.012, 0.014, 0.03, accent, -0.034, 0.04, -0.12);
      g.add(bolt);
      mag = new THREE.Group();
      b(mag, 0.03, 0.13, 0.05, dark, 0, -0.065, 0);
      mag.position.set(0, -0.02, 0.14);
      mag.rotation.x = 0.1;
      g.add(mag);
      a.sight = new THREE.Vector3(0, sy, 0);
      a.muzzle = anchor(g, 0, 0.02, -0.47);
      a.port = anchor(g, 0.032, 0.04, 0.12);
      a.grip = new THREE.Vector3(0.005, -0.06, -0.06);
      a.support = new THREE.Vector3(0, -0.04, -0.25);
      break;
    }
    case 'heron': {
      // marksman rifle: long free-float barrel, brake, raised dot, cheek riser
      b(g, 0.05, 0.065, 0.3, steel, 0, 0.02, -0.04);
      c(g, 0.026, 0.26, dark, 0, 0.025, -0.3, 8);
      c(g, 0.012, 0.38, steel, 0, 0.025, -0.4);
      b(g, 0.032, 0.026, 0.05, dark, 0, 0.025, -0.61);
      for (let i = 0; i < 3; i++) b(g, 0.036, 0.004, 0.006, steel, 0, 0.039, -0.595 - i * 0.012);
      b(g, 0.022, 0.026, 0.06, dark, 0, 0.065, -0.04); // riser
      const sy = redDot(g, 0.08, -0.04, dark);
      b(g, 0.045, 0.085, 0.26, poly, 0, 0.0, 0.24);
      b(g, 0.04, 0.03, 0.12, poly, 0, 0.05, 0.24);
      b(g, 0.034, 0.1, 0.045, poly, 0, -0.06, 0.06, 0.25);
      b(g, 0.008, 0.035, 0.035, dark, 0, -0.025, 0.0);
      for (const sx of [-0.012, 0.012]) b(g, 0.008, 0.008, 0.16, dark, sx, -0.012, -0.36); // folded bipod
      bolt = new THREE.Group();
      b(bolt, 0.012, 0.014, 0.03, accent, 0.03, 0.04, -0.05);
      g.add(bolt);
      mag = new THREE.Group();
      b(mag, 0.03, 0.11, 0.05, dark, 0, -0.055, 0);
      mag.position.set(0, -0.01, -0.07);
      g.add(mag);
      a.sight = new THREE.Vector3(0, sy, 0);
      a.muzzle = anchor(g, 0, 0.025, -0.64);
      a.port = anchor(g, 0.028, 0.04, -0.02);
      a.grip = new THREE.Vector3(0.005, -0.05, 0.065);
      a.support = new THREE.Vector3(0, -0.03, -0.3);
      break;
    }
    case 'ram': {
      // auto shotgun: chunky receiver, heat shield, ghost ring, box mag
      b(g, 0.065, 0.085, 0.3, poly, 0, 0.02, -0.04);
      c(g, 0.019, 0.34, steel, 0, 0.035, -0.36);
      b(g, 0.044, 0.014, 0.28, dark, 0, 0.058, -0.34);
      for (let i = 0; i < 6; i++) b(g, 0.046, 0.016, 0.01, steel, 0, 0.058, -0.23 - i * 0.04);
      // ghost ring rear (hollow) and a tall front post
      b(g, 0.03, 0.006, 0.008, dark, 0, 0.068, 0.04);
      b(g, 0.03, 0.006, 0.008, dark, 0, 0.092, 0.04);
      b(g, 0.006, 0.03, 0.008, dark, -0.012, 0.08, 0.04);
      b(g, 0.006, 0.03, 0.008, dark, 0.012, 0.08, 0.04);
      b(g, 0.005, 0.03, 0.006, dark, 0, 0.065, -0.5);
      b(g, 0.04, 0.12, 0.05, poly, 0, -0.06, 0.07, 0.3);
      b(g, 0.012, 0.06, 0.22, dark, 0.02, 0.0, 0.24);
      b(g, 0.012, 0.06, 0.22, dark, -0.02, 0.0, 0.24);
      b(g, 0.05, 0.09, 0.02, poly, 0, 0.0, 0.35);
      bolt = new THREE.Group();
      b(bolt, 0.014, 0.016, 0.03, accent, 0.036, 0.045, -0.08);
      g.add(bolt);
      mag = new THREE.Group();
      b(mag, 0.05, 0.12, 0.07, accent, 0, -0.06, 0);
      b(mag, 0.054, 0.014, 0.074, dark, 0, -0.12, 0);
      mag.position.set(0, -0.02, -0.1);
      g.add(mag);
      a.sight = new THREE.Vector3(0, 0.08, 0);
      a.muzzle = anchor(g, 0, 0.035, -0.53);
      a.port = anchor(g, 0.035, 0.04, -0.03);
      a.grip = new THREE.Vector3(0.005, -0.06, 0.08);
      a.support = new THREE.Vector3(0, -0.03, -0.28);
      break;
    }
    case 'gale': {
      // PDW: compact angular body, long shroud, stubby stock, dot on top
      b(g, 0.055, 0.09, 0.36, poly, 0, 0.01, -0.02);
      b(g, 0.057, 0.03, 0.2, accent, 0, -0.035, -0.08);
      c(g, 0.021, 0.14, dark, 0, 0.02, -0.26, 10);
      for (let i = 0; i < 4; i++) c(g, 0.023, 0.006, steel, 0, 0.02, -0.21 - i * 0.03, 10);
      const sy = redDot(g, 0.058, -0.04, dark);
      b(g, 0.034, 0.1, 0.045, poly, 0, -0.07, 0.07, 0.3);
      b(g, 0.03, 0.08, 0.03, poly, 0, -0.06, -0.17, 0.15); // thumb-hole foregrip
      b(g, 0.04, 0.06, 0.1, poly, 0, 0.0, 0.21);
      bolt = new THREE.Group();
      b(bolt, 0.012, 0.012, 0.025, accent, -0.03, 0.04, -0.03);
      g.add(bolt);
      mag = new THREE.Group();
      b(mag, 0.028, 0.15, 0.04, dark, 0, -0.075, 0);
      mag.position.set(0, -0.025, -0.08);
      g.add(mag);
      a.sight = new THREE.Vector3(0, sy, 0);
      a.muzzle = anchor(g, 0, 0.02, -0.335);
      a.port = anchor(g, 0.03, 0.04, 0.0);
      a.grip = new THREE.Vector3(0.005, -0.06, 0.075);
      a.support = new THREE.Vector3(0, -0.06, -0.17);
      break;
    }
    case 'anvil': {
      // anti-materiel rifle: huge receiver, heavy barrel, slotted brake,
      // long scope and a deployed bipod
      b(g, 0.07, 0.08, 0.34, steel, 0, 0.02, -0.02);
      c(g, 0.018, 0.7, steel, 0, 0.03, -0.52);
      b(g, 0.06, 0.04, 0.09, dark, 0, 0.03, -0.9);
      for (let i = 0; i < 3; i++) b(g, 0.064, 0.006, 0.012, steel, 0, 0.03, -0.875 - i * 0.022);
      c(g, 0.026, 0.32, dark, 0, 0.115, -0.04);
      c(g, 0.036, 0.06, dark, 0, 0.115, -0.22);
      c(g, 0.031, 0.05, dark, 0, 0.115, 0.14);
      b(g, 0.016, 0.05, 0.016, dark, 0, 0.075, -0.12);
      b(g, 0.016, 0.05, 0.016, dark, 0, 0.075, 0.06);
      const lens = c(g, 0.027, 0.004, new THREE.MeshBasicMaterial({ color: 0x5dd6ff, transparent: true, opacity: 0.55 }), 0, 0.115, 0.167);
      lens.renderOrder = 2;
      for (const sx of [-1, 1]) {
        const leg = b(g, 0.01, 0.2, 0.01, dark, sx * 0.04, -0.06, -0.62);
        leg.rotation.z = sx * 0.35;
      }
      b(g, 0.04, 0.12, 0.05, poly, 0, -0.07, 0.08, 0.3);
      b(g, 0.06, 0.1, 0.3, poly, 0, 0.0, 0.3);
      b(g, 0.012, 0.09, 0.012, dark, 0, -0.08, 0.38); // monopod
      bolt = new THREE.Group();
      c(bolt, 0.007, 0.06, steel, 0.04, 0.035, 0.03).rotation.set(0, Math.PI / 2, 0);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.015, 10, 8), steel);
      knob.position.set(0.075, 0.035, 0.03);
      bolt.add(knob);
      g.add(bolt);
      mag = new THREE.Group();
      b(mag, 0.05, 0.09, 0.08, dark, 0, -0.045, 0);
      mag.position.set(0, -0.02, -0.08);
      g.add(mag);
      a.sight = new THREE.Vector3(0, 0.115, 0);
      a.scope = true;
      a.muzzle = anchor(g, 0, 0.03, -0.95);
      a.port = anchor(g, 0.036, 0.04, 0.0);
      a.grip = new THREE.Vector3(0.005, -0.06, 0.09);
      a.support = new THREE.Vector3(0, -0.04, -0.32);
      break;
    }
    case 'hailstorm': {
      // rotary: six barrels on a spinning carrier, motor housing, carry
      // handle with a ring sight, belt box underneath, front handle
      const spinner = new THREE.Group();
      spinner.position.set(0, 0.03, -0.35);
      for (let i = 0; i < 6; i++) {
        const an = (i / 6) * Math.PI * 2;
        c(spinner, 0.008, 0.5, steel, Math.cos(an) * 0.026, Math.sin(an) * 0.026, 0, 8);
      }
      for (const z of [-0.22, 0.0, 0.2]) c(spinner, 0.04, 0.02, dark, 0, 0, z, 12);
      g.add(spinner);
      a.spinner = spinner;
      b(g, 0.09, 0.1, 0.26, steel, 0, 0.02, 0.02);
      c(g, 0.045, 0.12, accent, 0, 0.03, -0.14, 14); // motor
      b(g, 0.02, 0.06, 0.02, dark, 0, 0.1, -0.05);
      b(g, 0.02, 0.06, 0.02, dark, 0, 0.1, 0.08);
      b(g, 0.02, 0.016, 0.16, dark, 0, 0.13, 0.015); // carry handle
      b(g, 0.026, 0.006, 0.006, dark, 0, 0.13, 0.08);
      b(g, 0.026, 0.006, 0.006, dark, 0, 0.16, 0.08);
      b(g, 0.006, 0.03, 0.006, dark, -0.011, 0.145, 0.08);
      b(g, 0.006, 0.03, 0.006, dark, 0.011, 0.145, 0.08); // ring sight
      b(g, 0.005, 0.03, 0.005, dark, 0, 0.13, -0.58); // front post on a stalk
      b(g, 0.004, 0.08, 0.004, dark, 0, 0.09, -0.58);
      b(g, 0.04, 0.12, 0.05, poly, 0, -0.07, 0.08, 0.3);
      b(g, 0.025, 0.09, 0.03, poly, 0, -0.04, -0.2); // front handle
      b(g, 0.07, 0.08, 0.16, poly, 0, 0.0, 0.24);
      bolt = new THREE.Group();
      g.add(bolt);
      mag = new THREE.Group(); // belt box
      b(mag, 0.1, 0.1, 0.12, accent, 0, -0.06, 0);
      b(mag, 0.104, 0.012, 0.124, dark, 0, -0.005, 0);
      mag.position.set(0, -0.03, -0.03);
      g.add(mag);
      a.sight = new THREE.Vector3(0, 0.145, 0);
      a.muzzle = anchor(g, 0, 0.03, -0.61);
      a.port = anchor(g, 0.05, 0.03, 0.0);
      a.grip = new THREE.Vector3(0.005, -0.06, 0.09);
      a.support = new THREE.Vector3(0, -0.06, -0.2);
      break;
    }
    default:
      b(g, 0.05, 0.05, 0.3, steel, 0, 0, -0.1);
      mag = new THREE.Group();
      bolt = new THREE.Group();
      g.add(mag, bolt);
      a.sight = new THREE.Vector3(0, 0.05, 0);
      a.muzzle = anchor(g, 0, 0, -0.26);
      a.port = anchor(g, 0.03, 0.03, 0);
      a.grip = new THREE.Vector3(0, -0.05, 0.05);
      a.support = new THREE.Vector3(0, -0.05, -0.15);
  }
  const muz = a.muzzle.position;
  const fx = { glows: [] };
  // Forge cards show on the gun
  for (const card of cards) {
    switch (card) {
      case 'hollow': {
        const ring = c(g, 0.02, 0.012, std(0xaa2020, 0.5, 0.3, { emissive: 0x551010 }), 0, muz.y, muz.z + 0.008);
        ring.scale.setScalar(1.2);
        break;
      }
      case 'hairtrigger':
        b(g, 0.04, 0.03, 0.05, dark, 0, muz.y, muz.z - 0.02);
        for (let i = 0; i < 3; i++) b(g, 0.042, 0.004, 0.006, std(0xffd24f, 0.4, 0.3, { emissive: 0x664400 }), 0, muz.y + 0.016, muz.z - 0.005 - i * 0.012);
        break;
      case 'through':
        c(g, 0.012, 0.12, steel, 0, muz.y, muz.z - 0.06);
        a.muzzle.position.z -= 0.12;
        break;
      case 'drum': {
        mag.clear();
        const drum = c(mag, 0.06, 0.05, accent, 0, -0.05, 0, 16);
        drum.rotation.set(0, Math.PI / 2, 0);
        b(mag, 0.03, 0.04, 0.04, dark, 0, -0.005, 0);
        break;
      }
      case 'choke':
        c(g, 0.026, 0.04, steel, 0, muz.y, muz.z - 0.01, 8);
        break;
      case 'slug': {
        const shroud = c(g, 0.03, 0.22, dark, 0, muz.y, muz.z + 0.14, 8);
        shroud.scale.y = 1;
        b(g, 0.008, 0.05, 0.18, steel, 0.03, muz.y, muz.z + 0.14);
        break;
      }
      default:
    }
  }
  if (element) addElementParts(g, id, element, muz, fx);
  g.userData = { ...a, mag, bolt, magHome: mag.position.clone(), magRot: mag.rotation.clone(), boltHome: bolt.position.clone(), fx, id };
  return g;
}

// Wall-board and crate display version: the same textured materials as the
// viewmodel, with a faint emissive lift so it still reads in a dark room.
export function buildDisplayGun(id) {
  const g = buildGun(id);
  g.traverse((o) => {
    if (o.isMesh && o.material.isMeshStandardMaterial) {
      o.material = o.material.clone();
      o.material.emissive = new THREE.Color(0x2a2620);
      o.material.emissiveIntensity = 1;
      o.material.envMapIntensity = 1.2;
    }
  });
  return g;
}
