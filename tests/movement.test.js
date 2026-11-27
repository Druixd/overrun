import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMover, stepMover, horizontalSpeed, MOVE } from '../src/logic/movement.js';
import { buildGrid, CELL } from '../src/logic/maps.js';

// A 30 x 30 room. A 1.6 m ledge in the north-east, a 0.8 m stair beside it,
// a jump pad, and a long west wall to run on.
const DEF = {
  id: 't', w: 30, h: 30,
  rooms: [{ id: 'r', name: 'Room', x: 1, z: 1, w: 28, d: 28 }],
  doors: [], cover: [], crateSlots: [], station: null, altar: null,
  platforms: [{ x: 20, z: 2, w: 6, d: 4, h: 1.6 }, { x: 19, z: 2, w: 1, d: 4, h: 0.8 }],
  pads: [[10, 20]],
};
const grid = buildGrid(DEF);
const DT = 1 / 120;
const idle = { fwd: 0, right: 0, yaw: 0, jump: false, jumpHeld: false, sprint: false, crouch: false, crouchPressed: false };

function run(m, seconds, input, each) {
  const evs = [];
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    const inp = typeof input === 'function' ? input(i) : input;
    evs.push(...stepMover(m, { ...idle, ...inp }, DT, grid));
    if (each) each(m, i);
  }
  return evs;
}

// yaw 0 looks toward -z; yaw PI/2 looks toward -x
test('walking settles at walk speed, sprinting is faster', () => {
  const m = createMover(30, 50);
  run(m, 1.5, { fwd: 1 });
  assert.ok(Math.abs(horizontalSpeed(m) - MOVE.walk) < 0.2, String(horizontalSpeed(m)));
  run(m, 1.0, { fwd: 1, sprint: true });
  assert.ok(Math.abs(horizontalSpeed(m) - MOVE.sprint) < 0.2);
  assert.ok(m.vz < 0, 'yaw 0 walks toward -z');
});

test('jump, then exactly one double jump, then a landing event', () => {
  const m = createMover(30, 30);
  let evs = run(m, DT, { jump: true });
  assert.ok(evs.includes('jump'));
  evs = run(m, 0.2, idle);
  evs = run(m, DT, { jump: true });
  assert.ok(evs.includes('doubleJump'));
  evs = run(m, DT, { jump: true });
  assert.ok(!evs.includes('doubleJump'), 'no third jump');
  evs = run(m, 2, idle);
  assert.ok(evs.some((e) => e === 'land' || e === 'landHard'));
  assert.equal(m.grounded, true);
  assert.equal(m.y, 0);
});

test('a slide boosts speed and a slide-hop carries it into the air', () => {
  const m = createMover(30, 55);
  run(m, 1.2, { fwd: 1, sprint: true });
  const before = horizontalSpeed(m);
  const evs = run(m, DT, { fwd: 1, sprint: true, crouch: true, crouchPressed: true });
  assert.ok(evs.includes('slide'));
  assert.ok(horizontalSpeed(m) > before + 2.5);
  run(m, 0.15, { fwd: 1, crouch: true });
  const hop = run(m, DT, { fwd: 1, crouch: true, jump: true });
  assert.ok(hop.includes('slideHop'));
  assert.ok(horizontalSpeed(m) > MOVE.sprint, `slide-hop kept speed ${horizontalSpeed(m)}`);
});

test('bunny hopping with air strafing builds speed past sprint', () => {
  const m = createMover(15, 55);
  run(m, 1, { fwd: 1, sprint: true, yaw: 0 });
  // strafe right while turning: the classic air-strafe
  let yaw = 0;
  for (let hop = 0; hop < 6; hop++) {
    run(m, DT, { fwd: 1, sprint: true, jump: true, yaw });
    for (let i = 0; i < 70 && !m.grounded; i++) {
      const vyaw = Math.atan2(-m.vx, -m.vz);
      yaw = vyaw + 0.05; // strafe almost perpendicular to the velocity, the classic air-strafe angle
      stepMover(m, { ...idle, right: 1, yaw }, DT, grid);
    }
  }
  assert.ok(horizontalSpeed(m) > MOVE.sprint + 1, `speed ${horizontalSpeed(m).toFixed(2)}`);
});

test('wall-running slows the fall, and a wall-jump kicks you off the wall', () => {
  // west wall is cell x=0; run north along it at x just inside
  const m = createMover(CELL + 0.45, 50, 0);
  run(m, 1, { fwd: 1, sprint: true, yaw: 0 });
  const evs = run(m, DT, { fwd: 1, sprint: true, jump: true, yaw: 0 });
  assert.ok(evs.includes('jump'));
  // drift toward the wall so we skim it
  const wr = run(m, 0.3, { fwd: 1, right: -0.3, yaw: 0 });
  assert.ok(wr.includes('wallRun'), 'started a wall-run');
  const y0 = m.y;
  run(m, 0.4, { fwd: 1, yaw: 0 });
  assert.ok(m.wallRun, 'still running');
  assert.ok(m.y > y0 - 0.6, 'barely falling');
  const wj = run(m, DT, { fwd: 1, jump: true, yaw: 0 });
  assert.ok(wj.includes('wallJump'));
  assert.ok(m.vx > 4, 'pushed east, away from the west wall');
});

