// Builds the 3D level from map data: floor, walls, decks and stairs with a
// shared edge language, typed cover (levelart.js), doors, window barricades, grates, vents, jump pads, landmarks,
// machines, hanging lamps with light shafts, and decay. No world-space text:
// prompts live in the HUD. A pool of six point lights follows the player.
import * as THREE from 'three';
import { buildGrid, cellCenter, wallFacing, spawnPoints, CELL, WALL, COVER, FLOOR, DOOR, PROP, WALL_H, COVER_H } from '../logic/maps.js';
import { PERKS } from '../logic/weapons.js';
import { floorTexture, wallTexture, glowTexture } from './textures.js';
import { buildDisplayGun } from './guns.js';
import { buildDecks, buildCover } from './levelart.js';
import { box } from './models.js';

const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const stdm = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.05, ...extra });
const basic = (color) => new THREE.MeshBasicMaterial({ color });

function shaftTexture() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const SHAFT_TEX = typeof document !== 'undefined' ? shaftTexture() : null;
const GLOW_TEX = typeof document !== 'undefined' ? glowTexture('rgba(255,255,255,1)') : null;

function buildMachine(hex) {
  const g = new THREE.Group();
  const panel = new THREE.MeshLambertMaterial({ color: hex, emissive: hex, emissiveIntensity: 1 });
  g.add(box(1.2, 2.4, 0.9, stdm(0x23252b, { metalness: 0.4, roughness: 0.5 }), 0, 1.2, 0));
  g.add(box(0.85, 1.15, 0.05, panel, 0, 1.5, 0.46));
  // a bottle silhouette reads as "drink me" without words
  const bottle = basic(0xffffff);
  g.add(box(0.22, 0.45, 0.04, bottle, 0, 1.42, 0.49), box(0.1, 0.18, 0.04, bottle, 0, 1.74, 0.49));
  g.add(box(0.55, 0.16, 0.06, lam(0x0d0d10), 0, 0.55, 0.46));
  g.add(box(1.24, 0.12, 0.94, panel, 0, 2.3, 0));
  return g;
}

function buildForge() {
  const g = new THREE.Group();
  const iron = stdm(0x34363b, { metalness: 0.6, roughness: 0.45 });
  const hot = basic(0xff8a2a);
  g.add(box(1.5, 0.8, 1.1, iron, 0, 0.4, 0), box(1.9, 0.28, 0.8, stdm(0x4a4d55, { metalness: 0.7, roughness: 0.35 }), 0, 0.94, 0), box(0.5, 0.2, 0.5, iron, 0.78, 1.14, 0));
  g.add(box(1.2, 0.12, 0.05, hot, 0, 0.45, 0.56), box(1.2, 0.12, 0.05, hot, 0, 0.45, -0.56), box(0.05, 0.12, 0.8, hot, 0.76, 0.45, 0), box(0.05, 0.12, 0.8, hot, -0.76, 0.45, 0));
  // chimney and hammer
  g.add(box(0.35, 2.4, 0.35, iron, -0.55, 2.1, -0.3), box(0.08, 0.5, 0.08, lam(0x5a3a22), 0.2, 1.33, 0.1), box(0.22, 0.12, 0.12, iron, 0.2, 1.58, 0.1));
  return g;
}

function buildCrate(active) {
  const g = new THREE.Group();
  const wood = lam(0x6b4a2a);
  const band = lam(0x2a2d33);
  g.add(box(1.7, 0.85, 0.95, wood, 0, 0.43, 0), box(1.74, 0.1, 0.99, band, 0, 0.2, 0), box(1.74, 0.1, 0.99, band, 0, 0.66, 0));
  const lid = new THREE.Group();
  lid.position.set(0, 0.86, -0.48);
  lid.add(box(1.74, 0.14, 0.99, wood, 0, 0.07, 0.48));
  g.add(lid);
  if (active) {
    g.add(box(1.72, 0.04, 0.97, basic(0x9a6bff), 0, 0.84, 0));
    // question-mark-free tell: a purple glow plume
    const plume = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 3, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0x9a6bff, map: SHAFT_TEX, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    plume.rotation.x = Math.PI;
    plume.position.y = 2.3;
    g.add(plume);
  }
  g.userData.lid = lid;
  return g;
}

