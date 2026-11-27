// Which stations get an on-screen marker this frame. Pure, so it is tested.
//
// Rules:
// - Key stations (the Forge, the crate, the active altar) always show while
//   they're within KEY_RANGE.
// - Lockers and tonics show the nearest NEAREST_PER_KIND of each kind
//   (each tonic flavour counts as its own kind) within RANGE.
// - Wall guns show only the nearest GUNS_SHOWN within GUN_RANGE, so a wing
//   lined with boards doesn't fill the screen.
// - Nothing shows inside HIDE_NEAR metres: the use prompt takes over there.

export const HIDE_NEAR = 3;
export const RANGE = 45;
export const KEY_RANGE = 80;
export const GUN_RANGE = 18;
export const GUNS_SHOWN = 2;
export const NEAREST_PER_KIND = 1;

// items: [{ kind, group?, x, z, key? }]; returns the chosen items, each with its distance d
export function pickMarkers(items, px, pz) {
  const withD = items.map((it) => ({ ...it, d: Math.hypot(it.x - px, it.z - pz) }))
    .filter((it) => it.d >= HIDE_NEAR)
    .sort((a, b) => a.d - b.d);
  const out = [];
  const perGroup = new Map();
  let guns = 0;
  for (const it of withD) {
    if (it.key) {
      if (it.d <= KEY_RANGE) out.push(it);
      continue;
    }
    if (it.kind === 'gun') {
      if (guns < GUNS_SHOWN && it.d <= GUN_RANGE) {
        out.push(it);
        guns += 1;
      }
      continue;
    }
    const g = it.group || it.kind;
    const n = perGroup.get(g) || 0;
    if (n < NEAREST_PER_KIND && it.d <= RANGE) {
      out.push(it);
      perGroup.set(g, n + 1);
    }
  }
  return out;
}
