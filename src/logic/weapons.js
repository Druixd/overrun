// Guns, tonic machines (perks) and the stat math that combines gun cards,
// tonics and level-up cards into the numbers the game fires with.

import { gunCardMods } from './cards.js';

// rps is the sustained rate the stat sheet shows. Burst guns also carry the
// cyclic rate inside a burst (burstRate); the rotary spins up from spinFloor
// of its rate over spinUp seconds. scope: ADS switches to the full-screen
// scope. breech/shotgun pick the reload animation in the viewmodel.
export const WEAPONS = {
  // sidearms
  hornet: { id: 'hornet', name: 'Hornet', kind: 'Pistol', damage: 30, rps: 5.5, auto: false, mag: 10, reserve: 70, reload: 1.3, spread: 0.012, pellets: 1, pierce: 0, head: 2.4, wallCost: 500, color: '#c9c9c9' },
  magpie: { id: 'magpie', name: 'Magpie', kind: 'Machine Pistol', damage: 17, rps: 16, auto: true, mag: 24, reserve: 168, reload: 1.6, spread: 0.036, pellets: 1, pierce: 0, head: 1.8, wallCost: 750, color: '#9fb4c8' },
  kestrel: { id: 'kestrel', name: 'Kestrel', kind: 'Revolver', damage: 75, rps: 2.2, auto: false, mag: 6, reserve: 48, reload: 2.4, spread: 0.005, pellets: 1, pierce: 1, head: 3.0, wallCost: 900, breech: true, color: '#d8b46a' },
  // close quarters
  wasp: { id: 'wasp', name: 'Wasp', kind: 'SMG', damage: 24, rps: 12, auto: true, mag: 32, reserve: 192, reload: 1.9, spread: 0.03, pellets: 1, pierce: 0, head: 2.0, wallCost: 1000, color: '#ffd24f' },
  mule: { id: 'mule', name: 'Mule', kind: 'Shotgun', damage: 20, rps: 1.3, auto: false, mag: 6, reserve: 42, reload: 2.3, spread: 0.085, pellets: 8, pierce: 0, head: 1.6, wallCost: 1250, knockback: 1, color: '#ff7a3a' },
  ox: { id: 'ox', name: 'Ox', kind: 'Double Barrel', damage: 24, rps: 2.4, auto: false, mag: 2, reserve: 40, reload: 1.9, spread: 0.12, pellets: 10, pierce: 0, head: 1.5, wallCost: 1000, knockback: 1.5, breech: true, color: '#c8643a' },
  // rifles
  hound: { id: 'hound', name: 'Hound', kind: 'Assault Rifle', damage: 33, rps: 9, auto: true, mag: 30, reserve: 210, reload: 2.1, spread: 0.02, pellets: 1, pierce: 0, head: 2.2, wallCost: 1400, color: '#8ac46a' },
  shrike: { id: 'shrike', name: 'Shrike', kind: 'Burst Rifle', damage: 40, rps: 6.6, burst: 3, burstRate: 15, auto: false, mag: 30, reserve: 180, reload: 2.0, spread: 0.008, pellets: 1, pierce: 0, head: 2.5, wallCost: 1300, color: '#6ad0ff' },
  heron: { id: 'heron', name: 'Heron', kind: 'Marksman Rifle', damage: 64, rps: 4, auto: false, mag: 15, reserve: 90, reload: 2.3, spread: 0.004, pellets: 1, pierce: 1, head: 2.6, wallCost: 1750, color: '#a8e0ff' },
  longreach: { id: 'longreach', name: 'Longreach', kind: 'Rifle', damage: 110, rps: 2.2, auto: false, mag: 8, reserve: 56, reload: 2.2, spread: 0.002, pellets: 1, pierce: 1, head: 3.0, wallCost: 1500, scope: true, color: '#5dd6ff' },
  // crate only
  sawtooth: { id: 'sawtooth', name: 'Sawtooth', kind: 'LMG', damage: 34, rps: 10, auto: true, mag: 75, reserve: 300, reload: 3.4, spread: 0.04, pellets: 1, pierce: 0, head: 2.0, crate: true, color: '#b04cff' },
  ram: { id: 'ram', name: 'Ram', kind: 'Auto Shotgun', damage: 13, rps: 3.6, auto: true, mag: 10, reserve: 60, reload: 2.8, spread: 0.095, pellets: 8, pierce: 0, head: 1.4, knockback: 0.5, crate: true, color: '#ff5a5a' },
  gale: { id: 'gale', name: 'Gale', kind: 'PDW', damage: 21, rps: 15, auto: true, mag: 50, reserve: 250, reload: 2.2, spread: 0.028, pellets: 1, pierce: 1, head: 1.9, crate: true, color: '#5dffd8' },
  anvil: { id: 'anvil', name: 'Anvil', kind: 'Anti-Materiel', damage: 340, rps: 0.8, auto: false, mag: 5, reserve: 30, reload: 3.4, spread: 0.001, pellets: 1, pierce: 3, head: 2.2, knockback: 2, scope: true, crate: true, color: '#e0e0e0' },
  hailstorm: { id: 'hailstorm', name: 'Hailstorm', kind: 'Rotary', damage: 20, rps: 20, spinUp: 0.45, spinFloor: 0.3, auto: true, mag: 160, reserve: 480, reload: 4.6, spread: 0.05, pellets: 1, pierce: 0, head: 1.8, crate: true, color: '#ffb02e' },
  thumper: { id: 'thumper', name: 'Thumper', kind: 'Launcher', damage: 220, rps: 1.2, auto: false, mag: 4, reserve: 24, reload: 2.8, spread: 0.004, pellets: 1, pierce: 0, head: 1.0, explosive: 3.6, crate: true, unlock: 'gun:thumper', color: '#5dff9c' },
};

