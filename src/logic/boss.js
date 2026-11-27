// Boss bait: the charge-and-stagger rules from the Question 3 spec, made
// playable in first person. The boss tracks you, locks a lane, then charges.
// Every ordinary zombie it plows through slows it; the third one stops it
// dead and opens its weak point. Pure state machine, no rendering.
//
// Spec units are tiles (one player collision diameter). In first person we
// scale a tile to TILE metres so the lane reads at FPS distances.

export const TILE = 1.4;

export const BASE_RULES = {
  trackTime: 1.2,
  lockTime: 0.65,
  reachTiles: 10,
  speedsTiles: [12, 10, 8], // before the first hit, after one, after two
  staggerHits: 3,
  staggerTime: 3,
  staggerDamageMult: 1.5,
  weakPointMult: 2, // extra, on top of the stagger multiplier, only while open
  recoveryTime: 0.8,
  pursuitTime: 8,
  firstPursuit: 2.5,
  laneWidthTiles: 2,
  turnRate: 3.2, // rad/s while tracking
  pursuitSpeed: 2.4, // m/s
  swipeRange: 3.0,
  swipeDamage: 35,
  swipeCooldown: 1.6,
  chargeDamage: 40,
  thornsOnMiss: false,
};

export const BOSSES = {
  saltback: {
    id: 'saltback',
    name: 'Saltback',
    title: 'Hulk of the Saltworks',
    baseHp: 3800,
    rules: {},
  },
  thornmother: {
    id: 'thornmother',
    name: 'Thornmother',
    title: 'Root of the Glasshouse',
    baseHp: 5400,
    // tracks faster and reaches further; a charge that hits nothing leaves a
    // line of thorns, so the safe dodge costs you floor space
    rules: { trackTime: 1.0, reachTiles: 12, thornsOnMiss: true },
  },
};

export function createBoss(kindId, { x, z, hp, facing = 0 }) {
  const kind = BOSSES[kindId];
  const rules = { ...BASE_RULES, ...kind.rules };
  return {
    kind: kindId,
    name: kind.name,
    rules,
    radius: (rules.laneWidthTiles * TILE) / 2,
    x,
    z,
    facing,
    hp,
    maxHp: hp,
    state: 'pursuit',
    timer: rules.firstPursuit,
    lane: null,
    hits: 0,
    hitIds: new Set(),
    hitPlayer: false,
    traveled: 0,
    origin: null,
    swipeCd: 1,
    stats: { charges: 0, staggers: 0, misses: 0 },
  };
}

