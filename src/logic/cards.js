// Cards: per-gun upgrade cards (bought at the Forge) and between-round
// level-up cards. You choose each gun's upgrade yourself.

export const GUN_CARDS = {
  hollow: { id: 'hollow', name: 'Hollow Point', text: '+35% damage, +40% headshot damage', mods: { damage: 0.35, head: 0.4 } },
  hairtrigger: { id: 'hairtrigger', name: 'Hair Trigger', text: '+25% fire rate, -35% magazine', mods: { fireRate: 0.25, mag: -0.35 } },
  through: { id: 'through', name: 'Through-and-Through', text: '+1 pierce, +50% damage to every enemy behind the first', mods: { pierce: 1, collateral: 0.5 } },
  drum: { id: 'drum', name: 'Drum Feed', text: '+40% magazine, +40% reload speed, +25% reserve', mods: { mag: 0.4, reload: 0.4, reserve: 0.25 } },
  choke: { id: 'choke', name: 'Tight Choke', text: '-40% spread, +15% damage', mods: { spread: -0.4, damage: 0.15 } },
  slug: { id: 'slug', name: 'Heavy Slug', text: '+60% damage, -20% fire rate, hits knock back', mods: { damage: 0.6, fireRate: -0.2, knockback: 1 } },
};

export const ELEMENT_CARDS = {
  shock: { id: 'shock', name: 'Arc Coil', element: 'shock', text: 'Every hit jumps to the 2 nearest enemies within 6 m for 40% of its damage. Good in crowds.' },
  fire: { id: 'fire', name: 'Cinder Core', element: 'fire', text: 'Every hit sets the target alight: 35% of the hit\'s damage each second for 3 s. Works on bosses.' },
};

// The numbers behind the two elements; combat, burning and the Forge preview
// all read these.
export const ELEMENT_RULES = {
  shock: { targets: 2, range: 6, frac: 0.4 },
  fire: { frac: 0.35, duration: 3, tick: 0.5 },
};

// What a burning target takes from one hit: the burn keeps the strongest dps
// it has seen, so faster or multi-pellet guns refresh it rather than stack it.
export function burnFrom(hitDamage, current = null) {
  const r = ELEMENT_RULES.fire;
  return { t: r.duration, dps: Math.max(current?.dps || 0, hitDamage * r.frac), tick: r.tick };
}

// Stat rows for an element card on a given gun (per pellet for shotguns),
// shown in the Forge the same way stat cards show deltas.
export function elementRows(element, stats) {
  const per = stats.damage;
  const rows = [];
  if (element === 'shock') {
    const r = ELEMENT_RULES.shock;
    rows.push(['Jumps to', `${r.targets} enemies`], ['Jump range', `${r.range} m`], ['Jump damage', `${Math.round(per * r.frac)} each`]);
  } else if (element === 'fire') {
    const r = ELEMENT_RULES.fire;
    const dps = Math.round(per * r.frac);
    rows.push(['Burn', `${dps}/s for ${r.duration} s`], ['Extra per hit', `+${Math.round(per * r.frac * r.duration)}`], ['Stacking', 'refreshes']);
  }
  if (stats.pellets > 1) rows.push(['Per', 'pellet']);
  return rows;
}

export const MAX_GUN_CARDS = 4;

export function forgeCost(cardsOnGun) {
  return 3000 + 1500 * cardsOnGun;
}

// What the Forge offers for one gun: up to 4 stat cards it doesn't have yet,
// plus both elements if it has no element. The game caches the offer until
// the player buys, so closing and reopening can't reroll it.
export function forgeOffer(rng, gun) {
  const owned = new Set(gun.cards);
  const pool = Object.keys(GUN_CARDS).filter((id) => !owned.has(id));
  const stat = rng.shuffle(pool).slice(0, 4).map((id) => GUN_CARDS[id]);
  const elements = gun.element ? [] : [ELEMENT_CARDS.shock, ELEMENT_CARDS.fire];
  return { stat, elements };
}

export function canForge(gun) {
  return gun.cards.length + (gun.element ? 1 : 0) < MAX_GUN_CARDS;
}

