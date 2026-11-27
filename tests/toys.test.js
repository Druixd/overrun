import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  THROWABLES, PLACEABLES, POWERUPS, POWERUP_IDS, POWERUP_PITY, POWERUP_ROUND_CAP, DASH,
  createInventory, refillPerRound, refillFromDrop, canBuy, buy, cycleThrowable, toySheet, LOCKER,
  cookedFuse, beepGap, MIN_FUSE, createProjectile, stepProjectile, previewArc,
  falloff, toyDamage, luredBy, pickLure, createMine, stepMine, createTurret, turretTarget, stepTurret, damageTurret,
  createPowerState, newRoundPowerState, rollPowerUp, activatePower, tickPowers, pointsMultiplier, oneShotDamage,
  createDash, tryDash, stepDash, dashVector, flankDir, dodgeVector, isToy,
} from '../src/logic/toys.js';
import { ARENAS, buildGrid } from '../src/logic/maps.js';
import { createRng } from '../src/logic/rng.js';

// a flat, empty 24 x 24 room: the pan arena without its terraces
const grid = buildGrid({ ...ARENAS.pan, decks: [], platforms: [] });

test('inventory starts with two Shrapnel Cans and refills one per round up to the cap', () => {
  let inv = createInventory();
  assert.equal(inv.frag, 2);
  for (let i = 0; i < 10; i++) inv = refillPerRound(inv);
  assert.equal(inv.frag, THROWABLES.frag.cap);
  assert.equal(inv.fire, 0);
});

test('a supply drop tops every throwable up by one, placeables untouched', () => {
  const inv = refillFromDrop({ frag: 4, fire: 0, lure: 2, mine: 0, turret: 0 });
  assert.deepEqual(inv, { frag: 4, fire: 1, lure: 3, mine: 0, turret: 0 });
});

test('the locker sells every toy, respects caps and shows a carry preview', () => {
  assert.deepEqual(LOCKER.map((l) => l.id), ['frag', 'fire', 'lure', 'mine', 'turret']);
  let inv = createInventory();
  assert.ok(canBuy(inv, 'frag'));
  inv = buy(inv, 'frag');
  assert.equal(inv.frag, 4);
  assert.ok(!canBuy(inv, 'frag'));
  inv = buy(inv, 'turret');
  assert.equal(inv.turret, 1);
  assert.ok(!canBuy(inv, 'turret'));
  const rows = Object.fromEntries(toySheet('fire', inv));
  assert.equal(rows.Carry, '0 → 1 of 3');
  assert.match(Object.fromEntries(toySheet('frag', inv)).Carry, /full/);
  assert.equal(Object.fromEntries(toySheet('turret', createInventory())).Belt, PLACEABLES.turret.ammo);
});

test('cycling skips throwables you have none of', () => {
  const inv = { frag: 1, fire: 0, lure: 2, mine: 0, turret: 0 };
  assert.equal(cycleThrowable(inv, 'frag'), 'lure');
  assert.equal(cycleThrowable(inv, 'lure'), 'frag');
  assert.equal(cycleThrowable({ frag: 0, fire: 0, lure: 0 }, 'frag'), 'frag');
});

test('cooking shortens the fuse and holding past it blows up in your hand', () => {
  const f = THROWABLES.frag.fuse;
  assert.equal(cookedFuse(0), f);
  assert.ok(Math.abs(cookedFuse(1) - (f - 1)) < 1e-9);
  assert.equal(cookedFuse(f - 0.05), MIN_FUSE);
  assert.equal(cookedFuse(f), 'hand');
  assert.ok(beepGap(2) > beepGap(0.3));
});

test('a throw arcs, bounces off the floor and comes to rest inside the arena', () => {
  const p = createProjectile(26, 1.6, 30, 0, 0.3, -0.95);
  let bounces = 0;
  for (let i = 0; i < 600 && !p.rest; i++) if (stepProjectile(p, 1 / 60, grid) === 'floor') bounces++;
  assert.ok(p.rest, 'comes to rest');
  assert.ok(bounces >= 1);
  assert.ok(p.z < 30, 'travelled forward');
  assert.ok(p.x > 2 && p.x < 50 && p.z > 2 && p.z < 50, 'stays in bounds');
});