// Every gun that hangs on a wall, cheapest first. Crate-only guns stay out.
export const WALL_GUNS = Object.values(WEAPONS).filter((w) => !w.crate).sort((a, b) => a.wallCost - b.wallCost).map((w) => w.id);
export const START_GUN = 'hornet';
export const MAX_GUN_SLOTS = 3;
export const CRATE_COST = 950;

export function cratePool(unlocks = [], held = []) {
  const u = new Set(unlocks);
  const h = new Set(held);
  return Object.values(WEAPONS)
    .filter((w) => w.id !== 'hornet')
    .filter((w) => !w.unlock || u.has(w.unlock))
    .filter((w) => !h.has(w.id))
    .map((w) => w.id);
}

export const PERKS = {
  quickdraw: { id: 'quickdraw', name: 'Quickdraw Tonic', text: '+6% fire rate', base: 1500, color: '#ff4f4f' },
  ironhide: { id: 'ironhide', name: 'Ironhide Tonic', text: '+25 max health', base: 2000, color: '#4f9cff' },
  slipstream: { id: 'slipstream', name: 'Slipstream Tonic', text: '+10% reload speed, +4% move speed', base: 1500, color: '#5dff9c' },
};
export const PERK_IDS = Object.keys(PERKS);
export const MAX_PERK_STACKS = 4;

export function perkCost(perkId, stacks) {
  return PERKS[perkId].base + 750 * stacks;
}

export function wallAmmoCost(weaponId) {
  return Math.round(WEAPONS[weaponId].wallCost / 2);
}

