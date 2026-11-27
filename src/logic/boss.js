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
  // between charges the boss uses its acts; every one is telegraphed
  acts: ['slam', 'hurl', 'roar'],
  actCooldown: [4.5, 3.2, 2.4], // by phase
  firstAct: 1.0,
};

// Acts: a wind-up you can read, then the attack. The numbers live here so
// tests and the fight share them.
export const ACTS = {
  // ground slam: shockwave rings roll out along the floor; jump them
  slam: { windup: 0.95, ringSpeed: 10, ringMax: 16, ringWidth: 0.9, damage: 30 },
  // a lobbed boulder (or seed pod) at where you are heading; a marker shows the landing
  hurl: { windup: 0.85, flight: 0.95, radius: 2.4, damage: 28, lead: 0.9 },
  // roots burst up under you and beside you after a short delay
  roots: { windup: 0.55, delay: 0.9, radius: 1.5, damage: 26, spread: 2.6 },
  // a roar that pulls zombies in: more bait for the next charge
  roar: { windup: 1.1, base: 3, perPhase: 2 },
};

// Health thresholds for phases 1 and 2. Each new phase roars, and the boss
// moves, swings and acts faster; in the last phase a missed charge chains
// straight into another.
export const PHASES = [0.66, 0.33];
export function phaseFor(boss) {
  const k = boss.hp / boss.maxHp;
  return k <= PHASES[1] ? 2 : k <= PHASES[0] ? 1 : 0;
}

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
    rules: { trackTime: 1.0, reachTiles: 12, thornsOnMiss: true, acts: ['roots', 'hurl', 'roar'] },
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
    phase: 0,
    act: null, // { id, t, target?, spots? } while winding up
    actCd: rules.firstAct,
    actIdx: 0,
    lastAct: null,
    chained: false,
    stats: { charges: 0, staggers: 0, misses: 0, acts: 0 },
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
      boss.actCd -= dt;
      const vx = player.x - boss.x;
      const vz = player.z - boss.z;
      const dist = Math.hypot(vx, vz);
      if (dist > 0.01) boss.facing = Math.atan2(vz, vx);
      // a new phase: roar first, then everything is quicker
      const ph = phaseFor(boss);
      if (ph > boss.phase && !boss.act) {
        boss.phase = ph;
        events.push({ type: 'phase', phase: ph });
        startAct(boss, 'roar', world, events);
      }
      if (boss.act) {
        stepAct(boss, dt, world, events);
        break;
      }
      const pace = 1 + 0.25 * boss.phase;
      if (dist > R.swipeRange * 0.75) {
        const step = Math.min(R.pursuitSpeed * pace * dt, dist - R.swipeRange * 0.75);
        boss.x += (vx / dist) * step;
        boss.z += (vz / dist) * step;
        clampToArena(boss, arena);
      }
      if (dist <= R.swipeRange && boss.swipeCd <= 0) {
        boss.swipeCd = R.swipeCooldown / pace;
        events.push({ type: 'swipe', damage: R.swipeDamage });
      } else if (boss.actCd <= 0 && R.acts.length) {
        const id = pickAct(boss, dist);
        // never start an act that would run into the next charge
        if (id && boss.timer > ACTS[id].windup + 0.5) startAct(boss, id, world, events);
      }
      if (boss.timer <= 0) {
        boss.state = 'tracking';
        boss.timer = R.trackTime * (1 - 0.15 * boss.phase);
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
        // last phase: a miss chains straight into a second, quicker charge
        if (was === 'recovery' && boss.phase >= 2 && !boss.chained) {
          boss.chained = true;
          boss.state = 'tracking';
          boss.timer = R.trackTime * 0.6;
          boss.lane = makeLane(boss, arena, false);
          events.push({ type: 'chain' });
          events.push({ type: 'track' });
          break;
        }
        boss.chained = false;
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

function pickAct(boss, dist) {
  const acts = boss.rules.acts.filter((id) => id !== 'roar' || boss.phase >= 1);
  if (!acts.length) return null;
  // the right tool for the range first: slam when you are close, hurl when you keep away
  if (dist < 6 && acts.includes('slam') && boss.lastAct !== 'slam') return 'slam';
  if (dist > 10 && acts.includes('hurl') && boss.lastAct !== 'hurl') return 'hurl';
  let id = acts[boss.actIdx++ % acts.length];
  if (id === boss.lastAct && acts.length > 1) id = acts[boss.actIdx++ % acts.length];
  return id;
}

function clampPoint(p, arena, m = 1) {
  return { x: Math.max(arena.minX + m, Math.min(arena.maxX - m, p.x)), z: Math.max(arena.minZ + m, Math.min(arena.maxZ - m, p.z)) };
}

function startAct(boss, id, world, events) {
  const A = ACTS[id];
  const { player, arena } = world;
  const act = { id, t: A.windup };
  if (id === 'hurl') {
    // lead the target: aim at where you will be when it lands
    const lead = (A.windup + A.flight) * A.lead * 0.5;
    act.target = clampPoint({ x: player.x + (player.vx || 0) * lead, z: player.z + (player.vz || 0) * lead }, arena);
  } else if (id === 'roots') {
    const dx = player.x - boss.x;
    const dz = player.z - boss.z;
    const d = Math.hypot(dx, dz) || 1;
    const px = -dz / d;
    const pz = dx / d;
    const spots = [
      { x: player.x, z: player.z },
      { x: player.x + px * A.spread, z: player.z + pz * A.spread },
      { x: player.x - px * A.spread, z: player.z - pz * A.spread },
    ];
    if (boss.phase >= 1) spots.push({ x: player.x + (dx / d) * A.spread, z: player.z + (dz / d) * A.spread });
    act.spots = spots.map((p) => clampPoint(p, arena));
  }
  boss.act = act;
  boss.lastAct = id;
  boss.actCd = boss.rules.actCooldown[Math.min(boss.phase, boss.rules.actCooldown.length - 1)];
  boss.stats.acts += 1;
  events.push({ type: 'windup', id, time: A.windup, target: act.target, spots: act.spots });
}

function stepAct(boss, dt, world, events) {
  const act = boss.act;
  const A = ACTS[act.id];
  act.t -= dt;
  if (act.t > 0) return;
  boss.act = null;
  switch (act.id) {
    case 'slam':
      events.push({ type: 'slam', x: boss.x, z: boss.z, rings: boss.phase >= 2 ? 2 : 1, speed: A.ringSpeed, max: A.ringMax, width: A.ringWidth, damage: A.damage });
      break;
    case 'hurl':
      events.push({ type: 'hurl', from: { x: boss.x, z: boss.z }, to: act.target, flight: A.flight, radius: A.radius, damage: A.damage });
      break;
    case 'roots':
      events.push({ type: 'roots', spots: act.spots, delay: A.delay, radius: A.radius, damage: A.damage });
      break;
    case 'roar':
      events.push({ type: 'roar', count: A.base + A.perPhase * boss.phase });
      break;
    default:
      break;
  }
}

// Slam shockwave: a ring rolling out along the floor. It hits once, and only
// if you are on the ground as its edge passes you, so a jump clears it.
export function createRing(x, z, { speed, max, width, damage, delay = 0 }) {
  return { x, z, r: 0, speed, max, width, damage, delay, done: false, hit: false };
}

// player: { x, z, airborne }. Returns true on the step it hits.
export function stepRing(ring, dt, player) {
  if (ring.done) return false;
  if (ring.delay > 0) {
    ring.delay -= dt;
    return false;
  }
  const before = ring.r;
  ring.r += ring.speed * dt;
  if (ring.r >= ring.max) ring.done = true;
  if (ring.hit || player.airborne) return false;
  const d = Math.hypot(player.x - ring.x, player.z - ring.z);
  const half = ring.width / 2;
  if (d >= before - half && d <= ring.r + half) {
    ring.hit = true;
    return true;
  }
  return false;
}

export function inBlast(x, z, center, radius) {
  return Math.hypot(x - center.x, z - center.z) <= radius;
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
    boss.act = null;
    boss.lane = null;
    boss.hits = 0;
    return { damage, killed: true };
  }
  return { damage, killed: false };
}
