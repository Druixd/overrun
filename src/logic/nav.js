// Grid navigation: flow fields for the horde, circle-vs-grid movement with
// floor heights, and grid raycasts for bullets and line of sight. Pure.

import { CELL, COVER, FLOOR, cellTop, cellType } from './maps.js';

export const STEP = 0.85; // biggest height change a walker can climb in one cell

export function isSolid(grid, cx, cz) {
  if (cx < 0 || cz < 0 || cx >= grid.w || cz >= grid.h) return true;
  return grid.cells[cz * grid.w + cx] !== FLOOR;
}

function h(grid, cx, cz) {
  return grid.heights ? grid.heights[cz * grid.w + cx] : 0;
}

export const UNREACHED = 0x7fff;

// Can a walker step from cell a to neighbour b?
function passable(grid, ax, az, bx, bz, climb) {
  if (isSolid(grid, bx, bz)) return false;
  if (climb) return true;
  return Math.abs(h(grid, bx, bz) - h(grid, ax, az)) <= STEP;
}

// A diagonal step is allowed only when all four cells it touches are open and
// within one step of each other. The rule is the same in both directions, so
// the field never leads a walker into a corner it can't leave.
function diagonalOk(grid, cx, cz, dx, dz, climb) {
  const nx = cx + dx;
  const nz = cz + dz;
  if (isSolid(grid, nx, cz) || isSolid(grid, cx, nz)) return false;
  if (climb) return true;
  const a = h(grid, cx, cz);
  const b = h(grid, nx, cz);
  const c = h(grid, cx, nz);
  const d = h(grid, nx, nz);
  return Math.max(a, b, c, d) - Math.min(a, b, c, d) <= STEP;
}

// BFS distance (in cells) from the target cell to every reachable floor cell.
// Diagonal steps need both orthogonal neighbours open, so zombies never cut
// wall corners. `climb` ignores height (leapers can jump onto anything).
export function flowField(grid, tx, tz, out, { climb = false, approachCover = false } = {}) {
  const n = grid.w * grid.h;
  const dist = out && out.length === n ? out : new Int16Array(n);
  dist.fill(UNREACHED);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const start = tz * grid.w + tx;
  if (!isSolid(grid, tx, tz)) {
    dist[start] = 0;
    queue[tail++] = start;
  } else if (approachCover && cellType(grid, tx, tz) === COVER && !grid.landmarkTops?.[start]) {
    // Route to the exposed sides when the player lands on low cover.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = tx + dx;
      const z = tz + dz;
      if (isSolid(grid, x, z)) continue;
      const index = z * grid.w + x;
      dist[index] = 0;
      queue[tail++] = index;
    }
  }
  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % grid.w;
    const cz = (cur - cx) / grid.w;
    const d = dist[cur] + 1;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = cx + dx;
        const nz = cz + dz;
        if (!passable(grid, cx, cz, nx, nz, climb)) continue;
        if (dx && dz && !diagonalOk(grid, cx, cz, dx, dz, climb)) continue;
        const ni = nz * grid.w + nx;
        if (dist[ni] <= d) continue;
        dist[ni] = d;
        queue[tail++] = ni;
      }
    }
  }
  return dist;
}

// Unit direction downhill along the field from world (x, z), or null.
export function flowDirection(grid, dist, x, z, { climb = false } = {}) {
  const cx = Math.floor(x / CELL);
  const cz = Math.floor(z / CELL);
  if (cx < 0 || cz < 0 || cx >= grid.w || cz >= grid.h) return null;
  const here = dist[cz * grid.w + cx];
  if (here === 0 || here === UNREACHED) return null;
  let best = here;
  let bx = 0;
  let bz = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = cx + dx;
      const nz = cz + dz;
      if (!passable(grid, cx, cz, nx, nz, climb)) continue;
      if (dx && dz && !diagonalOk(grid, cx, cz, dx, dz, climb)) continue;
      const v = dist[nz * grid.w + nx];
      if (v < best || (v === best && v < here && dx * dz === 0)) {
        best = v;
        bx = dx;
        bz = dz;
      }
    }
  }
  if (best >= here) return null;
  const vx = (cx + bx + 0.5) * CELL - x;
  const vz = (cz + bz + 0.5) * CELL - z;
  const len = Math.hypot(vx, vz) || 1;
  return { x: vx / len, z: vz / len };
}

function resolveAxis(x, z, r, axis, moved, solid) {
  const minCx = Math.floor((x - r) / CELL);
  const maxCx = Math.floor((x + r) / CELL);
  const minCz = Math.floor((z - r) / CELL);
  const maxCz = Math.floor((z + r) / CELL);
  for (let cz = minCz; cz <= maxCz; cz++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      if (!solid(cx, cz)) continue;
      const x0 = cx * CELL;
      const z0 = cz * CELL;
      const px = Math.max(x0, Math.min(x, x0 + CELL));
      const pz = Math.max(z0, Math.min(z, z0 + CELL));
      const ddx = x - px;
      const ddz = z - pz;
      const d2 = ddx * ddx + ddz * ddz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        x += (ddx / d) * (r - d);
        z += (ddz / d) * (r - d);
      } else if (axis === 'x') {
        x = moved > 0 ? x0 - r : x0 + CELL + r;
      } else {
        z = moved > 0 ? z0 - r : z0 + CELL + r;
      }
    }
  }
  return { x, z };
}

