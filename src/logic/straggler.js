// Straggler rule: a zombie that has made no progress toward you for a while
// (stuck on cover, wedged behind props, left behind by a long sprint) re-enters
// somewhere near you, so a round can never stall on one lost body.
// Progress is measured in windows: each window it must close at least GAIN
// metres, or already be close. Out of sight it gets HIDDEN_STRIKES windows,
// in sight more, so you rarely see one vanish.

export const WINDOW = 4;
export const GAIN = 1.5;
export const NEAR = 6;
export const HIDDEN_STRIKES = 3;
export const SEEN_STRIKES = 5;

export function createStraggler() {
  return { t: 0, startD: null, strikes: 0 };
}

// Returns true when the zombie should be relocated now.
export function stepStraggler(s, dist, dt, { seen = false, busy = false } = {}) {
  if (busy || dist < NEAR) {
    s.t = 0;
    s.startD = null;
    s.strikes = 0;
    return false;
  }
  if (s.startD === null) s.startD = dist;
  s.t += dt;
  if (s.t < WINDOW) return false;
  s.strikes = s.startD - dist >= GAIN ? 0 : s.strikes + 1;
  s.t = 0;
  s.startD = dist;
  if (s.strikes >= (seen ? SEEN_STRIKES : HIDDEN_STRIKES)) {
    s.strikes = 0;
    s.startD = null;
    return true;
  }
  return false;
}
