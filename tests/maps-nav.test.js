import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, MAP_VARIANTS, ARENAS, buildRunMap, buildGrid, cellType, cellTop, wallFacing, openDoor, layoutRun, roomNameAt, cellCenter, spawnPoints, FLOOR, WALL, DOOR, CELL } from '../src/logic/maps.js';
import { flowField, flowDirection, moveCircle, raycastGrid, raycast3D, lineOfSight, UNREACHED, isSolid, STEP, bodySolid, groundHeight } from '../src/logic/nav.js';
import { createRng, hashString } from '../src/logic/rng.js';
import { buildOutbreak } from '../src/logic/daily.js';
import { WEAPONS, WALL_GUNS, PERK_IDS } from '../src/logic/weapons.js';
import { START_POINTS } from '../src/logic/economy.js';

const ROUTES = Object.values(MAP_VARIANTS).flat();
const ALL = [...ROUTES, ...Object.values(ARENAS)];
const inRoom = (def, x, z) => def.rooms.some((r) => x >= r.x && x < r.x + r.w && z >= r.z && z < r.z + r.d);

test('every wall item and window faces exactly one floor cell, and no two share a wall', () => {
  for (const def of ALL) {
    const g = buildGrid(def);
    const used = new Set();
    for (const [x, z] of [...def.gunSlots, ...def.perkSlots, ...(def.lockerSlots || []), ...(def.windows || [])]) {
      assert.equal(cellType(g, x, z), WALL, `${def.id} ${x},${z} is a wall`);
      assert.ok(wallFacing(g, x, z), `${def.id} ${x},${z} faces one floor cell`);
      const k = `${x},${z}`;
      assert.ok(!used.has(k), `${def.id} ${k} used twice`);
      used.add(k);
    }
  }
});

test('spawn points land on ground-level floor, never on a platform', () => {
  for (const def of ALL) {
    const g = buildGrid(def);
    const pts = spawnPoints(def);
    assert.ok(pts.length >= 6, def.id);
    for (const p of pts) {
      assert.equal(cellType(g, p.cx, p.cz), FLOOR, `${def.id} ${p.kind} ${p.cx},${p.cz}`);
      assert.equal(g.heights[p.cz * g.w + p.cx], 0, `${def.id} ${p.kind} ${p.cx},${p.cz} on ground`);
    }
    for (const [x, z] of [def.start, ...(def.pads || [])]) assert.equal(cellType(g, x, z), FLOOR, `${def.id} ${x},${z}`);
    for (const p of [def.station, def.altar, ...def.crateSlots].filter(Boolean)) assert.ok(inRoom(def, p[0], p[1]), `${def.id} prop ${p}`);
  }
});

test('doors join two rooms; with every door open walkers can reach every floor cell', () => {
  for (const def of ROUTES) {
    const g = buildGrid(def);
    for (const d of def.doors) {
      const rooms = new Set();
      for (let z = d.z - 1; z <= d.z + d.d; z++) for (let x = d.x - 1; x <= d.x + d.w; x++) {
        const ri = g.roomAt[z * g.w + x];
        if (ri >= 0) rooms.add(ri);
      }
      assert.equal(rooms.size, 2, `${def.id} door ${d.id}`);
    }
    const [sx, sz] = def.start;
    const closed = flowField(g, sx, sz);
    const startRoom = def.rooms.find((r) => r.id === def.startRoom);
    const reachable = spawnPoints(def).filter((p) => closed[p.cz * g.w + p.cx] !== UNREACHED);
    assert.ok(reachable.length >= 2, `${def.id} start room has entrances`);
    for (const p of reachable) assert.ok(p.cx >= startRoom.x && p.cx < startRoom.x + startRoom.w && p.cz >= startRoom.z && p.cz < startRoom.z + startRoom.d, `${def.id} doors keep ${p.kind} ${p.cx},${p.cz} out`);
    for (const d of def.doors) openDoor(g, d.id);
    const walk = flowField(g, sx, sz);
    for (let i = 0; i < g.cells.length; i++) {
      if (g.cells[i] !== FLOOR) continue;
      assert.notEqual(walk[i], UNREACHED, `${def.id} cell ${i} reachable on foot`);
    }
  }
});

