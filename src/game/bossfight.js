// Boss encounter glue: runs the pure boss state machine (logic/boss.js) and
// turns its events into telegraphs, impacts, the stagger payoff and HUD cues.
import * as THREE from 'three';
import { createBoss, updateBoss, damageBoss, TILE, BOSSES } from '../logic/boss.js';
import { buildBoss, box } from './models.js';
import { stripeTexture } from './textures.js';
import { PLAYER_R } from './player.js';
import { moveCircle } from '../logic/nav.js';
import { burnFrom } from '../logic/cards.js';

const DASH = 0.8;
const GAP = 0.5;
const MAX_LANE = 13 * TILE;

function notchSprite() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false }));
  sprite.scale.set(2.4, 0.9, 1);
  sprite.renderOrder = 20;
  let last = -1;
  sprite.draw = (n, staggerK = -1) => {
    const key = n * 1000 + Math.round(staggerK * 100);
    if (key === last) return;
    last = key;
    g.clearRect(0, 0, 256, 96);
    // three notches: filled squares for hits, hollow for remaining (shape, not just colour)
    for (let i = 0; i < 3; i++) {
      const x = 28 + i * 74;
      g.lineWidth = 8;
      g.strokeStyle = '#ffffff';
      g.strokeRect(x, 10, 52, 52);
      if (i < n) {
        g.fillStyle = '#ffe14a';
        g.fillRect(x + 8, 18, 36, 36);
      }
    }
    if (staggerK >= 0) {
      g.fillStyle = 'rgba(0,0,0,0.6)';
      g.fillRect(20, 72, 216, 18);
      g.fillStyle = '#ffe14a';
      g.fillRect(22, 74, 212 * staggerK, 14);
    }
    tex.needsUpdate = true;
  };
  sprite.draw(0);
  return sprite;
}