test('a throw into a wall bounces back instead of passing through', () => {
  const p = createProjectile(26, 1.6, 5, 0, 0.1, -1);
  let hitWall = false;
  for (let i = 0; i < 300 && !p.rest; i++) if (stepProjectile(p, 1 / 60, grid) === 'wall') hitWall = true;
  assert.ok(hitWall);
  assert.ok(p.z >= 2, 'never inside the outer wall');
});

test('the preview arc matches the real throw up to the first impact', () => {
  const arc = previewArc(grid, 26, 1.6, 30, 0, 0.3, -0.95);
  const p = createProjectile(26, 1.6, 30, 0, 0.3, -0.95);
  for (let i = 1; i < arc.pts.length; i++) stepProjectile(p, 1 / 30, grid);
  assert.ok(Math.hypot(p.x - arc.end.x, p.z - arc.end.z) < 1e-9);
  assert.equal(arc.hit, 'floor');
});

test('blast falloff: full at the centre, half at the edge, nothing outside', () => {
  assert.equal(falloff(0, 5), 1);
  assert.equal(falloff(5, 5), 0.5);
  assert.equal(falloff(5.1, 5), 0);
});

test('a lure holds zombies in its pull radius; the nearest live lure wins', () => {
  const a = { x: 0, z: 0, pull: 18, t: 3 };
  const b = { x: 10, z: 0, pull: 18, t: 3 };
  assert.ok(luredBy(a, 17, 0));
  assert.ok(!luredBy(a, 19, 0));
  assert.equal(pickLure([a, b], 8, 0), b);
  assert.equal(pickLure([{ ...a, t: 0 }], 1, 0), null);
});

test('a tripwire arms after its delay and trips once on a zombie in range', () => {
  const m = createMine(0, 0);
  assert.equal(stepMine(m, 0.5, [{ x: 0, z: 0 }]), null, 'not armed yet');
  assert.equal(stepMine(m, 0.6, []), 'armed');
  assert.equal(stepMine(m, 0.1, [{ x: 5, z: 0 }]), null);
  assert.equal(stepMine(m, 0.1, [{ x: 1, z: 0.5 }]), 'trip');
  assert.equal(stepMine(m, 0.1, [{ x: 0, z: 0 }]), null, 'spent');
  assert.equal(stepMine(createMine(0, 0, 2.4), 2, [{ x: 0, z: 0, y: 0 }]), 'armed');
});

test('a sentry picks the nearest visible target in range and fires at its rate until the belt runs dry', () => {
  const t = createTurret(0, 0);
  const near = { id: 1, x: 4, z: 0 };
  const hidden = { id: 2, x: 2, z: 0 };
  const far = { id: 3, x: 30, z: 0 };
  assert.equal(turretTarget(t, [near, hidden, far], (z) => z !== hidden), near);
  assert.equal(turretTarget(t, [far], () => true), null);
  assert.equal(stepTurret(t, 0.5, true), 0, 'spin-up delay');
  let shots = 0;
  for (let i = 0; i < 60; i++) shots += stepTurret(t, 1 / 60, true);
  assert.ok(shots >= PLACEABLES.turret.rps - 1 && shots <= PLACEABLES.turret.rps + 1);
  t.ammo = 2;
  assert.equal(stepTurret(t, 5, true), 2);
  assert.equal(stepTurret(t, 5, true), 0);
  assert.ok(!damageTurret(t, 100));
  assert.ok(damageTurret(t, 1000));
});

