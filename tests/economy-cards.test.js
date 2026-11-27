import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  roundZombieCount, zombieHealth, killPoints, addXp, xpToNext, maxAlive, spawnInterval, walkerSpeed, bossHealth, POINTS,
} from '../src/logic/economy.js';
import {
  forgeOffer, forgeCost, canForge, drawLevelCards, aggregateBuild, availableLevelCards, LEVEL_CARDS, GUN_CARDS,
} from '../src/logic/cards.js';
import { computeGunStats, computePlayerStats, cratePool, perkCost, WEAPONS } from '../src/logic/weapons.js';
import { createRng, hashString } from '../src/logic/rng.js';

test('rounds grow: more zombies, more health, faster spawns', () => {
  assert.equal(roundZombieCount(1), 6);
  for (let r = 1; r < 20; r++) {
    assert.ok(roundZombieCount(r + 1) > roundZombieCount(r));
    assert.ok(zombieHealth(r + 1) > zombieHealth(r));
    assert.ok(spawnInterval(r + 1) <= spawnInterval(r));
    assert.ok(maxAlive(r) <= 24);
  }
  assert.ok(zombieHealth(5, 1) > zombieHealth(5, 0), 'later maps are tougher');
  assert.ok(bossHealth(5200, 9, 1) > bossHealth(5200, 5, 0));
});

test('early rounds only shamble; runners appear from round 4', () => {
  assert.ok(walkerSpeed(3, 0) < 3);
  assert.ok(walkerSpeed(6, 0) > 3.5);
});

test('kill points: headshots and melee pay more, and the multiplier applies', () => {
  assert.equal(killPoints({}), POINTS.kill);
  assert.equal(killPoints({ head: true }), POINTS.headKill);
  assert.equal(killPoints({ melee: true, head: true }), POINTS.meleeKill);
  assert.equal(killPoints({}, 1.1), 66);
});

test('xp carries over and can level more than once', () => {
  assert.deepEqual(addXp({ level: 1, xp: 0 }, 5), { level: 1, xp: 5, ups: 0 });
  assert.deepEqual(addXp({ level: 1, xp: 5 }, 1), { level: 2, xp: 0, ups: 1 });
  const big = addXp({ level: 1, xp: 0 }, xpToNext(1) + xpToNext(2) + 3);
  assert.deepEqual(big, { level: 3, xp: 3, ups: 2 });
});

test('the Forge offers 4 unowned stat cards plus both elements until one is taken', () => {
  const rng = createRng(7);
  const offer = forgeOffer(rng, { id: 'wasp', cards: ['hollow'], element: null });
  assert.equal(offer.stat.length, 4);
  assert.ok(!offer.stat.some((c) => c.id === 'hollow'));
  assert.deepEqual(offer.elements.map((e) => e.element), ['shock', 'fire']);
  const withElement = forgeOffer(rng, { id: 'wasp', cards: [], element: 'fire' });
  assert.equal(withElement.elements.length, 0);
});

test('Forge cost climbs per card and each gun holds four', () => {
  assert.equal(forgeCost(0), 3000);
  assert.equal(forgeCost(2), 6000);
  assert.equal(canForge({ cards: ['a', 'b', 'c'], element: null }), true);
  assert.equal(canForge({ cards: ['a', 'b', 'c'], element: 'shock' }), false);
});

test('gun cards change the gun the way their text says', () => {
  const base = computeGunStats({ id: 'wasp', cards: [] });
  const hollow = computeGunStats({ id: 'wasp', cards: ['hollow'] });
  assert.ok(Math.abs(hollow.damage / base.damage - 1.35) < 1e-9);
  assert.ok(Math.abs(hollow.head / base.head - 1.4) < 1e-9);
  const hair = computeGunStats({ id: 'wasp', cards: ['hairtrigger'] });
  assert.ok(Math.abs(hair.rps / base.rps - 1.25) < 1e-9);
  assert.equal(hair.mag, Math.round(32 * 0.65));
  const through = computeGunStats({ id: 'wasp', cards: ['through'] });
  assert.equal(through.pierce, base.pierce + 1);
  assert.ok(through.collateral > base.collateral);
  const drum = computeGunStats({ id: 'wasp', cards: ['drum'] });
  assert.equal(drum.mag, Math.round(32 * 1.4));
  assert.ok(Math.abs(base.reload / drum.reload - 1.4) < 1e-9);
  assert.equal(computeGunStats({ id: 'mule', cards: [], element: 'fire' }).element, 'fire');
});

test('two copies of the same gun can be built differently', () => {
  const a = computeGunStats({ id: 'longreach', cards: ['through'], element: 'shock' });
  const b = computeGunStats({ id: 'longreach', cards: ['hollow'], element: 'fire' });
  assert.notEqual(a.pierce, b.pierce);
  assert.notEqual(a.element, b.element);
});

test('tonics and level-up cards stack into gun and player stats', () => {
  const build = aggregateBuild({ overpressure: 1, doubletap: 1, thickskin: 2, knuckles: 1 });
  const g = computeGunStats({ id: 'hornet', cards: [] }, { quickdraw: 2 }, build);
  assert.ok(Math.abs(g.damage - WEAPONS.hornet.damage * 1.12) < 1e-9);
  assert.ok(Math.abs(g.rps - WEAPONS.hornet.rps * 1.12 * 1.35) < 1e-9);
  const p = computePlayerStats({ ironhide: 1 }, build);
  assert.equal(p.maxHp, 100 + 25 + 40);
  assert.equal(p.meleeDamage, 150 * 3);
  assert.equal(perkCost('quickdraw', 2), 3000);
});

