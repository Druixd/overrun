// Pure helpers for level dressing (no Three.js, no DOM): which cover kind
// goes where, how each platform edge should read, and which way a stair
// climbs. world.js turns these answers into meshes.
import { COVER, WALL, DOOR } from '../logic/maps.js';
import { STEP } from '../logic/nav.js';

export const COVER_KINDS = ['crate', 'cargo', 'planter', 'bench', 'machinery'];

// What a room's loose cover is when the map gives bare cells instead of typed
// groups: shipping cargo in yards and sheds, plant machinery in the halls,
// planters among the glass, potting benches in the potting shed.
const ROOM_COVER = {
  saltworks: { yard: 'cargo', hall: 'machinery', pump: 'machinery', shed: 'cargo' },
  glasshouse: { atrium: 'planter', palm: 'planter', vault: 'crate', shed: 'bench', frames: 'planter' },
};

export function roomCoverKind(def, roomId) {
  const local = String(roomId ?? '').split(':').pop(); // run maps prefix rooms with their wing
  return ROOM_COVER[def.id]?.[local] || 'crate';
}

// Typed cover groups {kind, x, z, w, d} in cells. Uses def.coverGroups when
// the map has them; otherwise merges bare def.cover cells into rectangles
// (same room, not under a landmark) and types them by room.
export function coverGroupsFor(def, grid) {
  if (Array.isArray(def.coverGroups)) {
    return def.coverGroups.map((g) => ({ ...g, kind: COVER_KINDS.includes(g.kind) ? g.kind : 'crate' }));
  }
  const { w } = grid;
  const inLandmark = (x, z) => (def.landmarks || []).some((l) => x >= l.x && x < l.x + l.w && z >= l.z && z < l.z + l.d);
  const ok = (x, z, room, seen) => x >= 0 && z >= 0 && x < grid.w && z < grid.h && grid.cells[z * w + x] === COVER && !seen.has(z * w + x) && grid.roomAt[z * w + x] === room && !inLandmark(x, z);
  const seen = new Set();
  const out = [];
  for (const [x, z] of def.cover || []) {
    if (seen.has(z * w + x) || inLandmark(x, z) || grid.cells[z * w + x] !== COVER) continue;
    const room = grid.roomAt[z * w + x];
    let gw = 1;
    while (ok(x + gw, z, room, seen)) gw++;
    let gd = 1;
    for (;;) {
      let row = true;
      for (let k = 0; k < gw; k++) if (!ok(x + k, z + gd, room, seen)) row = false;
      if (!row) break;
      gd++;
    }
    for (let dz = 0; dz < gd; dz++) for (let dx = 0; dx < gw; dx++) seen.add((z + dz) * w + x + dx);
    const r = def.rooms[room];
    out.push({ kind: roomCoverKind(def, r?.id), x, z, w: gw, d: gd });
  }
  return out;
}

// How one edge of a raised cell should read, given the floor height beyond it:
//  'none'  - level or higher beyond, or a wall/door: nothing to mark
//  'step'  - a drop of a stair riser or less: walkable, gets a bright nosing
//  'drop'  - anything taller: a fall, gets the hazard band
export function edgeKind(grid, x, z, dx, dz) {
  const w = grid.w;
  const h = grid.heights[z * w + x];
  const nx = x + dx;
  const nz = z + dz;
  if (nx < 0 || nz < 0 || nx >= grid.w || nz >= grid.h) return 'none';
  const t = grid.cells[nz * w + nx];
  if (t === WALL || t === DOOR) return 'none';
  const nh = grid.heights[nz * w + nx];
  if (nh >= h - 0.01) return 'none';
  return h - nh <= STEP ? 'step' : 'drop';
}

// The direction a stair cell climbs: towards its highest walkable neighbour
// that is above it. Null when nothing around is higher (the top step).
export function stairUphill(grid, x, z) {
  const w = grid.w;
  const h = grid.heights[z * w + x];
  let best = null;
  let bestH = h + 0.01;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx;
    const nz = z + dz;
    if (nx < 0 || nz < 0 || nx >= grid.w || nz >= grid.h) continue;
    const t = grid.cells[nz * w + nx];
    if (t === WALL || t === DOOR) continue;
    const nh = grid.heights[nz * w + nx];
    if (nh > bestH && nh - h <= STEP) {
      bestH = nh;
      best = { dx, dz };
    }
  }
  return best;
}

// Small deterministic noise so dressing is the same every time a map loads.
export function cellRng(x, z, salt = 0) {
  let s = (x * 73856093) ^ (z * 19349663) ^ (salt * 83492791);
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 100000) / 100000;
  };
}
