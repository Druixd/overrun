// Procedural canvas textures and text sprites. No image files needed.
import * as THREE from 'three';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amt);
  return '#' + c.getHexString();
}

export function floorTexture(base) {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  // speckle
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = Math.random() < 0.5 ? shade(base, -0.04) : shade(base, 0.035);
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  // tile seams every 128px (one cell = one tile)
  g.strokeStyle = shade(base, -0.08);
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, 253, 253);
  g.strokeStyle = shade(base, 0.05);
  g.lineWidth = 1;
  g.strokeRect(4, 4, 248, 248);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function wallTexture(base) {
  const c = canvas(128, 256);
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 256);
  // blocks
  g.strokeStyle = shade(base, -0.1);
  g.lineWidth = 2;
  for (let y = 0; y < 256; y += 32) {
    const off = (y / 32) % 2 ? 32 : 0;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(128, y);
    g.stroke();
    for (let x = off; x < 128; x += 64) {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y + 32);
      g.stroke();
    }
  }
  // grime toward the floor
  const grad = g.createLinearGradient(0, 160, 0, 256);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Hazard stripes for the locked charge lane. Pattern, not just colour, so the
// lock reads for colour-blind players too.
export function stripeTexture() {
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  g.fillStyle = '#ff2a1a';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#ffffff';
  for (let i = -128; i < 256; i += 48) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 22, 0);
    g.lineTo(i + 22 + 128, 128);
    g.lineTo(i + 128, 128);
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function glowTexture(color = '#ffffff') {
  const c = canvas(64, 64);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, color);
  grad.addColorStop(0.3, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Text label on a sprite. Returns the sprite with .setText(text, color).
export function labelSprite(text, { color = '#ffffff', bg = 'rgba(8,10,14,0.72)', size = 1, width = 512 } = {}) {
  const c = canvas(width, 128);
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(size * (width / 128), size, 1);
  sprite.renderOrder = 5;
  let last = '';
  sprite.setText = (t, col = color) => {
    const key = t + col;
    if (key === last) return;
    last = key;
    g.clearRect(0, 0, width, 128);
    const lines = String(t).split('\n');
    g.font = `700 ${lines.length > 1 ? 44 : 60}px "Big Shoulders Display", "Arial Narrow", sans-serif`;
    const widest = Math.max(...lines.map((l) => g.measureText(l).width));
    const bw = Math.min(width - 8, widest + 48);
    if (bg) {
      g.fillStyle = bg;
      g.fillRect((width - bw) / 2, 4, bw, 120);
    }
    g.fillStyle = col;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    lines.forEach((l, i) => g.fillText(l, width / 2, 64 + (i - (lines.length - 1) / 2) * 48));
    tex.needsUpdate = true;
  };
  sprite.setText(text);
  return sprite;
}

// Plank crates for cover: frame, boards and grime, so cover has a silhouette
// and surface instead of reading as a flat block.
export function crateTexture(base) {
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 21) {
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, y, 128, 2); // plank seams
  }
  for (let i = 0; i < 600; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.06)';
    g.fillRect(Math.random() * 128, Math.random() * 128, 2, 1);
  }
  g.strokeStyle = 'rgba(20,14,8,0.85)';
  g.lineWidth = 10;
  g.strokeRect(5, 5, 118, 118); // frame
  g.beginPath();
  g.moveTo(8, 8);
  g.lineTo(120, 120);
  g.stroke(); // brace
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function repeatTex(c) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function grain(g, w, h, n, dark = 0.14, light = 0.06) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${dark})` : `rgba(255,255,255,${light})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
}

// Deck tops, one 128 px tile per cell. Each deck kind has its own surface so
// a glance says what you're standing on: steel grating for catwalks and
// balconies, stained concrete for docks and ledges, planks for mezzanines,
// diamond plate for stairs.
const DECKS = {};
export function deckTexture(kind) {
  if (DECKS[kind]) return DECKS[kind];
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  if (kind === 'grate') {
    g.fillStyle = '#1c1f23';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#5a6068';
    for (let x = 0; x < 128; x += 10) g.fillRect(x, 0, 3, 128); // bearing bars
    for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 128, 2); // cross rods
    g.strokeStyle = '#7a828c';
    g.lineWidth = 4;
    g.strokeRect(2, 2, 124, 124); // frame
  } else if (kind === 'plate') {
    g.fillStyle = '#4a4f56';
    g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 12) {
      for (let x = (y / 12) % 2 ? 6 : 0; x < 128; x += 12) {
        g.save();
        g.translate(x + 3, y + 3);
        g.rotate(((x + y) / 12) % 2 ? 0.8 : -0.8);
        g.fillStyle = '#6c727a';
        g.fillRect(-4, -1, 8, 2); // raised lugs
        g.restore();
      }
    }
    grain(g, 128, 128, 300, 0.1, 0.05);
  } else if (kind === 'wood') {
    g.fillStyle = '#4a3624';
    g.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 16) {
      g.fillStyle = `rgba(${90 + Math.random() * 30},${60 + Math.random() * 20},${36},0.55)`;
      g.fillRect(x + 1, 0, 14, 128);
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(x, 0, 1.5, 128);
    }
    grain(g, 128, 128, 500, 0.12, 0.04);
  } else {
    // concrete: speckle, a salt-stain bloom and an expansion seam
    g.fillStyle = '#585652';
    g.fillRect(0, 0, 128, 128);
    grain(g, 128, 128, 900, 0.12, 0.07);
    const bloom = g.createRadialGradient(40 + Math.random() * 48, 40 + Math.random() * 48, 4, 64, 64, 70);
    bloom.addColorStop(0, 'rgba(235,230,215,0.18)');
    bloom.addColorStop(1, 'rgba(235,230,215,0)');
    g.fillStyle = bloom;
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(0,0,0,0.45)';
    g.lineWidth = 2;
    g.strokeRect(1, 1, 126, 126);
  }
  return (DECKS[kind] = repeatTex(c));
}