test('every deck can be approached on foot from either stairway alone', () => {
  for (const def of ROUTES) {
    for (const deck of def.decks) {
      assert.equal(deck.stairs.length, 2);
      for (const blocked of deck.stairs) {
        const grid = buildGrid(def);
        for (const d of def.doors) openDoor(grid, d.id);
        for (const step of blocked) {
          for (let z = step.z; z < step.z + step.d; z++) {
            for (let x = step.x; x < step.x + step.w; x++) grid.cells[z * grid.w + x] = WALL;
          }
        }
        const dist = flowField(grid, ...def.start);
        assert.notEqual(dist[deck.z * grid.w + deck.x], UNREACHED, `${def.id} ${deck.kind} at ${deck.x},${deck.z}`);
      }
    }
  }
});

test('the Forge and the altar are behind at least one door', () => {
  for (const def of ROUTES) {
    const g = buildGrid(def);
    const d = flowField(g, ...def.start);
    for (const [x, z] of [def.station, def.altar]) {
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => d[(z + dz) * g.w + x + dx] !== UNREACHED);
      assert.equal(near, false, `${def.id} ${x},${z}`);
    }
  }
});

test('maps are big: at least 3,500 square metres of floor', () => {
  for (const def of ROUTES) {
    const g = buildGrid(def);
    let n = 0;
    for (let i = 0; i < g.cells.length; i++) if (g.cells[i] === FLOOR) n++;
    assert.ok(n * CELL * CELL >= 3500, `${def.id} ${n * 4} m2`);
  }
});

test('compact layouts stock as many wall guns as fit and place every tonic', () => {
  for (const def of Object.values(MAPS)) {
    const a = layoutRun(def, createRng(99), WALL_GUNS, PERK_IDS);
    assert.deepEqual(a, layoutRun(def, createRng(99), WALL_GUNS, PERK_IDS));
    assert.deepEqual(a.guns.map((x) => x.gun), WALL_GUNS.slice(0, def.gunSlots.length));
    assert.deepEqual(a.perks.map((x) => x.perk).sort(), [...PERK_IDS].sort());
  }
});

test('room names resolve from world positions', () => {
  const c = cellCenter(...MAPS.saltworks.start);
  assert.equal(roomNameAt(MAPS.saltworks, c.x, c.z), 'Loading Yard');
});

test('a walker following the flow field reaches the catwalk', () => {
  const g = buildGrid(MAPS.saltworks);
  openDoor(g, 1);
  const catwalk = [30, 5];
  const field = flowField(g, ...catwalk);
  let p = cellCenter(3, 8);
  let y = 0;
  for (let i = 0; i < 800; i++) {
    const dir = flowDirection(g, field, p.x, p.z);
    if (!dir) break;
    p = moveCircle(g, p.x, p.z, dir.x * 0.3, dir.z * 0.3, 0.45, bodySolid(g, y, 0.9));
    y = groundHeight(g, p.x, p.z, 0.3, y + 1);
  }
  assert.deepEqual([Math.floor(p.x / CELL), Math.floor(p.z / CELL)], catwalk);
  assert.ok(Math.abs(y - 2.4) < 1e-6);
  assert.ok(STEP < 0.9);
});

test('low cover has reachable approach cells on both exposed sides', () => {
  const grid = buildGrid(MAPS.saltworks);
  const field = flowField(grid, 10, 8, null, { approachCover: true });
  assert.equal(field[7 * grid.w + 10], 0);
  assert.equal(field[9 * grid.w + 10], 0);
  assert.notEqual(field[MAPS.saltworks.start[1] * grid.w + MAPS.saltworks.start[0]], UNREACHED);
  assert.equal(flowField(grid, 4, 6, null, { approachCover: true })[8 * grid.w + 4], UNREACHED);
});

test('bodies step onto stairs and are held back by taller ledges', () => {
  const g = buildGrid(MAPS.saltworks);
  const solid = bodySolid(g, 0, 0.9);
  assert.equal(solid(12, 1), false, 'a 0.8 m stair is a step');
  assert.equal(solid(11, 1), true, 'the 1.6 m dock is a wall from the ground');
  assert.equal(bodySolid(g, 1.6, 0.9)(11, 1), false);
  const c = cellCenter(12, 1);
  assert.ok(Math.abs(groundHeight(g, c.x, c.z, 0.4) - 0.8) < 1e-6);
});

