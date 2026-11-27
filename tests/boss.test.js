import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBoss, updateBoss, damageBoss, TILE, BASE_RULES, laneLength } from '../src/logic/boss.js';

const ARENA = { minX: 0, maxX: 40, minZ: 0, maxZ: 40 };
const DT = 1 / 120;

function run(boss, seconds, world) {
  const events = [];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) events.push(...updateBoss(boss, DT, world));
  return events;
}

// Boss at (10, 20) facing +x; player far down the lane at (36, 20).
function setup(kind = 'saltback', enemies = []) {
  const boss = createBoss(kind, { x: 10, z: 20, hp: 5000, facing: 0 });
  const world = { player: { x: 36, z: 20, r: 0.4 }, enemies, arena: ARENA };
  return { boss, world };
}

function stepUntil(boss, world, state, max = 20) {
  const events = [];
  let t = 0;
  while (boss.state !== state && t < max) {
    events.push(...updateBoss(boss, DT, world));
    t += DT;
  }
  return events;
}

// Aim the lane straight down +x (player stands at x=36 during tracking), then
// move the player to `after` once the lane locks, and stop on the first
// charging frame so no movement has happened yet.
function toCharge(boss, world, after = { x: 36, z: 20, r: 0.4 }) {
  world.player = { x: 36, z: 20, r: 0.4 };
  assert.ok(stepUntil(boss, world, 'tracking').some((e) => e.type === 'track'));
  boss.x = 10;
  boss.z = 20;
  assert.ok(stepUntil(boss, world, 'locked').some((e) => e.type === 'lock'));
  assert.equal(boss.lane.angle, 0);
  world.player = after;
  assert.ok(stepUntil(boss, world, 'charging').some((e) => e.type === 'charge'));
  assert.equal(boss.x, 10);
}

const AWAY = { x: 10, z: 39, r: 0.4 };

test('phase timings follow the spec: track 1.2 s, lock 0.65 s', () => {
  const { boss, world } = setup();
  run(boss, BASE_RULES.firstPursuit - 0.05, world);
  assert.equal(boss.state, 'pursuit');
  run(boss, 0.1, world);
  assert.equal(boss.state, 'tracking');
  run(boss, 1.2 - 0.1, world);
  assert.equal(boss.state, 'tracking');
  run(boss, 0.1, world);
  assert.equal(boss.state, 'locked');
  assert.equal(boss.lane.locked, true);
  run(boss, 0.6, world);
  assert.equal(boss.state, 'locked');
  run(boss, 0.1, world);
  assert.equal(boss.state, 'charging');
});

test('the lane follows the player while tracking and freezes at the lock', () => {
  const { boss, world } = setup();
  run(boss, BASE_RULES.firstPursuit + DT, world);
  world.player = { x: 10, z: 36, r: 0.4 }; // move to +z side
  run(boss, 1.0, world);
  const aimed = boss.lane.angle;
  assert.ok(aimed > 1.2, 'lane rotated toward the player');
  run(boss, 0.3, world); // lock happens
  assert.equal(boss.state, 'locked');
  const lockedAngle = boss.lane.angle;
  world.player = { x: 36, z: 20, r: 0.4 };
  run(boss, 0.3, world);
  assert.equal(boss.lane.angle, lockedAngle, 'locked lane does not turn');
});

test('three zombies in the lane stop the charge at the third and stagger the boss', () => {
  const enemies = [
    { id: 'a', x: 14, z: 20.3, r: 0.45 },
    { id: 'b', x: 17, z: 19.6, r: 0.45 },
    { id: 'c', x: 20, z: 20, r: 0.45 },
    { id: 'd', x: 22, z: 20, r: 0.45 },
  ];
  const { boss, world } = setup('saltback', enemies);
  toCharge(boss, world, AWAY);
  const events = run(boss, 2, world);
  const hits = events.filter((e) => e.type === 'hitEnemy').map((e) => e.id);
  assert.deepEqual(hits, ['a', 'b', 'c']);
  assert.ok(events.some((e) => e.type === 'stagger'));
  assert.ok(!hits.includes('d'), 'enemy past the stop point is untouched');
  assert.ok(boss.x < 20, 'stopped at the contact point, before the third zombie centre');
  assert.ok(boss.x > 18);
});