test('jumping at a wall at an angle still catches a wall-run along its face', () => {
  // start 1.6 m off the west wall, heading north-west at about 35° to it
  const m = createMover(CELL + 1.6, 50, 0);
  const yaw = 0.6; // turned toward -x (west)
  run(m, 0.6, { fwd: 1, sprint: true, yaw });
  run(m, DT, { fwd: 1, sprint: true, jump: true, yaw });
  const evs = run(m, 0.4, { fwd: 1, yaw });
  assert.ok(evs.includes('wallRun'), 'started a wall-run');
  assert.ok(m.wallRun && m.wallRun.nx === 1 && m.wallRun.nz === 0, 'snapped to the west wall face');
});

test('stairs are walkable and the ledge above can be mantled', () => {
  // stair column x=19 (0.8 m), ledge x=20..25 (1.6 m). Walk east (yaw -PI/2 looks +x).
  const m = createMover(16 * CELL, 4 * CELL + 1);
  run(m, 2.5, { fwd: 1, yaw: -Math.PI / 2 });
  assert.ok(Math.abs(m.y - 1.6) < 0.05, `on the ledge at ${m.y.toFixed(2)}`);
  // mantle: from the floor straight at the ledge's south face
  const k = createMover(22 * CELL + 1, 6.5 * CELL, 0);
  run(k, 0.4, { fwd: 1, yaw: 0 });
  assert.ok(k.y < 0.01, 'blocked by the 1.6 m face on foot');
  const ev = run(k, 0.6, (i) => ({ fwd: 1, yaw: 0, jump: i === 0 }));
  assert.ok(ev.includes('mantle'), 'mantled');
  run(k, 0.4, { fwd: 1, yaw: 0 });
  assert.ok(Math.abs(k.y - 1.6) < 0.1, `on top at ${k.y.toFixed(2)}`);
});

test('jump pads launch you high', () => {
  const m = createMover(10 * CELL + 1, 21 * CELL + 1.5);
  let peak = 0;
  const evs = run(m, 1.6, { fwd: 1 }, (mm) => (peak = Math.max(peak, mm.y)));
  assert.ok(evs.includes('pad'));
  assert.ok(peak > 4.5, `peak ${peak.toFixed(2)}`);
});

test('movement is deterministic', () => {
  const a = createMover(30, 30);
  const b = createMover(30, 30);
  const script = (i) => ({ fwd: 1, right: i % 40 < 20 ? 1 : -1, sprint: true, jump: i % 50 === 0, yaw: i * 0.01 });
  run(a, 3, script);
  run(b, 3, script);
  assert.deepEqual([a.x, a.y, a.z], [b.x, b.y, b.z]);
});

test('abilities stay off until unlocked: no double jump, wall-run, mantle or air-strafe gain', () => {
  const OFF = { ...MOVE, doubleJumpOn: false, wallRunOn: false, mantleOn: false, airControlOn: false };
  const step = (m, inp) => stepMover(m, { ...idle, ...inp }, DT, grid, OFF);
  const m = createMover(30, 30);
  step(m, { jump: true });
  for (let i = 0; i < 20; i++) step(m, {});
  const evs = step(m, { jump: true });
  assert.ok(!evs.includes('doubleJump'));
  // skim the west wall in the air: no wall-run
  const w = createMover(CELL + 0.45, 50);
  for (let i = 0; i < 120; i++) step(w, { fwd: 1, sprint: true });
  step(w, { fwd: 1, sprint: true, jump: true });
  const wr = [];
  for (let i = 0; i < 36; i++) wr.push(...step(w, { fwd: 1, right: -0.3 }));
  assert.ok(!wr.includes('wallRun'));
  // jump at the ledge face: no mantle
  const k = createMover(22 * CELL + 1, 6.5 * CELL);
  const mk = [];
  for (let i = 0; i < 72; i++) mk.push(...step(k, { fwd: 1, jump: i === 0 }));
  assert.ok(!mk.includes('mantle'));
  assert.ok(k.y < 1.6);
  // air-strafing without air control never gains speed
  const b = createMover(15, 55);
  for (let i = 0; i < 120; i++) step(b, { fwd: 1, sprint: true });
  const start = horizontalSpeed(b);
  step(b, { fwd: 1, sprint: true, jump: true });
  for (let i = 0; i < 60 && !b.grounded; i++) step(b, { right: 1, yaw: Math.atan2(-b.vx, -b.vz) + 0.05 });
  assert.ok(horizontalSpeed(b) <= start + 0.1, `${horizontalSpeed(b)} vs ${start}`);
});