export class BossFight {
  constructor(game, kindId, hp) {
    this.game = game;
    const w = game.world;
    const start = w.def.bossStart;
    const x = (start[0] + 0.5) * 2;
    const z = (start[1] + 0.5) * 2;
    this.boss = createBoss(kindId, { x, z, hp, facing: Math.PI / 2 });
    this.kind = BOSSES[kindId];
    this.arena = { minX: w.bounds.minX, maxX: w.bounds.maxX, minZ: w.bounds.minZ, maxZ: w.bounds.maxZ };
    this.model = buildBoss(kindId);
    this.hitMeshes = this.model.hitMeshes;
    for (const m of this.hitMeshes) m.userData.boss = true;
    game.scene.add(this.model.root);
    this.root = this.model.root;
    this.anim = { t: 0, crumple: 0, plate: 0, swing: 0, flash: 0 };
    this.thorns = [];

    // lane telegraph
    this.lane = new THREE.Group();
    this.lane.renderOrder = 12;
    game.scene.add(this.lane);
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.95, depthWrite: false, fog: false });
    this.dashes = [];
    const n = Math.ceil(MAX_LANE / (DASH + GAP)) + 1;
    for (let i = 0; i < n; i++) {
      for (const side of [-1, 1]) {
        const d = box(0.14, 0.02, DASH, dashMat);
        d.userData.side = side;
        d.userData.start = i * (DASH + GAP);
        d.renderOrder = 12;
        this.lane.add(d);
        this.dashes.push(d);
      }
    }
    this.endCap = box(1, 0.02, 0.14, dashMat);
    this.endCap.renderOrder = 12;
    this.lane.add(this.endCap);
    this.stripeTex = stripeTexture();
    this.fill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.stripeTex, transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
    this.fill.rotation.x = -Math.PI / 2;
    this.fill.renderOrder = 11;
    this.lane.add(this.fill);
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    this.edges = [box(0.18, 0.03, 1, edgeMat), box(0.18, 0.03, 1, edgeMat)];
    for (const e of this.edges) {
      e.renderOrder = 13;
      this.lane.add(e);
    }
    this.lane.visible = false;

    this.notches = notchSprite();
    game.scene.add(this.notches);
    this.syncModel(0);
  }

  get name() {
    return this.kind.name;
  }

  dispose() {
    const s = this.game.scene;
    s.remove(this.root, this.lane, this.notches);
    for (const t of this.thorns) s.remove(t.mesh);
  }

  damage(amount, { part, point, weapon, element = null }) {
    const b = this.boss;
    if (b.state === 'dead') return;
    if (element === 'fire') {
      if (!this.burn) this.game.sfx.ignite({ x: b.x, z: b.z });
      this.burn = burnFrom(amount, this.burn);
    }
    const weak = part === 'core';
    const res = damageBoss(b, amount, { weakPoint: weak });
    this.anim.flash = 0.06;
    const open = b.state === 'staggered' || res.killed;
    const cls = weak && open ? 'crit' : open ? 'head' : element === 'burn' ? 'burn' : '';
    if (point) {
      this.game.fx.number(point, Math.round(res.damage), cls);
      this.game.fx.sparksBurst(point, weak && open ? 0xffe14a : this.model.accentHex, weak ? 10 : 4, 5);
      this.game.fx.gore(point, null, 2, { colors: [0x3a1010], speed: 3, size: 0.1 });
    }
    if (weak && open) this.game.hud.hitmarker('head');
    if (res.killed) this.game.onBossKilled(this);
  }

  update(dt) {
    const game = this.game;
    const b = this.boss;
    const p = game.player;
    const enemies = [];
    // Cinder Core burn: flames on the body and a tick every half second
    if (this.burn && b.state !== 'dead') {
      const br = this.burn;
      br.t -= dt;
      br.tick -= dt;
      const r = b.radius || 1.5;
      for (let i = 0; i < 2; i++) game.fx.flame(new THREE.Vector3(b.x + (Math.random() - 0.5) * r, 0.5 + Math.random() * r * 1.6, b.z + (Math.random() - 0.5) * r), 0.24, 0.3);
      if (br.tick <= 0) {
        br.tick += 0.5;
        this.damage(br.dps * 0.5, { part: 'body', point: new THREE.Vector3(b.x, 1 + r, b.z), element: 'burn' });
      }
      if (this.burn && this.burn.t <= 0) this.burn = null;
    } else if (b.state === 'dead') this.burn = null;
    for (const z of game.horde.list) {
      if (z.state === 'walk' || z.state === 'enter') enemies.push({ id: z.id, x: z.x, z: z.z, r: 0.42, elite: z.elite, ref: z });
    }
    const events = b.state === 'dead' ? [] : updateBoss(b, dt, { player: { x: p.x, z: p.z, r: PLAYER_R }, enemies, arena: this.arena, lure: game.toys.bossLure() });
    const byId = new Map(enemies.map((e) => [e.id, e.ref]));
    const pos = { x: b.x, z: b.z };
    for (const e of events) {
      switch (e.type) {
        case 'track':
          game.sfx.bossTrack(pos, b.rules.trackTime);
          game.hud.bossCue('track');
          break;
        case 'lock':
          game.sfx.bossLock(pos);
          game.hud.bossCue('lock');
          game.fx.addTrauma(0.15);
          break;
        case 'charge':
          game.sfx.bossCharge(pos);
          game.hud.bossCue('charge');
          this.notches.draw(0);
          break;
        case 'hitEnemy': {
          const z = byId.get(e.id);
          if (z) game.horde.kill(z, { byBoss: true, gib: true, dir: { x: Math.cos(b.lane.angle), z: Math.sin(b.lane.angle) }, weapon: 'boss' });
          game.sfx.bossImpact(e.count, pos);
          game.fx.addTrauma(0.22 + e.count * 0.08);
          this.notches.draw(e.count);
          game.hud.bossNotch(e.count);
          if (e.count >= b.rules.staggerHits) game.hitstop(0.16);
          else game.hitstop(0.035);
          break;
        }
        case 'shove': {
          const z = byId.get(e.id);
          if (z) {
            const a = b.lane ? b.lane.angle : 0;
            z.knock.x += -Math.sin(a) * 6;
            z.knock.z += Math.cos(a) * 6;
          }
          break;
        }
        case 'hitPlayer': {
          game.damagePlayer(e.damage, { x: b.x, z: b.z, boss: true });
          const np = moveCircle(game.world.grid, p.x, p.z, e.push.x * e.pushDistance, e.push.z * e.pushDistance, PLAYER_R);
          p.place(np.x, np.z);
          game.fx.addTrauma(0.7);
          break;
        }
        case 'stagger':
          // the payoff: freeze, punch, crumple, open
          game.hitstop(0.2);
          game.fx.punch = 1;
          game.fx.addTrauma(0.6);
          game.fx.blast(new THREE.Vector3(b.x, 1.5, b.z), 3.2, 0xffe14a);
          game.sfx.bossStagger(pos);
          game.hud.bossCue('stagger');
          game.hud.toast('Ammo knocked loose', 'gold', 'supply');
          game.restockOnStagger();
          game.stats.staggers += 1;
          break;
        case 'miss':
          game.sfx.rumble(pos);
          game.fx.addTrauma(0.3);
          game.hud.bossCue('miss');
          this.notches.draw(0);
          break;
        case 'thorns':
          this.addThorns(e);
          break;
        case 'swipe': {
          this.anim.swing = 0.5;
          game.sfx.swipe(pos);
          const d = Math.hypot(p.x - b.x, p.z - b.z);
          if (d < b.rules.swipeRange + 0.3) game.damagePlayer(e.damage, { x: b.x, z: b.z, boss: true });
          break;
        }
        case 'staggerEnd':
        case 'recovered':
          game.hud.bossCue('pursuit');
          this.notches.draw(0);
          break;
        default:
          break;
      }
    }
    // thorns hurt while you stand in them
    game.inThorns = false;
    for (let i = this.thorns.length - 1; i >= 0; i--) {
      const t = this.thorns[i];
      t.life -= dt;
      const dx = p.x - t.from.x;
      const dz = p.z - t.from.z;
      const along = dx * t.dir.x + dz * t.dir.z;
      const lat = Math.abs(dx * -t.dir.z + dz * t.dir.x);
      if (along > 0 && along < t.len && lat < t.width / 2) {
        game.inThorns = true;
        t.tick -= dt;
        if (t.tick <= 0) {
          t.tick = 0.5;
          game.damagePlayer(8, { x: p.x, z: p.z, thorns: true });
        }
      }
      t.mesh.scale.y = Math.min(1, t.life);
      if (t.life <= 0) {
        game.scene.remove(t.mesh);
        this.thorns.splice(i, 1);
      }
    }
    this.syncModel(dt);
  }

  addThorns(e) {
    const g = new THREE.Group();
    const dx = e.to.x - e.from.x;
    const dz = e.to.z - e.from.z;
    const len = Math.hypot(dx, dz);
    const dir = { x: dx / (len || 1), z: dz / (len || 1) };
    const mat = new THREE.MeshLambertMaterial({ color: 0x6a1a4a, emissive: 0x3a0a2a });
    const cone = new THREE.ConeGeometry(0.18, 1.0, 4);
    for (let s = 0; s < len; s += 0.6) {
      for (let k = 0; k < 3; k++) {
        const m = new THREE.Mesh(cone, mat);
        const lat = (Math.random() - 0.5) * e.width;
        m.position.set(e.from.x + dir.x * s - dir.z * lat, 0.4, e.from.z + dir.z * s + dir.x * lat);
        m.rotation.set((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6);
        g.add(m);
      }
    }
    this.game.scene.add(g);
    this.thorns.push({ mesh: g, from: { ...e.from }, dir, len, width: e.width, life: 5, tick: 0 });
    this.game.hud.toast('Thorns: a missed charge leaves them', 'pink');
  }

  syncModel(dt) {
    const b = this.boss;
    const m = this.model;
    const a = this.anim;
    a.t += dt;
    const root = this.root;
    root.position.set(b.x, 0, b.z);
    root.rotation.y = Math.atan2(Math.cos(b.facing), Math.sin(b.facing));

    const st = b.state;
    const crumpleTarget = st === 'staggered' ? 1 : st === 'dead' ? 1.4 : 0;
    a.crumple += (crumpleTarget - a.crumple) * Math.min(1, dt * (crumpleTarget > a.crumple ? 14 : 4));
    const plateTarget = st === 'staggered' || st === 'dead' ? 1 : 0;
    a.plate += (plateTarget - a.plate) * Math.min(1, dt * 10);
    a.swing = Math.max(0, a.swing - dt);
    a.flash = Math.max(0, a.flash - dt);

    let lean = 0;
    let walk = 0;
    let shake = 0;
    if (st === 'pursuit') walk = 1;
    if (st === 'tracking') {
      lean = -0.15;
      shake = 0.03;
    }
    if (st === 'locked') {
      lean = 0.35;
      shake = 0.06;
    }
    if (st === 'charging') {
      lean = 0.5;
      walk = 3;
    }
    m.body.rotation.x = lean + a.crumple * 0.75;
    m.body.position.y = 1.5 - a.crumple * 0.6;
    m.body.position.x = (Math.random() - 0.5) * shake;
    const ph = a.t * (3 + walk * 3);
    m.legs[0].rotation.x = Math.sin(ph) * 0.35 * Math.min(1, walk);
    m.legs[1].rotation.x = -Math.sin(ph) * 0.35 * Math.min(1, walk);
    const armBase = st === 'staggered' ? 0.2 : st === 'tracking' ? -1.6 : st === 'locked' ? -0.4 : -0.2;
    const swing = a.swing > 0 ? -Math.sin((a.swing / 0.5) * Math.PI) * 2.2 : 0;
    m.arms[0].rotation.x = armBase + Math.sin(ph) * 0.2 * walk + swing;
    m.arms[1].rotation.x = armBase - Math.sin(ph) * 0.2 * walk;
    for (const hinge of m.plates) hinge.rotation.x = -hinge.userData.dir * 1.9 * a.plate;
    // the weak point glows and pulses while open
    if (a.plate > 0.5) m.coreMat.color.setHex(Math.sin(a.t * 18) > 0 ? 0xffe14a : 0xffa020);
    else m.coreMat.color.setHex(0x552a14);
    for (const mat of m.materials) mat.emissive.setHex(a.flash > 0 ? 0x664444 : 0x000000);
    if (st === 'dead') root.position.y = -Math.max(0, a.crumple - 1) * 3;

    // lane telegraph
    const lane = b.lane;
    if (lane && (st === 'tracking' || st === 'locked' || st === 'charging')) {
      this.lane.visible = true;
      this.lane.position.set(lane.x, 0.06, lane.z);
      this.lane.rotation.y = Math.atan2(Math.cos(lane.angle), Math.sin(lane.angle));
      const locked = lane.locked;
      const half = lane.width / 2;
      for (const d of this.dashes) {
        d.visible = !locked && d.userData.start < lane.length;
        d.position.set(d.userData.side * half, 0, d.userData.start + DASH / 2);
        d.scale.z = Math.min(1, (lane.length - d.userData.start) / DASH);
        d.position.z = d.userData.start + (DASH * d.scale.z) / 2;
      }
      this.endCap.visible = !locked;
      this.endCap.scale.x = lane.width;
      this.endCap.position.set(0, 0, lane.length);
      this.fill.visible = locked;
      this.fill.scale.set(lane.width, lane.length, 1);
      this.fill.position.set(0, -0.01, lane.length / 2);
      this.stripeTex.repeat.set(1, lane.length / lane.width);
      this.stripeTex.offset.y = -a.t * 1.5;
      for (const [i, e] of this.edges.entries()) {
        e.visible = locked;
        e.scale.z = lane.length;
        e.position.set((i ? 1 : -1) * half, 0.01, lane.length / 2);
      }
    } else this.lane.visible = false;

    // notches above, stagger timer beneath
    this.notches.position.set(b.x, st === 'staggered' ? 3.6 : 4.6, b.z);
    this.notches.visible = st === 'charging' || st === 'staggered' || st === 'locked';
    if (st === 'staggered') this.notches.draw(3, Math.max(0, b.timer / b.rules.staggerTime));
    // raycasts this frame must see where the boss is now, not last render
    root.updateMatrixWorld(true);
  }
}
