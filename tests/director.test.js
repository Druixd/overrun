import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createTracker, trackTime, trackKill, trackDamage, readSignals, decide, chooseSpawn, MAX_ACTIVE,
} from '../src/logic/director.js';
import { createRng } from '../src/logic/rng.js';

const names = {
  weapon: (w) => ({ wasp: 'Wasp', mule: 'Mule', hornet: 'Hornet' })[w] || w,
  zone: (z) => ({ yard: 'Loading Yard', hall: 'Brine Hall' })[z] || z,
};

function round({ zones = { yard: 40 }, moving = false, kills = [], damage = [] }) {
  const t = createTracker();
  // interleave kills across the round's time so burst detection sees real gaps
  const total = Object.values(zones).reduce((a, b) => a + b, 0);
  const gap = kills.length ? total / kills.length : total;
  let k = 0;
  for (const [zone, secs] of Object.entries(zones)) {
    for (let s = 0; s < secs; s += 0.5) {
      trackTime(t, zone, 0.5, moving);
      while (k < kills.length && t.time >= (k + 1) * gap) trackKill(t, kills[k++]);
    }
  }
  while (k < kills.length) trackKill(t, kills[k++]);
  for (const d of damage) trackDamage(t, d.amount, d.behind);
  return readSignals(t);
}

const kill = (weapon, distance = 6, melee = false) => ({ weapon, distance, melee });

test('camping one room adds burrowers with a reason that names the room', () => {
  const s = round({ zones: { yard: 40, hall: 5 }, kills: [...Array(5)].map(() => kill('wasp')).concat([kill('mule'), kill('mule'), kill('hornet', 4, true)]) });
  const r = decide({ active: [] }, s, { round: 3, names });
  assert.equal(r.added.length, 1);
  assert.equal(r.added[0].id, 'burrowers');
  assert.equal(r.added[0].param, 'yard');
  assert.match(r.added[0].reason, /Loading Yard/);
  assert.doesNotMatch(r.added[0].reason, /\byard\b/);
});

test('one gun doing >60% of kills adds plated zombies that resist that gun', () => {
  const s = round({ zones: { yard: 10, hall: 10 }, moving: true, kills: [...Array(9)].map(() => kill('wasp')).concat([kill('mule'), kill('hornet', 3, true)]) });
  const r = decide({ active: [] }, s, { round: 4, names });
  assert.equal(r.added[0].id, 'plated');
  assert.equal(r.added[0].param, 'wasp');
  assert.match(r.added[0].reason, /^Wasp did 82%/);
});

test('long-range killing adds sprinters', () => {
  const s = round({ zones: { yard: 10, hall: 12 }, moving: true, kills: [kill('wasp', 15), kill('mule', 14), kill('hornet', 13), kill('wasp', 16), kill('mule', 15), kill('hornet', 14, true)] });
  const r = decide({ active: [] }, s, { round: 4, names });
  assert.equal(r.added[0].id, 'sprinters');
});

test('never using the knife adds a crawler swarm', () => {
  const kills = [];
  for (let i = 0; i < 14; i++) kills.push(kill(['wasp', 'mule', 'hornet'][i % 3], 6));
  const s = round({ zones: { yard: 12, hall: 12 }, moving: true, kills });
  const r = decide({ active: [] }, s, { round: 5, names });
  assert.equal(r.added[0].id, 'crawlers');
});

test('training the horde in a loop adds cut-offs, not burrowers', () => {
  // moving the whole time in one big room, kills arriving in tight bursts
  const t = createTracker();
  for (let burst = 0; burst < 4; burst++) {
    for (let s = 0; s < 8; s += 0.5) trackTime(t, 'yard', 0.5, true);
    for (let i = 0; i < 4; i++) {
      trackTime(t, 'yard', 0.3, true);
      trackKill(t, kill(['wasp', 'mule'][i % 2], 5, i === 0));
    }
  }
  const s = readSignals(t);
  assert.ok(s.burstShare >= 0.5);
  assert.ok(s.movingShare >= 0.7);
  const r = decide({ active: [] }, s, { round: 6, names });
  assert.equal(r.added[0].id, 'cutters');
  assert.match(r.added[0].reason, /Loading Yard/);
});

test('at most one new counter per round and never more than two at once', () => {
  const kills = [...Array(14)].map(() => kill('wasp', 15));
  const s = round({ zones: { yard: 40 }, kills });
  let state = { active: [] };
  state = decide(state, s, { round: 2, names });
  assert.equal(state.added.length, 1);
  state = decide(state, s, { round: 3, names });
  assert.equal(state.active.length, 2);
  state = decide(state, s, { round: 4, names });
  assert.equal(state.active.length, MAX_ACTIVE);
  assert.equal(state.added.length, 0);
});

