import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  utcDateKey, shiftDateKey, buildOutbreak, freeRunOutbreak, dailySeed, emptyProfile, loadProfile, saveProfile,
  recordRun, checkUnlocks, todayVsYesterday, PROFILE_KEY, MAP_IDS, DAILY_MUTATIONS,
} from '../src/logic/daily.js';
import { LEVEL_CARDS } from '../src/logic/cards.js';

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
}

test('date keys are UTC and shift across month and year ends', () => {
  assert.equal(utcDateKey(new Date('2026-11-25T23:59:59-05:00')), '2026-11-26');
  assert.equal(shiftDateKey('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftDateKey('2026-12-31', 1), '2027-01-01');
});

test('the same day always builds the same outbreak; different days differ', () => {
  const a = buildOutbreak('2026-11-25');
  const b = buildOutbreak('2026-11-25');
  assert.deepEqual(a, b);
  const days = ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'].map(buildOutbreak);
  assert.ok(new Set(days.map((d) => d.seed)).size === 5);
  assert.ok(new Set(days.map((d) => JSON.stringify([d.mapOrder, d.mutation, d.featured]))).size > 1);
});

test('an outbreak sets map order, a starting mutation, a featured card and two bans', () => {
  for (let i = 0; i < 40; i++) {
    const o = buildOutbreak(shiftDateKey('2026-01-01', i));
    assert.deepEqual([...o.mapOrder].sort(), [...MAP_IDS].sort());
    assert.ok(DAILY_MUTATIONS.includes(o.mutation));
    assert.ok(LEVEL_CARDS[o.featured]);
    assert.notEqual(LEVEL_CARDS[o.featured].rarity, 'legendary');
    assert.equal(LEVEL_CARDS[o.featured].unlock, undefined, 'unlockables are never featured');
    assert.equal(o.banned.length, 2);
    assert.ok(!o.banned.includes(o.featured));
    assert.equal(o.label.length, 6);
  }
});

test('free runs use the given seed', () => {
  assert.deepEqual(freeRunOutbreak(1234).mapOrder, freeRunOutbreak(1234).mapOrder);
  assert.notEqual(dailySeed('2026-11-25'), dailySeed('2026-11-24'));
});

test('profiles survive a save/load round trip and bad data falls back to empty', () => {
  const s = fakeStorage();
  const p = emptyProfile();
  p.best.round = 7;
  saveProfile(s, p);
  assert.equal(loadProfile(s).best.round, 7);
  assert.deepEqual(loadProfile(fakeStorage({ [PROFILE_KEY]: '{broken' })), emptyProfile());
  assert.deepEqual(loadProfile(fakeStorage({ [PROFILE_KEY]: '{"version":9}' })), emptyProfile());
  assert.deepEqual(loadProfile(null), emptyProfile());
});

test('daily runs keep the best per day and count attempts', () => {
  let p = emptyProfile();
  let r = recordRun(p, { mode: 'daily', dayKey: '2026-11-25', round: 5, mapsCleared: 0, kills: 40, bossKills: 0 });
  assert.equal(r.dailyBest, true);
  p = r.profile;
  r = recordRun(p, { mode: 'daily', dayKey: '2026-11-25', round: 3, mapsCleared: 0, kills: 20, bossKills: 0 });
  assert.equal(r.dailyBest, false);
  p = r.profile;
  assert.deepEqual(p.days['2026-11-25'], { bestRound: 5, bestMaps: 0, bestKills: 40, attempts: 2 });
  assert.equal(p.runs, 2);
});

test('today vs yesterday reads both days', () => {
  let p = emptyProfile();
  p = recordRun(p, { mode: 'daily', dayKey: '2026-11-24', round: 8, mapsCleared: 1, kills: 90, bossKills: 1 }).profile;
  p = recordRun(p, { mode: 'daily', dayKey: '2026-11-25', round: 4, mapsCleared: 0, kills: 30, bossKills: 0 }).profile;
  const { today, yesterday } = todayVsYesterday(p, '2026-11-25');
  assert.equal(today.bestRound, 4);
  assert.equal(yesterday.bestRound, 8);
  assert.equal(todayVsYesterday(p, '2026-12-01').yesterday, null);
});

test('milestones unlock new things into the pool exactly once', () => {
  let p = emptyProfile();
  let r = recordRun(p, { mode: 'free', round: 6, mapsCleared: 0, kills: 50, bossKills: 0 });
  assert.deepEqual(r.newUnlocks, ['card:chain']);
  p = r.profile;
  r = recordRun(p, { mode: 'daily', dayKey: '2026-11-25', round: 11, mapsCleared: 1, kills: 140, bossKills: 1 });
  assert.deepEqual(r.newUnlocks.sort(), ['card:undertow', 'gun:thumper']);
  p = r.profile;
  assert.deepEqual(checkUnlocks(p, { round: 20, bossKills: 3 }), []);
});

test('practice runs never touch records or unlocks', () => {
  const p = emptyProfile();
  const r = recordRun(p, { mode: 'practice', round: 30, mapsCleared: 2, kills: 400, bossKills: 1 });
  assert.equal(r.profile, p);
  assert.deepEqual(r.newUnlocks, []);
});