export function isStaggered(boss) {
  return boss.state === 'staggered';
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function dirOf(angle) {
  return { x: Math.cos(angle), z: Math.sin(angle) };
}

// Distance from (x, z) along unit (dx, dz) until a circle of radius r would
// touch the arena bounds.
export function distanceToBounds(x, z, dx, dz, arena, r = 0) {
  let t = Infinity;
  if (dx > 1e-9) t = Math.min(t, (arena.maxX - r - x) / dx);
  if (dx < -1e-9) t = Math.min(t, (arena.minX + r - x) / dx);
  if (dz > 1e-9) t = Math.min(t, (arena.maxZ - r - z) / dz);
  if (dz < -1e-9) t = Math.min(t, (arena.minZ + r - z) / dz);
  return Math.max(0, t);
}

export function laneLength(boss, arena) {
  const d = dirOf(boss.facing);
  const reach = boss.rules.reachTiles * TILE;
  return Math.min(reach, distanceToBounds(boss.x, boss.z, d.x, d.z, arena, boss.radius));
}

function makeLane(boss, arena, locked) {
  return {
    x: boss.x,
    z: boss.z,
    angle: boss.facing,
    length: laneLength(boss, arena),
    width: boss.rules.laneWidthTiles * TILE,
    locked,
  };
}

function clampToArena(boss, arena) {
  boss.x = Math.max(arena.minX + boss.radius, Math.min(arena.maxX - boss.radius, boss.x));
  boss.z = Math.max(arena.minZ + boss.radius, Math.min(arena.maxZ - boss.radius, boss.z));
}

// world: { player: { x, z, r }, enemies: [{ id, x, z, r, elite }], arena: { minX, maxX, minZ, maxZ }, lure?: { x, z } }
export function updateBoss(boss, dt, world) {
  const events = [];
  const R = boss.rules;
  const { player, arena } = world;
  switch (boss.state) {
    case 'pursuit': {
      boss.timer -= dt;
      boss.swipeCd -= dt;
      const vx = player.x - boss.x;
      const vz = player.z - boss.z;
      const dist = Math.hypot(vx, vz);
      if (dist > 0.01) boss.facing = Math.atan2(vz, vx);
      if (dist > R.swipeRange * 0.75) {
        const step = Math.min(R.pursuitSpeed * dt, dist - R.swipeRange * 0.75);
        boss.x += (vx / dist) * step;
        boss.z += (vz / dist) * step;
        clampToArena(boss, arena);
      }
      if (dist <= R.swipeRange && boss.swipeCd <= 0) {
        boss.swipeCd = R.swipeCooldown;
        events.push({ type: 'swipe', damage: R.swipeDamage });
      }
      if (boss.timer <= 0) {
        boss.state = 'tracking';
        boss.timer = R.trackTime;
        boss.lane = makeLane(boss, arena, false);
        events.push({ type: 'track' });
      }
      break;
    }
    case 'tracking': {
      // a live lure steals the charge: the boss lines up on the noise instead
      // of you, so a lure dropped behind a crowd sets up a sure stagger
      const aim = world.lure || player;
      boss.focus = world.lure ? 'lure' : 'player';
      const want = Math.atan2(aim.z - boss.z, aim.x - boss.x);
      const diff = wrapAngle(want - boss.facing);
      const maxTurn = R.turnRate * dt;
      boss.facing = wrapAngle(boss.facing + Math.max(-maxTurn, Math.min(maxTurn, diff)));
      boss.lane = makeLane(boss, arena, false);
      boss.timer -= dt;
      if (boss.timer <= 0) {
        boss.state = 'locked';
        boss.timer = R.lockTime;
        boss.lane = makeLane(boss, arena, true);
        events.push({ type: 'lock', lane: boss.lane });
      }
      break;
    }
    case 'locked': {
      boss.timer -= dt;
      if (boss.timer <= 0) {
        boss.state = 'charging';
        boss.traveled = 0;
        boss.hits = 0;
        boss.hitIds = new Set();
        boss.hitPlayer = false;
        boss.origin = { x: boss.x, z: boss.z };
        boss.stats.charges += 1;
        events.push({ type: 'charge' });
      }
      break;
    }
    case 'charging':
      stepCharge(boss, dt, world, events);
      break;
    case 'staggered':
    case 'recovery': {
      boss.timer -= dt;
      if (boss.timer <= 0) {
        const was = boss.state;
        boss.state = 'pursuit';
        boss.timer = R.pursuitTime;
        boss.lane = null;
        boss.hits = 0;
        events.push({ type: was === 'staggered' ? 'staggerEnd' : 'recovered' });
      }
      break;
    }
    default:
      break;
  }
  return events;
}

function stepCharge(boss, dt, world, events) {
  const R = boss.rules;
  const lane = boss.lane;
  const dir = dirOf(lane.angle);
  const perp = { x: -dir.z, z: dir.x };
  const half = lane.width / 2;
  const speed = R.speedsTiles[Math.min(boss.hits, R.speedsTiles.length - 1)] * TILE;
  const from = boss.traveled;
  const to = Math.min(lane.length, from + speed * dt);
  const o = boss.origin;

  // gather everything the boss's front sweeps over this step, in travel order
  const contacts = [];
  for (const e of world.enemies) {
    if (boss.hitIds.has(e.id)) continue;
    const rx = e.x - o.x;
    const rz = e.z - o.z;
    const along = rx * dir.x + rz * dir.z;
    const lateral = Math.abs(rx * perp.x + rz * perp.z);
    const reach = half + (e.r || 0);
    if (lateral > reach || along < from) continue;
    const contactAt = along - Math.sqrt(Math.max(0, reach * reach - lateral * lateral));
    if (contactAt > to) continue;
    contacts.push({ kind: 'enemy', id: e.id, elite: !!e.elite, at: Math.max(from, contactAt) });
  }
  if (!boss.hitPlayer) {
    const p = world.player;
    const rx = p.x - o.x;
    const rz = p.z - o.z;
    const along = rx * dir.x + rz * dir.z;
    const latSigned = rx * perp.x + rz * perp.z;
    const reach = half + p.r;
    if (Math.abs(latSigned) <= reach && along >= from - p.r) {
      const contactAt = along - Math.sqrt(Math.max(0, reach * reach - latSigned * latSigned));
      if (contactAt <= to) contacts.push({ kind: 'player', at: Math.max(from, contactAt), latSigned });
    }
  }
  contacts.sort((a, b) => a.at - b.at);

  let stopAt = null;
  for (const c of contacts) {
    // contacts at the stop point still resolve (simultaneous player + enemy)
    if (stopAt !== null && c.at > stopAt + 1e-6) break;
    if (c.kind === 'enemy') {
      boss.hitIds.add(c.id);
      if (c.elite) {
        events.push({ type: 'shove', id: c.id });
        continue;
      }
      boss.hits += 1;
      events.push({ type: 'hitEnemy', id: c.id, count: boss.hits });
      if (boss.hits >= R.staggerHits && stopAt === null) stopAt = c.at;
    } else {
      boss.hitPlayer = true;
      const side = c.latSigned >= 0 ? 1 : -1;
      const pushDistance = Math.max(0.3, half + world.player.r + 0.3 - Math.abs(c.latSigned));
      events.push({ type: 'hitPlayer', damage: R.chargeDamage, push: { x: perp.x * side, z: perp.z * side }, pushDistance });
    }
  }

  const final = stopAt !== null ? stopAt : to;
  boss.traveled = final;
  boss.x = o.x + dir.x * final;
  boss.z = o.z + dir.z * final;

  if (stopAt !== null) {
    boss.state = 'staggered';
    boss.timer = R.staggerTime;
    boss.stats.staggers += 1;
    events.push({ type: 'stagger', x: boss.x, z: boss.z });
  } else if (final >= lane.length - 1e-6) {
    boss.state = 'recovery';
    boss.timer = R.recoveryTime;
    boss.stats.misses += 1;
    const fullReach = R.reachTiles * TILE;
    const reason = lane.length < fullReach - 1e-6 ? 'boundary' : 'fullDistance';
    events.push({ type: 'miss', reason, hits: boss.hits });
    if (R.thornsOnMiss && boss.hits === 0) {
      events.push({ type: 'thorns', from: { ...o }, to: { x: boss.x, z: boss.z }, width: lane.width });
    }
  }
}

// Apply damage. Staggered bosses take 50% more; the open weak point doubles
// that. Death ends the encounter from any state and clears lane and counter.
export function damageBoss(boss, amount, { weakPoint = false } = {}) {
  if (boss.state === 'dead') return { damage: 0, killed: false };
  let mult = 1;
  if (boss.state === 'staggered') {
    mult *= boss.rules.staggerDamageMult;
    if (weakPoint) mult *= boss.rules.weakPointMult;
  }
  const damage = amount * mult;
  boss.hp -= damage;
  if (boss.hp <= 0) {
    boss.hp = 0;
    boss.state = 'dead';
    boss.lane = null;
    boss.hits = 0;
    return { damage, killed: true };
  }
  return { damage, killed: false };
}