test('speed drops 12 -> 10 -> 8 tiles/s with each hit', () => {
  const enemies = [{ id: 'a', x: 13, z: 20, r: 0.45 }];
  const { boss, world } = setup('saltback', enemies);
  toCharge(boss, world, AWAY);
  const x0 = boss.x;
  updateBoss(boss, 0.05, world);
  assert.ok(Math.abs(boss.x - x0 - 12 * TILE * 0.05) < 1e-6);
  run(boss, 0.15, world); // passes enemy a
  assert.equal(boss.hits, 1);
  const x1 = boss.x;
  updateBoss(boss, 0.05, world);
  assert.ok(Math.abs(boss.x - x1 - 10 * TILE * 0.05) < 1e-6);
});

test('a charge that misses travels its full reach then recovers for 0.8 s, then pursues 8 s', () => {
  const { boss, world } = setup();
  toCharge(boss, world, AWAY);
  const events = run(boss, 1.5, world);
  const miss = events.find((e) => e.type === 'miss');
  assert.ok(miss);
  assert.equal(miss.reason, 'fullDistance');
  assert.ok(Math.abs(boss.x - (10 + 10 * TILE)) < 1e-6);
  run(boss, 0.8 - (1.5 - 10 * TILE / (12 * TILE)) + 0.05, world);
  assert.equal(boss.state, 'pursuit');
  run(boss, 7.9, world);
  assert.equal(boss.state, 'pursuit', 'at least 8 s of pursuit before tracking again');
  run(boss, 0.2, world);
  assert.equal(boss.state, 'tracking');
});

test('the lane is cut short by the arena wall and reports a boundary miss', () => {
  const boss = createBoss('saltback', { x: 34, z: 20, hp: 5000, facing: 0 });
  const len = laneLength(boss, ARENA);
  assert.ok(Math.abs(len - (40 - boss.radius - 34)) < 1e-9);
  const world = { player: { x: 39, z: 20, r: 0.4 }, enemies: [], arena: ARENA };
  run(boss, BASE_RULES.firstPursuit + DT, world);
  boss.x = 34; boss.z = 20;
  world.player = { x: 39.5, z: 20, r: 0.4 };
  run(boss, 1.2 + 0.65 + 0.02, world);
  world.player = { x: 34, z: 2, r: 0.4 };
  const events = run(boss, 1, world);
  const miss = events.find((e) => e.type === 'miss');
  assert.equal(miss.reason, 'boundary');
});

test('elites are shoved and do not count toward the stagger', () => {
  const enemies = [
    { id: 'e1', x: 13, z: 20, r: 0.5, elite: true },
    { id: 'a', x: 15, z: 20, r: 0.45 },
    { id: 'b', x: 17, z: 20, r: 0.45 },
  ];
  const { boss, world } = setup('saltback', enemies);
  toCharge(boss, world, AWAY);
  const events = run(boss, 2, world);
  assert.ok(events.some((e) => e.type === 'shove' && e.id === 'e1'));
  assert.equal(events.filter((e) => e.type === 'hitEnemy').length, 2);
  assert.ok(!events.some((e) => e.type === 'stagger'));
});

test('the player is hit at most once per charge and pushed toward the nearer edge', () => {
  const { boss, world } = setup();
  toCharge(boss, world, { x: 18, z: 20.5, r: 0.4 }); // slightly to the +z side of the lane
  const events = run(boss, 2, world);
  const hits = events.filter((e) => e.type === 'hitPlayer');
  assert.equal(hits.length, 1);
  assert.ok(hits[0].push.z > 0.99, 'pushed toward +z, the nearer edge');
  assert.ok(hits[0].pushDistance >= 0.3);
});

