// Recoil: per-gun profiles and the damped springs that drive the viewmodel
// kick and the camera punch. Each shot snaps the values out (so every shot is
// visible), the springs pull them back, automatic fire stacks up to a cap, and
// aiming down sights scales it down without removing it. Pure and tested.

// kick: metres back; pitch/roll/yaw: radians on the viewmodel; climb: extra
// pitch per shot during sustained fire, capped by climbCap; cam: camera pitch
// punch; camYaw: random camera yaw jitter; shake: screen trauma; k/d: spring
// stiffness and damping (higher k = snappier return).
export const RECOIL_PROFILES = {
  hornet: { kick: 0.06, pitch: 0.16, roll: 0.05, yaw: 0.03, climb: 0, climbCap: 0, cam: 0.018, camYaw: 0.006, shake: 0.05, k: 260, d: 22 },
  wasp: { kick: 0.028, pitch: 0.05, roll: 0.035, yaw: 0.03, climb: 0.018, climbCap: 0.16, cam: 0.008, camYaw: 0.006, shake: 0.035, k: 320, d: 24 },
  mule: { kick: 0.14, pitch: 0.34, roll: 0.12, yaw: 0.05, climb: 0, climbCap: 0, cam: 0.05, camYaw: 0.012, shake: 0.16, k: 130, d: 14 },
  longreach: { kick: 0.12, pitch: 0.26, roll: 0.06, yaw: 0.03, climb: 0, climbCap: 0, cam: 0.04, camYaw: 0.008, shake: 0.12, k: 140, d: 14 },
  sawtooth: { kick: 0.035, pitch: 0.06, roll: 0.05, yaw: 0.04, climb: 0.014, climbCap: 0.2, cam: 0.009, camYaw: 0.008, shake: 0.045, k: 300, d: 24 },
  thumper: { kick: 0.13, pitch: 0.3, roll: 0.08, yaw: 0.03, climb: 0, climbCap: 0, cam: 0.045, camYaw: 0.01, shake: 0.14, k: 120, d: 13 },
  magpie: { kick: 0.022, pitch: 0.06, roll: 0.06, yaw: 0.05, climb: 0.02, climbCap: 0.18, cam: 0.007, camYaw: 0.008, shake: 0.03, k: 340, d: 24 },
  kestrel: { kick: 0.09, pitch: 0.4, roll: 0.1, yaw: 0.04, climb: 0, climbCap: 0, cam: 0.04, camYaw: 0.01, shake: 0.11, k: 150, d: 14 },
  ox: { kick: 0.16, pitch: 0.4, roll: 0.14, yaw: 0.06, climb: 0, climbCap: 0, cam: 0.06, camYaw: 0.014, shake: 0.2, k: 120, d: 13 },
  hound: { kick: 0.04, pitch: 0.08, roll: 0.04, yaw: 0.03, climb: 0.016, climbCap: 0.2, cam: 0.011, camYaw: 0.007, shake: 0.05, k: 290, d: 23 },
  shrike: { kick: 0.045, pitch: 0.09, roll: 0.03, yaw: 0.02, climb: 0.02, climbCap: 0.12, cam: 0.012, camYaw: 0.005, shake: 0.05, k: 300, d: 24 },
  heron: { kick: 0.08, pitch: 0.18, roll: 0.05, yaw: 0.025, climb: 0.01, climbCap: 0.1, cam: 0.025, camYaw: 0.006, shake: 0.08, k: 200, d: 18 },
  ram: { kick: 0.09, pitch: 0.2, roll: 0.09, yaw: 0.05, climb: 0.02, climbCap: 0.22, cam: 0.03, camYaw: 0.012, shake: 0.12, k: 200, d: 18 },
  gale: { kick: 0.024, pitch: 0.05, roll: 0.03, yaw: 0.03, climb: 0.012, climbCap: 0.14, cam: 0.007, camYaw: 0.006, shake: 0.03, k: 330, d: 24 },
  anvil: { kick: 0.2, pitch: 0.5, roll: 0.1, yaw: 0.04, climb: 0, climbCap: 0, cam: 0.09, camYaw: 0.015, shake: 0.26, k: 100, d: 12 },
  hailstorm: { kick: 0.02, pitch: 0.035, roll: 0.05, yaw: 0.05, climb: 0.01, climbCap: 0.22, cam: 0.006, camYaw: 0.009, shake: 0.04, k: 360, d: 26 },
};

const CAP = { kick: 0.2, pitch: 0.55, roll: 0.25, yaw: 0.12, cam: 0.12 };

