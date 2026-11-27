import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planRoundEvent, escalation, chooseSpawnPoint } from '../src/logic/events.js';
import { createRng, hashString } from '../src/logic/rng.js';
import { createTracker, trackTime, trackKill, trackMobility, readSignals, decide } from '../src/logic/director.js';
import { gunSheet, diffSheets, computeGunStats } from '../src/logic/weapons.js';

test('no mid-round events in round 1; brutes only from round 4', () => {
  for (let i = 0; i < 300; i++) {
    assert.equal(planRoundEvent(createRng(hashString('e' + i)), 1), null);
    const e3 = planRoundEvent(createRng(hashString('f' + i)), 3);
    if (e3) assert.notEqual(e3.type, 'elite');
  }
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const e = planRoundEvent(createRng(hashString('g' + i)), 8);
    if (e) {
      seen.add(e.type);
      assert.ok(e.at >= 0.3 && e.at <= 0.6);
    }
  }
  assert.deepEqual([...seen].sort(), ['elite', 'supply', 'surge']);
});

test('events are seeded', () => {
  assert.deepEqual(planRoundEvent(createRng(5), 6), planRoundEvent(createRng(5), 6));
});

test('escalation climbs with the round', () => {
  let prev = escalation(1);
  assert.equal(prev.level, 0);
  for (let r = 2; r <= 20; r++) {
    const e = escalation(r);
    assert.ok(e.red >= prev.red && e.fog >= prev.fog && e.level >= prev.level);
    prev = e;
  }
  assert.equal(escalation(12).level, 3);
});

test('spawn points: never close in plain view, prefer near and hidden', () => {
  const pts = [
    { kind: 'window', x: 0, z: -5 }, // too close
    { kind: 'window', x: 0, z: -12 }, // ahead, visible, close-ish: excluded
    { kind: 'grate', x: 0, z: 12 }, // behind, 12 m
    { kind: 'vent', x: 0, z: 60 }, // far
  ];
  const ctx = { px: 0, pz: 0, fx: 0, fz: -1, reachable: () => true, visible: (p) => p.z < 0 };
  const counts = {};
  const rng = createRng(1);
  for (let i = 0; i < 500; i++) {
    const p = chooseSpawnPoint(rng, pts, ctx);
    counts[p.z] = (counts[p.z] || 0) + 1;
  }
  assert.ok(!counts[-5] && !counts[-12]);
  assert.ok(counts[12] > counts[60] * 3);
  assert.equal(chooseSpawnPoint(rng, pts, { ...ctx, reachable: () => false }), null);
  assert.equal(chooseSpawnPoint(rng, pts, ctx, ['vent']).kind, 'vent');
});

test('the director answers high ground and air time with leapers', () => {
  const t = createTracker();
  for (let i = 0; i < 60; i++) {
    trackTime(t, 'yard', 0.5, true);
    trackMobility(t, { airborne: i % 2 === 0, high: true }, 0.5);
    if (i % 8 === 0) trackKill(t, { weapon: ['wasp', 'mule'][i % 2], distance: 6, melee: i === 8 });
  }
  const s = readSignals(t);
  assert.ok(s.highShare > 0.9);
  const r = decide({ active: [] }, s, { round: 4 });
  assert.equal(r.added[0].id, 'leapers');
  assert.match(r.added[0].reason, /high ground/);
});

test('stat sheets show what a card changes', () => {
  const a = gunSheet(computeGunStats({ id: 'wasp', cards: [] }));
  const b = gunSheet(computeGunStats({ id: 'wasp', cards: ['drum'] }));
  const rows = diffSheets(a, b);
  const keys = rows.map((r) => r.key);
  assert.ok(keys.includes('mag') && keys.includes('reload'));
  assert.ok(rows.every((r) => r.better), 'drum feed is all upside');
  assert.ok(!keys.includes('damage'));
  const mule = gunSheet(computeGunStats({ id: 'mule', cards: [] }));
  assert.equal(mule.damage, 20 * 8);
  const hair = diffSheets(a, gunSheet(computeGunStats({ id: 'wasp', cards: ['hairtrigger'] })));
  assert.ok(hair.find((r) => r.key === 'mag').better === false);
});