test('adapting drops the counter and pays a bonus with a line that explains it', () => {
  const camp = round({ zones: { yard: 40 }, kills: [kill('wasp'), kill('mule'), kill('hornet'), kill('wasp'), kill('mule', 3, true)] });
  let state = decide({ active: [] }, camp, { round: 2, names });
  assert.equal(state.active[0].id, 'burrowers');
  const roam = round({ zones: { yard: 10, hall: 12 }, moving: true, kills: [kill('wasp'), kill('mule'), kill('hornet'), kill('wasp'), kill('mule', 3, true)] });
  state = decide(state, roam, { round: 3, names });
  assert.equal(state.active.length, 0);
  assert.equal(state.bonus, 400);
  assert.match(state.adapted[0].line, /Loading Yard/);
});

test('plated only holds while the same gun dominates', () => {
  const waspHeavy = round({ zones: { yard: 10, hall: 10 }, moving: true, kills: [...Array(9)].map(() => kill('wasp')).concat([kill('mule', 3, true)]) });
  let state = decide({ active: [] }, waspHeavy, { round: 3, names });
  const muleHeavy = round({ zones: { yard: 10, hall: 10 }, moving: true, kills: [...Array(9)].map(() => kill('mule')).concat([kill('wasp', 3, true)]) });
  state = decide(state, muleHeavy, { round: 4, names });
  assert.equal(state.adapted[0].id, 'plated');
  assert.equal(state.added[0].id, 'plated');
  assert.equal(state.added[0].param, 'mule');
});

test('fairness: no burrowers when you are already being hit from behind', () => {
  const s = round({ zones: { yard: 40 }, kills: [kill('wasp'), kill('mule'), kill('hornet'), kill('wasp'), kill('mule', 3, true)], damage: [{ amount: 40, behind: true }, { amount: 10, behind: false }] });
  const r = decide({ active: [] }, s, { round: 3, names });
  assert.ok(!r.added.some((c) => c.id === 'burrowers'));
});

test('short rounds are not judged', () => {
  const s = round({ zones: { yard: 40 }, kills: [kill('wasp')] });
  const r = decide({ active: [{ id: 'sprinters', param: null, reason: 'x', since: 1 }] }, s, { round: 3, names });
  assert.equal(r.judged, false);
  assert.equal(r.active.length, 1);
});

test('decisions are deterministic', () => {
  const s = round({ zones: { yard: 40 }, kills: [...Array(14)].map(() => kill('wasp', 15)) });
  assert.deepEqual(decide({ active: [] }, s, { round: 2, names }), decide({ active: [] }, s, { round: 2, names }));
});

test('spawn mix: counters raise their type, plated carries the resisted gun', () => {
  const rng = createRng(1);
  const counts = {};
  for (let i = 0; i < 4000; i++) {
    const s = chooseSpawn(rng, { round: 5, active: [{ id: 'plated', param: 'wasp' }, { id: 'sprinters' }] });
    counts[s.type] = (counts[s.type] || 0) + 1;
    if (s.type === 'plated') assert.equal(s.resist, 'wasp');
  }
  assert.ok(counts.plated > 900 && counts.plated < 1500, `plated ${counts.plated}`);
  assert.ok(counts.sprinter > 1300, `sprinter ${counts.sprinter}`);
  assert.ok(!counts.burrower);
});

test('spawn mix: round 1 with no counters is all walkers', () => {
  const rng = createRng(2);
  for (let i = 0; i < 500; i++) assert.equal(chooseSpawn(rng, { round: 1 }).type, 'walker');
});

test('leaning on throwables and the sentry adds Scatter, and toy kills do not count as a favourite gun', async () => {
  const { trackToy } = await import('../src/logic/director.js');
  const t = createTracker();
  for (let i = 0; i < 40; i++) trackTime(t, i % 2 ? 'yard' : 'hall', 0.5, true);
  for (let i = 0; i < 6; i++) trackKill(t, kill('frag'));
  for (let i = 0; i < 4; i++) trackKill(t, kill('turret'));
  for (let i = 0; i < 6; i++) trackKill(t, kill(['wasp', 'mule', 'hornet'][i % 3]));
  for (let i = 0; i < 7; i++) trackToy(t);
  const s = readSignals(t);
  assert.equal(s.toyKills, 10);
  assert.equal(s.topToy, 'frag');
  assert.ok(s.topWeaponShare < 0.6);
  const r = decide({ active: [] }, s, { round: 4, names: { ...names, weapon: (w) => (w === 'frag' ? 'Shrapnel Can' : names.weapon(w)) } });
  assert.equal(r.added[0].id, 'scatter');
  assert.match(r.added[0].reason, /Shrapnel Can/);
  // back to guns: Scatter drops and pays the adapt bonus
  const t2 = createTracker();
  for (let i = 0; i < 40; i++) trackTime(t2, i % 2 ? 'yard' : 'hall', 0.5, true);
  for (let i = 0; i < 12; i++) trackKill(t2, kill(['wasp', 'mule', 'hornet'][i % 3]));
  const r2 = decide({ active: r.active }, readSignals(t2), { round: 5, names });
  assert.equal(r2.adapted[0].id, 'scatter');
  assert.equal(r2.bonus, 400);
});