// Move a circle of radius r by (dx, dz), sliding along anything `solid`
// says blocks (default: walls, cover, doors, props).
export function moveCircle(grid, x, z, dx, dz, r, solid = (cx, cz) => isSolid(grid, cx, cz)) {
  let p = resolveAxis(x + dx, z, r, 'x', dx, solid);
  p = resolveAxis(p.x, p.z + dz, r, 'z', dz, solid);
  return p;
}

// A body at feet height y can't enter cells whose top is more than `step` above it.
export function bodySolid(grid, y, step) {
  return (cx, cz) => cellTop(grid, cx, cz) > y + step;
}

// Highest walkable floor under a circle (ignores cells it can't stand on).
export function groundHeight(grid, x, z, r, maxY = Infinity) {
  const minCx = Math.floor((x - r * 0.7) / CELL);
  const maxCx = Math.floor((x + r * 0.7) / CELL);
  const minCz = Math.floor((z - r * 0.7) / CELL);
  const maxCz = Math.floor((z + r * 0.7) / CELL);
  let g = 0;
  for (let cz = minCz; cz <= maxCz; cz++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      const top = cellTop(grid, cx, cz);
      if (top === Infinity || top > maxY) continue;
      if (top > g) g = top;
    }
  }
  return g;
}

// Distance along a flat unit direction until the ray enters a solid cell.
export function raycastGrid(grid, ox, oz, dx, dz, maxDist) {
  let cx = Math.floor(ox / CELL);
  let cz = Math.floor(oz / CELL);
  if (isSolid(grid, cx, cz)) return 0;
  const stepX = dx > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? Math.abs(CELL / dx) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(CELL / dz) : Infinity;
  let tMaxX = dx !== 0 ? (dx > 0 ? (cx + 1) * CELL - ox : ox - cx * CELL) / Math.abs(dx) : Infinity;
  let tMaxZ = dz !== 0 ? (dz > 0 ? (cz + 1) * CELL - oz : oz - cz * CELL) / Math.abs(dz) : Infinity;
  let t = 0;
  while (t < maxDist) {
    if (tMaxX < tMaxZ) {
      t = tMaxX;
      tMaxX += tDeltaX;
      cx += stepX;
    } else {
      t = tMaxZ;
      tMaxZ += tDeltaZ;
      cz += stepZ;
    }
    if (t >= maxDist) return maxDist;
    if (isSolid(grid, cx, cz)) return t;
  }
  return maxDist;
}

// 3D ray against the grid's floors, platforms, cover and walls. (dx, dy, dz)
// is a unit vector. Returns the distance to the first hit, capped at maxDist.
export function raycast3D(grid, ox, oy, oz, dx, dy, dz, maxDist) {
  const hz = Math.hypot(dx, dz);
  let cx = Math.floor(ox / CELL);
  let cz = Math.floor(oz / CELL);
  const top0 = cellTop(grid, cx, cz);
  if (oy < top0) return 0;
  if (hz < 1e-6) {
    if (dy >= 0) return maxDist;
    return Math.min(maxDist, (oy - top0) / -dy);
  }
  const stepX = dx > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? Math.abs(CELL / dx) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(CELL / dz) : Infinity;
  let tMaxX = dx !== 0 ? (dx > 0 ? (cx + 1) * CELL - ox : ox - cx * CELL) / Math.abs(dx) : Infinity;
  let tMaxZ = dz !== 0 ? (dz > 0 ? (cz + 1) * CELL - oz : oz - cz * CELL) / Math.abs(dz) : Infinity;
  let tEnter = 0;
  for (let guard = 0; guard < 4096; guard++) {
    const tExit = Math.min(tMaxX, tMaxZ, maxDist);
    // inside cell (cx, cz) between tEnter and tExit: did we dip below its top?
    const top = cellTop(grid, cx, cz);
    const yA = oy + dy * tEnter;
    const yB = oy + dy * tExit;
    if (Math.min(yA, yB) < top) {
      if (yA < top) return tEnter;
      return Math.min(maxDist, (oy - top) / -dy);
    }
    if (tExit >= maxDist) return maxDist;
    tEnter = tExit;
    if (tMaxX < tMaxZ) {
      tMaxX += tDeltaX;
      cx += stepX;
    } else {
      tMaxZ += tDeltaZ;
      cz += stepZ;
    }
  }
  return maxDist;
}

export function lineOfSight(grid, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const d = Math.hypot(vx, vz);
  if (d < 1e-6) return true;
  return raycastGrid(grid, ax, az, vx / d, vz / d, d) >= d - 1e-6;
}

export function lineOfSight3D(grid, ax, ay, az, bx, by, bz) {
  const vx = bx - ax;
  const vy = by - ay;
  const vz = bz - az;
  const d = Math.hypot(vx, vy, vz);
  if (d < 1e-6) return true;
  return raycast3D(grid, ax, ay, az, vx / d, vy / d, vz / d, d) >= d - 1e-3;
}

export function reachableFrom(grid, sx, sz) {
  const dist = flowField(grid, sx, sz);
  const out = [];
  for (let i = 0; i < dist.length; i++) if (dist[i] !== UNREACHED) out.push(i);
  return out;
}
