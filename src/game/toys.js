// Combat toys in the world: throwables with an aim arc and cooking, fire
// pools, Rattlers, Tripwires, the Sentry Post, power-up pickups and the dash.
// Rules and numbers come from logic/toys.js; this file draws them, plays the
// sounds and applies them to the horde.
import * as THREE from 'three';
import {
  THROWABLES, PLACEABLES, POWERUPS, POWERUP_LIFE, NUKE_POINTS, MAX_TURRETS, LOCKER, DASH,
  createInventory, refillPerRound, refillFromDrop, canBuy, buy, cycleThrowable, toySheet, toyDef,
  cookedFuse, beepGap, createProjectile, stepProjectile, previewArc, toyDamage, pickLure,
  createMine, stepMine, createTurret, turretTarget, stepTurret, damageTurret,
  createPowerState, newRoundPowerState, rollPowerUp, activatePower, tickPowers,
  createDash, tryDash, stepDash, dashVector,
} from '../logic/toys.js';
import { flowField, lineOfSight3D, groundHeight } from '../logic/nav.js';
import { CELL, cellTop } from '../logic/maps.js';
import { trackToy, trackUse } from '../logic/director.js';
import { createRng } from '../logic/rng.js';
import { glowTexture } from './textures.js';
import { iconTexture } from './supply.js';
import { explode } from './combat.js';
import { icon } from './icons.js';
import { esc } from './hud.js';

const EYE = 1.65;
const TOY_COLOR = { frag: '#c8d06a', fire: '#ff7a2a', lure: '#5dff9c', mine: '#ff4a3a', turret: '#6ad0ff' };
const ARC_PTS = 92;

let SHARED = null;
function shared() {
  if (SHARED) return SHARED;
  const hasDoc = typeof document !== 'undefined';
  const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
  const add = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  SHARED = {
    glow: hasDoc ? glowTexture('rgba(255,255,255,1)') : null,
    can: new THREE.CylinderGeometry(0.08, 0.08, 0.2, 10),
    cap: new THREE.CylinderGeometry(0.05, 0.05, 0.05, 8),
    jar: new THREE.SphereGeometry(0.1, 10, 8),
    beacon: new THREE.BoxGeometry(0.16, 0.16, 0.16),
    led: new THREE.SphereGeometry(0.035, 6, 4),
    disc: new THREE.CircleGeometry(1, 32),
    ring: new THREE.RingGeometry(0.92, 1, 48),
    canMat: lam(0x4e5a2c),
    jarMat: new THREE.MeshLambertMaterial({ color: 0x7a3a10, emissive: 0x401800 }),
    beaconMat: lam(0x2a4a34),
    metal: new THREE.MeshStandardMaterial({ color: 0x5a6068, metalness: 0.7, roughness: 0.4 }),
    dark: lam(0x1c1e22),
    add,
  };
  return SHARED;
}

function glowSprite(color, size, opacity = 0.8) {
  const S = shared();
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: S.glow, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
}

function throwableMesh(id) {
  const S = shared();
  const g = new THREE.Group();
  let led = null;
  if (id === 'frag') {
    g.add(new THREE.Mesh(S.can, S.canMat));
    const cap = new THREE.Mesh(S.cap, S.metal);
    cap.position.y = 0.12;
    g.add(cap);
    led = new THREE.Mesh(S.led, new THREE.MeshBasicMaterial({ color: 0xff3020 }));
    led.position.set(0, 0.02, 0.08);
  } else if (id === 'fire') {
    g.add(new THREE.Mesh(S.jar, S.jarMat));
    const cork = new THREE.Mesh(S.cap, S.dark);
    cork.position.y = 0.1;
    g.add(cork);
    led = glowSprite(0xff7a2a, 0.5, 0.7);
  } else {
    g.add(new THREE.Mesh(S.beacon, S.beaconMat));
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 4), S.metal);
    ant.position.y = 0.19;
    g.add(ant);
    led = new THREE.Mesh(S.led, new THREE.MeshBasicMaterial({ color: 0x5dff9c }));
    led.position.y = 0.3;
  }
  g.add(led);
  g.userData.led = led;
  return g;
}

