// Combat toys: throwables, power-ups, placeables and the dash. Rules and
// numbers live here, pure and tested; the game layer draws them and plays the
// sounds.

import { CELL, cellTop } from './maps.js';

// ---------------------------------------------------------------- throwables
export const THROWABLES = {
  frag: {
    id: 'frag', name: 'Shrapnel Can', key: 'frag', cap: 4, cost: 500, pack: 2,
    text: 'Bounces, beeps, then blows. Hold G to cook it; hold too long and it goes off in your hand.',
    fuse: 2.2, radius: 5, damage: 520,
  },
  fire: {
    id: 'fire', name: 'Pitch Jar', key: 'fire', cap: 3, cost: 450, pack: 1,
    text: 'Shatters on impact into a burning pool. Anything that walks through catches fire.',
    radius: 2.6, dps: 90, duration: 7,
  },
  lure: {
    id: 'lure', name: 'Rattler', key: 'lure', cap: 3, cost: 500, pack: 1,
    text: 'A screaming beacon. The horde near it goes for it, and so does a boss\'s charge. Then it pops.',
    pull: 18, duration: 5, popDamage: 260, popRadius: 3.4,
  },
};
export const THROWABLE_IDS = Object.keys(THROWABLES);
export const THROW_SPEED = 15;
export const THROW_GRAVITY = 18;
export const MIN_FUSE = 0.12;

// ---------------------------------------------------------------- placeables
export const PLACEABLES = {
  mine: {
    id: 'mine', name: 'Tripwire', key: 'mine', cap: 3, cost: 750, pack: 1,
    text: 'Stake it on the floor. It arms after a second and blows when a zombie crosses the wire.',
    trigger: 1.5, radius: 3.5, damage: 480, arm: 1,
  },
  turret: {
    id: 'turret', name: 'Sentry Post', key: 'turret', cap: 1, cost: 2000, pack: 1,
    text: 'An auto-gun on a tripod. It shoots the nearest zombie it can see until the belt runs dry.',
    range: 18, rps: 6, damage: 42, ammo: 180, hp: 400,
  },
};
export const PLACEABLE_IDS = Object.keys(PLACEABLES);
export const TOY_IDS = [...THROWABLE_IDS, ...PLACEABLE_IDS];
export const MAX_TURRETS = 1;

export function toyDef(id) {
  return THROWABLES[id] || PLACEABLES[id] || null;
}

export function isToy(id) {
  return !!toyDef(id);
}

export function createInventory() {
  return { frag: 2, fire: 0, lure: 0, mine: 0, turret: 0 };
}

const capOf = (id) => toyDef(id)?.cap ?? 9;

// One Shrapnel Can back per round, never above the cap.
export function refillPerRound(inv) {
  return { ...inv, frag: Math.min(capOf('frag'), inv.frag + 1) };
}

// Supply drops top every throwable up by one.
export function refillFromDrop(inv) {
  const out = { ...inv };
  for (const id of THROWABLE_IDS) out[id] = Math.min(capOf(id), out[id] + 1);
  return out;
}

// The locker sells every toy; each purchase gives `pack` of it.
export const LOCKER = TOY_IDS.map((id) => ({ id, give: toyDef(id).pack, cost: toyDef(id).cost }));

export function canBuy(inv, id) {
  return inv[id] < capOf(id);
}

export function buy(inv, id) {
  return { ...inv, [id]: Math.min(capOf(id), inv[id] + toyDef(id).pack) };
}

// Next throwable in the cycle that you actually hold (or the current one).
export function cycleThrowable(inv, current) {
  const i = THROWABLE_IDS.indexOf(current);
  for (let k = 1; k <= THROWABLE_IDS.length; k++) {
    const id = THROWABLE_IDS[(i + k) % THROWABLE_IDS.length];
    if (inv[id] > 0) return id;
  }
  return current;
}