function buildAltar() {
  const g = new THREE.Group();
  const stone = lam(0x3e3a40);
  g.add(box(1.8, 0.5, 1.8, stone, 0, 0.25, 0), box(1.1, 1.0, 1.1, stone, 0, 1.0, 0));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    g.add(box(0.25, 2.2, 0.25, stone, Math.cos(a) * 1.3, 1.1, Math.sin(a) * 1.3));
  }
  const runeMat = new THREE.MeshBasicMaterial({ color: 0x552222 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.06, 6, 32), runeMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.55;
  g.add(ring);
  const shard = box(0.4, 0.8, 0.4, runeMat, 0, 2.3, 0);
  shard.rotation.set(0.6, 0.4, 0.3);
  g.add(shard);
  g.userData = { runeMat, shard, ring };
  return g;
}

function buildDoor(width) {
  const g = new THREE.Group();
  const wood = lam(0x5a3e24);
  const wood2 = lam(0x6e4d2d);
  for (let i = 0; i < 7; i++) {
    const plank = box(width + 0.3, 0.32, 0.18, i % 2 ? wood : wood2, 0, 0.4 + i * 0.62, 0);
    plank.rotation.z = (i % 2 ? 1 : -1) * 0.06;
    g.add(plank);
  }
  const metal = lam(0x2a2d33);
  g.add(box(0.3, WALL_H, 0.35, metal, -width / 2, WALL_H / 2, 0.05), box(0.3, WALL_H, 0.35, metal, width / 2, WALL_H / 2, 0.05));
  // a coin-slot glow: doors cost points
  g.add(box(0.3, 0.3, 0.05, basic(0xffd24f), width / 2 - 0.4, 1.4, 0.2));
  return g;
}

function buildLamp(color) {
  const g = new THREE.Group();
  g.add(box(0.03, 1.2, 0.03, lam(0x111111), 0, 0.6, 0));
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.35, 10, 1, true), lam(0x2a2c30, { side: THREE.DoubleSide }));
  shade.position.y = -0.05;
  g.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), basic(color));
  bulb.position.y = -0.15;
  g.add(bulb);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 2.4, 5.2, 16, 1, true), new THREE.MeshBasicMaterial({ color, map: SHAFT_TEX, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true }));
  shaft.position.y = -2.75;
  g.add(shaft);
  g.userData = { bulb, shaft };
  return g;
}

function buildLandmark(lm, pal) {
  const g = new THREE.Group();
  const cx = (lm.x + lm.w / 2) * CELL;
  const cz = (lm.z + lm.d / 2) * CELL;
  g.position.set(cx, 0, cz);
  if (lm.kind === 'tank') {
    const steel = stdm(0x6a7078, { metalness: 0.6, roughness: 0.5 });
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(lm.w * CELL * 0.48, lm.w * CELL * 0.5, 9, 20), steel);
    tank.position.y = 4.5;
    g.add(tank);
    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(lm.w * CELL * 0.5, 0.08, 6, 24), lam(0x3a3d44));
      band.rotation.x = Math.PI / 2;
      band.position.y = 1.5 + i * 2;
      g.add(band);
    }
    g.add(box(0.6, 0.6, 0.1, basic(pal.keyA), 0, 2.2, lm.d * CELL * 0.5 + 0.02));
    for (let i = 0; i < 3; i++) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 6, 8), lam(0x8a6a3a));
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(4.5, 6 + i * 0.5, -1 + i);
      g.add(pipe);
    }
  } else if (lm.kind === 'containers') {
    const cols = [0x7a2a22, 0x2a4a6a, 0x6a5a22];
    for (let i = 0; i < 3; i++) g.add(box(lm.w * CELL * 0.95, 1.9, lm.d * CELL * 0.6, lam(cols[i]), 0, 0.95 + i * 1.95, (i - 1) * 0.3));
  } else if (lm.kind === 'tree') {
    const bark = lam(0x3a2a22);
    g.add(box(lm.w * CELL, COVER_H, lm.d * CELL, stdm(0x47453c), 0, COVER_H / 2, 0));
    g.add(box(1.4, 8, 1.4, bark, 0, 4, 0));
    for (let i = 0; i < 7; i++) {
      const br = box(0.35, 4, 0.35, bark, 0, 6 + Math.random() * 2, 0);
      const a = (i / 7) * Math.PI * 2;
      br.position.x = Math.cos(a) * 1.6;
      br.position.z = Math.sin(a) * 1.6;
      br.rotation.set(Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8);
      g.add(br);
      const lantern = box(0.25, 0.3, 0.25, basic(pal.keyC), Math.cos(a) * 2.6, 6.3 + Math.random(), Math.sin(a) * 2.6);
      g.add(lantern);
    }
  }
  return g;
}

