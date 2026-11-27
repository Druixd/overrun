// The daily outbreak: one seed per UTC day sets map order, layout, the
// starting mutation and the card pool. Records and unlocks live in a small
// profile saved to localStorage (passed in, so tests use a fake).

import { createRng, hashString } from './rng.js';
import { BASE_LEVEL_CARD_IDS, LEVEL_CARDS } from './cards.js';

export const DAILY_MUTATIONS = ['burrowers', 'sprinters', 'crawlers'];
export const MAP_IDS = ['saltworks', 'glasshouse'];
export const PROFILE_KEY = 'overrun.profile.v1';

export function utcDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function shiftDateKey(key, days) {
  const d = new Date(key + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return utcDateKey(d);
}

export function dailySeed(key) {
  return hashString('overrun-daily:' + key);
}

function outbreakFromSeed(seed, key) {
  const rng = createRng(seed);
  const mapOrder = rng.shuffle(MAP_IDS);
  const mutation = rng.pick(DAILY_MUTATIONS);
  const featurable = BASE_LEVEL_CARD_IDS.filter((id) => LEVEL_CARDS[id].rarity !== 'legendary');
  const featured = rng.pick(featurable);
  const bannable = BASE_LEVEL_CARD_IDS.filter((id) => id !== featured && ['common', 'rare'].includes(LEVEL_CARDS[id].rarity));
  const banned = rng.shuffle(bannable).slice(0, 2);
  return {
    key,
    seed,
    label: seed.toString(16).toUpperCase().padStart(8, '0').slice(0, 6),
    mapOrder,
    mutation,
    featured,
    banned,
    layoutSeed: hashString('layout:' + seed),
    drawSeed: hashString('draw:' + seed),
    spawnSeed: hashString('spawn:' + seed),
  };
}

export function buildOutbreak(key) {
  return outbreakFromSeed(dailySeed(key), key);
}

export function freeRunOutbreak(seed) {
  return outbreakFromSeed(seed >>> 0, 'free');
}

// Unlocks put something new into the pool for future runs.
export const UNLOCKS = [
  { id: 'card:chain', name: 'Chain Reaction', kind: 'level-up card', hint: 'Reach round 6', test: (r) => r.round >= 6, progress: (p) => Math.min(1, p.best.round / 6) },
  { id: 'gun:thumper', name: 'Thumper', kind: 'crate gun', hint: 'Defeat a boss', test: (r) => r.bossKills >= 1, progress: (p) => (p.bossKills > 0 ? 1 : 0) },
  { id: 'card:undertow', name: 'Undertow', kind: 'level-up card', hint: 'Reach round 10', test: (r) => r.round >= 10, progress: (p) => Math.min(1, p.best.round / 10) },
];

export function emptyProfile() {
  return { version: 1, days: {}, best: { round: 0, maps: 0, kills: 0 }, unlocks: [], runs: 0, bossKills: 0 };
}

export function loadProfile(storage) {
  try {
    const raw = storage?.getItem(PROFILE_KEY);
    if (!raw) return emptyProfile();
    const p = JSON.parse(raw);
    if (!p || p.version !== 1 || typeof p.days !== 'object' || !Array.isArray(p.unlocks)) return emptyProfile();
    return { ...emptyProfile(), ...p, best: { ...emptyProfile().best, ...p.best } };
  } catch {
    return emptyProfile();
  }
}

export function saveProfile(storage, profile) {
  try {
    storage?.setItem(PROFILE_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

// Unlocks this run has earned that the profile doesn't have yet.
export function checkUnlocks(profile, run) {
  const have = new Set(profile.unlocks);
  return UNLOCKS.filter((u) => !have.has(u.id) && u.test(run)).map((u) => u.id);
}

export function grantUnlocks(profile, ids) {
  const set = new Set(profile.unlocks);
  for (const id of ids) set.add(id);
  return { ...profile, unlocks: [...set] };
}

// run: { mode: 'daily' | 'free' | 'practice', dayKey, round, mapsCleared, kills, bossKills }
export function recordRun(profile, run) {
  if (run.mode === 'practice') return { profile, newUnlocks: [], dailyBest: false, allTimeBest: false };
  let p = structuredCloneSafe(profile);
  p.runs += 1;
  p.bossKills += run.bossKills || 0;
  const allTimeBest = run.round > p.best.round || (run.round === p.best.round && run.mapsCleared > p.best.maps);
  p.best.round = Math.max(p.best.round, run.round);
  p.best.maps = Math.max(p.best.maps, run.mapsCleared);
  p.best.kills = Math.max(p.best.kills, run.kills);
  let dailyBest = false;
  if (run.mode === 'daily') {
    const day = p.days[run.dayKey] || { bestRound: 0, bestMaps: 0, bestKills: 0, attempts: 0 };
    dailyBest = run.round > day.bestRound || (run.round === day.bestRound && run.mapsCleared > day.bestMaps);
    p.days[run.dayKey] = {
      bestRound: Math.max(day.bestRound, run.round),
      bestMaps: Math.max(day.bestMaps, run.mapsCleared),
      bestKills: Math.max(day.bestKills, run.kills),
      attempts: day.attempts + 1,
    };
  }
  const newUnlocks = checkUnlocks(p, run);
  p = grantUnlocks(p, newUnlocks);
  return { profile: p, newUnlocks, dailyBest, allTimeBest };
}

export function dayRecord(profile, key) {
  return profile.days[key] || null;
}

export function todayVsYesterday(profile, todayKey) {
  return { today: dayRecord(profile, todayKey), yesterday: dayRecord(profile, shiftDateKey(todayKey, -1)) };
}

function structuredCloneSafe(o) {
  return JSON.parse(JSON.stringify(o));
}