// Rows for the locker's stat preview: what it does in numbers and what you'd
// carry after buying.
export function toySheet(id, inv) {
  const d = toyDef(id);
  const rows = [];
  if (id === 'frag') rows.push(['Damage', d.damage], ['Radius', `${d.radius} m`], ['Fuse', `${d.fuse} s`]);
  if (id === 'fire') rows.push(['Burn', `${d.dps}/s`], ['Pool', `${d.radius} m`], ['Lasts', `${d.duration} s`]);
  if (id === 'lure') rows.push(['Pull', `${d.pull} m`], ['Lasts', `${d.duration} s`], ['Pop', d.popDamage]);
  if (id === 'mine') rows.push(['Damage', d.damage], ['Radius', `${d.radius} m`], ['Arms', `${d.arm} s`]);
  if (id === 'turret') rows.push(['Damage', d.damage], ['Rate', `${d.rps}/s`], ['Belt', d.ammo], ['Range', `${d.range} m`]);
  const have = inv[id];
  const after = Math.min(d.cap, have + d.pack);
  rows.push(['Carry', have === after ? `${have}/${d.cap} full` : `${have} → ${after} of ${d.cap}`]);
  return rows;
}

// ---------------------------------------------------------------- cooking
// Holding G cooks a Shrapnel Can. Returns the fuse left on release, or
// 'hand' if you held it past the fuse.
export function cookedFuse(heldFor, fuse = THROWABLES.frag.fuse) {
  if (heldFor >= fuse) return 'hand';
  return Math.max(MIN_FUSE, fuse - heldFor);
}

// Fuse beeps speed up as the fuse runs down: the gap to the next beep.
export function beepGap(fuseLeft) {
  return Math.max(0.09, Math.min(0.5, fuseLeft * 0.22));
}

// ---------------------------------------------------------------- throw physics
// Bounces off floors, platforms and walls, losing energy each time. Pure, so
// the arc preview and the real throw match.
export function createProjectile(x, y, z, dx, dy, dz, speed = THROW_SPEED) {
  return { x, y, z, vx: dx * speed, vy: dy * speed, vz: dz * speed, rest: false, bounces: 0 };
}

export function stepProjectile(p, dt, grid, bounce = 0.45) {
  if (p.rest) return null;
  p.vy -= THROW_GRAVITY * dt;
  let hit = null;
  const nx = p.x + p.vx * dt;
  const nz = p.z + p.vz * dt;
  const ny = p.y + p.vy * dt;
  // walls: reflect the horizontal component that crossed into a blocked cell
  const top = (x, z) => cellTop(grid, Math.floor(x / CELL), Math.floor(z / CELL));
  if (top(nx, p.z) > ny) {
    p.vx = -p.vx * bounce;
    hit = 'wall';
  } else p.x = nx;
  if (top(p.x, nz) > ny) {
    p.vz = -p.vz * bounce;
    hit = 'wall';
  } else p.z = nz;
  const floor = top(p.x, p.z);
  if (ny <= floor + 0.08) {
    p.y = floor + 0.08;
    if (Math.abs(p.vy) > 2) {
      p.vy = -p.vy * bounce;
      p.vx *= 0.7;
      p.vz *= 0.7;
      hit = 'floor';
    } else {
      p.vy = 0;
      p.vx *= 0.85;
      p.vz *= 0.85;
      if (Math.hypot(p.vx, p.vz) < 0.3) p.rest = true;
    }
  } else if (ny >= 6.8) {
    // ceiling
    p.y = 6.8;
    p.vy = -Math.abs(p.vy) * bounce;
    hit = 'wall';
  } else p.y = ny;
  if (hit) p.bounces += 1;
  return hit;
}

// The aiming arc: where the throw goes until its first impact.
export function previewArc(grid, x, y, z, dx, dy, dz, { steps = 90, dt = 1 / 30, speed = THROW_SPEED } = {}) {
  const p = createProjectile(x, y, z, dx, dy, dz, speed);
  const pts = [{ x, y, z }];
  let hit = null;
  for (let i = 0; i < steps; i++) {
    hit = stepProjectile(p, dt, grid);
    pts.push({ x: p.x, y: p.y, z: p.z });
    if (hit) break;
  }
  return { pts, hit, end: pts[pts.length - 1] };
}

// ---------------------------------------------------------------- area effects
// Toy damage keeps pace with zombie health: +8% a round, capped at 2.5x.
export function toyDamage(base, round) {
  return Math.round(base * Math.min(2.5, 1 + 0.08 * (Math.max(1, round) - 1)));
}