test('player and third zombie touched in the same step both resolve before the stagger', () => {
  const enemies = [
    { id: 'a', x: 12.5, z: 20, r: 0.45 },
    { id: 'b', x: 13.0, z: 20, r: 0.45 },
    { id: 'c', x: 14.0, z: 21.0, r: 0.4 },
  ];
  const { boss, world } = setup('saltback', enemies);
  // the player mirrors the third zombie across the lane: same contact point
  toCharge(boss, world, { x: 14.0, z: 19.0, r: 0.4 });
  const events = updateBoss(boss, 0.25, world);
  const types = events.map((e) => e.type);
  assert.ok(types.includes('hitPlayer'));
  assert.ok(types.includes('stagger'));
  assert.ok(types.indexOf('hitPlayer') < types.indexOf('stagger'));
});

test('staggered bosses take 50% more damage; the open weak point doubles it again', () => {
  const { boss } = setup();
  assert.equal(damageBoss(boss, 100).damage, 100);
  assert.equal(damageBoss(boss, 100, { weakPoint: true }).damage, 100, 'weak point is closed outside stagger');
  boss.state = 'staggered';
  boss.timer = 3;
  assert.equal(damageBoss(boss, 100).damage, 150);
  assert.equal(damageBoss(boss, 100, { weakPoint: true }).damage, 300);
});

test('stagger lasts 3 s, then the boss pursues', () => {
  const { boss, world } = setup();
  boss.state = 'staggered';
  boss.timer = 3;
  run(boss, 2.9, world);
  assert.equal(boss.state, 'staggered');
  const events = run(boss, 0.2, world);
  assert.ok(events.some((e) => e.type === 'staggerEnd'));
  assert.equal(boss.state, 'pursuit');
  assert.ok(boss.timer > 7.5);
});

test('death ends the encounter from any state and clears lane and counter', () => {
  const { boss, world } = setup();
  toCharge(boss, world);
  boss.hits = 2;
  const r = damageBoss(boss, 99999);
  assert.equal(r.killed, true);
  assert.equal(boss.state, 'dead');
  assert.equal(boss.lane, null);
  assert.equal(boss.hits, 0);
  assert.deepEqual(updateBoss(boss, 1, world), []);
});

test('pursuit swipes when close, on a cooldown', () => {
  const { boss, world } = setup();
  world.player = { x: 12, z: 20, r: 0.4 };
  const events = run(boss, 2.4, world);
  const swipes = events.filter((e) => e.type === 'swipe');
  assert.equal(swipes.length, 1, 'first swipe after the opening delay, then cooldown');
});

test('Thornmother tracks faster and leaves thorns when a charge hits nothing', () => {
  const boss = createBoss('thornmother', { x: 10, z: 20, hp: 7000, facing: 0 });
  assert.equal(boss.rules.trackTime, 1.0);
  assert.equal(boss.rules.reachTiles, 12);
  const world = { player: { x: 36, z: 20, r: 0.4 }, enemies: [], arena: ARENA };
  run(boss, BASE_RULES.firstPursuit + DT, world);
  boss.x = 10; boss.z = 20;
  run(boss, 1.0 + 0.65 + 0.02, world);
  world.player = { x: 10, z: 39, r: 0.4 };
  const events = run(boss, 2, world);
  assert.ok(events.some((e) => e.type === 'thorns'));
});