export function buildWorld(scene, def, layout) {
  const group = new THREE.Group();
  const grid = buildGrid(def);
  const pal = def.palette;
  const W = def.w * CELL;
  const H = def.h * CELL;
  // fog fades with distance in a near-neutral dark, tinted only slightly by the map
  const fogBase = new THREE.Color(pal.fog).lerp(new THREE.Color(0x0b0d11), 0.55);
  scene.fog = new THREE.FogExp2(fogBase.getHex(), 0.018);
  scene.background = fogBase.clone();
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();

  // floor
  const ft = floorTexture(pal.floor);
  ft.repeat.set(def.w, def.h);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, H), stdm(0xffffff, { map: ft, roughness: 0.78 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(W / 2, 0, H / 2);
  group.add(floor);

  // walls touching open space
  const touches = (x, z) => {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      const nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= def.w || nz >= def.h) continue;
      if (grid.cells[nz * def.w + nx] !== WALL) return true;
    }
    return false;
  };
  // window cells get a wall with a real opening instead of a solid block
  const windowCells = new Set((def.windows || []).map(([x, z]) => `${x},${z}`));
  const wallCells = [];
  for (let z = 0; z < def.h; z++) for (let x = 0; x < def.w; x++) {
    const i = z * def.w + x;
    const t = grid.cells[i];
    if (t === WALL && touches(x, z) && !windowCells.has(`${x},${z}`)) wallCells.push([x, z]);
  }
  const wallMat = stdm(0xffffff, { map: wallTexture(pal.wall) });
  const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL, WALL_H, CELL), wallMat, wallCells.length);
  wallCells.forEach(([x, z], i) => {
    m4.makeTranslation((x + 0.5) * CELL, WALL_H / 2, (z + 0.5) * CELL);
    walls.setMatrixAt(i, m4);
    col.setScalar(0.8 + Math.random() * 0.25);
    walls.setColorAt(i, col);
  });
  group.add(walls);

  // decks, stairs and their edge language; typed cover (see levelart.js)
  const dressing = { ...buildDecks(group, def, grid), ...buildCover(group, def, grid, pal) };

  for (const lm of def.landmarks || []) group.add(buildLandmark(lm, pal));

  // doors
  const doors = def.doors.map((d) => {
    const cx = (d.x + d.w / 2) * CELL;
    const cz = (d.z + d.d / 2) * CELL;
    const across = d.w >= d.d;
    const mesh = buildDoor((across ? d.w : d.d) * CELL);
    mesh.position.set(cx, 0, cz);
    if (!across) mesh.rotation.y = Math.PI / 2;
    group.add(mesh);
    return { id: d.id, def: d, mesh, open: false, x: cx, z: cz, across };
  });

  // entrances: window barricades, grates, vents
  const points = spawnPoints(def);
  const boardMat = lam(0x6e4d2d);
  const frameMat = lam(0x26282c);
  const windows = [];
  for (const p of points.filter((q) => q.kind === 'window')) {
    const c = cellCenter(p.wx, p.wz);
    const fx = c.x + p.face.dx * (CELL / 2 + 0.02);
    const fz = c.z + p.face.dz * (CELL / 2 + 0.02);
    const g = new THREE.Group();
    g.position.set(fx, 0, fz);
    g.rotation.y = Math.atan2(p.face.dx, p.face.dz);
    g.add(box(1.7, 0.15, 0.2, frameMat, 0, 0.75, 0), box(1.7, 0.15, 0.2, frameMat, 0, 2.6, 0), box(0.15, 2, 0.2, frameMat, -0.8, 1.7, 0), box(0.15, 2, 0.2, frameMat, 0.8, 1.7, 0));
    // the wall around the opening: sill, lintel and two jambs, the full cell deep
    const D = CELL;
    const jamb = 0.2;
    const sillH = 0.75;
    const topY = 2.65;
    const W = CELL;
    const piece = (w, h, x, y) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, D), wallMat);
      m.position.set(x, y, -D / 2 - 0.02);
      g.add(m);
    };
    piece(W, sillH, 0, sillH / 2);
    piece(W, WALL_H - topY, 0, (WALL_H + topY) / 2);
    piece(jamb, topY - sillH, -W / 2 + jamb / 2, (sillH + topY) / 2);
    piece(jamb, topY - sillH, W / 2 - jamb / 2, (sillH + topY) / 2);
    // the dark outside at the back of the recess, with a faint cold glow
    const beyond = new THREE.Mesh(new THREE.PlaneGeometry(W - jamb * 2, topY - sillH), new THREE.MeshBasicMaterial({ color: 0x0c1220 }));
    beyond.position.set(0, (sillH + topY) / 2, -D + 0.05);
    g.add(beyond);
    const haze = new THREE.Mesh(new THREE.PlaneGeometry(W - jamb * 2, topY - sillH), new THREE.MeshBasicMaterial({ map: SHAFT_TEX, color: 0x3a5a8a, transparent: true, opacity: 0.35, depthWrite: false }));
    haze.rotation.z = Math.PI;
    haze.position.set(0, (sillH + topY) / 2, -D + 0.1);
    g.add(haze);
    const boards = [];
    for (let i = 0; i < 5; i++) {
      const b = box(1.6, 0.22, 0.08, boardMat, 0, 1.0 + i * 0.36, 0.08);
      b.rotation.z = (i % 2 ? 1 : -1) * (0.08 + Math.random() * 0.1);
      g.add(b);
      boards.push(b);
    }
    group.add(g);
    windows.push({ ...p, mesh: g, boards, count: 5, fx, fz, busy: null });
  }
  const grateMat = stdm(0x2a2c30, { metalness: 0.7, roughness: 0.4 });
  const grates = points.filter((q) => q.kind === 'grate').map((p) => {
    const g = new THREE.Group();
    g.position.set(p.x, 0.02, p.z);
    for (let i = 0; i < 5; i++) g.add(box(1.4, 0.04, 0.08, grateMat, 0, 0, -0.6 + i * 0.3));
    g.add(box(1.5, 0.03, 1.5, basic(0x020203), 0, -0.01, 0));
    group.add(g);
    return { ...p, mesh: g };
  });
  const ductMat = stdm(0x4a4e55, { metalness: 0.6, roughness: 0.45 });
  const vents = points.filter((q) => q.kind === 'vent').map((p) => {
    const g = new THREE.Group();
    g.position.set(p.x, WALL_H - 0.6, p.z);
    g.add(box(2.2, 0.7, 2.2, ductMat, 0, 0, 0), box(1.6, 0.05, 1.6, basic(0x050505), 0, -0.36, 0));
    const hatch = box(1.5, 0.05, 1.5, grateMat, 0, -0.38, 0);
    g.add(hatch);
    group.add(g);
    return { ...p, mesh: g, hatch };
  });

  // jump pads
  const padMat = basic(0x39d0ff);
  for (const [x, z] of def.pads || []) {
    const c = cellCenter(x, z);
    const g = new THREE.Group();
    g.position.set(c.x, 0.03, c.z);
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.12, 6), stdm(0x22262c, { metalness: 0.6 })));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.05, 4, 6), padMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.08;
    g.add(ring);
    const up = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 3, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0x39d0ff, map: SHAFT_TEX, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    up.rotation.x = Math.PI;
    up.position.y = 1.5;
    g.add(up);
    group.add(g);
  }

  // wall guns: chalk outline and the gun itself, no words
  const gunWalls = layout.guns.map(({ gun, slot }) => {
    const [x, z] = slot;
    const f = wallFacing(grid, x, z);
    const c = cellCenter(x, z);
    const fx = c.x + f.dx * (CELL / 2 + 0.03);
    const fz = c.z + f.dz * (CELL / 2 + 0.03);
    const g = new THREE.Group();
    g.position.set(fx, 0, fz);
    g.rotation.y = Math.atan2(f.dx, f.dz);
    g.add(box(1.9, 1.0, 0.04, lam(0x2a2d33), 0, 1.6, 0));
    // warm glow behind the gun so the silhouette pops off the board
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.4), new THREE.MeshBasicMaterial({ map: GLOW_TEX, color: 0xffcf8a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.position.set(0, 1.6, 0.05);
    g.add(halo);
    const chalk = basic(0xe8e2c8);
    g.add(box(1.9, 0.03, 0.05, chalk, 0, 2.1, 0), box(1.9, 0.03, 0.05, chalk, 0, 1.1, 0), box(0.03, 1.0, 0.05, chalk, -0.95, 1.6, 0), box(0.03, 1.0, 0.05, chalk, 0.95, 1.6, 0));
    const model = buildDisplayGun(gun);
    model.scale.setScalar(2.3);
    model.rotation.y = Math.PI / 2;
    model.position.set(0, 1.6, 0.16);
    g.add(model);
    group.add(g);
    return { gun, x: fx + f.dx * 0.9, z: fz + f.dz * 0.9, y: 1.6, mesh: g };
  });

  // toy lockers: a steel cabinet with the five toys stencilled on the door
  const lockers = (def.lockerSlots || []).map(([x, z]) => {
    const f = wallFacing(grid, x, z);
    const c = cellCenter(x, z);
    const fx = c.x + f.dx * (CELL / 2 + 0.03);
    const fz = c.z + f.dz * (CELL / 2 + 0.03);
    const g = new THREE.Group();
    g.position.set(fx, 0, fz);
    g.rotation.y = Math.atan2(f.dx, f.dz);
    const steel = lam(0x3a4a3c);
    g.add(box(1.6, 2.3, 0.5, steel, 0, 1.15, 0.25));
    g.add(box(0.72, 2.0, 0.04, lam(0x4a5e4c), -0.38, 1.15, 0.52), box(0.72, 2.0, 0.04, lam(0x4a5e4c), 0.38, 1.15, 0.52));
    const stripe = basic(0xffb02e);
    g.add(box(1.6, 0.1, 0.06, stripe, 0, 2.25, 0.52), box(1.6, 0.1, 0.06, stripe, 0, 0.08, 0.52));
    // stencilled toys: a can, a jar, a beacon, a mine disc, a tripod
    const paint = basic(0xf0e6c8);
    g.add(box(0.14, 0.24, 0.02, paint, -0.55, 1.75, 0.55), box(0.16, 0.22, 0.02, basic(0xff7a2a), -0.22, 1.75, 0.55));
    g.add(box(0.12, 0.26, 0.02, basic(0x5dff9c), 0.12, 1.75, 0.55), box(0.3, 0.06, 0.02, paint, 0.48, 1.7, 0.55));
    g.add(box(0.04, 0.3, 0.02, paint, -0.1, 1.2, 0.55), box(0.24, 0.1, 0.02, paint, -0.1, 1.4, 0.55));
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.8), new THREE.MeshBasicMaterial({ map: GLOW_TEX, color: 0xffb02e, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.position.set(0, 1.2, 0.02);
    g.add(halo);
    group.add(g);
    return { x: fx + f.dx * 0.9, z: fz + f.dz * 0.9, y: 1.4, mesh: g };
  });

  const perks = layout.perks.map(({ perk, slot }) => {
    const [x, z] = slot;
    const f = wallFacing(grid, x, z);
    const c = cellCenter(x, z);
    const hex = new THREE.Color(PERKS[perk].color).getHex();
    const mesh = buildMachine(hex);
    mesh.position.set(c.x + f.dx * (CELL / 2 + 0.1), 0, c.z + f.dz * (CELL / 2 + 0.1));
    mesh.rotation.y = Math.atan2(f.dx, f.dz);
    group.add(mesh);
    return { perk, x: c.x + f.dx * (CELL / 2 + 1.1), z: c.z + f.dz * (CELL / 2 + 1.1), y: 1.4, mesh, color: hex };
  });

  const crateSlots = def.crateSlots.map(([x, z], i) => ({ ...cellCenter(x, z), h: grid.heights[z * def.w + x], index: i, mesh: null }));
  const crate = { slots: crateSlots, index: layout.crateIndex, mesh: null, x: 0, z: 0, y: 0 };
  crate.place = (index) => {
    crate.index = index;
    for (const s of crateSlots) {
      if (s.mesh) group.remove(s.mesh);
      s.mesh = buildCrate(s.index === index);
      if (s.index !== index) s.mesh.scale.y = 0.35;
      s.mesh.position.set(s.x, s.h, s.z);
      group.add(s.mesh);
    }
    const s = crateSlots[index];
    crate.mesh = s.mesh;
    crate.x = s.x;
    crate.z = s.z;
    crate.y = s.h;
  };
  if (crateSlots.length) crate.place(layout.crateIndex);

  let station = null;
  if (def.station) {
    const c = cellCenter(...def.station);
    const h = grid.heights[def.station[1] * def.w + def.station[0]];
    const mesh = buildForge();
    mesh.position.set(c.x, h, c.z);
    group.add(mesh);
    station = { x: c.x, z: c.z, y: h, mesh };
  }
  let altar = null;
  if (def.altar) {
    const c = cellCenter(...def.altar);
    const mesh = buildAltar();
    mesh.position.set(c.x, 0, c.z);
    group.add(mesh);
    altar = { x: c.x, z: c.z, mesh, active: false };
  }

  // decay: debris on the floor, chains, stains
  const debrisCount = Math.floor(def.w * def.h * 0.25);
  const debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lam(0x3a3631), debrisCount);
  let dn = 0;
  for (let i = 0; i < debrisCount * 3 && dn < debrisCount; i++) {
    const x = Math.floor(Math.random() * def.w);
    const z = Math.floor(Math.random() * def.h);
    const ci = z * def.w + x;
    if (grid.cells[ci] !== FLOOR || grid.pad[ci]) continue;
    const s = 0.08 + Math.random() * 0.25;
    m4.makeRotationY(Math.random() * 3);
    m4.scale(new THREE.Vector3(s * (1 + Math.random() * 2), s * 0.5, s));
    m4.setPosition((x + Math.random()) * CELL, grid.heights[ci] + s * 0.25, (z + Math.random()) * CELL);
    debris.setMatrixAt(dn, m4);
    dn++;
  }
  debris.count = dn;
  group.add(debris);
  const chainMat = lam(0x1a1a1a);
  for (let i = 0; i < Math.floor(def.rooms.length * 3); i++) {
    const r = def.rooms[i % def.rooms.length];
    const x = (r.x + Math.random() * r.w) * CELL;
    const z = (r.z + Math.random() * r.d) * CELL;
    const len = 1 + Math.random() * 2.5;
    group.add(box(0.05, len, 0.05, chainMat, x, WALL_H - len / 2, z));
  }

  // lighting: dim fill, plus lamps whose light comes from a shared pool
  // key and fill: a cool key from above at an angle, a warm low fill from the
  // other side, and a neutral sky/ground fill, so faces separate by shade
  const hemi = new THREE.HemisphereLight(0x8a94a8, 0x2a241e, 0.85);
  const moon = new THREE.DirectionalLight(0xb8c8ff, 0.9);
  moon.position.set(W * 0.15, 40, H * 0.1);
  moon.target.position.set(W / 2, 0, H / 2);
  const fill = new THREE.DirectionalLight(0xffc89a, 0.3);
  fill.position.set(W, 8, H);
  fill.target.position.set(W / 2, 0, H / 2);
  group.add(hemi, moon, moon.target, fill, fill.target);
  const keys = [pal.keyA, pal.keyB, pal.keyC, pal.keyD || pal.keyA];
  const anchors = [];
  const lamps = [];
  def.rooms.forEach((r, i) => {
    const n = Math.max(1, Math.round((r.w * r.d) / 90));
    for (let k = 0; k < n; k++) {
      const fx = n === 1 ? 0.5 : (k + 0.5) / n;
      const along = r.w >= r.d;
      const x = (r.x + (along ? r.w * fx : r.w / 2)) * CELL;
      const z = (r.z + (along ? r.d / 2 : r.d * fx)) * CELL;
      // lamps keep a hint of the map colour but lean warm white so surfaces read true
      const color = new THREE.Color(keys[(i + k) % keys.length]).lerp(new THREE.Color(0xfff0d8), 0.55);
      const lamp = buildLamp(color.getHex());
      lamp.position.set(x, WALL_H - 1.3, z);
      group.add(lamp);
      lamps.push({ mesh: lamp, color, flick: Math.random() * 10 });
      anchors.push({ x, y: WALL_H - 1.6, z, color, intensity: 60, lamp: lamps[lamps.length - 1] });
    }
  });
  if (station) anchors.push({ x: station.x, y: station.y + 1.8, z: station.z, color: new THREE.Color(0xff7a2a), intensity: 22 });
  if (altar) anchors.push({ x: altar.x, y: 2.4, z: altar.z, color: new THREE.Color(0xff2a2a), intensity: 0, altar: true });
  if (crate.mesh) anchors.push({ x: crate.x, y: 2, z: crate.z, color: new THREE.Color(0x9a6bff), intensity: 10, crate: true });
  for (const lk of lockers) anchors.push({ x: lk.x, y: 2.6, z: lk.z, color: new THREE.Color(0xffc070), intensity: 8 });
  for (const gw of gunWalls) anchors.push({ x: gw.x, y: 2.4, z: gw.z, color: new THREE.Color(0xffd9a0), intensity: 9 });

  const pool = [];
  for (let i = 0; i < 6; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 26, 1.6);
    group.add(l);
    pool.push({ light: l, anchor: null });
  }
  let poolT = 0;
  const distantProps = def.wings ? group.children.filter((node) => node.isGroup) : [];

  scene.add(group);

  const bounds = { minX: CELL, maxX: (def.w - 1) * CELL, minZ: CELL, maxZ: (def.h - 1) * CELL };
  return {
    def, grid, group, dressing, doors, windows, grates, vents, gunWalls, lockers, perks, crate, station, altar, bounds, points, anchors,
    openDoor(door) {
      door.open = true;
      for (let i = 0; i < grid.cells.length; i++) if (grid.doorAt[i] === door.id) grid.cells[i] = FLOOR;
      group.remove(door.mesh);
    },
    setBoards(win, n) {
      win.count = Math.max(0, Math.min(5, n));
      win.boards.forEach((b, i) => (b.visible = i < win.count));
    },
    setAltarActive(on) {
      if (!altar || altar.active === on) return;
      altar.active = on;
      altar.mesh.userData.runeMat.color.set(on ? 0xff2a2a : 0x552222);
      const a = anchors.find((x) => x.altar);
      if (a) a.intensity = on ? 40 : 0;
    },
    // keep the six nearest lamps lit; flicker and tint them with the round
    updateLights(px, pz, dt, esc, t) {
      poolT -= dt;
      if (poolT <= 0) {
        poolT = 0.25;
        // Beyond this range even the lightest round fog hides small props.
        for (const prop of distantProps) {
          prop.visible = (prop.position.x - px) ** 2 + (prop.position.z - pz) ** 2 < 140 ** 2;
        }
        const near = anchors
          .filter((a) => a.intensity > 0)
          .map((a) => ({ a, d: (a.x - px) ** 2 + (a.z - pz) ** 2 }))
          .sort((p, q) => p.d - q.d)
          .slice(0, pool.length)
          .map((p) => p.a);
        pool.forEach((p, i) => (p.anchor = near[i] || null));
      }
      const red = new THREE.Color(0xff2a1a);
      for (const p of pool) {
        const a = p.anchor;
        if (!a) {
          p.light.intensity = 0;
          continue;
        }
        p.light.position.set(a.x, a.y, a.z);
        p.light.color.copy(a.color).lerp(red, (esc?.red || 0) * 0.2);
        let k = a.intensity * (esc?.lightBoost || 1);
        if (a.lamp) {
          const f = Math.sin(t * 23 + a.lamp.flick) + Math.sin(t * 37 + a.lamp.flick * 2);
          if (f > 1.85 - (esc?.flicker || 0)) k *= 0.25;
          a.lamp.mesh.userData.shaft.material.opacity = 0.1 + 0.08 * (k / a.intensity);
        }
        p.light.intensity += (k - p.light.intensity) * Math.min(1, dt * 20);
      }
      if (altar && altar.active) {
        altar.mesh.userData.shard.rotation.y += dt * 1.5;
        altar.mesh.userData.shard.position.y = 2.3 + Math.sin(t * 2) * 0.15;
      }
      scene.fog.density = esc?.fog || 0.018;
      scene.fog.color.copy(fogBase).lerp(new THREE.Color(0x1a0808), (esc?.red || 0) * 0.25);
      scene.background.copy(scene.fog.color);
    },
    dispose() {
      scene.remove(group);
    },
  };
}

export { CELL, WALL, COVER, FLOOR, DOOR, PROP, WALL_H };
export { glowTexture };