// Deck sides. Catwalks and balconies show dark open framing with cross
// bracing (it reads as raised, not as a solid block); docks and ledges show
// a poured concrete face with a darker footing; stairs show steel stringers.
const SIDES = {};
export function deckSideTexture(kind) {
  if (SIDES[kind]) return SIDES[kind];
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  if (kind === 'truss') {
    g.fillStyle = '#0d0f12';
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#3c4148';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(4, 4);
    g.lineTo(124, 124);
    g.moveTo(124, 4);
    g.lineTo(4, 124);
    g.stroke();
    g.fillStyle = '#4a5058';
    g.fillRect(0, 0, 8, 128);
    g.fillRect(120, 0, 8, 128); // posts
    g.fillRect(0, 0, 128, 12); // deck fascia
  } else if (kind === 'stringer') {
    g.fillStyle = '#2e3238';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#4a5058';
    g.fillRect(0, 0, 128, 14);
    grain(g, 128, 128, 200, 0.12, 0.04);
  } else {
    g.fillStyle = '#4a4844';
    g.fillRect(0, 0, 128, 128);
    grain(g, 128, 128, 700, 0.14, 0.05);
    for (let y = 32; y < 128; y += 32) {
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(0, y, 128, 1.5); // pour lines
    }
    const foot = g.createLinearGradient(0, 80, 0, 128);
    foot.addColorStop(0, 'rgba(0,0,0,0)');
    foot.addColorStop(1, 'rgba(0,0,0,0.5)');
    g.fillStyle = foot;
    g.fillRect(0, 0, 128, 128);
  }
  return (SIDES[kind] = repeatTex(c));
}

// Diagonal warning band for drop edges: amber and black, a pattern rather
// than only a colour.
let HAZARD = null;
export function hazardTexture() {
  if (HAZARD) return HAZARD;
  const c = canvas(128, 32);
  const g = c.getContext('2d');
  g.fillStyle = '#16140f';
  g.fillRect(0, 0, 128, 32);
  g.fillStyle = '#ffb02e';
  for (let i = -32; i < 160; i += 32) {
    g.beginPath();
    g.moveTo(i, 32);
    g.lineTo(i + 16, 32);
    g.lineTo(i + 48, 0);
    g.lineTo(i + 32, 0);
    g.closePath();
    g.fill();
  }
  return (HAZARD = repeatTex(c));
}

// Cover surfaces: sacking for cargo, riveted panels for machinery, rough
// cast concrete for planters, planked wood for benches.
const COVERS = {};
export function coverTexture(kind, base = '#888888') {
  const key = kind + base;
  if (COVERS[key]) return COVERS[key];
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 128);
  if (kind === 'sack') {
    for (let y = 0; y < 128; y += 3) {
      g.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.06})`;
      g.fillRect(0, y, 128, 1); // weave
    }
    for (let x = 0; x < 128; x += 3) {
      g.fillStyle = 'rgba(255,255,255,0.04)';
      g.fillRect(x, 0, 1, 128);
    }
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, 62, 128, 4); // sack seam
  } else if (kind === 'panel') {
    grain(g, 128, 128, 400, 0.12, 0.05);
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineWidth = 3;
    g.strokeRect(4, 4, 120, 120);
    g.fillStyle = 'rgba(255,255,255,0.25)';
    for (const [x, y] of [[10, 10], [118, 10], [10, 118], [118, 118], [64, 10], [64, 118]]) g.fillRect(x - 2, y - 2, 4, 4); // rivets
    const rust = g.createLinearGradient(0, 90, 0, 128);
    rust.addColorStop(0, 'rgba(90,40,10,0)');
    rust.addColorStop(1, 'rgba(90,40,10,0.35)');
    g.fillStyle = rust;
    g.fillRect(0, 0, 128, 128);
  } else if (kind === 'cast') {
    grain(g, 128, 128, 1100, 0.16, 0.08);
    g.fillStyle = 'rgba(40,60,30,0.25)';
    for (let i = 0; i < 6; i++) g.fillRect(Math.random() * 128, 96 + Math.random() * 32, 10 + Math.random() * 20, 3); // moss line
  } else {
    for (let y = 0; y < 128; y += 16) {
      g.fillStyle = `rgba(0,0,0,${0.25 + Math.random() * 0.15})`;
      g.fillRect(0, y, 128, 2);
    }
    grain(g, 128, 128, 500, 0.1, 0.05);
  }
  return (COVERS[key] = repeatTex(c));
}
