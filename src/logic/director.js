// The horde director. After each round it reads how you played, keeps or
// drops the counters already running, and announces at most one new counter
// with the reason. Rule-based and deterministic: the same round always gets
// the same answer, so it can be tested, explained on screen and trusted.

import { isToy } from './toys.js';

export const MAX_ACTIVE = 2;
export const MIN_KILLS_TO_JUDGE = 5;

export const COUNTERS = {
  burrowers: { id: 'burrowers', name: 'Burrowers', short: 'Some of the horde digs up behind you' },
  plated: { id: 'plated', name: 'Plated', short: 'Armoured zombies shrug off your favourite gun' },
  sprinters: { id: 'sprinters', name: 'Sprinters', short: 'Fast runners close long gaps' },
  crawlers: { id: 'crawlers', name: 'Crawler swarm', short: 'Low crawlers come in packs' },
  cutters: { id: 'cutters', name: 'Cut-offs', short: 'Some of the horde drops from vents ahead of your loop' },
  leapers: { id: 'leapers', name: 'Leapers', short: 'Zombies that jump onto ledges and pounce' },
  scatter: { id: 'scatter', name: 'Scatter', short: 'The horde spreads out, dodges live explosives and wrecks sentries' },
};

export const BURST_WINDOW = 1.5; // seconds between kills that count as one burst

export function createTracker() {
  return {
    time: 0,
    movingTime: 0,
    zoneTime: {},
    lastKillAt: -Infinity,
    burstKills: 0,
    kills: 0,
    killsByWeapon: {},
    killDistanceSum: 0,
    meleeKills: 0,
    damageTaken: 0,
    damageFromBehind: 0,
    doorsOpened: 0,
    machinesUsed: 0,
    airTime: 0,
    highTime: 0,
    wallRunTime: 0,
    toyKills: 0,
    killsByToy: {},
    toysUsed: 0,
  };
}

// A throwable thrown or a placeable put down.
export function trackToy(t) {
  t.toysUsed += 1;
}

// Mobility: time airborne, time on high ground (1.5 m+), time wall-running.
export function trackMobility(t, { airborne = false, high = false, wallRunning = false }, dt) {
  if (airborne) t.airTime += dt;
  if (high) t.highTime += dt;
  if (wallRunning) t.wallRunTime += dt;
}

// zone: a stable id (room id). moving: was the player moving this frame.
export function trackTime(t, zone, dt, moving = false) {
  t.time += dt;
  if (moving) t.movingTime += dt;
  t.zoneTime[zone] = (t.zoneTime[zone] || 0) + dt;
}

export function trackKill(t, { weapon, distance = 0, melee = false }) {
  // kills that land within BURST_WINDOW of the previous one: the signature of
  // a horde trained into a line and mowed down as it rounds a corner
  if (t.time - t.lastKillAt <= BURST_WINDOW) t.burstKills += 1;
  t.lastKillAt = t.time;
  t.kills += 1;
  if (melee) t.meleeKills += 1;
  else if (isToy(weapon)) {
    // throwables, mines and sentries count apart from guns
    t.toyKills += 1;
    t.killsByToy[weapon] = (t.killsByToy[weapon] || 0) + 1;
  } else t.killsByWeapon[weapon] = (t.killsByWeapon[weapon] || 0) + 1;
  t.killDistanceSum += distance;
}

export function trackDamage(t, amount, fromBehind) {
  t.damageTaken += amount;
  if (fromBehind) t.damageFromBehind += amount;
}

export function trackUse(t, kind) {
  if (kind === 'door') t.doorsOpened += 1;
  else t.machinesUsed += 1;
}