test('power-ups: chance plus pity, a per-round cap and no repeats in a row', () => {
  const rng = createRng(7);
  let s = createPowerState();
  let drops = 0;
  let last = null;
  for (let i = 0; i < POWERUP_PITY * 3; i++) {
    const r = rollPowerUp(rng, s);
    s = r.state;
    if (r.id) {
      drops++;
      assert.notEqual(r.id, last);
      assert.ok(POWERUP_IDS.includes(r.id));
      last = r.id;
    }
  }
  assert.equal(drops, POWERUP_ROUND_CAP, 'capped per round');
  s = newRoundPowerState(s);
  assert.equal(s.thisRound, 0);
  // pity: a drought always ends
  const unlucky = { chance: () => false, pick: (a) => a[0] };
  let st = createPowerState();
  let got = null;
  for (let i = 0; i < POWERUP_PITY && !got; i++) {
    const r = rollPowerUp(unlucky, st);
    st = r.state;
    got = r.id;
  }
  assert.ok(got);
});

test('timed power-ups refresh instead of stacking and report when they end', () => {
  let t = activatePower({}, 'double');
  assert.equal(pointsMultiplier(t), 2);
  t = tickPowers(t, 15).timers;
  t = activatePower(t, 'double');
  assert.equal(t.double, POWERUPS.double.duration);
  assert.deepEqual(activatePower(t, 'ammo'), t, 'instant ones have no timer');
  const r = tickPowers(t, 100);
  assert.deepEqual(r.ended, ['double']);
  assert.equal(pointsMultiplier(r.timers), 1);
});

test('Glass Bones makes any hit lethal, except on bosses', () => {
  const on = { oneshot: 5 };
  assert.equal(oneShotDamage(on, 10, 400), 400);
  assert.equal(oneShotDamage(on, 10, 400, true), 10);
  assert.equal(oneShotDamage({}, 10, 400), 10);
});

test('the dash has two charges that recharge one at a time', () => {
  const d = createDash();
  assert.ok(tryDash(d));
  assert.ok(!tryDash(d), 'not while a dash is still active');
  stepDash(d, DASH.duration + 0.01);
  assert.ok(tryDash(d));
  stepDash(d, DASH.duration + 0.01);
  assert.ok(!tryDash(d), 'out of charges');
  let back = 0;
  for (let i = 0; i < DASH.recharge * 2 * 60 + 10; i++) if (stepDash(d, 1 / 60) === 'recharged') back++;
  assert.equal(back, 2);
  assert.equal(d.charges, DASH.charges);
});

test('dash direction follows WASD relative to the view, ahead by default', () => {
  const ahead = dashVector(0, 0, 0);
  assert.ok(Math.abs(ahead.z + 1) < 1e-9);
  const right = dashVector(0, 0, 1);
  assert.ok(Math.abs(right.x - 1) < 1e-9);
  const diag = dashVector(0, 1, 1);
  assert.ok(Math.abs(Math.hypot(diag.x, diag.z) - 1) < 1e-9);
});

test('scatter: zombies fan out far away and close straight in near you, and dodge explosives', () => {
  const far = flankDir(0, -1, 1, 15);
  const near = flankDir(0, -1, 1, 2);
  assert.ok(Math.abs(far.x) > 0.5, 'fans out at range');
  assert.ok(Math.abs(near.x) < 1e-9, 'straight in up close');
  assert.ok(Math.abs(Math.hypot(far.x, far.z) - 1) < 1e-9);
  const away = dodgeVector(2, 0, [{ x: 0, z: 0, r: 5 }]);
  assert.ok(away.x > 0);
  assert.deepEqual(dodgeVector(20, 0, [{ x: 0, z: 0, r: 5 }]), { x: 0, z: 0 });
});

test('toy ids are recognised for the director', () => {
  assert.ok(isToy('frag') && isToy('turret') && isToy('mine'));
  assert.ok(!isToy('wasp') && !isToy('knife'));
});

test('toy damage scales with the round and stops at two and a half times', () => {
  assert.equal(toyDamage(100, 1), 100);
  assert.equal(toyDamage(100, 11), 180);
  assert.equal(toyDamage(100, 60), 250);
});