test('moving circles slide along walls and never pass a closed door', () => {
  const g = buildGrid(MAPS.saltworks);
  let p = cellCenter(1, 9);
  for (let i = 0; i < 50; i++) p = moveCircle(g, p.x, p.z, -0.3, 0.2, 0.4);
  assert.ok(p.x >= CELL + 0.4 - 1e-6);
  let q = cellCenter(14, 5);
  for (let i = 0; i < 50; i++) q = moveCircle(g, q.x, q.z, 0.5, 0, 0.4);
  assert.ok(q.x <= 15 * CELL - 0.4 + 1e-6);
});

test('3D raycasts pass over cover, stop at walls, and hit platforms from below', () => {
  const g = buildGrid(MAPS.saltworks);
  const s = cellCenter(7, 8);
  assert.ok(raycast3D(g, s.x, 1.0, s.z, 1, 0, 0, 30) < 6, 'waist-high shot hits the crates');
  assert.ok(raycast3D(g, s.x, 2.5, s.z, 1, 0, 0, 30) > 14, 'a shot above them reaches the wall');
  assert.ok(raycast3D(g, s.x, 1.6, s.z, 0, -1, 0, 10) - 1.6 < 1e-6, 'straight down hits the floor');
  const d = raycastGrid(g, s.x, s.z, 1, 0, 100);
  assert.ok(d > 0);
  assert.equal(isSolid(g, -1, 0), true);
  assert.equal(lineOfSight(g, cellCenter(3, 9).x, cellCenter(3, 9).z, cellCenter(8, 9).x, cellCenter(8, 9).z), true);
  assert.equal(cellTop(g, 0, 0), Infinity);
});

test('every reachable cell has a downhill neighbour, so walkers never get trapped beside a ledge', () => {
  for (const def of ROUTES) {
    const g = buildGrid(def);
    for (const d of def.doors) openDoor(g, d.id);
    // targets on the ground, on stairs and on platforms
    const targets = [def.start, ...def.decks.map(({ x, z }) => [x, z])];
    for (const [tx, tz] of targets) {
      const field = flowField(g, tx, tz);
      for (let z = 0; z < g.h; z++) for (let x = 0; x < g.w; x++) {
        const v = field[z * g.w + x];
        if (v === UNREACHED || v === 0) continue;
        const c = cellCenter(x, z);
        assert.ok(flowDirection(g, field, c.x, c.z), `${def.id} target ${tx},${tz}: dead end at ${x},${z}`);
      }
    }
  }
});

test('run maps have ten connected wings, valid entrances and one gun in each room', () => {
  const starterGuns = WALL_GUNS.filter((id) => WEAPONS[id].wallCost <= 2 * START_POINTS);
  for (const id of Object.keys(MAPS)) {
    for (const seed of [12, 27, 308, 2026]) {
      const def = buildRunMap(id, seed);
      assert.equal(def.wings.length, 10);
      const grid = buildGrid(def);
      const { guns, perks } = layoutRun(def, createRng(seed), WALL_GUNS, PERK_IDS, starterGuns);
      const occupiedRooms = new Set();
      for (const { gun, slot: [x, z] } of guns) {
        const f = wallFacing(grid, x, z);
        assert.equal(cellType(grid, x, z), WALL);
        assert.ok(f);
        const room = grid.roomAt[(z + f.dz) * grid.w + x + f.dx];
        occupiedRooms.add(room);
        if (def.rooms[room].id === def.startRoom) assert.ok(starterGuns.includes(gun));
      }
      assert.equal(guns.length, def.rooms.length);
      assert.equal(occupiedRooms.size, def.rooms.length);
      assert.deepEqual(new Set(guns.map(({ gun }) => gun)), new Set(WALL_GUNS));
      assert.equal(perks.length, def.wings.length * PERK_IDS.length);
      const closed = flowField(grid, ...def.start);
      const spawns = spawnPoints(def);
      assert.ok(spawns.filter((p) => closed[p.cz * grid.w + p.cx] !== UNREACHED).length >= 2);
      for (const p of spawns) {
        assert.equal(cellType(grid, p.cx, p.cz), FLOOR);
        assert.equal(grid.heights[p.cz * grid.w + p.cx], 0);
      }
      for (const d of def.doors) openDoor(grid, d.id);
      const open = flowField(grid, ...def.start);
      assert.ok(grid.cells.filter((cell) => cell === FLOOR).length * CELL ** 2 >= 35000);
      assert.equal(grid.cells.findIndex((cell, i) => cell === FLOOR && open[i] === UNREACHED), -1);
    }
  }
});