export function falloff(d, radius, edge = 0.5) {
  if (d > radius) return 0;
  return 1 - (d / radius) * edge;
}

// Who a lure pulls: anything walking within its pull radius.
export function luredBy(lure, x, z) {
  return lure.t > 0 && Math.hypot(x - lure.x, z - lure.z) <= lure.pull;
}

// Pick the lure that holds a zombie: the nearest live one in range.
export function pickLure(lures, x, z) {
  let best = null;
  let bd = Infinity;
  for (const l of lures) {
    if (!luredBy(l, x, z)) continue;
    const d = Math.hypot(x - l.x, z - l.z);
    if (d < bd) {
      bd = d;
      best = l;
    }
  }
  return best;
}

// ---------------------------------------------------------------- placeables
export function createMine(x, z, y = 0) {
  const d = PLACEABLES.mine;
  return { kind: 'mine', x, z, y, armT: d.arm, armed: false, spent: false };
}

// Advance a mine; returns 'armed' the frame it arms, 'trip' when a zombie
// crosses it, otherwise null. targets: [{ x, z, y }]
export function stepMine(m, dt, targets) {
  if (m.spent) return null;
  if (!m.armed) {
    m.armT -= dt;
    if (m.armT <= 0) {
      m.armed = true;
      return 'armed';
    }
    return null;
  }
  const r = PLACEABLES.mine.trigger;
  for (const t of targets) {
    if (Math.hypot(t.x - m.x, t.z - m.z) <= r && Math.abs((t.y || 0) - m.y) < 1.5) {
      m.spent = true;
      return 'trip';
    }
  }
  return null;
}

export function createTurret(x, z, y = 0) {
  const d = PLACEABLES.turret;
  return { kind: 'turret', x, z, y, ammo: d.ammo, hp: d.hp, cd: 0.6, target: null, aim: 0, dead: false };
}

// Pick the nearest target in range that the turret can see.
// targets: [{ id, x, z }], sees(t) -> bool
export function turretTarget(t, targets, sees) {
  const range = PLACEABLES.turret.range;
  let best = null;
  let bd = Infinity;
  for (const z of targets) {
    const d = Math.hypot(z.x - t.x, z.z - t.z);
    if (d > range || d >= bd || !sees(z)) continue;
    bd = d;
    best = z;
  }
  return best;
}

// Advance the turret's cadence; returns how many shots fire this step.
export function stepTurret(t, dt, hasTarget) {
  if (t.dead || t.ammo <= 0) return 0;
  t.cd -= dt;
  if (!hasTarget) {
    t.cd = Math.max(t.cd, 0);
    return 0;
  }
  let shots = 0;
  const gap = 1 / PLACEABLES.turret.rps;
  while (t.cd <= 0 && t.ammo > 0) {
    t.cd += gap;
    t.ammo -= 1;
    shots += 1;
  }
  return shots;
}