test('level-up draws: three distinct cards, unlockables only when unlocked, bans respected', () => {
  for (let i = 0; i < 200; i++) {
    const rng = createRng(hashString('draw' + i));
    const cards = drawLevelCards(rng, { banned: ['quickhands', 'scavenger'] });
    assert.equal(cards.length, 3);
    assert.equal(new Set(cards.map((c) => c.id)).size, 3);
    for (const c of cards) {
      assert.ok(!c.unlock, 'locked cards never drawn');
      assert.ok(!['quickhands', 'scavenger'].includes(c.id));
    }
  }
  const unlocked = availableLevelCards({ unlocks: ['card:undertow'] }).map((c) => c.id);
  assert.ok(unlocked.includes('undertow'));
  assert.ok(!unlocked.includes('chain'));
});

test('maxed cards leave the pool; boss rewards lift the rarity floor', () => {
  const pool = availableLevelCards({ owned: { knuckles: 1, thickskin: 4 } }).map((c) => c.id);
  assert.ok(!pool.includes('knuckles'));
  assert.ok(pool.includes('thickskin'));
  const rng = createRng(3);
  for (let i = 0; i < 50; i++) {
    for (const c of drawLevelCards(rng, { minRarity: 'rare' })) assert.notEqual(c.rarity, 'common');
  }
});

test('the featured card turns up more often', () => {
  let featured = 0;
  let control = 0;
  for (let i = 0; i < 3000; i++) {
    const rng = createRng(hashString('f' + i));
    if (drawLevelCards(rng, { featured: 'ricochet' }).some((c) => c.id === 'ricochet')) featured++;
    const rng2 = createRng(hashString('f' + i));
    if (drawLevelCards(rng2, {}).some((c) => c.id === 'ricochet')) control++;
  }
  assert.ok(featured > control * 1.8, `${featured} vs ${control}`);
});

test('the crate never offers a gun you hold, and the Thumper needs its unlock', () => {
  assert.ok(!cratePool([], ['wasp']).includes('wasp'));
  assert.ok(!cratePool([]).includes('thumper'));
  assert.ok(cratePool(['gun:thumper']).includes('thumper'));
  assert.ok(!cratePool([]).includes('hornet'));
});

test('every card has a name and readable text', () => {
  for (const c of [...Object.values(GUN_CARDS), ...Object.values(LEVEL_CARDS)]) {
    assert.ok(c.name && c.text && c.text.length > 8, c.id);
  }
});

import { ensureMovementOffer, movementFlags, MOVE_CARD_IDS } from '../src/logic/cards.js';

test('movement abilities are cards, and early picks keep offering one you lack', () => {
  assert.deepEqual([...MOVE_CARD_IDS].sort(), ['aircontrol', 'climber', 'secondleap', 'wallrunner']);
  for (let i = 0; i < 100; i++) {
    const rng = createRng(hashString('mv' + i));
    const cards = ensureMovementOffer(rng, drawLevelCards(rng, {}), {}, 2);
    assert.ok(cards.some((c) => c.move));
    assert.equal(new Set(cards.map((c) => c.id)).size, cards.length);
  }
  const rng = createRng(1);
  const plain = drawLevelCards(rng, {});
  const some = ensureMovementOffer(rng, drawLevelCards(rng, { owned: { climber: 1 } }), { climber: 1 }, 6);
  assert.ok(some.some((c) => c.move && c.id !== 'climber'), 'still offered while the kit is incomplete');
  const all = { climber: 1, secondleap: 1, aircontrol: 1, wallrunner: 1 };
  assert.deepEqual(ensureMovementOffer(rng, plain, all, 2), plain, 'not forced once you own the kit');
  assert.deepEqual(ensureMovementOffer(rng, plain, {}, 9), plain, 'not forced after the early levels');
  assert.deepEqual(movementFlags(aggregateBuild({})), { doubleJumpOn: false, mantleOn: false, airControlOn: false, wallRunOn: false });
  assert.equal(movementFlags(aggregateBuild({ secondleap: 1 })).doubleJumpOn, true);
});

import { ELEMENT_RULES, burnFrom, elementRows } from '../src/logic/cards.js';

test('element rules: burns refresh to the strongest hit, rows match the gun', () => {
  const b1 = burnFrom(100);
  assert.equal(b1.dps, 100 * ELEMENT_RULES.fire.frac);
  assert.equal(b1.t, ELEMENT_RULES.fire.duration);
  const weaker = burnFrom(20, b1);
  assert.equal(weaker.dps, b1.dps, 'a weaker hit refreshes the timer but keeps the stronger burn');
  assert.equal(weaker.t, ELEMENT_RULES.fire.duration);
  const fire = Object.fromEntries(elementRows('fire', { damage: 100, pellets: 1 }));
  assert.equal(fire.Burn, '35/s for 3 s');
  assert.equal(fire['Extra per hit'], '+105');
  const shock = Object.fromEntries(elementRows('shock', { damage: 50, pellets: 8 }));
  assert.equal(shock['Jump damage'], '20 each');
  assert.equal(shock['Jump range'], `${ELEMENT_RULES.shock.range} m`);
  assert.equal(shock.Per, 'pellet');
});