export function readSignals(t) {
  let campZone = null;
  let campTime = 0;
  for (const [zone, time] of Object.entries(t.zoneTime)) {
    if (time > campTime) {
      campTime = time;
      campZone = zone;
    }
  }
  let topWeapon = null;
  let topKills = 0;
  for (const [w, k] of Object.entries(t.killsByWeapon)) {
    if (k > topKills) {
      topKills = k;
      topWeapon = w;
    }
  }
  let topToy = null;
  let topToyKills = 0;
  for (const [w, k] of Object.entries(t.killsByToy || {})) {
    if (k > topToyKills) {
      topToyKills = k;
      topToy = w;
    }
  }
  const gunKills = t.kills - (t.toyKills || 0);
  return {
    time: t.time,
    kills: t.kills,
    toyKills: t.toyKills || 0,
    toyShare: t.kills > 0 ? (t.toyKills || 0) / t.kills : 0,
    topToy,
    toysUsed: t.toysUsed || 0,
    campZone,
    campShare: t.time > 0 ? campTime / t.time : 0,
    movingShare: t.time > 0 ? t.movingTime / t.time : 0,
    airShare: t.time > 0 ? t.airTime / t.time : 0,
    highShare: t.time > 0 ? t.highTime / t.time : 0,
    wallRunTime: t.wallRunTime,
    burstShare: t.kills > 0 ? t.burstKills / t.kills : 0,
    topWeapon,
    // share of non-toy kills, so a grenade-heavy round doesn't hide a favourite gun
    topWeaponShare: gunKills > 0 ? topKills / gunKills : 0,
    avgKillDistance: t.kills > 0 ? t.killDistanceSum / t.kills : 0,
    meleeKills: t.meleeKills,
    damageTaken: t.damageTaken,
    behindShare: t.damageTaken > 0 ? t.damageFromBehind / t.damageTaken : 0,
    doorsOpened: t.doorsOpened,
    machinesUsed: t.machinesUsed,
  };
}

// Each rule: is it triggered, how strongly (to rank), what it targets, and the
// line the player reads. Order is the tie-break.
export const RULES = [
  {
    id: 'burrowers',
    // fairness: if you're already being hit from behind, don't add burrowers
    // standing your ground in one room
    test: (s) => s.time >= 20 && s.campShare >= 0.6 && s.movingShare < 0.5 && (s.highShare ?? 0) < 0.45 && !(s.behindShare >= 0.5 && s.damageTaken >= 30),
    score: (s) => (s.campShare - 0.6) / 0.4,
    param: (s) => s.campZone,
    reason: (s, names) => `You held the ${names.zone(s.campZone)} for ${Math.round(s.campShare * 100)}% of the round. They're digging.`,
    adapted: (c, names) => `You stopped holding the ${names.zone(c.param)}. The diggers lost the scent.`,
  },
  {
    id: 'cutters',
    // training: circling one big room with the horde in tow, killing in bursts
    test: (s) => s.time >= 20 && s.kills >= 10 && s.campShare >= 0.6 && s.movingShare >= 0.7 && s.burstShare >= 0.5,
    score: (s) => (s.burstShare - 0.5) / 0.5 + (s.movingShare - 0.7),
    param: (s) => s.campZone,
    reason: (s, names) => `You ran them in circles around the ${names.zone(s.campZone)}. Some will be waiting ahead of you.`,
    adapted: (c, names) => `You broke the loop in the ${names.zone(c.param)}. The cut-offs gave up the ambush.`,
  },
  {
    id: 'leapers',
    // living above the horde: on ledges or in the air
    test: (s) => s.time >= 20 && s.kills >= 5 && ((s.highShare ?? 0) >= 0.45 || (s.airShare ?? 0) >= 0.35),
    score: (s) => Math.max(((s.highShare ?? 0) - 0.45) / 0.55, ((s.airShare ?? 0) - 0.35) / 0.65) + 0.2,
    param: (s) => ((s.highShare ?? 0) >= 0.45 ? 'high' : 'air'),
    reason: (s) => ((s.highShare ?? 0) >= 0.45
      ? `You spent ${Math.round(s.highShare * 100)}% of the round on high ground. They've learned to jump.`
      : `You were off the ground ${Math.round(s.airShare * 100)}% of the round. Leapers are rising to meet you.`),
    adapted: () => 'You came back down to earth. The leapers lost interest.',
  },
  {
    id: 'plated',
    test: (s) => s.kills >= 8 && s.topWeaponShare >= 0.6,
    score: (s) => (s.topWeaponShare - 0.6) / 0.4,
    param: (s) => s.topWeapon,
    reason: (s, names) => `${names.weapon(s.topWeapon)} did ${Math.round(s.topWeaponShare * 100)}% of the killing. Some of them grew plating against it.`,
    adapted: (c, names) => `You spread the work beyond the ${names.weapon(c.param)}. The plating cracked.`,
    // still triggered only if the same gun still dominates
    holds: (c, s) => s.kills >= 8 && s.topWeaponShare >= 0.6 && s.topWeapon === c.param,
  },
  {
    id: 'scatter',
    // leaning on throwables, mines or the sentry to do the killing
    test: (s) => s.kills >= 8 && ((s.toyShare ?? 0) >= 0.3 || ((s.toysUsed ?? 0) >= 6 && (s.toyShare ?? 0) >= 0.15)),
    score: (s) => ((s.toyShare ?? 0) - 0.3) / 0.4 + 0.3,
    param: (s) => s.topToy,
    reason: (s, names) => `${names.weapon(s.topToy)} did ${Math.round((s.toyShare ?? 0) * 100)}% of the killing. They've learned to spread out.`,
    adapted: () => 'You went back to your guns. The horde bunched up again.',
  },
  {
    id: 'sprinters',
    test: (s) => s.kills >= 6 && s.avgKillDistance >= 11,
    score: (s) => (s.avgKillDistance - 11) / 8,
    param: () => null,
    reason: (s) => `You kept them ${Math.round(s.avgKillDistance)} m away. The fast ones are coming.`,
    adapted: () => 'You let them close in. The sprinters fell back.',
  },
  {
    id: 'crawlers',
    test: (s) => s.kills >= 12 && s.meleeKills === 0,
    score: (s) => Math.min(1, (s.kills - 12) / 20),
    param: () => null,
    reason: (s) => `${s.kills} kills and not one with the knife. Watch your ankles.`,
    adapted: () => 'You got your knife dirty. The crawlers thinned out.',
  },
];