export function gunCardMods(cardIds) {
  const mods = { damage: 0, head: 0, fireRate: 0, mag: 0, reload: 0, reserve: 0, pierce: 0, collateral: 0, spread: 0, knockback: 0 };
  for (const id of cardIds) {
    const c = GUN_CARDS[id];
    if (!c) continue;
    for (const [k, v] of Object.entries(c.mods)) mods[k] += v;
  }
  return mods;
}

export const RARITIES = ['common', 'rare', 'epic', 'legendary'];
export const RARITY_WEIGHT = { common: 58, rare: 28, epic: 11, legendary: 3 };

export const LEVEL_CARDS = {
  quickhands: { id: 'quickhands', name: 'Quick Hands', rarity: 'common', text: '+8% reload speed', mods: { reload: 0.08 }, max: 5 },
  deeppockets: { id: 'deeppockets', name: 'Deep Pockets', rarity: 'common', text: '+20% reserve ammo', mods: { reserve: 0.2 }, max: 4 },
  thickskin: { id: 'thickskin', name: 'Thick Skin', rarity: 'common', text: '+20 max health', mods: { maxHp: 20 }, max: 5 },
  fleetfoot: { id: 'fleetfoot', name: 'Fleet Foot', rarity: 'common', text: '+6% move speed', mods: { move: 0.06 }, max: 4 },
  steadyaim: { id: 'steadyaim', name: 'Steady Aim', rarity: 'common', text: '+12% headshot damage', mods: { head: 0.12 }, max: 5 },
  scavenger: { id: 'scavenger', name: 'Scavenger', rarity: 'common', text: '+10% points from kills', mods: { points: 0.1 }, max: 4 },
  shinsplitter: { id: 'shinsplitter', name: 'Shin Splitter', rarity: 'rare', text: 'Legs break 8% sooner. More crawlers.', mods: { legBreak: 0.08, crawlerSpawn: 0.1 }, max: 3 },
  secondwind: { id: 'secondwind', name: 'Second Wind', rarity: 'rare', text: 'Health regen starts 40% sooner', mods: { regenDelay: -0.4 }, max: 2 },
  overpressure: { id: 'overpressure', name: 'Overpressure', rarity: 'rare', text: '+12% damage with every gun', mods: { damage: 0.12 }, max: 3 },
  ricochet: { id: 'ricochet', name: 'Ricochet', rarity: 'rare', text: '15% chance a hit bounces to the nearest enemy', mods: { ricochet: 0.15 }, max: 3 },
  cleaver: { id: 'cleaver', name: 'Cleaver', rarity: 'rare', text: '+100% melee damage', mods: { melee: 1 }, max: 3 },
  knuckles: { id: 'knuckles', name: 'Knuckle Duster', rarity: 'epic', text: '3x melee damage, 50% faster swings', mods: { meleeMult: 2, meleeSpeed: 0.5 }, max: 1 },
  chain: { id: 'chain', name: 'Chain Reaction', rarity: 'epic', text: 'Kills have a 20% chance to explode', mods: { explode: 0.2 }, max: 2, unlock: 'card:chain' },
  graveshift: { id: 'graveshift', name: 'Grave Shift', rarity: 'epic', text: '+1 pierce on every gun', mods: { pierce: 1 }, max: 1 },
  undertow: { id: 'undertow', name: 'Undertow', rarity: 'epic', text: 'Q throws a gravity well that drags in and crushes the horde (20 s cooldown)', mods: { ability: 1 }, max: 1, unlock: 'card:undertow' },
  bloodbank: { id: 'bloodbank', name: 'Bloodbank', rarity: 'legendary', text: 'Kills heal 4 health', mods: { lifesteal: 4 }, max: 2 },
  doubletap: { id: 'doubletap', name: 'Double Tap', rarity: 'legendary', text: '+35% fire rate with every gun', mods: { fireRate: 0.35 }, max: 1 },
  // movement: you start with sprint, jump and slide; the rest is earned
  secondleap: { id: 'secondleap', name: 'Second Leap', rarity: 'rare', move: true, text: 'Jump again in mid-air', mods: { doubleJump: 1 }, max: 1 },
  climber: { id: 'climber', name: 'Climber', rarity: 'common', move: true, text: 'Mantle onto ledges up to head height', mods: { mantle: 1 }, max: 1 },
  aircontrol: { id: 'aircontrol', name: 'Air Control', rarity: 'rare', move: true, text: 'Strafe in the air to gain speed; bunny hops keep momentum', mods: { airControl: 1 }, max: 1 },
  wallrunner: { id: 'wallrunner', name: 'Wallrunner', rarity: 'rare', move: true, text: 'Run along walls at speed and kick off them', mods: { wallRun: 1 }, max: 1 },
};