export class Toys {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.rng = createRng(1);
    this.list = { projectiles: [], pools: [], lures: [], mines: [], turrets: [], pickups: [], rings: [] };
    this.reset();
    // the aim arc and its landing ring
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_PTS * 3), 3));
    this.arc = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
    this.arc.frustumCulled = false;
    this.arc.visible = false;
    this.arc.renderOrder = 5;
    this.land = new THREE.Mesh(shared().ring, shared().add(0xffffff, 0.8));
    this.land.rotation.x = -Math.PI / 2;
    this.land.visible = false;
    this.scene.add(this.arc, this.land);
  }

  // A fresh run: starting inventory, no timers, all charges.
  reset(rng = null) {
    this.clearWorld();
    if (rng) this.rng = rng;
    this.inv = createInventory();
    this.sel = 'frag';
    this.powers = {};
    this.powerState = createPowerState();
    this.dash = createDash();
    this.dashDir = { x: 0, z: -1 };
    this.aim = null;
    this.dangers = [];
    this.walkers = [];
    this.liveLures = [];
    this.scatter = false;
    this.hudKey = '';
    this.powerKey = '';
  }

  // Map change: everything in the world goes, the inventory stays.
  clearWorld() {
    for (const k of Object.keys(this.list)) {
      for (const it of this.list[k]) if (it.mesh) this.scene.remove(it.mesh);
      this.list[k] = [];
    }
    this.aim = null;
    if (this.arc) this.arc.visible = this.land.visible = false;
  }

  get aiming() {
    return !!this.aim;
  }

  // ---------------------------------------------------------------- hooks from the game
  onRoundStart(n) {
    this.powerState = newRoundPowerState(this.powerState);
    if (n <= 1) return;
    const before = this.inv.frag;
    this.inv = refillPerRound(this.inv);
    if (this.inv.frag > before) this.game.hud.toast('+1 Shrapnel Can', '', 'frag');
  }

  onSupplyDrop() {
    this.inv = refillFromDrop(this.inv);
    this.game.hud.toast('Throwables +1 each', 'gold', 'frag');
  }

  onKill(z) {
    const g = this.game;
    if (g.bossFight || g.mode === 'practice' || g.roundState !== 'active') return;
    const r = rollPowerUp(this.rng, this.powerState);
    this.powerState = r.state;
    if (r.id) this.spawnPickup(r.id, z.x, z.y, z.z);
  }

  pointsMult() {
    return this.powers.double > 0 ? 2 : 1;
  }

  // Where a zombie is headed instead of you: a live Rattler in range, or,
  // under Scatter, a Sentry Post close by.
  targetFor(z) {
    const lure = this.liveLures.length ? pickLure(this.liveLures, z.x, z.z) : null;
    if (lure) return { kind: 'lure', x: lure.x, z: lure.z, y: lure.y, field: lure.field, ref: lure };
    if (this.scatter) {
      for (const t of this.list.turrets) {
        if (t.t.dead || Math.hypot(t.t.x - z.x, t.t.z - z.z) > 10) continue;
        return { kind: 'turret', x: t.t.x, z: t.t.z, y: t.t.y, field: t.field, ref: t };
      }
    }
    return null;
  }

  hitTarget(tgt, amount) {
    const g = this.game;
    if (tgt.kind === 'lure') {
      tgt.ref.shake = 0.25;
      g.sfx.clink({ x: tgt.x, z: tgt.z }, 0.6);
    } else if (tgt.kind === 'turret') {
      const t = tgt.ref;
      t.flash = 0.1;
      g.sfx.clink({ x: t.t.x, z: t.t.z }, 1);
      if (damageTurret(t.t, amount)) this.breakTurret(t, 'wrecked');
    }
  }

  bossLure() {
    const l = this.liveLures[0];
    return l ? { x: l.x, z: l.z } : null;
  }

  // ---------------------------------------------------------------- frame
  update(dt, input) {
    const g = this.game;
    this.scatter = g.director.active.some((c) => c.id === 'scatter');
    this.walkers = g.horde.list.filter((z) => z.state === 'walk');
    this.liveLures = this.list.lures.filter((l) => l.t > 0);

    if (input.hit('KeyT')) this.cycle();
    if (input.hit('KeyX')) this.startDash(input);
    if (input.hit('KeyB')) this.place('mine');
    if (input.hit('KeyN')) this.place('turret');
    if (stepDash(this.dash, dt) === 'recharged') g.sfx.dashReady();
    if (this.dash.active > 0) {
      const p = g.player;
      g.fx.spark(new THREE.Vector3(p.x + (Math.random() - 0.5) * 0.6, p.y + 0.4 + Math.random(), p.z + (Math.random() - 0.5) * 0.6), new THREE.Vector3(-this.dashDir.x * 6, 0, -this.dashDir.z * 6), 0x9ff0ff, 0.04, 0.25);
    }
    this.updateAim(dt, input);
    this.updateProjectiles(dt);
    this.updatePools(dt);
    this.updateLures(dt);
    this.updateMines(dt);
    this.updateTurrets(dt);
    this.updatePickups(dt);
    this.updatePowers(dt);
    this.updateRings(dt);

    // what Scatter zombies steer around
    const d = [];
    for (const pr of this.list.projectiles) if (pr.id === 'frag') d.push({ x: pr.p.x, z: pr.p.z, r: THROWABLES.frag.radius * 0.8 });
    for (const m of this.list.mines) if (m.m.armed) d.push({ x: m.m.x, z: m.m.z, r: PLACEABLES.mine.trigger + 0.5 });
    for (const pl of this.list.pools) d.push({ x: pl.x, z: pl.z, r: THROWABLES.fire.radius });
    for (const l of this.list.lures) if (l.t < 1.2) d.push({ x: l.x, z: l.z, r: THROWABLES.lure.popRadius });
    this.dangers = d;
    this.updateHud();
  }

  cycle() {
    const next = cycleThrowable(this.inv, this.sel);
    if (next === this.sel && this.inv[next] <= 0) {
      this.game.sfx.deny();
      return;
    }
    this.sel = next;
    this.game.sfx.clink(null, 0.5);
  }

  // ---------------------------------------------------------------- throwing
  throwStart() {
    const p = this.game.player;
    const pitch = Math.min(1.4, p.pitch + 0.14);
    const dx = -Math.sin(p.yaw) * Math.cos(pitch);
    const dy = Math.sin(pitch);
    const dz = -Math.cos(p.yaw) * Math.cos(pitch);
    const rx = Math.cos(p.yaw);
    const rz = -Math.sin(p.yaw);
    let x = p.x + dx * 0.35 + rx * 0.2;
    let z = p.z + dz * 0.35 + rz * 0.2;
    const y = p.y + EYE - 0.15;
    const grid = this.game.world.grid;
    if (cellTop(grid, Math.floor(x / CELL), Math.floor(z / CELL)) > y) {
      x = p.x;
      z = p.z;
    }
    return { x, y, z, dx, dy, dz };
  }

  updateAim(dt, input) {
    const g = this.game;
    if (!this.aim && input.hit('KeyG')) {
      if (this.inv[this.sel] <= 0) this.sel = cycleThrowable(this.inv, this.sel);
      if (this.inv[this.sel] <= 0) {
        g.sfx.deny();
        g.hud.toast('No throwables · toy lockers sell them', '', 'frag');
        return;
      }
      this.aim = { id: this.sel, held: 0, beepT: 0 };
      g.sfx.clink(null, 0.4);
    }
    const a = this.aim;
    if (!a) {
      g.hud.cook(0);
      return;
    }
    a.held += dt;
    if (a.id === 'frag') {
      const f = cookedFuse(a.held);
      if (f === 'hand') {
        this.blowInHand();
        return;
      }
      a.beepT -= dt;
      if (a.beepT <= 0) {
        a.beepT = beepGap(f);
        g.sfx.fuseBeep(null, f < 0.8);
      }
      g.hud.cook(a.held / THROWABLES.frag.fuse);
    }
    // arc preview: the same physics as the real throw
    const s = this.throwStart();
    const arc = previewArc(g.world.grid, s.x, s.y, s.z, s.dx, s.dy, s.dz);
    const pos = this.arc.geometry.attributes.position;
    for (let i = 0; i < ARC_PTS; i++) {
      const q = arc.pts[Math.min(i, arc.pts.length - 1)];
      pos.setXYZ(i, q.x, q.y, q.z);
    }
    pos.needsUpdate = true;
    this.arc.geometry.computeBoundingSphere();
    const col = new THREE.Color(TOY_COLOR[a.id]);
    this.arc.material.color.copy(col);
    this.arc.visible = true;
    const r = a.id === 'frag' ? THROWABLES.frag.radius : a.id === 'fire' ? THROWABLES.fire.radius : THROWABLES.lure.popRadius;
    const gy = groundHeight(g.world.grid, arc.end.x, arc.end.z, 0.2, arc.end.y + 0.5);
    this.land.position.set(arc.end.x, gy + 0.06, arc.end.z);
    this.land.scale.setScalar(r * (0.95 + Math.sin(g.time * 8) * 0.05));
    this.land.material.color.copy(col);
    this.land.visible = true;
    if (!input.down('KeyG')) this.throwNow();
  }

  hideAim() {
    this.aim = null;
    this.arc.visible = false;
    this.land.visible = false;
    this.game.hud.cook(0);
  }

  throwNow() {
    const g = this.game;
    const a = this.aim;
    const s = this.throwStart();
    const p = createProjectile(s.x, s.y, s.z, s.dx, s.dy, s.dz);
    const mesh = throwableMesh(a.id);
    mesh.position.set(s.x, s.y, s.z);
    this.scene.add(mesh);
    this.inv[a.id] -= 1;
    const fuse = a.id === 'frag' ? cookedFuse(a.held) : 0;
    this.list.projectiles.push({ id: a.id, p, mesh, fuse, beepT: 0, age: 0 });
    if (g.roundState === 'active') trackToy(g.tracker);
    g.sfx.throwWhoosh();
    g.fx.addTrauma(0.04);
    this.hideAim();
    if (this.inv[this.sel] <= 0) this.sel = cycleThrowable(this.inv, this.sel);
  }

  // Held a Shrapnel Can past its fuse.
  blowInHand() {
    const g = this.game;
    const p = g.player;
    this.inv.frag -= 1;
    this.hideAim();
    this.fragBlast(new THREE.Vector3(p.x, p.y + 1.2, p.z));
    g.damagePlayer(70, { x: p.x, z: p.z, thorns: true });
    g.hud.toast('Cooked too long', 'red', 'frag');
  }

  updateProjectiles(dt) {
    const g = this.game;
    const grid = g.world.grid;
    const L = this.list.projectiles;
    for (let i = L.length - 1; i >= 0; i--) {
      const pr = L[i];
      const p = pr.p;
      pr.age += dt;
      const sp = Math.hypot(p.vx, p.vy, p.vz);
      const hit = stepProjectile(p, dt, grid);
      pr.mesh.position.set(p.x, p.y, p.z);
      if (!p.rest) {
        pr.mesh.rotation.x += dt * 11;
        pr.mesh.rotation.z += dt * 5;
      }
      const at = { x: p.x, z: p.z };
      if (hit && pr.id !== 'fire' && sp > 2) g.sfx.clink(at, Math.min(1, sp / 10));
      if (pr.id === 'frag') {
        pr.fuse -= dt;
        pr.beepT -= dt;
        if (pr.beepT <= 0) {
          pr.beepT = beepGap(pr.fuse);
          g.sfx.fuseBeep(at, pr.fuse < 0.8);
          pr.mesh.userData.led.visible = true;
        } else if (pr.beepT < beepGap(pr.fuse) * 0.6) pr.mesh.userData.led.visible = false;
        if (pr.fuse <= 0) {
          this.fragBlast(new THREE.Vector3(p.x, p.y + 0.2, p.z));
          this.scene.remove(pr.mesh);
          L.splice(i, 1);
        }
      } else if (pr.id === 'fire') {
        g.fx.spark(new THREE.Vector3(p.x, p.y + 0.1, p.z), new THREE.Vector3(0, 1.5, 0), 0xff9a3a, 0.05, 0.3);
        const touch = this.walkers.some((z) => Math.hypot(z.x - p.x, z.z - p.z) < 0.7 && p.y > z.y && p.y < z.y + 2);
        if (hit || touch || pr.age > 4) {
          this.shatter(p);
          this.scene.remove(pr.mesh);
          L.splice(i, 1);
        }
      } else if (p.rest || pr.age > 3) {
        this.scene.remove(pr.mesh);
        L.splice(i, 1);
        this.startLure(p);
      }
    }
  }

  // The frag: blast, gibs, shake, a flash, a scorch and a shockwave ring.
  fragBlast(pos) {
    const g = this.game;
    const d = THROWABLES.frag;
    explode(g, pos, d.radius, toyDamage(d.damage, g.round), { weapon: 'frag', sound: false, color: 0xffb040 });
    g.sfx.fragBlast(pos);
    g.fx.light(pos, 0xffc070, 90, 0.35);
    const pd = Math.hypot(g.player.x - pos.x, g.player.z - pos.z);
    g.fx.addTrauma(Math.max(0.15, 0.9 - pd * 0.05));
    g.fx.punch = Math.max(g.fx.punch, Math.max(0, 0.7 - pd * 0.03));
    if (pd < 16) g.hitstop(0.035);
    const floorY = groundHeight(g.world.grid, pos.x, pos.z, 0.2, pos.y + 0.5);
    g.fx.decal(pos.x, pos.z, 3.4, 0x120e0c, floorY);
    g.fx.sparksBurst(pos, 0xffe0a0, 36, 16);
    for (let i = 0; i < 12; i++) {
      g.fx.chunk(pos, new THREE.Vector3((Math.random() - 0.5) * 12, 3 + Math.random() * 7, (Math.random() - 0.5) * 12), i % 2 ? 0x2e2a26 : 0x4a4038, 0.08 + Math.random() * 0.1, 2.5);
    }
    this.ring(pos.x, floorY, pos.z, d.radius, 0xffc070, 0.45);
  }

  // A flat expanding ring: shockwaves, Rattler pulses, despawns.
  ring(x, y, z, radius, color, life) {
    const mesh = new THREE.Mesh(shared().ring, shared().add(color, 0.9));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + 0.08, z);
    mesh.scale.setScalar(0.1);
    this.scene.add(mesh);
    this.list.rings.push({ mesh, t: 0, life, radius });
  }

  updateRings(dt) {
    const L = this.list.rings;
    for (let i = L.length - 1; i >= 0; i--) {
      const r = L[i];
      r.t += dt;
      const k = r.t / r.life;
      r.mesh.scale.setScalar(0.1 + r.radius * Math.sqrt(k));
      r.mesh.material.opacity = 0.9 * (1 - k);
      if (k >= 1) {
        this.scene.remove(r.mesh);
        r.mesh.material.dispose();
        L.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- Pitch Jar
  shatter(p) {
    const g = this.game;
    const d = THROWABLES.fire;
    const y = groundHeight(g.world.grid, p.x, p.z, 0.2, p.y + 0.3);
    const at = new THREE.Vector3(p.x, y + 0.3, p.z);
    g.sfx.glassShatter(at);
    g.fx.sparksBurst(at, 0xff8a2a, 30, 7);
    g.fx.light(at, 0xff7a2a, 50, 0.4);
    for (let i = 0; i < 8; i++) g.fx.chunk(at, new THREE.Vector3((Math.random() - 0.5) * 5, 2 + Math.random() * 3, (Math.random() - 0.5) * 5), 0x7a3a10, 0.05, 1.5);
    const S = shared();
    const mesh = new THREE.Group();
    const pool = new THREE.Mesh(S.disc, S.add(0xff6a1a, 0.55));
    pool.rotation.x = -Math.PI / 2;
    pool.scale.setScalar(d.radius);
    const core = new THREE.Mesh(S.disc, S.add(0xffd24f, 0.4));
    core.rotation.x = -Math.PI / 2;
    core.scale.setScalar(d.radius * 0.55);
    core.position.y = 0.01;
    const glow = glowSprite(0xff7a2a, d.radius * 3, 0.5);
    glow.position.y = 0.8;
    mesh.add(pool, core, glow);
    mesh.position.set(p.x, y + 0.05, p.z);
    this.scene.add(mesh);
    g.fx.decal(p.x, p.z, d.radius * 1.6, 0x1a0c06, y);
    this.list.pools.push({ x: p.x, z: p.z, y, t: d.duration, tick: 0, crackT: 0, mesh, pool, core, glow });
  }

  updatePools(dt) {
    const g = this.game;
    const d = THROWABLES.fire;
    const L = this.list.pools;
    for (let i = L.length - 1; i >= 0; i--) {
      const pl = L[i];
      pl.t -= dt;
      const fade = Math.min(1, pl.t);
      const fl = 0.85 + Math.sin(g.time * 17 + i) * 0.08 + Math.random() * 0.07;
      pl.pool.material.opacity = 0.55 * fade * fl;
      pl.core.material.opacity = 0.4 * fade * fl;
      pl.glow.material.opacity = 0.5 * fade * fl;
      for (let k = 0; k < 3; k++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * d.radius;
        g.fx.flame(new THREE.Vector3(pl.x + Math.cos(a) * r, pl.y + 0.1, pl.z + Math.sin(a) * r), 0.2, 0.1);
      }
      pl.crackT -= dt;
      if (pl.crackT <= 0) {
        pl.crackT = 0.5 + Math.random() * 0.4;
        g.sfx.crackle({ x: pl.x, z: pl.z });
      }
      pl.tick -= dt;
      if (pl.tick <= 0) {
        pl.tick = 0.25;
        const dps = toyDamage(d.dps, g.round);
        for (const z of this.walkers) {
          if (Math.hypot(z.x - pl.x, z.z - pl.z) > d.radius || Math.abs(z.y - pl.y) > 1.2) continue;
          g.horde.damage(z, dps * 0.25, { weapon: 'fire', element: 'burn', point: new THREE.Vector3(z.x, z.y + 1.2, z.z) });
          if (z.state !== 'dying') z.burn = { t: 2, dps: dps * 0.5, tick: 0.5, weapon: 'fire' };
        }
        const p = g.player;
        if (Math.hypot(p.x - pl.x, p.z - pl.z) < d.radius && Math.abs(p.y - pl.y) < 1) g.damagePlayer(6, { x: p.x, z: p.z, thorns: true });
      }
      if (pl.t <= 0) {
        this.scene.remove(pl.mesh);
        L.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- Rattler
  startLure(p) {
    const g = this.game;
    const d = THROWABLES.lure;
    const grid = g.world.grid;
    const y = groundHeight(grid, p.x, p.z, 0.2, p.y + 0.3);
    const mesh = throwableMesh('lure');
    mesh.position.set(p.x, y + 0.08, p.z);
    const halo = glowSprite(0x5dff9c, 2.2, 0.6);
    halo.position.y = 0.3;
    mesh.add(halo);
    this.scene.add(mesh);
    const field = flowField(grid, Math.floor(p.x / CELL), Math.floor(p.z / CELL), null);
    this.list.lures.push({ x: p.x, z: p.z, y, t: d.duration, pull: d.pull, field, mesh, halo, rattleT: 0, k: 0, ringT: 0, shake: 0 });
    g.hud.toast('Rattler: the horde wants it', 'green', 'lure');
  }

  updateLures(dt) {
    const g = this.game;
    const d = THROWABLES.lure;
    const L = this.list.lures;
    for (let i = L.length - 1; i >= 0; i--) {
      const l = L[i];
      l.t -= dt;
      const at = { x: l.x, z: l.z };
      l.rattleT -= dt;
      if (l.rattleT <= 0) {
        l.rattleT = l.t < 1.2 ? 0.2 : 0.44;
        l.k = 1 - l.k;
        g.sfx.lureRattle(at, l.k);
      }
      l.ringT -= dt;
      if (l.ringT <= 0) {
        l.ringT = 0.5;
        this.ring(l.x, l.y, l.z, 6, 0x5dff9c, 0.8);
      }
      l.shake = Math.max(0, l.shake - dt);
      const j = 0.06 + l.shake * 0.3 + (l.t < 1.2 ? 0.1 : 0);
      l.mesh.rotation.set((Math.random() - 0.5) * j, l.mesh.rotation.y + dt * 3, (Math.random() - 0.5) * j);
      l.mesh.userData.led.visible = Math.sin(g.time * (l.t < 1.2 ? 40 : 16)) > 0;
      l.halo.material.opacity = 0.4 + Math.sin(g.time * 16) * 0.2;
      if (l.t <= 0) {
        const pos = new THREE.Vector3(l.x, l.y + 0.8, l.z);
        explode(g, pos, d.popRadius, toyDamage(d.popDamage, g.round), { weapon: 'lure', sound: false, color: 0x5dff9c });
        g.sfx.lurePop(pos);
        g.fx.light(pos, 0x5dff9c, 50, 0.3);
        this.ring(l.x, l.y, l.z, d.popRadius, 0x5dff9c, 0.4);
        this.scene.remove(l.mesh);
        L.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- placeables
  // Stake it a step ahead on the floor (or at your feet against a wall).
  placeSpot(ahead) {
    const p = this.game.player;
    const grid = this.game.world.grid;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    let x = p.x + fx * ahead;
    let z = p.z + fz * ahead;
    const top = cellTop(grid, Math.floor(x / CELL), Math.floor(z / CELL));
    if (top === Infinity || Math.abs(top - p.y) > 0.6) {
      x = p.x;
      z = p.z;
    }
    return { x, z, y: groundHeight(grid, x, z, 0.2, p.y + 0.5), yaw: p.yaw };
  }

  place(id) {
    const g = this.game;
    const def = PLACEABLES[id];
    if (this.inv[id] <= 0) {
      g.sfx.deny();
      g.hud.toast(`No ${def.name} · toy lockers sell them`, '', id);
      return false;
    }
    if (id === 'turret' && this.list.turrets.length >= MAX_TURRETS) {
      g.sfx.deny();
      g.hud.toast('One Sentry Post at a time', '', 'turret');
      return false;
    }
    if (!g.player.grounded) {
      g.sfx.deny();
      return false;
    }
    const s = this.placeSpot(id === 'mine' ? 1.3 : 1.7);
    this.inv[id] -= 1;
    if (g.roundState === 'active' || g.bossFight) trackToy(g.tracker);
    if (id === 'mine') this.placeMine(s);
    else this.placeTurret(s);
    return true;
  }

  placeMine(s) {
    const g = this.game;
    const S = shared();
    const mesh = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.07, 12), S.dark);
    disc.position.y = 0.035;
    const led = new THREE.Mesh(S.led, new THREE.MeshBasicMaterial({ color: 0xffb02e }));
    led.position.y = 0.09;
    // a red wire between two stakes, across your line of approach
    const wire = new THREE.Mesh(new THREE.BoxGeometry(PLACEABLES.mine.trigger * 2, 0.015, 0.015), S.add(0xff2a1a, 0.9));
    wire.position.y = 0.25;
    for (const sx of [-1, 1]) {
      const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 4), S.metal);
      stake.position.set(sx * PLACEABLES.mine.trigger, 0.15, 0);
      mesh.add(stake);
    }
    const halo = glowSprite(0xff3020, 0.9, 0.0);
    halo.position.y = 0.12;
    mesh.add(disc, led, wire, halo);
    mesh.position.set(s.x, s.y, s.z);
    mesh.rotation.y = s.yaw;
    wire.visible = false;
    this.scene.add(mesh);
    this.list.mines.push({ m: createMine(s.x, s.z, s.y), mesh, led, wire, halo });
    g.sfx.stake();
    g.fx.sparksBurst(new THREE.Vector3(s.x, s.y + 0.1, s.z), 0xffb02e, 8, 2);
  }

  updateMines(dt) {
    const g = this.game;
    const L = this.list.mines;
    for (let i = L.length - 1; i >= 0; i--) {
      const it = L[i];
      const ev = stepMine(it.m, dt, this.walkers);
      const at = { x: it.m.x, z: it.m.z };
      if (ev === 'armed') {
        g.sfx.mineArm(at);
        it.led.material.color.setHex(0xff2a1a);
        it.wire.visible = true;
      }
      if (it.m.armed) {
        const on = Math.sin(g.time * 6 + i) > 0.6;
        it.led.visible = on;
        it.halo.material.opacity = on ? 0.7 : 0.15;
        it.wire.material.opacity = 0.5 + Math.sin(g.time * 10) * 0.3;
      }
      if (ev === 'trip') {
        g.sfx.mineClick(at);
        const pos = new THREE.Vector3(it.m.x, it.m.y + 0.6, it.m.z);
        this.scene.remove(it.mesh);
        L.splice(i, 1);
        g.after(0.15, () => {
          const d = PLACEABLES.mine;
          explode(g, pos, d.radius, toyDamage(d.damage, g.round), { weapon: 'mine', sound: false, color: 0xff6030 });
          g.sfx.fragBlast(pos);
          g.fx.light(pos, 0xff6030, 70, 0.3);
          const pd = Math.hypot(g.player.x - pos.x, g.player.z - pos.z);
          g.fx.addTrauma(Math.max(0.1, 0.7 - pd * 0.04));
          g.fx.decal(pos.x, pos.z, 2.8, 0x120e0c, it.m.y);
          this.ring(pos.x, it.m.y, pos.z, d.radius, 0xff6030, 0.4);
        });
      }
    }
  }

  placeTurret(s) {
    const g = this.game;
    const S = shared();
    const mesh = new THREE.Group();
    const armour = new THREE.MeshStandardMaterial({ color: 0x3a4a5a, metalness: 0.5, roughness: 0.45, emissive: 0x000000 });
    const olive = new THREE.MeshStandardMaterial({ color: 0x4e5a2c, metalness: 0.2, roughness: 0.7 });
    const stripe = new THREE.MeshBasicMaterial({ color: 0x6ad0ff });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9963a, metalness: 0.8, roughness: 0.35 });
    const between = (a, b, r0, r1, mat) => {
      const dir = new THREE.Vector3().subVectors(b, a);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, dir.length(), 6), mat);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      return m;
    };
    // tripod: three splayed legs from a hub under the post, each with a foot pad
    const hub = new THREE.Vector3(0, 0.62, 0);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + Math.PI / 6;
      const foot = new THREE.Vector3(Math.cos(a) * 0.55, 0.03, Math.sin(a) * 0.55);
      const hip = new THREE.Vector3(Math.cos(a) * 0.07, 0.6, Math.sin(a) * 0.07);
      mesh.add(between(hip, foot, 0.028, 0.022, S.metal));
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.03, 8), S.dark);
      pad.position.copy(foot).setY(0.015);
      mesh.add(pad);
      // a brace from mid-leg back to the post keeps it from looking spindly
      const mid = hip.clone().lerp(foot, 0.45);
      mesh.add(between(mid, new THREE.Vector3(0, 0.34, 0), 0.012, 0.012, S.dark));
    }
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.12, 10), armour);
    collar.position.copy(hub);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.4, 8), S.metal);
    post.position.y = 0.84;
    mesh.add(collar, post);
    // head: turns on the post (yaw) and slumps forward when dry
    const head = new THREE.Group();
    head.position.y = 1.05;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 12), S.dark);
    ring.position.y = -0.1;
    const yokeL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 0.12), armour);
    yokeL.position.set(-0.2, -0.03, 0);
    const yokeR = yokeL.clone();
    yokeR.position.x = 0.2;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.5), armour);
    body.position.y = 0.02;
    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.4), armour);
    cowl.position.set(0, 0.16, 0.02);
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 0.025), armour);
    shield.position.set(0, 0.04, -0.27);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.345, 0.025, 0.2), stripe);
    band.position.set(0, 0.06, 0.1);
    // barrel: a vented shroud, the bore and a flash hider at the tip
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.42, 8), S.dark);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(0, 0.02, -0.48);
    const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.22, 6), S.metal);
    bore.rotation.x = Math.PI / 2;
    bore.position.set(0, 0.02, -0.78);
    const hider = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.08, 6), S.dark);
    hider.rotation.x = Math.PI / 2;
    hider.position.set(0, 0.02, -0.9);
    // ammo can on the side, with a brass belt feeding into the receiver
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.26), olive);
    box.position.set(0.29, -0.05, 0.05);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.08), brass);
    belt.position.set(0.2, 0.07, 0.02);
    belt.rotation.z = 0.5;
    // sensor: a dark lens with the status light inside
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10), S.dark);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0.16, -0.21);
    const eye = new THREE.Mesh(S.led, new THREE.MeshBasicMaterial({ color: 0x6ad0ff }));
    eye.position.set(0, 0.16, -0.235);
    const muzzle = glowSprite(0xffe0a0, 0.7, 0);
    muzzle.position.set(0, 0.02, -1.0);
    head.add(ring, yokeL, yokeR, body, cowl, shield, band, shroud, bore, hider, box, belt, lens, eye, muzzle);
    head.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    mesh.add(head);
    const halo = glowSprite(0x6ad0ff, 1.6, 0.35);
    halo.position.y = 1.1;
    mesh.add(halo);
    mesh.position.set(s.x, s.y, s.z);
    head.rotation.y = s.yaw;
    this.scene.add(mesh);
    const t = createTurret(s.x, s.z, s.y);
    const field = flowField(g.world.grid, Math.floor(s.x / CELL), Math.floor(s.z / CELL), null);
    this.list.turrets.push({ t, mesh, head, body, eye, muzzle, field, scanT: 0, target: null, dryT: -1, flash: 0, soundT: 0 });
    g.sfx.turretDeploy({ x: s.x, z: s.z });
    g.fx.sparksBurst(new THREE.Vector3(s.x, s.y + 1, s.z), 0x6ad0ff, 14, 3);
  }

  updateTurrets(dt) {
    const g = this.game;
    const grid = g.world.grid;
    const d = PLACEABLES.turret;
    const L = this.list.turrets;
    for (let i = L.length - 1; i >= 0; i--) {
      const it = L[i];
      const t = it.t;
      it.flash = Math.max(0, it.flash - dt);
      it.body.material.emissive.setHex(it.flash > 0 ? 0x803020 : 0x000000);
      it.muzzle.material.opacity = Math.max(0, it.muzzle.material.opacity - dt * 20);
      if (it.dryT >= 0) {
        it.dryT -= dt;
        it.head.rotation.x = Math.min(0.6, it.head.rotation.x + dt);
        if (it.dryT < 0) this.breakTurret(it, 'dry');
        continue;
      }
      it.scanT -= dt;
      if (it.target && (it.target.state !== 'walk' || it.target.hp <= 0)) it.target = null;
      if (it.scanT <= 0) {
        it.scanT = 0.15;
        it.target = turretTarget(t, this.walkers, (z) => lineOfSight3D(grid, t.x, t.y + 1.1, t.z, z.x, z.y + 1.1, z.z));
      }
      let aligned = false;
      if (it.target) {
        const want = Math.atan2(-(it.target.x - t.x), -(it.target.z - t.z));
        let diff = want - it.head.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        it.head.rotation.y += diff * Math.min(1, dt * 14);
        aligned = Math.abs(diff) < 0.25;
      } else it.head.rotation.y += dt * 0.8;
      it.eye.material.color.setHex(it.target ? 0xff3020 : 0x6ad0ff);
      const shots = stepTurret(t, dt, aligned);
      if (shots > 0) {
        const z = it.target;
        const from = new THREE.Vector3(t.x, t.y + 1.08, t.z);
        const to = new THREE.Vector3(z.x, z.y + 1.1, z.z);
        const dir = to.clone().sub(from).normalize();
        from.addScaledVector(dir, 0.95);
        for (let s = 0; s < shots && z.state === 'walk'; s++) {
          g.horde.damage(z, toyDamage(d.damage, g.round), { weapon: 'turret', part: 'body', point: to.clone(), dir: { x: dir.x, z: dir.z }, knockback: 0.3 });
        }
        g.fx.tracer(from, to, 0xbfe8ff, 0.03);
        g.fx.spark(from, dir.clone().multiplyScalar(6), 0xffe0a0, 0.05, 0.1);
        it.muzzle.material.opacity = 1;
        it.head.position.z = 0.04;
        g.sfx.turretShot({ x: t.x, z: t.z });
      } else it.head.position.z *= 0.8;
      if (t.ammo <= 0) {
        it.dryT = 2.5;
        g.sfx.turretEmpty({ x: t.x, z: t.z });
        g.hud.toast('Sentry Post is dry', '', 'turret');
      }
    }
  }

  breakTurret(it, why) {
    const g = this.game;
    const t = it.t;
    const pos = new THREE.Vector3(t.x, t.y + 1, t.z);
    if (why === 'wrecked') {
      g.sfx.turretBreak(pos);
      g.fx.blast(pos, 2, 0x6ad0ff);
      for (let i = 0; i < 10; i++) g.fx.chunk(pos, new THREE.Vector3((Math.random() - 0.5) * 6, 3 + Math.random() * 4, (Math.random() - 0.5) * 6), i % 2 ? 0x3a4a5a : 0x5a6068, 0.1, 2.5);
      g.hud.toast('The horde wrecked your Sentry Post', 'red', 'turret');
    } else {
      g.fx.sparksBurst(pos, 0x6ad0ff, 12, 3);
      g.sfx.clink({ x: t.x, z: t.z }, 0.8);
    }
    t.dead = true;
    this.scene.remove(it.mesh);
    const k = this.list.turrets.indexOf(it);
    if (k >= 0) this.list.turrets.splice(k, 1);
  }

  // ---------------------------------------------------------------- power-ups
  spawnPickup(id, x, y, z) {
    const g = this.game;
    const P = POWERUPS[id];
    const S = shared();
    const mesh = new THREE.Group();
    const iconTex = typeof document !== 'undefined' ? iconTexture(id === 'board' ? 'board' : id, P.color) : null;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTex, color: 0xffffff, transparent: true, depthWrite: false }));
    sprite.scale.setScalar(0.95);
    sprite.position.y = 1.1;
    const glow = glowSprite(P.color, 2.6, 0.75);
    glow.position.y = 1.1;
    const ring = new THREE.Mesh(S.ring, S.add(P.color, 0.8));
    ring.rotation.x = -Math.PI / 2;
    ring.scale.setScalar(0.8);
    ring.position.y = 0.05;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.25, 7, 8, 1, true), S.add(P.color, 0.18));
    beam.position.y = 3.5;
    mesh.add(glow, sprite, ring, beam);
    const gy = groundHeight(g.world.grid, x, z, 0.2, y + 0.5);
    mesh.position.set(x, gy, z);
    this.scene.add(mesh);
    this.list.pickups.push({ id, x, z, y: gy, life: POWERUP_LIFE, mesh, sprite, glow, ring });
    g.sfx.powerSpawn({ x, z });
    g.fx.sparksBurst(new THREE.Vector3(x, gy + 1, z), P.color, 18, 4);
  }

  updatePickups(dt) {
    const g = this.game;
    const p = g.player;
    const L = this.list.pickups;
    for (let i = L.length - 1; i >= 0; i--) {
      const it = L[i];
      it.life -= dt;
      const t = g.time;
      it.sprite.position.y = 1.1 + Math.sin(t * 3 + i) * 0.15;
      it.glow.position.y = it.sprite.position.y;
      it.glow.material.opacity = 0.6 + Math.sin(t * 6) * 0.15;
      it.ring.scale.setScalar(0.8 + Math.sin(t * 4) * 0.08);
      it.ring.rotation.z += dt * 2;
      // blink faster as it runs out
      it.mesh.visible = it.life > 6 || Math.sin(t * (it.life > 3 ? 12 : 24)) > -0.3;
      if (Math.hypot(p.x - it.x, p.z - it.z) < 1.5 && Math.abs(p.y - it.y) < 2.2) {
        this.collect(it.id, it);
        this.scene.remove(it.mesh);
        L.splice(i, 1);
        continue;
      }
      if (it.life <= 0) {
        g.fx.sparksBurst(new THREE.Vector3(it.x, it.y + 1, it.z), POWERUPS[it.id].color, 10, 2);
        this.scene.remove(it.mesh);
        L.splice(i, 1);
      }
    }
  }

  collect(id, at = null) {
    const g = this.game;
    const P = POWERUPS[id];
    const p = g.player;
    g.sfx.powerPickup(id);
    g.hud.powerCard(id, P.name, P.text, P.color);
    g.fx.punch = Math.max(g.fx.punch, 0.6);
    if (at) g.fx.sparksBurst(new THREE.Vector3(at.x, at.y + 1, at.z), P.color, 30, 6);
    this.powers = activatePower(this.powers, id);
    if (id === 'ammo') {
      for (const gun of p.guns) {
        gun.mag = gun.stats.mag;
        gun.reserve = gun.stats.reserve;
      }
      this.inv.frag = THROWABLES.frag.cap;
    } else if (id === 'nuke') {
      // Hush: everything you can see drops where it stands
      g.sfx.hush();
      g.fx.addTrauma(0.6);
      g.slowT = Math.max(g.slowT, 0.5);
      const eyeY = p.y + EYE;
      let n = 0;
      for (const z of [...g.horde.list]) {
        if (z.state === 'dying') continue;
        if (z.state !== 'telegraph' && !lineOfSight3D(g.world.grid, p.x, eyeY, p.z, z.x, z.y + 1.2, z.z) && Math.hypot(z.x - p.x, z.z - p.z) > 12) continue;
        g.horde.kill(z, { gib: true, noReward: true });
        n++;
      }
      g.addPoints(NUKE_POINTS);
      g.hud.toast(`Hush · ${n} dropped`, 'gold', 'nuke');
    } else if (id === 'board') {
      let n = 0;
      for (const win of g.world.windows) {
        if (win.count >= 5) continue;
        g.world.setBoards(win, 5);
        g.fx.sparksBurst(new THREE.Vector3(win.fx, 1.5, win.fz), 0xc89a5a, 8, 3);
        n++;
      }
      g.sfx.boardPlace({ x: p.x, z: p.z });
      if (n) g.addPoints(50 * n);
      g.hud.toast(`Shutters · ${n} window${n === 1 ? '' : 's'} rebuilt`, 'gold', 'board');
    }
    g.hud.dirty = true;
  }

  updatePowers(dt) {
    const g = this.game;
    const before = { ...this.powers };
    const r = tickPowers(this.powers, dt);
    this.powers = r.timers;
    for (const [id, t] of Object.entries(this.powers)) {
      if (t <= 3 && Math.ceil(t) !== Math.ceil(before[id])) g.sfx.powerTick();
    }
    for (const id of r.ended) {
      g.sfx.powerEnd();
      g.hud.toast(`${POWERUPS[id].name} wore off`, '', id);
    }
  }

  // ---------------------------------------------------------------- dash
  startDash(input) {
    const g = this.game;
    const p = g.player;
    let fwd = 0;
    let right = 0;
    if (input.down('KeyW')) fwd += 1;
    if (input.down('KeyS')) fwd -= 1;
    if (input.down('KeyD')) right += 1;
    if (input.down('KeyA')) right -= 1;
    if (!tryDash(this.dash)) {
      if (this.dash.charges <= 0) g.sfx.deny();
      return;
    }
    this.dashDir = dashVector(p.yaw, fwd, right);
    g.sfx.dash();
    g.fx.punch = Math.max(g.fx.punch, 0.5);
    g.fx.addTrauma(0.05);
  }

  // Called by the player before the move step while a dash is active.
  applyDash(m) {
    if (this.dash.active <= 0) return;
    m.vx = this.dashDir.x * DASH.speed;
    m.vz = this.dashDir.z * DASH.speed;
    if (!m.grounded) m.vy = Math.max(m.vy, DASH.upAir);
  }

  // ---------------------------------------------------------------- locker
  openLocker() {
    const g = this.game;
    g.input.unlock();
    g.sfx.locker();
    const render = () => {
      const cards = LOCKER.map((l, i) => {
        const d = toyDef(l.id);
        const full = !canBuy(this.inv, l.id);
        const afford = g.points >= l.cost;
        const rows = toySheet(l.id, this.inv).map(([k, v]) => `<span class="${k === 'Carry' ? 'up' : ''}"><b>${esc(k)}</b> ${esc(v)}</span>`).join('');
        const key = { frag: 'G', fire: 'G', lure: 'G', mine: 'B', turret: 'N' }[l.id];
        return `
          <button class="card toy" style="--c:${TOY_COLOR[l.id]}" data-action="buy" data-arg="${l.id}" ${full || !afford ? 'disabled' : ''}>
            <span class="key">${i + 1}</span>
            <span class="ticon">${icon(l.id)}</span>
            <span class="name">${esc(d.name)}</span>
            <span class="rarity">${l.give > 1 ? `${l.give} per buy · ` : ''}use with ${key}${['frag', 'fire', 'lure'].includes(l.id) ? ' (T cycles)' : ''}</span>
            <span class="text">${esc(d.text)}</span>
            <div class="deltas">${rows}</div>
            <span class="cost ${afford ? '' : 'no'}">${full ? 'Full' : l.cost.toLocaleString('en-US')}</span>
          </button>`;
      }).join('');
      return `
        <div class="panel locker-panel" role="dialog" aria-label="Toy locker">
          <h2><span class="ico" style="width:36px;height:36px">${icon('frag')}</span> Toy locker</h2>
          <p class="sub">You have <b>${g.points.toLocaleString('en-US')}</b> · number keys buy</p>
          <div class="cards locker">${cards}</div>
          <div class="row"><button class="ghost" data-action="close">Close (Esc)</button></div>
        </div>`;
    };
    const close = () => {
      g.hud.closeOverlay();
      g.input.lock();
    };
    const buyToy = (id) => {
      const l = LOCKER.find((x) => x.id === id);
      if (!l || !canBuy(this.inv, id) || !g.spend(l.cost)) return;
      this.inv = buy(this.inv, id);
      if (g.roundState === 'active') trackUse(g.tracker, 'machine');
      g.sfx.locker();
      g.hud.toast(`${toyDef(id).name} · ${this.inv[id]}/${toyDef(id).cap}`, 'gold', id);
      if (THROWABLES[id] && this.inv[this.sel] <= 0) this.sel = id;
      g.hud.openOverlay(render(), handlers, keys);
    };
    const handlers = { buy: buyToy, close };
    const keys = (e) => {
      if (e.key === 'Escape') close();
      const n = Number(e.key);
      if (n >= 1 && n <= LOCKER.length) buyToy(LOCKER[n - 1].id);
    };
    g.hud.openOverlay(render(), handlers, keys);
  }

  // ---------------------------------------------------------------- HUD
  updateHud() {
    const g = this.game;
    const tur = this.list.turrets[0];
    const key = [this.inv.frag, this.inv.fire, this.inv.lure, this.inv.mine, this.inv.turret, this.sel, this.dash.charges, tur ? Math.ceil(tur.t.ammo / 10) : -1, this.aim ? 1 : 0].join(',');
    if (key !== this.hudKey) {
      this.hudKey = key;
      const chip = (id, n, extra = '') => `<span class="tchip ${n > 0 ? '' : 'none'} ${this.sel === id ? 'on' : ''}" style="--c:${TOY_COLOR[id]}" title="${esc(toyDef(id).name)}">${icon(id)}<b>${n}</b>${extra}</span>`;
      const pips = Array.from({ length: DASH.charges }, (_, i) => `<i class="${i < this.dash.charges ? 'full' : ''}"></i>`).join('');
      g.hud.toyBar(`
        <span class="tgroup">${chip('frag', this.inv.frag)}${chip('fire', this.inv.fire)}${chip('lure', this.inv.lure)}<kbd>G</kbd></span>
        <span class="tgroup">${chip('mine', this.inv.mine)}<kbd>B</kbd>${chip('turret', this.inv.turret, tur ? `<small>${tur.t.ammo}</small>` : '')}<kbd>N</kbd></span>
        <span class="tgroup dash" title="Shunt (dash)">${icon('dash')}<span class="pips">${pips}</span><kbd>X</kbd></span>`);
    }
    const ids = Object.keys(this.powers);
    const pkey = ids.map((id) => `${id}:${Math.ceil(this.powers[id] * 4)}`).join(',');
    if (pkey !== this.powerKey) {
      this.powerKey = pkey;
      g.hud.powerTimers(ids.map((id) => ({ id, name: POWERUPS[id].name, color: POWERUPS[id].color, k: this.powers[id] / POWERUPS[id].duration, left: Math.ceil(this.powers[id]) })));
    }
  }
}
