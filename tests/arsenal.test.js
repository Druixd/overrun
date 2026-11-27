import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, WALL_GUNS, START_GUN, cratePool, computeGunStats, gunSheet } from '../src/logic/weapons.js';
import { RECOIL_PROFILES, AIM_PROFILES, aimProfile, createAim, fireAim, stepAim } from '../src/logic/recoil.js';

const half = () => 0.5;
const ids = Object.keys(WEAPONS);

test('the arsenal is over twice the original six, and every gun is its own thing', () => {
  assert.ok(ids.length >= 15, `${ids.length} guns`);
  const kinds = new Set(ids.map((id) => WEAPONS[id].kind));
  assert.equal(kinds.size, ids.length, 'one gun per kind');
  const shapes = new Set(ids.map((id) => {
    const w = WEAPONS[id];
    return `${w.damage}|${w.rps}|${w.mag}|${w.pellets}`;
  }));
  assert.equal(shapes.size, ids.length, 'no two guns share damage, rate, magazine and pellets');
  for (const id of ids) {
    assert.ok(RECOIL_PROFILES[id], `${id} has a visual recoil profile`);
    assert.ok(AIM_PROFILES[id], `${id} has an aim recoil profile`);
    assert.equal(WEAPONS[id].id, id);
  }
});

test('wall and crate rosters come from the same table', () => {
  assert.ok(WALL_GUNS.length >= 10, `${WALL_GUNS.length} wall guns`);
  assert.ok(WALL_GUNS.includes(START_GUN));
  for (const id of WALL_GUNS) {
    assert.ok(!WEAPONS[id].crate, `${id} is not crate-only`);
    assert.ok(WEAPONS[id].wallCost > 0, `${id} has a price`);
  }
  for (let i = 1; i < WALL_GUNS.length; i++) assert.ok(WEAPONS[WALL_GUNS[i]].wallCost >= WEAPONS[WALL_GUNS[i - 1]].wallCost, 'cheapest first');
  const pool = cratePool([]);
  for (const id of ['sawtooth', 'ram', 'gale', 'anvil', 'hailstorm']) assert.ok(pool.includes(id), `${id} in the crate`);
  assert.ok(!pool.includes('thumper') && cratePool(['gun:thumper']).includes('thumper'));
});

test('burst, spin-up and scope carry through to the gun stats', () => {
  const shrike = computeGunStats({ id: 'shrike', cards: [] });
  assert.equal(shrike.burst, 3);
  assert.ok(shrike.burstRate > shrike.rps, 'cyclic rate inside a burst is faster than the sustained rate');
  // the gap after a burst is positive, so the sustained rate is reachable
  assert.ok(shrike.burst / shrike.rps - (shrike.burst - 1) / shrike.burstRate > 0.05);
  const hair = computeGunStats({ id: 'shrike', cards: ['hairtrigger'] });
  assert.ok(hair.burstRate > shrike.burstRate, 'fire-rate cards speed the burst too');
  const hail = computeGunStats({ id: 'hailstorm', cards: [] });
  assert.ok(hail.spinUp > 0 && hail.spinFloor > 0 && hail.spinFloor < 1);
  assert.ok(computeGunStats({ id: 'anvil', cards: [] }).scope && computeGunStats({ id: 'longreach', cards: [] }).scope);
  assert.ok(!computeGunStats({ id: 'hound', cards: [] }).scope);
  assert.ok(gunSheet(computeGunStats({ id: 'anvil', cards: [] })).damage > gunSheet(computeGunStats({ id: 'longreach', cards: [] })).damage);
});

// run a spray: n shots at the gun's rate, the player's mouse still
function spray(id, n, adsK = 0, mouse = () => 0) {
  const a = createAim();
  const p = aimProfile(id);
  const dt = 1 / 120;
  const gap = 1 / WEAPONS[id].rps;
  let pitch = 0;
  let yaw = 0;
  let kicked = 0;
  let t = gap;
  for (let i = 0; i < n; i++) {
    kicked += fireAim(a, p, half, adsK).v;
    for (t = 0; t < gap; t += dt) {
      const m = mouse();
      pitch += m;
      const d = stepAim(a, p, dt, m);
      pitch += d.pitch;
      yaw += d.yaw;
    }
  }
  return { a, p, pitch, yaw, kicked, settle(sec = 2) {
    for (let s = 0; s < sec; s += dt) {
      const d = stepAim(a, p, dt, 0);
      pitch += d.pitch;
      yaw += d.yaw;
    }
    return { pitch, yaw };
  } };
}

test('every shot really moves the aim, and a spray climbs', () => {
  const one = spray('hound', 1);
  assert.ok(one.pitch > 0.005, `one shot lifts the view ${one.pitch}`);
  const ten = spray('hound', 10);
  assert.ok(ten.pitch > one.pitch * 6, `ten shots climb ${ten.pitch}`);
  assert.ok(Math.abs(ten.yaw) > 0.003, 'and drift sideways');
});

test('aiming down sights tames recoil without removing it', () => {
  const hip = spray('wasp', 12, 0).pitch;
  const ads = spray('wasp', 12, 1).pitch;
  assert.ok(ads < hip * 0.8, `ADS ${ads} vs hip ${hip}`);
  assert.ok(ads > hip * 0.5, 'still a real fight with the mouse');
});

test('part of the climb comes back on its own once you stop, the rest is yours to correct', () => {
  const s = spray('sawtooth', 20);
  const peak = s.pitch;
  const after = s.settle(3).pitch;
  assert.ok(after < peak, 'some pulls back');
  const kept = s.kicked * (1 - s.p.recover);
  assert.ok(Math.abs(after - kept) < s.kicked * 0.02, `keeps ${1 - s.p.recover} of the climb: ${after} vs ${kept}`);
});

test('pulling down during a spray pays off the recovery, so it never drags you under your aim', () => {
  const pull = -0.0006; // per 1/120 s
  const s = spray('sawtooth', 20, 0, () => pull);
  const before = s.pitch;
  const after = s.settle(3).pitch;
  assert.ok(after >= before - 1e-6 || before - after < 0.01, `recovery after compensating: ${before} -> ${after}`);
  assert.ok(s.a.owedP < 1e-6, 'nothing left owed');
});

test('each gun kicks to its own pattern: heavy single shots, steady sprays, a soft first burst round', () => {
  const anvil = fireAim(createAim(), aimProfile('anvil'), half).v;
  const gale = fireAim(createAim(), aimProfile('gale'), half).v;
  assert.ok(anvil > gale * 6, 'the Anvil throws the view, the Gale barely moves it');
  const a = createAim();
  const p = aimProfile('shrike');
  const first = fireAim(a, p, half).v;
  const second = fireAim(a, p, half).v;
  assert.ok(first < second, 'the Shrike burst opens gently and ramps');
  // a fixed pattern: the same spray with the same dice drifts the same way
  assert.equal(spray('hailstorm', 15).yaw, spray('hailstorm', 15).yaw);
  assert.ok(spray('hailstorm', 15).yaw > 0, 'the Hailstorm walks right');
  assert.ok(spray('sawtooth', 15).yaw < 0, 'the Sawtooth walks left');
  // heavier builds climb harder
  const slug = aimProfile('hound', computeGunStats({ id: 'hound', cards: ['slug'] }), WEAPONS.hound);
  assert.ok(slug.v > aimProfile('hound').v);
});