// Cards the daily outbreak can ban or feature: never unlockables.
export const BASE_LEVEL_CARD_IDS = Object.values(LEVEL_CARDS)
  .filter((c) => !c.unlock)
  .map((c) => c.id);

export function availableLevelCards({ owned = {}, unlocks = [], banned = [] } = {}) {
  const unlockSet = new Set(unlocks);
  const bannedSet = new Set(banned);
  return Object.values(LEVEL_CARDS).filter((c) => {
    if (bannedSet.has(c.id)) return false;
    if (c.unlock && !unlockSet.has(c.unlock)) return false;
    return (owned[c.id] || 0) < c.max;
  });
}

// Draw `count` distinct level-up cards. Rarity weights the draw; the daily
// featured card is three times as likely. minRarity lifts the floor (boss rewards).
export function drawLevelCards(rng, { owned = {}, unlocks = [], banned = [], featured = null, count = 3, minRarity = 'common' } = {}) {
  const floor = RARITIES.indexOf(minRarity);
  let pool = availableLevelCards({ owned, unlocks, banned }).filter((c) => RARITIES.indexOf(c.rarity) >= floor);
  if (pool.length < count) pool = availableLevelCards({ owned, unlocks, banned });
  const out = [];
  while (out.length < count && pool.length) {
    const pick = rng.weighted(pool, (c) => RARITY_WEIGHT[c.rarity] * (c.id === featured ? 3 : 1));
    out.push(pick);
    pool = pool.filter((c) => c !== pick);
  }
  return out;
}

export function aggregateBuild(owned) {
  const mods = {
    damage: 0, head: 0, fireRate: 0, reload: 0, reserve: 0, pierce: 0,
    maxHp: 0, move: 0, points: 0, legBreak: 0, crawlerSpawn: 0, regenDelay: 0,
    ricochet: 0, melee: 0, meleeMult: 0, meleeSpeed: 0, explode: 0, lifesteal: 0, ability: 0,
    doubleJump: 0, mantle: 0, airControl: 0, wallRun: 0,
  };
  for (const [id, count] of Object.entries(owned)) {
    const c = LEVEL_CARDS[id];
    if (!c || !count) continue;
    for (const [k, v] of Object.entries(c.mods)) mods[k] += v * count;
  }
  return mods;
}

export const MOVE_CARD_IDS = Object.values(LEVEL_CARDS).filter((c) => c.move).map((c) => c.id);

// The first MOVE_OFFER_LEVELS level-ups always offer a movement card you don't
// own yet, so the whole movement kit opens up in the first rounds of a run.
// Wallrunner is the showiest one, so it is twice as likely to be the one offered.
export const MOVE_OFFER_LEVELS = 8;
export function ensureMovementOffer(rng, cards, owned, level) {
  if (level > MOVE_OFFER_LEVELS) return cards;
  if (cards.some((c) => c.move && !owned[c.id])) return cards;
  const pool = MOVE_CARD_IDS.filter((id) => !owned[id]).map((id) => LEVEL_CARDS[id]);
  if (!pool.length || !cards.length) return cards;
  const out = cards.slice();
  const pick = rng.weighted(pool, (c) => (c.id === 'wallrunner' ? 2 : 1));
  if (out.some((c) => c.id === pick.id)) return cards;
  out[out.length - 1] = pick;
  return out;
}

// Movement flags for the controller from the build.
export function movementFlags(build) {
  return {
    doubleJumpOn: (build.doubleJump || 0) > 0,
    mantleOn: (build.mantle || 0) > 0,
    airControlOn: (build.airControl || 0) > 0,
    wallRunOn: (build.wallRun || 0) > 0,
  };
}