// Final numbers for one gun. `gun` is { id, cards: [...], element }.
export function computeGunStats(gun, perks = {}, build = {}) {
  const base = WEAPONS[gun.id];
  const m = gunCardMods(gun.cards || []);
  const b = { damage: 0, head: 0, fireRate: 0, reload: 0, reserve: 0, pierce: 0, ...build };
  const quick = perks.quickdraw || 0;
  const slip = perks.slipstream || 0;
  return {
    id: base.id,
    name: base.name,
    kind: base.kind,
    auto: base.auto,
    burst: base.burst || 0,
    burstRate: base.burstRate ? base.burstRate * Math.max(0.2, 1 + m.fireRate) * (1 + 0.06 * quick) * (1 + b.fireRate) : 0,
    spinUp: base.spinUp || 0,
    spinFloor: base.spinFloor ?? 1,
    scope: !!base.scope,
    pellets: base.pellets,
    explosive: base.explosive || 0,
    damage: base.damage * (1 + m.damage) * (1 + b.damage),
    head: base.head * (1 + m.head) * (1 + b.head),
    rps: base.rps * Math.max(0.2, 1 + m.fireRate) * (1 + 0.06 * quick) * (1 + b.fireRate),
    mag: Math.max(1, Math.round(base.mag * (1 + m.mag))),
    reserve: Math.max(0, Math.round(base.reserve * (1 + m.reserve) * (1 + b.reserve))),
    reload: base.reload / ((1 + m.reload) * (1 + 0.1 * slip) * (1 + b.reload)),
    spread: base.spread * Math.max(0.1, 1 + m.spread),
    pierce: base.pierce + m.pierce + b.pierce,
    // damage multiplier for every target after the first one a bullet passes through
    collateral: 0.7 * (1 + m.collateral),
    knockback: (base.knockback || 0) + m.knockback,
    element: gun.element || null,
  };
}

export const BASE_MAX_HP = 100;
export const BASE_MELEE = 150;

export function computePlayerStats(perks = {}, build = {}) {
  const b = { maxHp: 0, move: 0, regenDelay: 0, melee: 0, meleeMult: 0, meleeSpeed: 0, points: 0, ...build };
  return {
    maxHp: BASE_MAX_HP + 25 * (perks.ironhide || 0) + b.maxHp,
    move: 1 + 0.04 * (perks.slipstream || 0) + b.move,
    regenDelay: Math.max(1.2, 4 * (1 + b.regenDelay)),
    meleeDamage: BASE_MELEE * (1 + b.melee) * (1 + b.meleeMult),
    meleeCooldown: 0.65 / (1 + b.meleeSpeed),
    pointsMult: 1 + b.points,
  };
}

// The numbers players see. DPS counts every pellet and assumes every shot lands.
export function gunSheet(st) {
  return {
    damage: st.damage * (st.pellets || 1),
    rps: st.rps,
    dps: st.damage * (st.pellets || 1) * st.rps,
    mag: st.mag,
    reload: st.reload,
    pierce: st.pierce,
    head: st.head,
  };
}

export function playerSheet(ps) {
  return { maxHp: ps.maxHp, move: ps.move, melee: ps.meleeDamage };
}

export const SHEET_LABELS = {
  damage: { label: 'DMG', fmt: (v) => v.toFixed(0) },
  rps: { label: 'ROF', fmt: (v) => v.toFixed(1) + '/s' },
  dps: { label: 'DPS', fmt: (v) => v.toFixed(0) },
  mag: { label: 'MAG', fmt: (v) => String(v) },
  reload: { label: 'RLD', fmt: (v) => v.toFixed(2) + 's', lowerIsBetter: true },
  pierce: { label: 'PIERCE', fmt: (v) => String(v) },
  head: { label: 'HEAD', fmt: (v) => 'x' + v.toFixed(1) },
  maxHp: { label: 'HP', fmt: (v) => v.toFixed(0) },
  move: { label: 'MOVE', fmt: (v) => Math.round(v * 100) + '%' },
  melee: { label: 'MELEE', fmt: (v) => v.toFixed(0) },
};

// Rows that changed between two sheets, with direction for colouring.
export function diffSheets(before, after) {
  const rows = [];
  for (const key of Object.keys(after)) {
    const a = before[key];
    const b = after[key];
    if (a === undefined || Math.abs(b - a) < 1e-6) continue;
    const lower = SHEET_LABELS[key]?.lowerIsBetter;
    rows.push({ key, before: a, after: b, better: lower ? b < a : b > a });
  }
  return rows;
}
