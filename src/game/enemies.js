// The horde: entrances (windows, grates, vents, dirt), navigation over
// floor heights, per-type gaits, readable attack wind-ups, hit reactions,
// limb loss, leaper pounces, burning, death collapse and dissolve.
import * as THREE from 'three';
import { buildZombie } from './models.js';
import { flowField, flowDirection, moveCircle, lineOfSight, UNREACHED, bodySolid, groundHeight, isSolid } from '../logic/nav.js';
import { CELL, COVER, WALL_H, cellType, cellTop } from '../logic/maps.js';
import { WEAPONS } from '../logic/weapons.js';
import { burnFrom } from '../logic/cards.js';
import { oneShotDamage, flankDir, dodgeVector } from '../logic/toys.js';
import { createStraggler, stepStraggler } from '../logic/straggler.js';

const R = 0.42;
const tmp = new THREE.Vector3();
const dirtMat = new THREE.MeshLambertMaterial({ color: 0x3a2c1c });

// stride, arm swing, bob, limp, base arm pose, gait speed multiplier
const GAIT = {
  walker: { stride: 0.55, swing: 0.15, bob: 0.05, limp: 0.45, arms: -1.25, rate: 2.4 },
  sprinter: { stride: 1.0, swing: 1.1, bob: 0.08, limp: 0, arms: -0.3, rate: 2.0, pump: true },
  plated: { stride: 0.45, swing: 0.2, bob: 0.06, limp: 0, arms: -0.6, rate: 2.0 },
  burrower: { stride: 0.6, swing: 0.4, bob: 0.06, limp: 0.2, arms: -1.6, rate: 2.4 },
  cutter: { stride: 0.8, swing: 0.6, bob: 0.06, limp: 0, arms: -0.9, rate: 2.2 },
  leaper: { stride: 0.5, swing: 0.3, bob: 0.12, limp: 0, arms: -0.8, rate: 2.6 },
  brute: { stride: 0.4, swing: 0.25, bob: 0.1, limp: 0, arms: -0.4, rate: 1.6 },
};

