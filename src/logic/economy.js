// Points, rounds and scaling. Numbers follow the round-based zombie
// tradition (10 per hit, bigger payouts for kills) so the genre's pacing
// carries over: a second door or a first Forge card by round 4-5.

export const START_POINTS = 500;

export const POINTS = {
  hit: 10,
  kill: 60,
  headKill: 100,
  meleeKill: 130,
  bossKill: 2000,
  adaptBonus: 400,
};

export const ALTAR_ROUNDS = 3; // rounds you must clear on a map before its altar wakes
export const BREAK_SECONDS = 10;

export function killPoints({ head = false, melee = false } = {}, pointsMult = 1) {
  const base = melee ? POINTS.meleeKill : head ? POINTS.headKill : POINTS.kill;
  return Math.round(base * pointsMult);
}

export function roundZombieCount(round) {
  const r = Math.max(1, round) - 1;
  return Math.min(140, Math.round(6 + 3 * r + 0.15 * r * r));
}

export function maxAlive(round) {
  return Math.min(24, 8 + round * 2);
}

export function spawnInterval(round) {
  return Math.max(0.35, 2.0 - round * 0.13);
}

// tier = number of maps already cleared in this run
export function zombieHealth(round, tier = 0) {
  const r = Math.max(1, round);
  const linear = 80 + 40 * (Math.min(r, 9) - 1);
  const late = r > 9 ? Math.pow(1.1, r - 9) : 1;
  return Math.round(linear * late * (1 + 0.4 * tier));
}

export function walkerSpeed(round, roll) {
  // early rounds shamble; from round 4 a growing share are runners
  const runnerShare = round < 4 ? 0 : Math.min(0.7, 0.15 + 0.08 * (round - 4));
  if (roll < runnerShare) return 3.6 + Math.min(0.8, round * 0.04);
  return 1.5 + Math.min(1.0, round * 0.08);
}

export function bossHealth(baseHp, round, tier = 0) {
  return Math.round(baseHp * (1 + 0.08 * Math.max(0, round - 5)) * (1 + 0.6 * tier));
}

// XP needed to go from `level` to level + 1
export function xpToNext(level) {
  return 6 + 4 * (level - 1);
}

// Add xp; returns the new level/xp and how many level-ups happened.
export function addXp(state, amount) {
  let { level, xp } = state;
  xp += amount;
  let ups = 0;
  while (xp >= xpToNext(level)) {
    xp -= xpToNext(level);
    level += 1;
    ups += 1;
  }
  return { level, xp, ups };
}

export function canAfford(points, cost) {
  return points >= cost;
}