// Forge cards change the feel: heavier hits kick harder, faster guns kick
// less per shot but stack more.
export function recoilProfile(gunId, stats = null, base = null) {
  const p = { ...(RECOIL_PROFILES[gunId] || RECOIL_PROFILES.hornet) };
  if (stats && base) {
    const dmg = Math.sqrt(Math.max(0.3, stats.damage / base.damage));
    const rate = Math.pow(Math.max(0.3, base.rps / stats.rps), 0.4);
    const k = dmg * rate;
    p.kick *= k;
    p.pitch *= k;
    p.cam *= k;
    p.shake *= Math.min(1.6, dmg);
    if (p.climb) p.climb *= 1 / rate;
  }
  return p;
}

function spring(k, d) {
  return { v: 0, vel: 0, k, d };
}

export function createRecoil() {
  return {
    z: spring(260, 22), pitch: spring(260, 22), roll: spring(220, 18), yaw: spring(220, 18),
    camPitch: spring(160, 18), camYaw: spring(160, 18),
    climb: 0, sinceShot: 1,
  };
}

// rand() in [0, 1); adsK in [0, 1] (1 = fully aimed)
export function fireRecoil(r, profile, rand = Math.random, adsK = 0) {
  const m = 1 - 0.55 * adsK; // aiming tames recoil, never removes it
  const jit = () => 0.8 + rand() * 0.4;
  const sign = () => (rand() < 0.5 ? -1 : 1);
  for (const key of ['z', 'pitch', 'roll', 'yaw']) {
    r[key].k = profile.k;
    r[key].d = profile.d;
  }
  r.z.v = Math.min(CAP.kick, r.z.v + profile.kick * m * jit());
  r.pitch.v = Math.min(CAP.pitch, r.pitch.v + profile.pitch * m * jit());
  r.roll.v = Math.max(-CAP.roll, Math.min(CAP.roll, r.roll.v + profile.roll * m * sign() * jit()));
  r.yaw.v = Math.max(-CAP.yaw, Math.min(CAP.yaw, r.yaw.v + profile.yaw * m * sign() * jit()));
  r.camPitch.v = Math.min(CAP.cam, r.camPitch.v + profile.cam * m * jit());
  r.camYaw.v += profile.camYaw * m * sign() * jit();
  if (profile.climb) r.climb = Math.min(profile.climbCap, r.climb + profile.climb * m);
  r.sinceShot = 0;
}

function step(s, dt) {
  const a = -s.k * s.v - s.d * s.vel;
  s.vel += a * dt;
  s.v += s.vel * dt;
}

export function stepRecoil(r, dt) {
  // sub-step for stability at low frame rates
  const n = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / n;
  for (let i = 0; i < n; i++) for (const key of ['z', 'pitch', 'roll', 'yaw', 'camPitch', 'camYaw']) step(r[key], h);
  r.sinceShot += dt;
  // a spray's climb settles once you stop
  if (r.sinceShot > 0.12) r.climb = Math.max(0, r.climb - dt * 0.9);
  return {
    z: r.z.v,
    pitch: r.pitch.v + r.climb,
    roll: r.roll.v,
    yaw: r.yaw.v,
    camPitch: r.camPitch.v + r.climb * 0.25,
    camYaw: r.camYaw.v,
  };
}

