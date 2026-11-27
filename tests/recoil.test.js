import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRecoil, fireRecoil, stepRecoil, recoilProfile, RECOIL_PROFILES } from '../src/logic/recoil.js';
import { computeGunStats, WEAPONS } from '../src/logic/weapons.js';

const half = () => 0.5;

test('every shot kicks visibly the moment it fires', () => {
  const r = createRecoil();
  fireRecoil(r, RECOIL_PROFILES.hornet, half);
  const out = stepRecoil(r, 1 / 120);
  assert.ok(out.z > 0.04, `kick ${out.z}`);
  assert.ok(out.pitch > 0.1, `pitch ${out.pitch}`);
  assert.ok(out.camPitch > 0.01);
});

test('it springs back to rest', () => {
  const r = createRecoil();
  fireRecoil(r, RECOIL_PROFILES.mule, half);
  let out;
  for (let i = 0; i < 120; i++) out = stepRecoil(r, 1 / 60);
  for (const k of ['z', 'pitch', 'roll', 'yaw', 'camPitch']) assert.ok(Math.abs(out[k]) < 0.005, `${k} ${out[k]}`);
});

test('automatic fire stacks and climbs, but never past the cap, and settles when you stop', () => {
  const r = createRecoil();
  const p = RECOIL_PROFILES.wasp;
  const single = (() => { const s = createRecoil(); fireRecoil(s, p, half); return stepRecoil(s, 1 / 120).pitch; })();
  let out;
  let peak = 0;
  for (let i = 0; i < 60; i++) {
    fireRecoil(r, p, half);
    out = stepRecoil(r, 1 / 12);
    peak = Math.max(peak, out.pitch);
  }
  assert.ok(peak > single * 1.5, `stacked ${peak} vs single ${single}`);
  assert.ok(peak < 0.55 + p.climbCap + 1e-9, 'capped');
  assert.ok(r.climb <= p.climbCap + 1e-9);
  for (let i = 0; i < 180; i++) out = stepRecoil(r, 1 / 60);
  assert.ok(out.pitch < 0.01, `settled ${out.pitch}`);
});

test('aiming reduces recoil but never removes it', () => {
  const hip = createRecoil();
  const ads = createRecoil();
  fireRecoil(hip, RECOIL_PROFILES.longreach, half, 0);
  fireRecoil(ads, RECOIL_PROFILES.longreach, half, 1);
  const a = stepRecoil(hip, 1 / 120);
  const b = stepRecoil(ads, 1 / 120);
  assert.ok(b.pitch < a.pitch && b.pitch > a.pitch * 0.3);
});

test('each gun has its own feel, and Forge cards change it', () => {
  const P = RECOIL_PROFILES;
  assert.ok(P.mule.kick > P.longreach.kick && P.longreach.kick > P.hornet.kick && P.hornet.kick > P.wasp.kick);
  assert.ok(P.wasp.climb > 0 && P.mule.climb === 0);
  const base = WEAPONS.longreach;
  const slug = recoilProfile('longreach', computeGunStats({ id: 'longreach', cards: ['slug'] }), base);
  const plain = recoilProfile('longreach', computeGunStats({ id: 'longreach', cards: [] }), base);
  assert.ok(slug.pitch > plain.pitch, 'Heavy Slug kicks harder');
  const hair = recoilProfile('wasp', computeGunStats({ id: 'wasp', cards: ['hairtrigger'] }), WEAPONS.wasp);
  assert.ok(hair.kick < P.wasp.kick && hair.climb > P.wasp.climb, 'Hair Trigger: less per shot, more climb');
});