export class Horde {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.nextId = 1;
    this.field = null;
    this.climbField = null;
    this.fieldKey = '';
    this.hitMeshes = [];
  }

  get aliveCount() {
    return this.list.filter((z) => z.state !== 'dying').length;
  }

  clear() {
    for (const z of this.list) {
      this.game.scene.remove(z.rig.root);
      if (z.mound) this.game.scene.remove(z.mound);
    }
    this.list = [];
    this.hitMeshes = [];
    this.fieldKey = '';
  }

  invalidateField() {
    this.fieldKey = '';
  }

  ensureField(px, pz) {
    const grid = this.game.world.grid;
    const cx = Math.floor(px / CELL);
    const cz = Math.floor(pz / CELL);
    const key = `${cx},${cz}`;
    if (key === this.fieldKey) return this.field;
    this.field = flowField(grid, cx, cz, this.field, { approachCover: true });
    this.climbField = flowField(grid, cx, cz, this.climbField, { climb: true, approachCover: true });
    this.fieldKey = key;
    return this.field;
  }

  reachable(x, z, maxSteps = UNREACHED - 1) {
    const grid = this.game.world.grid;
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    if (cx < 0 || cz < 0 || cx >= grid.w || cz >= grid.h) return false;
    return !!this.field && this.field[cz * grid.w + cx] <= maxSteps;
  }

  // entry: { kind: 'window'|'grate'|'vent'|'ground'|'burrow'|'drop', point, x, z }
  spawn(type, entry, { hp, speed, resist = null, damage = 32, leap = false } = {}) {
    const game = this.game;
    const tint = type === 'plated' && resist ? WEAPONS[resist]?.color : null;
    const rig = buildZombie(type, { tint });
    const big = type === 'brute';
    const zb = {
      id: this.nextId++, type, hp, maxHp: hp, legHp: hp * 0.45, speed, damage,
      x: entry.x, z: entry.z, y: 0, vy: 0, yaw: Math.random() * Math.PI * 2,
      state: 'telegraph', t: entry.kind === 'burrow' ? 1.0 : entry.kind === 'window' ? 0.5 : 0.7, entry,
      attackT: 0, attackCd: 0.8, crawling: type === 'crawler', burn: null, resist,
      elite: type === 'plated' || big, rig, flash: 0, knock: { x: 0, z: 0 }, phase: Math.random() * 10,
      groanT: 1 + Math.random() * 5, lastHitBy: null, mound: null, stun: 0,
      react: { twist: 0, twistV: 0, snap: 0, snapV: 0 }, leapCd: 2, leaping: false,
      armsLost: 0, screamed: false, radius: big ? 0.75 : R, stompT: 0,
      // canLeap: hops up ledges to reach you. Leapers always can; others by chance.
      canLeap: type === 'leaper' || leap, leapPrep: 0, stuckT: 0, lastX: entry.x, lastZ: entry.z, flowT: 0,
      straggler: createStraggler(),
      // Scatter: which flank this one takes
      side: this.nextId % 2 ? 1 : -1,
    };
    for (const m of rig.hitMeshes) m.userData.zombie = zb;
    rig.root.visible = false;
    rig.root.position.set(zb.x, 0, zb.z);
    game.scene.add(rig.root);
    this.list.push(zb);
    this.telegraph(zb);
    return zb;
  }

  // A short, readable warning before anything appears.
  telegraph(z) {
    const g = this.game;
    const e = z.entry;
    const pos = { x: e.x, z: e.z };
    switch (e.kind) {
      case 'window':
        g.sfx.boardRattle(pos);
        g.sfx.groan(pos, 0.9);
        break;
      case 'grate':
        g.sfx.grateRattle(pos);
        break;
      case 'vent':
        g.sfx.ventClang(pos);
        break;
      case 'burrow':
        g.sfx.rumble(pos);
        z.mound = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.5, 8), dirtMat);
        z.mound.position.set(e.x, this.groundAt(e.x, e.z) + 0.1, e.z);
        g.scene.add(z.mound);
        break;
      default:
        g.sfx.dirtBurst(pos);
    }
  }

  // Can this zombie walk straight to (tx, tz)? Walls, cover and height
  // changes it can't step block the line.
  walkLine(z, tx, tz) {
    const grid = this.game.world.grid;
    const dx = tx - z.x;
    const dz = tz - z.z;
    const d = Math.hypot(dx, dz);
    const n = Math.ceil(d / 0.5);
    let h = z.y;
    for (let i = 1; i <= n; i++) {
      const x = z.x + (dx * i) / n;
      const zz = z.z + (dz * i) / n;
      const top = cellTop(grid, Math.floor(x / CELL), Math.floor(zz / CELL));
      if (top === Infinity || Math.abs(top - h) > 0.85) return false;
      h = top;
    }
    return true;
  }

  groundAt(x, z) {
    return groundHeight(this.game.world.grid, x, z, 0.3, 50);
  }

  rebuildHitList() {
    this.hitMeshes = [];
    for (const z of this.list) {
      if (z.state === 'dying' || z.state === 'telegraph') continue;
      for (const m of z.rig.hitMeshes) if (m.visible) this.hitMeshes.push(m);
    }
  }

  makeCrawler(z, gore = true) {
    if (z.crawling) return;
    z.crawling = true;
    z.legHp = Infinity;
    for (const leg of z.rig.legs) {
      leg.hip.visible = false;
      for (const m of leg.meshes) m.visible = false;
    }
    z.speed = Math.min(z.speed, 1.35);
    if (gore) {
      tmp.set(z.x, z.y + 0.5, z.z);
      this.game.fx.gore(tmp, null, 12, { flesh: z.rig.skinColor, speed: 3 });
      this.game.fx.decal(z.x, z.z, 1.1, 0x3a0a0a, z.y);
      this.game.sfx.limb({ x: z.x, z: z.z });
    }
    this.rebuildHitList();
  }

  loseArm(z, side) {
    const arm = side < 0 ? z.rig.armL : z.rig.armR;
    if (!arm || !arm.sh.visible) return;
    arm.sh.visible = false;
    for (const m of arm.meshes) m.visible = false;
    z.armsLost += 1;
    arm.sh.updateWorldMatrix(true, false);
    tmp.setFromMatrixPosition(arm.sh.matrixWorld);
    this.game.fx.chunk(tmp, new THREE.Vector3((Math.random() - 0.5) * 4, 4, (Math.random() - 0.5) * 4), z.rig.skinColor, 0.22, 4);
    this.game.fx.gore(tmp, null, 8, { speed: 3 });
    this.game.sfx.limb({ x: z.x, z: z.z });
    if (z.armsLost >= 2) z.damage *= 0.5;
    this.rebuildHitList();
  }

  damage(z, amount, info = {}) {
    if (z.state === 'dying' || z.state === 'telegraph' || z.hp <= 0) return { dealt: 0, killed: false };
    const game = this.game;
    let dealt = amount;
    const resisted = z.resist && info.weapon === z.resist && !info.melee;
    if (resisted) {
      dealt *= 0.35;
      if (info.point) game.fx.sparksBurst(info.point, z.rig.tint || 0xc8d0d8, 7, 5);
      game.sfx.armorHit({ x: z.x, z: z.z });
    }
    // Glass Bones: any hit on an ordinary zombie is lethal
    dealt = oneShotDamage(game.toys.powers, dealt, z.hp);
    z.hp -= dealt;
    z.flash = 0.07;
    z.lastHitBy = info.weapon || z.lastHitBy;
    // hit reaction: twist and snap, bigger hits stagger
    const rs = z.react;
    rs.twistV += (Math.random() - 0.5) * 18 * Math.min(1, dealt / 40);
    rs.snapV += (info.part === 'head' ? 14 : 6) * Math.min(1, dealt / 40);
    if ((info.knockback || 0) >= 1 || dealt > z.maxHp * 0.4) z.stun = Math.max(z.stun, 0.3);
    if (info.element === 'shock') {
      // electrified: a cyan flicker and a jolt (visual only)
      z.shockT = 0.3;
      rs.twistV += (Math.random() < 0.5 ? -1 : 1) * 22;
      rs.snapV += 10;
    }
    if (info.dir && !z.crawling) {
      const kb = (info.knockback || 0) * 2.2 + 0.25;
      const mass = z.type === 'brute' ? 0.2 : 1;
      z.knock.x += info.dir.x * kb * mass;
      z.knock.z += info.dir.z * kb * mass;
    }
    if (info.point && !resisted) game.fx.gore(info.point, info.dir || null, info.part === 'head' ? 6 : 3, { speed: 3, size: 0.08 });
    if (info.point && info.number !== false) game.fx.number(info.point, Math.round(dealt), info.part === 'head' ? 'head' : resisted ? 'resist' : info.element || '');
    if (z.hp <= 0) {
      this.kill(z, info);
      return { dealt, killed: true };
    }
    if (info.part === 'leg' && !z.crawling && z.type !== 'brute') {
      z.legHp -= dealt * (1 + (game.build.legBreak || 0));
      if (z.legHp <= 0) this.makeCrawler(z);
    }
    if (info.part === 'arm' && dealt > z.maxHp * 0.3 && Math.random() < 0.6 && !z.rig.quad) {
      this.loseArm(z, info.point && info.point.x - z.x > 0 ? 1 : -1);
    }
    if (info.element === 'fire') {
      const fresh = !z.burn;
      z.burn = { ...burnFrom(amount, z.burn), weapon: info.weapon };
      if (fresh) {
        game.fx.flameBurst(new THREE.Vector3(z.x, z.y + 1.1, z.z), 8, 0.2);
        if ((game.time || 0) - (this.igniteSfxAt || -1) > 0.15) {
          this.igniteSfxAt = game.time || 0;
          game.sfx.ignite({ x: z.x, z: z.z });
        }
      }
    }
    return { dealt, killed: false };
  }

  kill(z, info = {}) {
    const game = this.game;
    const wasLive = z.state !== 'telegraph';
    z.state = 'dying';
    z.t = 0;
    z.hp = 0;
    z.rig.root.visible = true;
    const pos = new THREE.Vector3(z.x, z.y + 1.0, z.z);
    const gib = info.explosive || info.gib || (info.melee && game.build.meleeMult > 0) || Math.random() < 0.15;
    if (gib) {
      game.fx.gore(pos, info.dir || null, 26, { flesh: z.rig.skinColor, speed: 6.5, size: 0.17 });
      game.fx.gore(pos, null, 8, { colors: [z.rig.clothColor], speed: 5, size: 0.22 });
      game.fx.decal(z.x, z.z, 1.9, 0x3a0505, z.y);
      game.sfx.gib({ x: z.x, z: z.z });
      game.scene.remove(z.rig.root);
      z.t = 10;
    } else {
      if (info.part === 'head') {
        z.rig.head.visible = false;
        const hp = new THREE.Vector3(z.x, z.y + 1.8, z.z);
        game.fx.chunk(hp, new THREE.Vector3((info.dir?.x || 0) * 4 + (Math.random() - 0.5) * 2, 5, (info.dir?.z || 0) * 4), z.rig.skinColor, 0.38, 4);
        game.fx.gore(hp, null, 16, { speed: 4.5, size: 0.1 });
      } else game.fx.gore(pos, info.dir || null, 10, { flesh: z.rig.skinColor, speed: 4 });
      game.fx.decal(z.x, z.z, 1.3, 0x3a0505, z.y);
      game.sfx.gore({ x: z.x, z: z.z });
      z.fallDir = Math.random() < 0.5 ? 1 : -1;
      z.fallTwist = (Math.random() - 0.5) * 1.2;
    }
    // burned to death: a last flare and a charred body that smoulders down
    if (z.burn || info.element === 'burn' || info.element === 'fire') {
      z.charred = true;
      game.fx.flameBurst(pos, 14, 0.24);
      for (const m of [z.rig.mats.skin, z.rig.mats.cloth]) {
        m.color.setHex(0x221a16);
        m.emissive.setHex(0x2a0c00);
      }
      z.burn = null;
    }
    if (z.mound) {
      game.scene.remove(z.mound);
      z.mound = null;
    }
    if (z.entry.kind === 'window' && z.entry.window) z.entry.window.busy = null;
    this.rebuildHitList();
    if (wasLive) game.onZombieKilled(z, info);
  }

  update(dt) {
    const game = this.game;
    const p = game.player;
    const grid = game.world.grid;
    const field = this.ensureField(p.x, p.z);
    let changed = false;

    for (const z of this.list) {
      const rig = z.rig;
      const root = rig.root;
      if (z.state === 'dying') {
        this.animateDeath(z, dt);
        continue;
      }
      // body glow: hit flash, then an electrified flicker, then burning
      if (z.flash > 0) z.flash -= dt;
      if (z.shockT > 0) z.shockT -= dt;
      const glow = z.flash > 0 ? 1 : z.shockT > 0 ? 2 : z.burn ? 3 : 0;
      if (glow || z.glowing) {
        let hex = 0;
        if (glow === 1) hex = 0x664040;
        else if (glow === 2) hex = Math.random() < 0.5 ? 0x3ab8e0 : 0x0a3a50;
        else if (glow === 3) {
          const f = 0.5 + Math.random() * 0.5;
          hex = (Math.round(0x9a * f) << 16) | (Math.round(0x34 * f) << 8);
        }
        rig.mats.skin.emissive.setHex(hex);
        rig.mats.cloth.emissive.setHex(hex);
        z.glowing = glow !== 0;
      }
      if (z.state === 'telegraph') {
        z.t -= dt;
        const e = z.entry;
        if (e.kind === 'burrow' && z.mound) {
          z.mound.scale.setScalar(1 + Math.sin(z.t * 40) * 0.1 + (1 - z.t) * 0.5);
          if (Math.random() < 0.6) game.fx.chunk(new THREE.Vector3(e.x, z.mound.position.y + 0.2, e.z), new THREE.Vector3((Math.random() - 0.5) * 4, 4 + Math.random() * 3, (Math.random() - 0.5) * 4), 0x3a2c1c, 0.12, 1);
        } else if (e.kind === 'vent' && Math.random() < 0.5) {
          game.fx.chunk(new THREE.Vector3(e.x + (Math.random() - 0.5), WALL_H - 1, e.z + (Math.random() - 0.5)), new THREE.Vector3(0, -1, 0), 0x6a6a6a, 0.05, 1);
        } else if (e.kind === 'window' && e.window && Math.random() < 0.3) {
          e.window.boards.forEach((b) => (b.position.x = (Math.random() - 0.5) * 0.04));
        }
        if (z.t <= 0) this.beginEntry(z);
        continue;
      }
      if (z.state === 'enter') {
        if (this.updateEntry(z, dt)) changed = true;
        this.animate(z, dt, 0.4);
        root.updateMatrixWorld(true);
        continue;
      }

      // burning
      if (z.burn) {
        z.burn.t -= dt;
        z.burn.tick -= dt;
        z.flameAcc = (z.flameAcc || 0) + dt * 24;
        while (z.flameAcc >= 1) {
          z.flameAcc -= 1;
          game.fx.flame(new THREE.Vector3(z.x, z.y + 0.3 + Math.random() * 1.4, z.z), 0.17, 0.55);
        }
        if (z.burn.tick <= 0) {
          z.burn.tick = 0.5;
          const res = this.damage(z, z.burn.dps * 0.5, { weapon: z.burn.weapon, element: 'burn', point: new THREE.Vector3(z.x, z.y + 1.4, z.z) });
          if (res.killed) continue;
        }
        if (z.burn && z.burn.t <= 0) z.burn = null;
      }

      // a Rattler (or, under Scatter, a nearby Sentry Post) takes your place as the target
      const tgt = game.toys.targetFor(z);
      const ax = tgt ? tgt.x : p.x;
      const az = tgt ? tgt.z : p.z;
      const ay = tgt ? tgt.y : p.y;
      const dx = ax - z.x;
      const dz = az - z.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const climber = z.canLeap && !tgt;
      const dy = ay - z.y;

      // sprinters scream once when they first see you
      if (z.type === 'sprinter' && !z.screamed && dist < 25 && lineOfSight(grid, z.x, z.z, p.x, p.z)) {
        z.screamed = true;
        game.sfx.scream({ x: z.x, z: z.z });
      }

      // leapers pounce
      if (z.type === 'leaper' && !z.leaping && !tgt) {
        z.leapCd -= dt;
        if (z.leapCd <= 0 && dist < 8 && dist > 2 && lineOfSight(grid, z.x, z.z, p.x, p.z)) {
          z.leaping = true;
          z.leapCd = 2.5;
          const t = 0.7;
          z.vy = (dy + 0.5 * 18 * t * t) / t;
          z.lvx = dx / t;
          z.lvz = dz / t;
          game.sfx.scream({ x: z.x, z: z.z });
        }
      }
      if (z.leaping) {
        z.vy -= 18 * dt;
        const np = moveCircle(grid, z.x, z.z, z.lvx * dt, z.lvz * dt, R, bodySolid(grid, z.y, 0.5));
        z.x = np.x;
        z.z = np.z;
        z.y += z.vy * dt;
        const g = groundHeight(grid, z.x, z.z, R, z.y + 0.4);
        if (z.y <= g && z.vy < 0) {
          z.y = g;
          z.leaping = false;
          if (Math.hypot(p.x - z.x, p.z - z.z) < 1.6 && Math.abs(p.y - z.y) < 1.5) game.damagePlayer(z.damage, z);
          game.fx.addTrauma(0.1);
        }
        this.placeRoot(z, Math.atan2(z.lvx, z.lvz), dt);
        this.animate(z, dt, 1);
        root.updateMatrixWorld(true);
        continue;
      }

      let dir = null;
      const targetX = Math.floor(ax / CELL);
      const targetZ = Math.floor(az / CELL);
      const onCover = !tgt && cellType(grid, targetX, targetZ) === COVER
        && !grid.landmarkTops[targetZ * grid.w + targetX];
      const reach = (onCover ? CELL / 2 + R : z.crawling ? 1.05 : 1.25) + (z.radius - R);
      if (z.flowT <= 0 && dist < 16 && Math.abs(dy) < 1 && this.walkLine(z, ax, az)) dir = { x: dx / dist, z: dz / dist };
      else dir = flowDirection(grid, tgt ? tgt.field || field : climber ? this.climbField : field, z.x, z.z, { climb: climber }) || { x: dx / dist, z: dz / dist };
      const scatter = game.toys.scatter && !tgt;
      if (scatter) dir = flankDir(dir.x, dir.z, z.side, dist);
      let pullX = 0;
      let pullZ = 0;
      for (const w of game.wells) {
        const wx = w.x - z.x;
        const wz = w.z - z.z;
        const wd = Math.hypot(wx, wz);
        if (wd < w.radius && wd > 0.2) {
          pullX += (wx / wd) * 7;
          pullZ += (wz / wd) * 7;
        }
      }
      if (z.stun > 0) z.stun -= dt;
      const attacking = z.attackT > 0;
      const surge = game.surgeT > 0 ? 1.35 : 1;
      const inReach = dist <= reach && Math.abs(dy) < 1.4;
      let speed = z.speed * surge * (attacking ? 0.2 : 1) * (inReach ? 0 : 1) * (z.stun > 0 ? 0.1 : 1);
      if (pullX || pullZ) speed *= 0.2;
      let vx = dir.x * speed + z.knock.x + pullX;
      let vz = dir.z * speed + z.knock.z + pullZ;
      if (scatter && game.toys.dangers.length) {
        const dg = dodgeVector(z.x, z.z, game.toys.dangers);
        vx += dg.x * z.speed * 2.5;
        vz += dg.z * z.speed * 2.5;
      }
      z.knock.x *= Math.pow(0.002, dt);
      z.knock.z *= Math.pow(0.002, dt);
      for (const o of this.list) {
        if (o === z || o.state !== 'walk') continue;
        const ox = z.x - o.x;
        const oz = z.z - o.z;
        const min = (z.radius + o.radius) * (scatter ? 1.8 : 1);
        const d2 = ox * ox + oz * oz;
        if (d2 < min * min && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          vx += (ox / d) * (min - d) * 6;
          vz += (oz / d) * (min - d) * 6;
        }
      }
      // ledge leap: blocked by a ledge it can't step onto, so crouch, then jump up
      if (climber && z.leapPrep <= 0 && z.attackT <= 0) {
        const ax = z.x + dir.x * (z.radius + 0.5);
        const az = z.z + dir.z * (z.radius + 0.5);
        const top = cellTop(grid, Math.floor(ax / CELL), Math.floor(az / CELL));
        if (top !== Infinity && top > z.y + 0.9 && top <= z.y + 3.8) {
          z.leapPrep = 0.3;
          z.leapTo = { x: z.x + dir.x * 1.7, z: z.z + dir.z * 1.7, top };
          game.sfx.groan({ x: z.x, z: z.z }, 1.5);
        }
      }
      if (z.leapPrep > 0) {
        z.leapPrep -= dt;
        z.rig.hips.position.y *= 0.92; // visible crouch before the jump
        if (z.leapPrep <= 0) {
          const t = 0.55;
          z.leaping = true;
          z.vy = (z.leapTo.top + 0.4 - z.y + 0.5 * 18 * t * t) / t;
          z.lvx = (z.leapTo.x - z.x) / t;
          z.lvz = (z.leapTo.z - z.z) / t;
        }
        root.updateMatrixWorld(true);
        continue;
      }
      const solid = bodySolid(grid, z.y, 0.9);
      const np = moveCircle(grid, z.x, z.z, vx * dt, vz * dt, z.radius, solid);
      z.x = np.x;
      z.z = np.z;
      const pdx = z.x - p.x;
      const pdz = z.z - p.z;
      const pd = Math.hypot(pdx, pdz);
      if (pd < z.radius + 0.4 && pd > 1e-4 && Math.abs(p.y - z.y) < 1.2) {
        z.x = p.x + (pdx / pd) * (z.radius + 0.4);
        z.z = p.z + (pdz / pd) * (z.radius + 0.4);
      }
      const g = groundHeight(grid, z.x, z.z, 0.3, z.y + 1);
      z.y += (g - z.y) * Math.min(1, dt * 12);
      // stuck: barely moved for a second while trying to move, so follow the
      // flow field for a while and sidestep
      z.flowT -= dt;
      if (speed > 0.5) {
        const moved = Math.hypot(z.x - z.lastX, z.z - z.lastZ);
        if (moved < speed * dt * 0.25) z.stuckT += dt;
        else z.stuckT = Math.max(0, z.stuckT - dt * 2);
        if (z.stuckT > 0.8) {
          z.stuckT = 0;
          z.flowT = 2.5;
          z.knock.x += -dir.z * (Math.random() < 0.5 ? 2 : -2);
          z.knock.z += dir.x * (Math.random() < 0.5 ? 2 : -2);
        }
      }
      z.lastX = z.x;
      z.lastZ = z.z;

      // straggler: no progress toward you for a while, so it re-enters near you
      const seen = dist < 30 && lineOfSight(grid, z.x, z.z, p.x, p.z);
      if (stepStraggler(z.straggler, dist, dt, { seen, busy: !!tgt || attacking }) && this.relocate(z)) {
        changed = true;
        continue;
      }

      this.placeRoot(z, Math.atan2(dir.x, dir.z), dt);
      this.animate(z, dt, speed / Math.max(0.5, z.speed));

      // attack: a readable wind-up (arms high, eyes flare), then the swing
      z.attackCd -= dt;
      if (z.attackT > 0) {
        z.attackT += dt;
        if (z.attackT >= 0.45) {
          z.attackT = 0;
          z.attackCd = 1.0;
          if (dist < reach + 0.55 && Math.abs(ay - z.y) < 1.4) {
            if (tgt) game.toys.hitTarget(tgt, z.damage);
            else game.damagePlayer(z.damage, z);
          }
        }
      } else if (dist < reach + 0.15 && z.attackCd <= 0 && Math.abs(ay - z.y) < 1.4 && z.stun <= 0) {
        z.attackT = 0.001;
      }
      const eyeHot = z.attackT > 0 ? 1.8 : 1;
      rig.eyeMat.color.setHex(rig.eyeColor).multiplyScalar(eyeHot);

      if (z.type === 'brute') {
        z.stompT -= dt;
        if (z.stompT <= 0) {
          z.stompT = 0.7;
          game.sfx.stomp({ x: z.x, z: z.z });
          if (dist < 12) game.fx.addTrauma(0.06);
        }
      }
      z.groanT -= dt;
      if (z.groanT <= 0) {
        z.groanT = 4 + Math.random() * 7;
        if (dist < 20) game.sfx.groan({ x: z.x, z: z.z }, z.type === 'brute' ? 0.6 : z.type === 'sprinter' ? 1.4 : 1);
      }
      root.updateMatrixWorld(true);
    }

    const before = this.list.length;
    this.list = this.list.filter((z) => {
      if (z.state === 'dying' && z.t >= 1.6) {
        game.scene.remove(z.rig.root);
        return false;
      }
      return true;
    });
    if (changed || before !== this.list.length) this.rebuildHitList();
  }

  beginEntry(z) {
    const g = this.game;
    const e = z.entry;
    const root = z.rig.root;
    root.visible = true;
    z.state = 'enter';
    z.t = 0;
    if (e.kind === 'window') {
      const w = e.window;
      z.x = w.fx - w.face.dx * 0.55;
      z.z = w.fz - w.face.dz * 0.55;
      z.yaw = Math.atan2(w.face.dx, w.face.dz);
      z.tearT = 0.6;
    } else if (e.kind === 'grate') {
      z.y = -1.8;
      g.sfx.grateRattle({ x: e.x, z: e.z });
    } else if (e.kind === 'vent') {
      z.y = WALL_H - 1;
      z.vy = 0;
      if (e.vent) e.vent.hatch.rotation.x = -1.2;
      g.sfx.ventClang({ x: e.x, z: e.z });
    } else {
      z.y = -1.8;
      g.sfx.dirtBurst({ x: e.x, z: e.z });
      for (let i = 0; i < 14; i++) g.fx.chunk(new THREE.Vector3(e.x, this.groundAt(e.x, e.z) + 0.2, e.z), new THREE.Vector3((Math.random() - 0.5) * 5, 3 + Math.random() * 4, (Math.random() - 0.5) * 5), 0x3a2c1c, 0.14, 1.5);
      if (z.mound) {
        g.scene.remove(z.mound);
        z.mound = null;
      }
    }
    this.rebuildHitList();
  }

  // Send a lost zombie back through the ground somewhere near the player,
  // out of their view. Keeps its health, burn and wounds.
  relocate(z) {
    const e = this.game.groundEntry(8, 18);
    if (!e) return false;
    z.entry = e;
    z.x = e.x;
    z.z = e.z;
    z.y = 0;
    z.lastX = e.x;
    z.lastZ = e.z;
    z.knock.x = 0;
    z.knock.z = 0;
    z.leaping = false;
    z.leapPrep = 0;
    z.attackT = 0;
    z.stuckT = 0;
    z.flowT = 0;
    z.state = 'telegraph';
    z.t = 0.5;
    z.rig.root.visible = false;
    z.rig.root.position.set(e.x, 0, e.z);
    this.telegraph(z);
    return true;
  }

  // returns true when the zombie finished entering
  updateEntry(z, dt) {
    const g = this.game;
    const e = z.entry;
    z.t += dt;
    const root = z.rig.root;
    if (e.kind === 'window') {
      const w = e.window;
      if (w.count > 0) {
        z.tearT -= dt;
        z.rig.armL.sh.rotation.x = -2.2 + Math.sin(z.t * 9) * 0.5;
        z.rig.armR.sh.rotation.x = -2.2 - Math.sin(z.t * 9) * 0.5;
        if (z.tearT <= 0) {
          z.tearT = 0.75;
          g.world.setBoards(w, w.count - 1);
          g.sfx.boardRip({ x: w.fx, z: w.fz });
          g.fx.gore(new THREE.Vector3(w.fx, 1.4, w.fz), new THREE.Vector3(w.face.dx, 0, w.face.dz), 6, { colors: [0x6e4d2d, 0x5a3e24], speed: 4, size: 0.16 });
        }
        root.position.set(z.x, 0, z.z);
        root.rotation.set(0, z.yaw, 0);
        return false;
      }
      // climb through
      const k = Math.min(1, (z.climbT = (z.climbT || 0) + dt) / 0.6);
      z.x = w.fx - w.face.dx * 0.55 + w.face.dx * 1.6 * k;
      z.z = w.fz - w.face.dz * 0.55 + w.face.dz * 1.6 * k;
      z.y = Math.sin(k * Math.PI) * 0.6;
      root.position.set(z.x, z.y, z.z);
      root.rotation.set(Math.sin(k * Math.PI) * 0.5, z.yaw, 0);
      if (k >= 1) {
        w.busy = null;
        z.state = 'walk';
        z.y = 0;
        return true;
      }
      return false;
    }
    if (e.kind === 'vent') {
      z.vy -= 18 * dt;
      z.y += z.vy * dt;
      const ground = this.groundAt(z.x, z.z);
      root.position.set(z.x, z.y, z.z);
      if (z.y <= ground) {
        z.y = ground;
        z.state = 'walk';
        z.stun = 0.35;
        g.sfx.thud({ x: z.x, z: z.z });
        if (e.vent) e.vent.hatch.rotation.x = 0;
        return true;
      }
      return false;
    }
    // grate, ground and burrow: rise up
    const dur = e.kind === 'grate' ? 0.9 : 0.6;
    const ground = this.groundAt(z.x, z.z);
    z.y = ground - 1.8 * Math.max(0, 1 - z.t / dur);
    root.position.set(z.x, z.y, z.z);
    if (Math.random() < 0.4) g.fx.chunk(new THREE.Vector3(z.x + (Math.random() - 0.5), ground + 0.1, z.z + (Math.random() - 0.5)), new THREE.Vector3((Math.random() - 0.5) * 2, 2.5, (Math.random() - 0.5) * 2), e.kind === 'grate' ? 0x2a2c30 : 0x2e2418, 0.1, 1);
    if (z.t >= dur) {
      z.y = ground;
      z.state = 'walk';
      return true;
    }
    return false;
  }

  placeRoot(z, want, dt) {
    let diff = want - z.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    z.yaw += diff * Math.min(1, dt * 8);
    z.rig.root.position.set(z.x, z.y, z.z);
    z.rig.root.rotation.set(0, z.yaw, 0);
  }

  animate(z, dt, moveK) {
    const r = z.rig;
    const gait = GAIT[z.type] || GAIT.walker;
    z.phase += dt * gait.rate * (0.6 + z.speed * 0.9) * Math.max(0.15, moveK);
    const ph = z.phase;
    const sw = Math.sin(ph);
    const t = this.game.time;
    // hit reaction springs
    const rs = z.react;
    rs.twistV += (-120 * rs.twist - 12 * rs.twistV) * dt;
    rs.twist += rs.twistV * dt;
    rs.snapV += (-150 * rs.snap - 14 * rs.snapV) * dt;
    rs.snap += rs.snapV * dt;
    r.jaw.rotation.x = 0.25 + Math.sin(t * 8 + z.id) * 0.12;
    for (const s of r.strips) s.rotation.x = Math.sin(t * 3 + z.id + s.position.x * 5) * 0.25 + moveK * 0.3;

    if (r.quad) {
      const a = 0.7 * moveK;
      r.armL.sh.rotation.x = -0.2 + sw * a;
      r.armR.sh.rotation.x = -0.2 - sw * a;
      r.armL.elbow.rotation.x = 0.4 - Math.max(0, sw) * 0.6;
      r.armR.elbow.rotation.x = 0.4 - Math.max(0, -sw) * 0.6;
      r.legs[0].hip.rotation.x = -sw * a;
      r.legs[1].hip.rotation.x = sw * a;
      r.hips.position.y = 0.5 + Math.abs(Math.cos(ph)) * 0.05;
      r.spine.rotation.z = rs.twist * 0.5;
      r.tail.rotation.y = Math.sin(t * 4 + z.id) * 0.4;
      r.neck.rotation.x = -0.2 + rs.snap * 0.05;
      if (z.attackT > 0) {
        const k = Math.min(1, z.attackT / 0.45);
        r.neck.rotation.x = -0.5 + (k > 0.8 ? 0.9 : 0);
        r.armL.sh.rotation.x = r.armR.sh.rotation.x = -1.4 * (k < 0.8 ? k : 0);
      }
      return;
    }
    const lean = (z.type === 'sprinter' ? 0.75 : z.type === 'burrower' ? 0.55 : z.type === 'leaper' ? 0.6 : z.type === 'walker' ? 0.55 : 0.25) + (gait.pump ? 0.15 * moveK : 0);
    if (z.crawling) {
      r.spine.rotation.x = 1.35;
      r.hips.position.y = 0.32;
      r.armL.sh.rotation.x = -2.7 + sw * 0.6;
      r.armR.sh.rotation.x = -2.7 - sw * 0.6;
      r.neck.rotation.x = -1.0;
      return;
    }
    const stride = gait.stride * Math.min(1.2, moveK);
    r.legs[0].hip.rotation.x = sw * stride;
    r.legs[1].hip.rotation.x = -sw * stride * (1 - gait.limp);
    r.legs[0].knee.rotation.x = Math.max(0, -Math.cos(ph)) * stride * 1.4;
    r.legs[1].knee.rotation.x = Math.max(0, Math.cos(ph)) * stride * 1.4 * (1 - gait.limp * 0.5);
    r.hips.position.y = baseHip(z.type) + Math.abs(Math.sin(ph)) * gait.bob * moveK;
    r.spine.rotation.x = lean + rs.snap * 0.03;
    r.spine.rotation.y = rs.twist * 0.6 + Math.sin(ph * 0.5) * 0.06;
    r.neck.rotation.z = gait.limp ? Math.sin(ph * 0.5) * 0.18 : 0;
    r.neck.rotation.x = -lean * 0.6 - rs.snap * 0.06;
    if (gait.pump) {
      r.armL.sh.rotation.x = gait.arms - sw * gait.swing * moveK;
      r.armR.sh.rotation.x = gait.arms + sw * gait.swing * moveK;
      r.armL.elbow.rotation.x = r.armR.elbow.rotation.x = -1.3;
    } else {
      r.armL.sh.rotation.x = gait.arms + Math.sin(ph * 0.5) * gait.swing;
      r.armR.sh.rotation.x = gait.arms - Math.sin(ph * 0.5) * gait.swing;
      r.armL.elbow.rotation.x = r.armR.elbow.rotation.x = -0.25;
    }
    r.armL.sh.rotation.z = -0.15;
    r.armR.sh.rotation.z = 0.15;
    if (z.attackT > 0) {
      // wind up high and back, then slam down
      const k = Math.min(1, z.attackT / 0.45);
      const ang = k < 0.75 ? -2.9 * (k / 0.75) : -2.9 + ((k - 0.75) / 0.25) * 2.6;
      r.armL.sh.rotation.x = r.armR.sh.rotation.x = ang;
      r.armL.elbow.rotation.x = r.armR.elbow.rotation.x = k < 0.75 ? -0.6 : 0;
      r.spine.rotation.x = lean - (k < 0.75 ? 0.25 * k : -0.3);
    }
    if (z.stun > 0) r.spine.rotation.x = lean - 0.4;
  }

  animateDeath(z, dt) {
    z.t += dt;
    const r = z.rig;
    if (z.t > 5) return;
    const t = z.t;
    if (t < 0.55) {
      const k = Math.min(1, t / 0.45);
      if (!r.quad) {
        r.hips.position.y = baseHip(z.type) * (1 - k * 0.75);
        r.spine.rotation.x = 0.3 + k * 1.1 * z.fallDir;
        r.legs.forEach((l) => (l.knee.rotation.x = k * 1.4));
        r.armL.sh.rotation.x = r.armR.sh.rotation.x = -0.5 * (1 - k);
      }
      r.root.rotation.z = k * z.fallTwist * 0.6;
      r.root.rotation.x = k * 0.3 * z.fallDir;
    } else if (t < 1.6) {
      // dissolve: sink and shed embers of the eye colour
      const k = (t - 0.55) / 1.05;
      r.root.position.y = z.y - k * 1.2;
      if (z.charred) {
        if (Math.random() < 0.7) this.game.fx.flame(new THREE.Vector3(z.x, z.y + 0.2, z.z), 0.13, 0.9);
      } else if (Math.random() < 0.5) this.game.fx.spark(new THREE.Vector3(z.x + (Math.random() - 0.5) * 0.8, z.y + 0.3, z.z + (Math.random() - 0.5) * 0.8), new THREE.Vector3(0, 1.5, 0), r.eyeColor, 0.05, 0.6);
    }
  }
}

function baseHip(type) {
  return { brute: 1.1, leaper: 0.7, burrower: 0.78, sprinter: 0.98, plated: 0.95, cutter: 0.92 }[type] || 0.86;
}
