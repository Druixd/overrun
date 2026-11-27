// Pacing: mid-round events, how the round escalates, and where the next
// zombie comes in. Pure and seeded.

export const EVENTS = {
  supply: { id: 'supply', name: 'Supply drop', short: 'Max ammo and a patch-up, if you can reach it' },
  surge: { id: 'surge', name: 'Power surge', short: 'Lights go red, the horde runs, points double for 12 s', duration: 12 },
  elite: { id: 'elite', name: 'Brute', short: 'One huge, slow, armoured zombie joins the round' },
};

// At most one event per round, from round 2. `at` is the share of the round's
// zombies that must be dead before it fires.
export function planRoundEvent(rng, round) {
  if (round < 2) return null;
  if (!rng.chance(Math.min(0.75, 0.35 + 0.06 * round))) return null;
  const options = [{ id: 'supply', w: 1 }];
  if (round >= 3) options.push({ id: 'surge', w: 1 });
  if (round >= 4) options.push({ id: 'elite', w: 1.2 });
  const pick = rng.weighted(options, (o) => o.w);
  return { type: pick.id, at: rng.float(0.3, 0.6), fired: false };
}

// How hard the round looks and sounds. Level 0-3 drives music layers; red
// tints fog and key lights; flicker makes lamps stutter.
export function escalation(round) {
  const k = Math.max(0, Math.min(1, (round - 1) / 14));
  return {
    level: round >= 12 ? 3 : round >= 8 ? 2 : round >= 4 ? 1 : 0,
    red: k,
    fog: 0.016 + 0.01 * k,
    flicker: Math.min(0.6, 0.05 + 0.04 * round),
    lightBoost: 1 + 0.35 * k,
  };
}

// Choose a spawn point. Never close and in plain view; prefer points that
// are nearby but out of sight, in rooms you can reach.
// ctx: { px, pz, fx, fz (view direction, unit), reachable(p), visible(p) }
export function chooseSpawnPoint(rng, points, ctx, kinds = null) {
  const scored = [];
  for (const p of points) {
    if (kinds && !kinds.includes(p.kind)) continue;
    if (!ctx.reachable(p)) continue;
    const dx = p.x - ctx.px;
    const dz = p.z - ctx.pz;
    const d = Math.hypot(dx, dz);
    if (d < 7) continue;
    const ahead = d > 0 ? (dx * ctx.fx + dz * ctx.fz) / d : 1;
    const seen = ahead > 0.55 && ctx.visible(p);
    if (seen && d < 18) continue;
    let w = 1 / (1 + Math.max(0, d - 10) / 7);
    if (seen) w *= 0.25;
    if (d > 40) w *= 0.3;
    scored.push({ p, w });
  }
  if (!scored.length) return null;
  return rng.weighted(scored, (s) => s.w).p;
}