const RULE_BY_ID = Object.fromEntries(RULES.map((r) => [r.id, r]));

function holds(counter, signals) {
  const rule = RULE_BY_ID[counter.id];
  return rule.holds ? rule.holds(counter, signals) : rule.test(signals);
}

// prev: { active: [{ id, param, reason, since }] }
// Returns the next director state plus what to show on the round-break screen.
const DEFAULT_NAMES = { weapon: (w) => w, zone: (z) => z };

export function decide(prev, signals, { round, names: given = {} } = {}) {
  const names = { ...DEFAULT_NAMES, ...given };
  const active = (prev?.active || []).map((c) => ({ ...c }));
  const result = { active, added: [], adapted: [], kept: [], bonus: 0, judged: true };
  if (signals.kills < MIN_KILLS_TO_JUDGE) {
    // not enough to go on (boss rounds, short rounds): change nothing
    result.judged = false;
    result.kept = active.slice();
    return result;
  }
  const next = [];
  for (const c of active) {
    if (holds(c, signals)) {
      next.push(c);
      result.kept.push(c);
    } else {
      const rule = RULE_BY_ID[c.id];
      result.adapted.push({ ...c, line: rule.adapted(c, names) });
      result.bonus += 400;
    }
  }
  const candidates = RULES.filter((r) => !next.some((c) => c.id === r.id) && r.test(signals))
    .map((r, i) => ({ r, score: r.score(signals), i }))
    .sort((a, b) => b.score - a.score || a.i - b.i);
  // one new counter per round, and never more than MAX_ACTIVE running
  if (candidates.length && next.length < MAX_ACTIVE) {
    const { r } = candidates[0];
    const counter = { id: r.id, param: r.param(signals), reason: r.reason(signals, names), since: round };
    next.push(counter);
    result.added.push(counter);
  }
  result.active = next;
  return result;
}

// What to spawn next. Counters and the daily mutation lift the share of
// special types; everything else is a walker.
export function chooseSpawn(rng, { round, active = [], dailyMutation = null, crawlerBonus = 0 }) {
  const has = (id) => active.some((c) => c.id === id);
  const plated = active.find((c) => c.id === 'plated');
  const weights = {
    sprinter: (round >= 4 ? Math.min(0.2, 0.04 * (round - 3)) : 0) + (has('sprinters') ? 0.35 : 0) + (dailyMutation === 'sprinters' ? 0.12 : 0),
    crawler: crawlerBonus + (has('crawlers') ? 0.35 : 0) + (dailyMutation === 'crawlers' ? 0.12 : 0),
    burrower: round >= 2 ? (has('burrowers') ? 0.25 : 0) + (dailyMutation === 'burrowers' ? 0.1 : 0) : 0,
    plated: plated ? 0.3 : 0,
    cutter: has('cutters') ? 0.25 : 0,
    leaper: has('leapers') ? 0.3 : 0,
  };
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const scale = total > 0.75 ? 0.75 / total : 1;
  let roll = rng.next();
  for (const [type, w] of Object.entries(weights)) {
    roll -= w * scale;
    if (roll < 0) return type === 'plated' ? { type, resist: plated.param } : { type };
  }
  return { type: 'walker' };
}