// ------------------------------------------------------------- aim recoil
// The springs above are what you see. This is where the next bullet goes:
// every shot moves the view itself, so recoil has to be fought with the mouse.
//   v      vertical climb per shot (radians)
//   h      horizontal size per shot; sway (0..1) is how much of it follows the
//          gun's fixed side-to-side pattern rather than random wobble
//   bias   steady drift to one side (-1 left .. 1 right, in units of h)
//   first  first shot of a spray (1 = same as the rest)
//   ramp   extra climb per shot in a spray, for rampShots shots
//   recover how much of the climb pulls back on its own once you stop
//   delay  seconds after the last shot before that pull starts; rate its speed
//   reset  seconds without firing before the spray pattern starts over
// Aiming down sights cuts vertical by adsV and horizontal by adsH (fractions
// removed); it never cancels recoil.
const AIM_DEFAULT = { v: 0.015, h: 0.006, sway: 0.5, phase: 0, bias: 0, first: 1, ramp: 0, rampShots: 0, recover: 0.7, delay: 0.1, rate: 6, reset: 0.3, adsV: 0.35, adsH: 0.45 };
export const AIM_PROFILES = {
  hornet: { v: 0.018, h: 0.006, recover: 0.8 },
  magpie: { v: 0.009, h: 0.011, sway: 0.3, bias: 0.4, ramp: 0.04, rampShots: 12, recover: 0.6, phase: 1.2 },
  kestrel: { v: 0.045, h: 0.008, recover: 0.85, delay: 0.08, rate: 7 },
  wasp: { v: 0.008, h: 0.006, sway: 0.6, bias: -0.3, ramp: 0.05, rampShots: 10, recover: 0.55 },
  mule: { v: 0.05, h: 0.012, recover: 0.8, rate: 6 },
  ox: { v: 0.055, h: 0.015, recover: 0.75 },
  hound: { v: 0.011, h: 0.007, sway: 0.7, bias: 0.35, ramp: 0.04, rampShots: 12, recover: 0.5, phase: 0.6 },
  shrike: { v: 0.01, h: 0.004, first: 0.6, ramp: 0.1, rampShots: 3, recover: 0.75, reset: 0.25 },
  heron: { v: 0.02, h: 0.006, ramp: 0.05, rampShots: 6, recover: 0.65 },
  longreach: { v: 0.04, h: 0.006, recover: 0.85 },
  sawtooth: { v: 0.01, h: 0.009, sway: 0.5, bias: -0.4, ramp: 0.03, rampShots: 20, recover: 0.45, phase: 2.1 },
  ram: { v: 0.028, h: 0.014, ramp: 0.05, rampShots: 6, recover: 0.6 },
  gale: { v: 0.007, h: 0.007, sway: 0.4, recover: 0.6, phase: 1.7 },
  anvil: { v: 0.09, h: 0.015, recover: 0.8, rate: 4, delay: 0.15 },
  hailstorm: { v: 0.006, h: 0.011, sway: 0.8, bias: 0.5, ramp: 0.03, rampShots: 30, recover: 0.4, phase: 0.3 },
  thumper: { v: 0.04, h: 0.01, recover: 0.9 },
};

// Heavier Forge builds climb harder, like the visual kick.
export function aimProfile(gunId, stats = null, base = null) {
  const p = { ...AIM_DEFAULT, ...(AIM_PROFILES[gunId] || AIM_PROFILES.hornet) };
  if (stats && base) {
    const dmg = Math.sqrt(Math.max(0.3, stats.damage / base.damage));
    p.v *= dmg;
    p.h *= dmg;
  }
  return p;
}

export function createAim() {
  return { pendP: 0, pendY: 0, owedP: 0, owedY: 0, shots: 0, since: 10 };
}

// One shot. Adds the kick to apply (over a few frames) and records how much
// of it will pull back by itself.
export function fireAim(a, p, rand = Math.random, adsK = 0) {
  if (a.since > p.reset) a.shots = 0;
  const n = a.shots;
  const first = n === 0 ? p.first : 1;
  const ramp = 1 + Math.min(n, p.rampShots) * p.ramp;
  const mv = 1 - p.adsV * adsK;
  const mh = 1 - p.adsH * adsK;
  const v = p.v * first * ramp * mv * (0.9 + rand() * 0.2);
  const pattern = Math.sin(n * 0.9 + p.phase);
  const wobble = (rand() - 0.5) * 2;
  const h = p.h * (pattern * p.sway + wobble * (1 - p.sway) + p.bias) * mh;
  a.pendP += v;
  a.pendY += h;
  a.owedP += v * p.recover;
  a.owedY += h * p.recover;
  a.shots = n + 1;
  a.since = 0;
  return { v, h };
}

// Advance by dt. mousePitch is the player's own pitch change this frame
// (negative = pulling down): pulling against the climb pays it off, so the
// automatic pull-back never drags the view below where you corrected to.
// Returns the pitch and yaw to add to the view.
export function stepAim(a, p, dt, mousePitch = 0) {
  const k = Math.min(1, dt / 0.035);
  const dP = a.pendP * k;
  const dY = a.pendY * k;
  a.pendP -= dP;
  a.pendY -= dY;
  if (mousePitch < 0 && a.owedP > 0) a.owedP = Math.max(0, a.owedP + mousePitch);
  a.since += dt;
  let rP = 0;
  let rY = 0;
  if (a.since > p.delay) {
    const r = Math.min(1, dt * p.rate);
    rP = a.owedP * r;
    rY = a.owedY * r;
    a.owedP -= rP;
    a.owedY -= rY;
  }
  return { pitch: dP - rP, yaw: dY - rY };
}
