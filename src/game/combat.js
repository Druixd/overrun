// Shooting, melee and explosions. Bullets are hitscan: a grid raycast finds
// the wall, a Three.js raycast finds bodies in front of it, pierce walks
// through them in order.
import * as THREE from 'three';
import { raycast3D } from '../logic/nav.js';
import { POINTS } from '../logic/economy.js';
import { ELEMENT_RULES } from '../logic/cards.js';

const raycaster = new THREE.Raycaster();
const origin = new THREE.Vector3();
const fwd = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const dir = new THREE.Vector3();
const muzzle = new THREE.Vector3();
const end = new THREE.Vector3();

function gauss() {
  return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
}

export function fireShot(game, gun, spread) {
  const cam = game.camera;
  const st = gun.stats;
  cam.updateMatrixWorld();
  cam.getWorldPosition(origin);
  cam.getWorldDirection(fwd);
  right.setFromMatrixColumn(cam.matrixWorld, 0);
  up.setFromMatrixColumn(cam.matrixWorld, 1);
  game.player.muzzleWorld(muzzle);

  game.sfx.shot(gun);
  game.fx.light(origin, st.element === 'shock' ? 0x9ff0ff : st.element === 'fire' ? 0xff8a3a : 0xffc070, 18, 0.05);

  const targets = game.horde.hitMeshes.concat(game.bossFight ? game.bossFight.hitMeshes : []);
  const hitPerShot = new Set();
  let firstHit = null;
  let anyHead = false;
  let anyHit = false;
  let hitSurface = false;

  for (let p = 0; p < st.pellets; p++) {
    dir.copy(fwd).addScaledVector(right, gauss() * spread).addScaledVector(up, gauss() * spread).normalize();
    const maxDist = raycast3D(game.world.grid, origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, 90);
    raycaster.set(origin, dir);
    raycaster.far = maxDist;
    const hits = raycaster.intersectObjects(targets, false);
    const seen = new Set();
    let pierced = 0;
    let stopAt = maxDist;
    let stopped = false;
    for (const h of hits) {
      const ud = h.object.userData;
      const entity = ud.zombie || (ud.boss ? game.bossFight : null);
      if (!entity || seen.has(entity)) continue;
      seen.add(entity);
      const part = ud.part;
      if (st.explosive) {
        stopAt = h.distance;
        stopped = true;
        break;
      }
      const mult = (part === 'head' ? st.head : part === 'leg' ? 0.85 : part === 'arm' ? 0.9 : 1) * (pierced > 0 ? st.collateral : 1);
      const dmg = st.damage * mult;
      anyHit = true;
      if (ud.boss) {
        game.bossFight.damage(dmg, { part, point: h.point, weapon: gun.id, element: st.element });
        stopAt = h.distance;
        stopped = true;
        if (!firstHit) firstHit = { point: h.point.clone(), entity: null, boss: true };
        break;
      }
      const z = ud.zombie;
      if (part === 'head') anyHead = true;
      const res = game.horde.damage(z, dmg, { part, point: h.point, dir: { x: dir.x, z: dir.z }, weapon: gun.id, element: st.element, knockback: st.knockback });
      if (!hitPerShot.has(z)) {
        hitPerShot.add(z);
        if (!res.killed) game.addPoints(POINTS.hit);
      }
      if (!firstHit) firstHit = { point: h.point.clone(), entity: z };
      pierced += 1;
      if (pierced > st.pierce) {
        stopAt = h.distance;
        stopped = true;
        break;
      }
    }
    end.copy(origin).addScaledVector(dir, stopAt);
    if (st.explosive) {
      game.explode(end, st.explosive, st.damage, { weapon: gun.id });
    } else if (!stopped || pierced === 0) {
      if (stopAt < 89) {
        if (!hitSurface && stopAt === maxDist) {
          hitSurface = true;
          game.sfx.worldImpact(end);
        }
        game.fx.sparksBurst(end, 0xbfb6a0, 4, 2.5);
        game.fx.chunk(end, new THREE.Vector3((Math.random() - 0.5) * 2, 2, (Math.random() - 0.5) * 2), 0x6a6660, 0.04, 0.8);
      }
    }
    game.fx.tracer(muzzle, end, st.element === 'shock' ? 0x9ff0ff : st.element === 'fire' ? 0xff8a2a : 0xfff2b0, (st.pellets > 1 ? 0.015 : 0.025) * (st.element ? 1.5 : 1));
  }

  if (anyHit) game.hud.hitmarker(anyHead ? 'head' : 'hit');
  // Cinder Core: a burst of flame where it lands
  if (st.element === 'fire' && firstHit) {
    game.fx.sparksBurst(firstHit.point, 0xffa040, 8, 4);
    for (let i = 0; i < 4; i++) game.fx.flame(firstHit.point, 0.14, 0.2);
  }
  if (anyHead) game.sfx.headshot(firstHit?.point);
  else if (anyHit) game.sfx.hit(firstHit?.point);

  // shock chains from the first body hit
  if (firstHit && (firstHit.entity || firstHit.boss) && st.element === 'shock') chainShock(game, firstHit, st.damage * ELEMENT_RULES.shock.frac, gun.id);
  // ricochet card
  if (firstHit && firstHit.entity && game.build.ricochet > 0 && Math.random() < game.build.ricochet) {
    const near = nearestZombies(game, firstHit.point, 8, 1, firstHit.entity)[0];
    if (near) {
      const to = new THREE.Vector3(near.x, near.y + 1.3, near.z);
      game.fx.tracer(firstHit.point, to, 0xffffff, 0.02);
      game.horde.damage(near, st.damage * 0.6, { part: 'body', point: to, weapon: gun.id });
    }
  }
}