test('run-map geometry, entrances and armories vary by seed, and decks change on a return visit', () => {
  for (const id of Object.keys(MAPS)) {
    const first = buildRunMap(id, 14);
    const second = buildRunMap(id, 75);
    const returned = buildRunMap(id, 14, 1);
    const armory = (def, seed) => layoutRun(def, createRng(seed), WALL_GUNS, PERK_IDS).guns;
    assert.deepEqual(first, buildRunMap(id, 14));
    assert.deepEqual(armory(first, 14), armory(buildRunMap(id, 14), 14));
    assert.notDeepEqual(first.windows, second.windows);
    assert.notDeepEqual(first.platforms, second.platforms);
    assert.notDeepEqual(first.platforms, returned.platforms);
    assert.notDeepEqual(armory(first, 14), armory(second, 75));
  }
});

test('wing passages preserve the wall facings required when building the title-screen map', () => {
  const outbreak = buildOutbreak('2026-11-27');
  for (const id of outbreak.mapOrder) {
    const titleSeed = hashString(`geometry:${outbreak.layoutSeed}:${id}`);
    for (const seed of [titleSeed, 0, 12, 27, 308, 2026]) {
      const def = buildRunMap(id, seed);
      const grid = buildGrid(def);
      for (const [x, z] of [...def.lockerSlots, ...def.perkSlots, ...def.windows]) {
        assert.equal(cellType(grid, x, z), WALL, `${id} ${seed}: wall at ${x},${z}`);
        const face = wallFacing(grid, x, z);
        assert.ok(face, `${id} ${seed}: facing at ${x},${z}`);
        assert.ok(grid.roomAt[(z + face.dz) * grid.w + x + face.dx] >= 0);
      }
      assert.equal(spawnPoints(def).filter((p) => p.kind === 'window').length, def.windows.length);
    }
  }
});

test('every map has a toy locker in its first room and another deeper in', () => {
  for (const def of Object.values(MAPS)) {
    assert.ok(def.lockerSlots.length >= 2, def.id);
    const g = buildGrid(def);
    for (const [x, z] of def.lockerSlots) {
      const f = wallFacing(g, x, z);
      assert.ok(f, `${def.id} locker ${x},${z}`);
      assert.equal(g.heights[(z + f.dz) * g.w + (x + f.dx)], 0, `${def.id} locker on ground`);
    }
    const first = def.rooms.find((r) => r.id === def.startRoom);
    assert.ok(def.lockerSlots.some(([x, z]) => {
      const f = wallFacing(g, x, z);
      return inRoom({ rooms: [first] }, x + f.dx, z + f.dz);
    }), `${def.id} has a locker in the start room`);
  }
});

test('boss arenas: every deck is reachable on foot, and the boss floor is flat and stair-free', () => {
  for (const def of Object.values(ARENAS)) {
    const g = buildGrid(def);
    const W = g.w;
    const seen = new Set([def.start[1] * W + def.start[0]]);
    const q = [def.start];
    while (q.length) {
      const [x, z] = q.shift();
      const h = cellTop(g, x, z);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const nz = z + dz;
        const i = nz * W + nx;
        const t = cellTop(g, nx, nz);
        if (seen.has(i) || t === Infinity || t - h > 0.9) continue;
        seen.add(i);
        q.push([nx, nz]);
      }
    }
    assert.ok(def.decks.length >= 2, `${def.id} has decks`);
    for (const p of def.platforms) for (let z = p.z; z < p.z + p.d; z++) for (let x = p.x; x < p.x + p.w; x++) assert.ok(seen.has(z * W + x), `${def.id} deck ${x},${z}`);
    const b = def.bossBounds;
    for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) assert.equal(g.heights[z * W + x], 0, `${def.id} boss floor ${x},${z}`);
  }
});