export function damageTurret(t, amount) {
  if (t.dead) return false;
  t.hp -= amount;
  if (t.hp <= 0) {
    t.dead = true;
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- power-ups
export const POWERUPS = {
  double: { id: 'double', name: 'Double Take', text: 'Double points', duration: 20, color: '#ffd24f' },
  oneshot: { id: 'oneshot', name: 'Glass Bones', text: 'Every hit kills (not bosses)', duration: 15, color: '#ff5a4a' },
  ammo: { id: 'ammo', name: 'Full Belt', text: 'Every gun refilled, Shrapnel Cans topped up', duration: 0, color: '#6dff8a' },
  nuke: { id: 'nuke', name: 'Hush', text: 'Every zombie in sight drops', duration: 0, color: '#e8f4ff' },
  board: { id: 'board', name: 'Shutters', text: 'Every window rebuilt, 50 a window', duration: 0, color: '#c89a5a' },
};
export const POWERUP_IDS = Object.keys(POWERUPS);
export const POWERUP_CHANCE = 0.03;
export const POWERUP_PITY = 40; // kills without a drop before one is guaranteed
export const POWERUP_ROUND_CAP = 4;
export const POWERUP_LIFE = 22; // seconds on the floor; it blinks for the last 6
export const NUKE_POINTS = 400;

export function createPowerState() {
  return { sinceLast: 0, thisRound: 0, last: null };
}

export function newRoundPowerState(s) {
  return { ...s, thisRound: 0 };
}

// A chance on any kill, a pity counter so a long drought ends, a per-round
// cap, and never the same drop twice in a row. Returns { id | null, state }.
export function rollPowerUp(rng, state) {
  const since = state.sinceLast + 1;
  if (state.thisRound >= POWERUP_ROUND_CAP) return { id: null, state: { ...state, sinceLast: since } };
  if (rng.chance(POWERUP_CHANCE) || since >= POWERUP_PITY) {
    const pool = POWERUP_IDS.filter((id) => id !== state.last);
    const id = rng.pick(pool);
    return { id, state: { sinceLast: 0, thisRound: state.thisRound + 1, last: id } };
  }
  return { id: null, state: { ...state, sinceLast: since } };
}

// Timed effects: picking one up again refreshes it to full, never stacks.
export function activatePower(timers, id) {
  const d = POWERUPS[id].duration;
  if (!d) return timers;
  return { ...timers, [id]: d };
}

export function tickPowers(timers, dt) {
  const out = {};
  const ended = [];
  for (const [id, t] of Object.entries(timers)) {
    const left = t - dt;
    if (left > 0) out[id] = left;
    else ended.push(id);
  }
  return { timers: out, ended };
}

export function pointsMultiplier(timers) {
  return timers.double > 0 ? 2 : 1;
}

// Glass Bones: any hit on an ordinary zombie deals its remaining health.
export function oneShotDamage(timers, amount, hp, isBoss = false) {
  return timers.oneshot > 0 && !isBoss ? Math.max(amount, hp) : amount;
}

// ---------------------------------------------------------------- the dash
// "Shunt": a short burst along your input direction, two charges, each
// recharging on its own.
export const DASH = { charges: 2, recharge: 3.2, speed: 16, duration: 0.16, upAir: 1.5 };

export function createDash() {
  return { charges: DASH.charges, t: 0, active: 0 };
}

// Returns true and spends a charge when one is available.
export function tryDash(d) {
  if (d.charges <= 0 || d.active > 0) return false;
  d.charges -= 1;
  d.active = DASH.duration;
  if (d.t <= 0) d.t = DASH.recharge;
  return true;
}

// Returns 'recharged' the frame a charge comes back.
export function stepDash(d, dt) {
  d.active = Math.max(0, d.active - dt);
  if (d.charges >= DASH.charges) {
    d.t = 0;
    return null;
  }
  d.t -= dt;
  if (d.t <= 0) {
    d.charges += 1;
    d.t = d.charges < DASH.charges ? DASH.recharge : 0;
    return 'recharged';
  }
  return null;
}

// Direction of the dash: your WASD input relative to where you look, or
// straight ahead with no input.
export function dashVector(yaw, fwd, right) {
  let x = -Math.sin(yaw) * fwd + Math.cos(yaw) * right;
  let z = -Math.cos(yaw) * fwd - Math.sin(yaw) * right;
  const len = Math.hypot(x, z);
  if (len < 1e-6) return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
  x /= len;
  z /= len;
  return { x, z };
}

// ---------------------------------------------------------------- scatter
// The director's answer to toy reliance: zombies fan out on flank lines
// instead of bunching on one path, and they break away from a live
// explosive. side is -1 or 1; the fan closes as they get near you.
export function flankDir(dx, dz, side, dist) {
  const k = Math.max(0, Math.min(1, (dist - 3) / 9));
  const a = side * 0.75 * k;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

// Push away from live dangers (fizzing cans, armed mines, fire) within reach.
export function dodgeVector(x, z, dangers) {
  let vx = 0;
  let vz = 0;
  for (const d of dangers) {
    const dx = x - d.x;
    const dz = z - d.z;
    const dist = Math.hypot(dx, dz);
    const reach = d.r + 1.5;
    if (dist >= reach || dist < 1e-4) continue;
    const k = (reach - dist) / reach;
    vx += (dx / dist) * k;
    vz += (dz / dist) * k;
  }
  return { x: vx, z: vz };
}