test('a live lure steals the boss\'s tracking: the lane lines up on the lure, not the player', async () => {
  const { createBoss, updateBoss } = await import('../src/logic/boss.js');
  const arena = { minX: 2, maxX: 50, minZ: 2, maxZ: 50 };
  const b = createBoss('saltback', { x: 26, z: 26, hp: 1000, facing: 0 });
  b.state = 'tracking';
  b.timer = 5;
  const world = { player: { x: 40, z: 26, r: 0.45 }, enemies: [], arena, lure: { x: 26, z: 40 } };
  for (let i = 0; i < 120; i++) updateBoss(b, 1 / 60, world);
  assert.equal(b.focus, 'lure');
  assert.ok(Math.abs(b.facing - Math.PI / 2) < 0.05, 'faces the lure');
  delete world.lure;
  for (let i = 0; i < 120; i++) updateBoss(b, 1 / 60, world);
  assert.equal(b.focus, 'player');
  assert.ok(Math.abs(b.facing) < 0.05, 'back on the player');
});

import { ACTS, phaseFor, createRing, stepRing } from '../src/logic/boss.js';

test('between charges the boss winds up an act you can read, then uses it', () => {
  const { boss, world } = setup();
  world.player = { x: 14, z: 20, r: 0.4 }; // close, but outside the swipe range
  boss.swipeCd = 99;
  const events = run(boss, 2.2, world);
  const wind = events.find((e) => e.type === 'windup');
  assert.ok(wind, 'an act started');
  assert.equal(wind.id, 'slam', 'close in, Saltback slams');
  const slam = events.find((e) => e.type === 'slam');
  assert.ok(slam, 'and the slam landed after its wind-up');
  assert.equal(slam.rings, 1);
});

test('far away, the boss hurls at where you are heading', () => {
  const { boss, world } = setup();
  world.player = { x: 30, z: 20, r: 0.4, vx: 0, vz: 4 };
  const events = run(boss, 1.2, world);
  const wind = events.find((e) => e.type === 'windup');
  assert.equal(wind.id, 'hurl');
  assert.ok(wind.target.z > 20.5, 'leads a moving target');
});

test('Thornmother raises roots under you and beside you', () => {
  const { boss, world } = setup('thornmother');
  world.player = { x: 20, z: 20, r: 0.4 };
  const events = run(boss, 1.8, world);
  const roots = events.find((e) => e.type === 'roots');
  assert.ok(roots);
  assert.equal(roots.spots.length, 3);
  assert.ok(roots.spots.some((s) => s.x === 20 && s.z === 20), 'one spot is where you stood');
});

test('phases: a third of health gone makes it roar for adds; the last third chains charges', () => {
  const { boss, world } = setup();
  assert.equal(phaseFor(boss), 0);
  boss.hp = boss.maxHp * 0.6;
  let events = run(boss, ACTS.roar.windup + 0.1, world);
  assert.ok(events.some((e) => e.type === 'phase' && e.phase === 1));
  assert.equal(events.find((e) => e.type === 'roar').count, ACTS.roar.base + ACTS.roar.perPhase);
  boss.hp = boss.maxHp * 0.3;
  run(boss, ACTS.roar.windup + 0.1, world);
  assert.equal(boss.phase, 2);
  toCharge(boss, world, AWAY);
  events = run(boss, 3, world);
  assert.ok(events.some((e) => e.type === 'miss'));
  assert.ok(events.some((e) => e.type === 'chain'), 'the miss chains into a second charge');
});

test('slam rings hit you on the ground once, and a jump clears them', () => {
  const ring = createRing(0, 0, { speed: 10, max: 16, width: 0.9, damage: 30 });
  let hits = 0;
  for (let t = 0; t < 2; t += 1 / 60) if (stepRing(ring, 1 / 60, { x: 5, z: 0, airborne: false })) hits++;
  assert.equal(hits, 1);
  const r2 = createRing(0, 0, { speed: 10, max: 16, width: 0.9, damage: 30 });
  hits = 0;
  for (let t = 0; t < 2; t += 1 / 60) if (stepRing(r2, 1 / 60, { x: 5, z: 0, airborne: t > 0.35 && t < 0.7 })) hits++;
  assert.equal(hits, 0, 'airborne as the edge passes');
});