export function nearestZombies(game, point, radius, count, exclude) {
  return game.horde.list
    .filter((z) => z !== exclude && (z.state === 'walk' || z.state === 'enter') && Math.hypot(z.x - point.x, z.z - point.z) < radius)
    .sort((a, b) => Math.hypot(a.x - point.x, a.z - point.z) - Math.hypot(b.x - point.x, b.z - point.z))
    .slice(0, count);
}

function chainShock(game, from, damage, weapon) {
  const R = ELEMENT_RULES.shock;
  const targets = nearestZombies(game, from.point, R.range, R.targets, from.entity);
  // the struck body crackles even when nothing is in range to jump to
  game.fx.sparksBurst(from.point, 0x9ff0ff, 10, 5);
  if (from.entity) {
    const z = from.entity;
    game.fx.arc(new THREE.Vector3(z.x, z.y + 0.5, z.z), new THREE.Vector3(z.x, z.y + 1.7, z.z), 0x9ff0ff, 0.1);
  }
  let prev = from.point;
  for (const z of targets) {
    const to = new THREE.Vector3(z.x, z.y + 1.2, z.z);
    game.fx.arc(prev, to);
    game.fx.sparksBurst(to, 0x9ff0ff, 8, 4);
    game.horde.damage(z, damage, { part: 'body', point: to, weapon, element: 'shock' });
    prev = to;
  }
  if (targets.length) game.fx.light(prev, 0x7fe8ff, 16, 0.08);
  game.sfx.shock(from.point, targets.length);
}

export function melee(game) {
  const p = game.player;
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  const dmg = p.stats.meleeDamage;
  const maxTargets = game.build.meleeMult > 0 ? 3 : 1;
  const candidates = game.horde.list
    .filter((z) => (z.state === 'walk' || z.state === 'enter') && Math.abs(z.y - p.y) < 1.6)
    .map((z) => {
      const dx = z.x - p.x;
      const dz = z.z - p.z;
      const d = Math.hypot(dx, dz);
      return { z, d, dot: d > 0 ? (dx * fx + dz * fz) / d : 1 };
    })
    .filter((c) => c.d < 2.3 && c.dot > 0.55)
    .sort((a, b) => a.d - b.d)
    .slice(0, maxTargets);
  for (const c of candidates) {
    const point = new THREE.Vector3(c.z.x, c.z.y + 1.3, c.z.z);
    const res = game.horde.damage(c.z, dmg, { part: 'body', point, dir: { x: fx, z: fz }, melee: true, weapon: 'knife', knockback: 1.5 });
    if (!res.killed) game.addPoints(POINTS.hit);
  }
  if (candidates.length) {
    game.fx.addTrauma(0.15);
    game.hud.hitmarker('hit');
    game.sfx.hit();
    game.hitstop(0.04);
  }
  // the boss can be knifed too
  const bf = game.bossFight;
  if (bf && bf.boss.state !== 'dead') {
    const dx = bf.boss.x - p.x;
    const dz = bf.boss.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < bf.boss.radius + 1.6 && (dx * fx + dz * fz) / (d || 1) > 0.3) {
      bf.damage(dmg, { part: 'body', point: new THREE.Vector3(bf.boss.x - dx * 0.4, 1.6, bf.boss.z - dz * 0.4), weapon: 'knife' });
      game.hud.hitmarker('hit');
    }
  }
}

export function explode(game, pos, radius, damage, { weapon, chain = false, sound = true, color = null } = {}) {
  game.fx.blast(pos, radius, color ?? (chain ? 0xff5030 : 0xffa040));
  if (sound) game.sfx.explosion(pos);
  const pd = Math.hypot(game.player.x - pos.x, game.player.z - pos.z);
  game.fx.addTrauma(Math.max(0.1, 0.6 - pd * 0.03));
  for (const z of [...game.horde.list]) {
    if (z.state === 'dying' || z.state === 'telegraph') continue;
    const d = Math.hypot(z.x - pos.x, z.z - pos.z);
    if (d > radius) continue;
    const dmg = damage * (1 - (d / radius) * 0.5);
    if (Math.abs((z.y || 0) - (pos.y - 1)) > 3) continue; // a floor away
    const dx = d > 0.01 ? (z.x - pos.x) / d : 0;
    const dz = d > 0.01 ? (z.z - pos.z) / d : 0;
    game.horde.damage(z, dmg, { part: 'body', point: new THREE.Vector3(z.x, z.y + 1.2, z.z), dir: { x: dx, z: dz }, weapon, explosive: true, chain, knockback: 2 });
  }
  const bf = game.bossFight;
  if (bf && bf.boss.state !== 'dead') {
    const d = Math.hypot(bf.boss.x - pos.x, bf.boss.z - pos.z);
    if (d < radius + bf.boss.radius) bf.damage(damage * 0.8, { part: 'body', point: pos.clone(), weapon });
  }
}
