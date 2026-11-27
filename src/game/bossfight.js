// Boss encounter glue: runs the pure boss state machine (logic/boss.js) and
// turns its events into telegraphs, impacts, the stagger payoff and HUD cues.
import * as THREE from 'three';
import { createBoss, updateBoss, damageBoss, TILE, BOSSES, createRing, stepRing, inBlast } from '../logic/boss.js';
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
    // the boss keeps to its floor; decks and stairs are the player's
    const bb = w.def.bossBounds;
    this.arena = bb
      ? { minX: bb.x0 * 2, maxX: (bb.x1 + 1) * 2, minZ: bb.z0 * 2, maxZ: (bb.z1 + 1) * 2 }
      : { minX: w.bounds.minX, maxX: w.bounds.maxX, minZ: w.bounds.minZ, maxZ: w.bounds.maxZ };
    this.model = buildBoss(kindId);
    this.hitMeshes = this.model.hitMeshes;
    for (const m of this.hitMeshes) m.userData.boss = true;
    game.scene.add(this.model.root);
    this.root = this.model.root;
    this.anim = { t: 0, crumple: 0, plate: 0, swing: 0, flash: 0, raise: 0, rear: 0, slamT: 0 };
    this.thorns = [];
    // live attack pieces: shockwave rings, lobbed rocks, root bursts and their floor markers
    this.rings = [];
    this.rocks = [];
    this.roots = [];
    this.marks = [];
    this.thorny = kindId === 'thornmother';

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
    for (const list of [this.rings, this.rocks, this.roots, this.marks]) for (const it of list) s.remove(it.mesh);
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
    const events = b.state === 'dead' ? [] : updateBoss(b, dt, { player: { x: p.x, z: p.z, r: PLAYER_R, vx: p.vx, vz: p.m.vz }, enemies, arena: this.arena, lure: game.toys.bossLure() });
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
        case 'windup':
          this.windup(e);
          break;
        case 'slam':
          this.slam(e);
          break;
        case 'hurl':
          this.hurl(e);
          break;
        case 'roots':
          this.rootBurst(e);
          break;
        case 'roar':
          this.summon(e.count);
          break;
        case 'phase':
          game.hud.banner(`${this.kind.name} enraged`, e.phase === 2 ? 'Last stand: a missed charge comes again' : 'Faster, and it calls the horde', 2400, 'boss');
          game.fx.addTrauma(0.5);
          for (const mat of this.model.materials) if (mat.color) mat.color.multiplyScalar(e.phase === 2 ? 1.25 : 1.15);
          break;
        case 'chain':
          game.hud.bossCue('chain');
          game.sfx.bossRoar(pos);
          break;
        case 'staggerEnd':
        case 'recovered':
          game.hud.bossCue('pursuit');
          this.notches.draw(0);
          break;
        default:
          break;
      }
    }
    this.updateAttacks(dt);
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

  // ---------------------------------------------------------------- acts
  // A floor marker: a ring that fills in as the hit comes, in the act's colour.
  addMark(x, z, radius, color, time) {
    const g = new THREE.Group();
    const y = this.game.horde.groundAt(x, z) + 0.05;
    const edge = new THREE.Mesh(new THREE.RingGeometry(radius - 0.12, radius, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    const fill = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    edge.rotation.x = fill.rotation.x = -Math.PI / 2;
    edge.renderOrder = fill.renderOrder = 12;
    g.add(fill, edge);
    g.position.set(x, y, z);
    this.game.scene.add(g);
    const m = { mesh: g, fill, edge, t: 0, time, life: time + 0.15 };
    fill.scale.setScalar(0.05);
    this.marks.push(m);
    return m;
  }

  windup(e) {
    const game = this.game;
    const b = this.boss;
    const pos = { x: b.x, z: b.z };
    if (e.id === 'slam') {
      this.anim.raise = e.time;
      game.hud.bossCue('slam');
      game.sfx.bossTrack(pos, e.time);
      this.addMark(b.x, b.z, 3.2, 0xff3a2a, e.time);
    } else if (e.id === 'hurl') {
      this.anim.rear = e.time;
      game.sfx.groan(pos, 0.5);
      this.hurlMark = this.addMark(e.target.x, e.target.z, 2.4, this.thorny ? 0xc04aff : 0xff7a2a, e.time + 0.95);
    } else if (e.id === 'roots') {
      this.anim.raise = e.time;
      game.sfx.rumble(pos);
      for (const sp of e.spots) this.addMark(sp.x, sp.z, 1.5, 0xc04aff, e.time + 0.9);
    } else if (e.id === 'roar') {
      this.anim.rear = e.time;
      game.hud.bossCue('roar');
      game.sfx.bossRoar(pos);
      game.fx.addTrauma(0.35);
    }
  }

  slam(e) {
    const game = this.game;
    const pos = new THREE.Vector3(e.x, 0.3, e.z);
    this.anim.slamT = 0.35;
    game.sfx.explosion({ x: e.x, z: e.z });
    game.sfx.stomp({ x: e.x, z: e.z });
    game.fx.addTrauma(0.55);
    game.fx.blast(pos, 3, 0xff6a3a);
    for (let i = 0; i < 18; i++) game.fx.chunk(pos, new THREE.Vector3((Math.random() - 0.5) * 9, 3 + Math.random() * 5, (Math.random() - 0.5) * 9), 0x5a5048, 0.18, 2);
    for (let k = 0; k < e.rings; k++) {
      const ring = createRing(e.x, e.z, { speed: e.speed, max: e.max, width: e.width, damage: e.damage, delay: k * 0.45 });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 64), new THREE.MeshBasicMaterial({ color: 0xff5a2a, transparent: true, opacity: 0.9, depthWrite: false, fog: false, side: THREE.DoubleSide }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(e.x, 0.12, e.z);
      mesh.renderOrder = 13;
      mesh.visible = false;
      // a low wall of light so the ring reads as something to jump
      const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.6, 64, 1, true), new THREE.MeshBasicMaterial({ color: 0xff8a4a, transparent: true, opacity: 0.35, depthWrite: false, fog: false, side: THREE.DoubleSide }));
      wall.position.y = 0.3;
      wall.rotation.x = Math.PI / 2;
      mesh.add(wall);
      game.scene.add(mesh);
      this.rings.push({ ring, mesh });
    }
  }

  hurl(e) {
    const game = this.game;
    const mat = new THREE.MeshLambertMaterial({ color: this.thorny ? 0x4a7a2a : 0xd8d0c0, emissive: this.thorny ? 0x1a3a0a : 0x2a2420 });
    const mesh = new THREE.Mesh(this.thorny ? new THREE.SphereGeometry(0.55, 8, 6) : new THREE.DodecahedronGeometry(0.75), mat);
    game.scene.add(mesh);
    game.sfx.swipe({ x: e.from.x, z: e.from.z });
    this.rocks.push({ mesh, from: e.from, to: e.to, t: 0, flight: e.flight, radius: e.radius, damage: e.damage, mark: this.hurlMark });
    this.hurlMark = null;
  }

  rootBurst(e) {
    for (const sp of e.spots) this.roots.push({ x: sp.x, z: sp.z, delay: e.delay, radius: e.radius, damage: e.damage, mesh: null, t: 0 });
  }

  // The roar calls walkers in around the boss: more bodies for its next charge.
  summon(count) {
    const game = this.game;
    const b = this.boss;
    const p = game.player;
    const bounds = this.arena;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + game.spawnRng.float(-0.3, 0.3);
      const d = game.spawnRng.float(3, 7);
      const x = Math.max(bounds.minX + 1, Math.min(bounds.maxX - 1, b.x + Math.cos(a) * d));
      const z = Math.max(bounds.minZ + 1, Math.min(bounds.maxZ - 1, b.z + Math.sin(a) * d));
      if (Math.hypot(x - p.x, z - p.z) < 5) continue;
      game.spawnArenaWalker(x, z);
    }
    game.hud.toast('It called the horde: lead the charge through them', 'red', 'skull');
  }

  updateAttacks(dt) {
    const game = this.game;
    const p = game.player;
    // up on a deck the slam rings roll past beneath you
    const pl = { x: p.x, z: p.z, airborne: !p.grounded || p.y > 0.5 };
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i];
      m.t += dt;
      const k = Math.min(1, m.t / m.time);
      m.fill.scale.setScalar(Math.max(0.05, k));
      m.edge.material.opacity = 0.6 + 0.4 * Math.abs(Math.sin(m.t * (8 + k * 14)));
      if (m.t >= m.life) {
        game.scene.remove(m.mesh);
        this.marks.splice(i, 1);
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const it = this.rings[i];
      if (stepRing(it.ring, dt, pl)) {
        game.damagePlayer(it.ring.damage, { x: it.ring.x, z: it.ring.z, boss: true });
        game.fx.addTrauma(0.45);
      }
      it.mesh.visible = it.ring.delay <= 0 && it.ring.r > 0.2;
      it.mesh.scale.set(it.ring.r, it.ring.r, 1);
      const fade = 1 - it.ring.r / it.ring.max;
      it.mesh.material.opacity = 0.9 * fade;
      it.mesh.children[0].material.opacity = 0.35 * fade;
      if (it.ring.done) {
        game.scene.remove(it.mesh);
        this.rings.splice(i, 1);
      }
    }
    for (let i = this.rocks.length - 1; i >= 0; i--) {
      const r = this.rocks[i];
      r.t += dt;
      const k = Math.min(1, r.t / r.flight);
      const x = r.from.x + (r.to.x - r.from.x) * k;
      const z = r.from.z + (r.to.z - r.from.z) * k;
      r.mesh.position.set(x, 3.2 * (1 - k) + 7 * k * (1 - k) + 0.4, z);
      r.mesh.rotation.x += dt * 7;
      r.mesh.rotation.z += dt * 4;
      if (k >= 1) {
        const at = new THREE.Vector3(r.to.x, 0.5, r.to.z);
        game.scene.remove(r.mesh);
        this.rocks.splice(i, 1);
        game.sfx.explosion({ x: r.to.x, z: r.to.z });
        game.fx.addTrauma(0.35);
        game.fx.blast(at, r.radius, this.thorny ? 0xc04aff : 0xffa040);
        for (let c = 0; c < 14; c++) game.fx.chunk(at, new THREE.Vector3((Math.random() - 0.5) * 8, 2 + Math.random() * 5, (Math.random() - 0.5) * 8), this.thorny ? 0x4a7a2a : 0xd8d0c0, 0.16, 2);
        if (inBlast(p.x, p.z, r.to, r.radius) && p.y < 2) game.damagePlayer(r.damage, { x: r.to.x, z: r.to.z, boss: true });
        // the Thornmother's pod splits into a small thorn patch
        if (this.thorny) this.addThorns({ from: { x: r.to.x - 1.4, z: r.to.z }, to: { x: r.to.x + 1.4, z: r.to.z }, width: 2.6, quiet: true });
      }
    }
    for (let i = this.roots.length - 1; i >= 0; i--) {
      const r = this.roots[i];
      if (r.delay > 0) {
        r.delay -= dt;
        if (r.delay <= 0) {
          // erupt
          const g = new THREE.Group();
          const mat = new THREE.MeshLambertMaterial({ color: 0x5a1a3a, emissive: 0x2a0a1a });
          for (let k = 0; k < 7; k++) {
            const h = 1.2 + Math.random() * 1.4;
            const m = new THREE.Mesh(new THREE.ConeGeometry(0.16 + Math.random() * 0.1, h, 5), mat);
            const a = Math.random() * Math.PI * 2;
            const d = Math.random() * r.radius * 0.8;
            m.position.set(Math.cos(a) * d, h / 2, Math.sin(a) * d);
            m.rotation.set((Math.random() - 0.5) * 0.7, 0, (Math.random() - 0.5) * 0.7);
            g.add(m);
          }
          g.position.set(r.x, this.game.horde.groundAt(r.x, r.z), r.z);
          g.scale.y = 0.05;
          game.scene.add(g);
          r.mesh = g;
          game.sfx.dirtBurst({ x: r.x, z: r.z });
          game.fx.addTrauma(0.2);
          const at = new THREE.Vector3(r.x, 0.3, r.z);
          for (let c = 0; c < 10; c++) game.fx.chunk(at, new THREE.Vector3((Math.random() - 0.5) * 5, 3 + Math.random() * 4, (Math.random() - 0.5) * 5), 0x3a2c1c, 0.13, 1.5);
          if (inBlast(p.x, p.z, r, r.radius) && p.y - this.game.horde.groundAt(r.x, r.z) < 1.6) game.damagePlayer(r.damage, { x: r.x, z: r.z, boss: true });
        }
        continue;
      }
      r.t += dt;
      r.mesh.scale.y = r.t < 0.12 ? Math.max(0.05, r.t / 0.12) : Math.max(0.01, 1 - Math.max(0, r.t - 0.9) / 0.4);
      if (r.t > 1.3) {
        game.scene.remove(r.mesh);
        this.roots.splice(i, 1);
      }
    }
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
    if (!e.quiet) this.game.hud.toast('Thorns: a missed charge leaves them', 'pink');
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
    a.raise = Math.max(0, a.raise - dt);
    a.rear = Math.max(0, a.rear - dt);
    a.slamT = Math.max(0, a.slamT - dt);
    const actId = b.act ? b.act.id : null;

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
    if (actId === 'slam' || actId === 'roots') {
      lean = -0.3;
      shake = 0.05;
    } else if (actId === 'roar') {
      lean = -0.45;
      shake = 0.09;
    } else if (actId === 'hurl') lean = -0.25;
    if (a.slamT > 0) lean = 0.6;
    m.body.rotation.x = lean + a.crumple * 0.75;
    m.body.position.y = 1.5 - a.crumple * 0.6 - (a.slamT > 0 ? 0.35 : 0);
    m.body.position.x = (Math.random() - 0.5) * shake;
    const ph = a.t * (3 + walk * 3);
    m.legs[0].rotation.x = Math.sin(ph) * 0.35 * Math.min(1, walk);
    m.legs[1].rotation.x = -Math.sin(ph) * 0.35 * Math.min(1, walk);
    const armBase = st === 'staggered' ? 0.2 : st === 'tracking' ? -1.6 : st === 'locked' ? -0.4 : -0.2;
    const swing = a.swing > 0 ? -Math.sin((a.swing / 0.5) * Math.PI) * 2.2 : 0;
    // acts pose the arms: both overhead for a slam or roots, one cocked back to throw, wide for a roar
    let armL = armBase + Math.sin(ph) * 0.2 * walk + swing;
    let armR = armBase - Math.sin(ph) * 0.2 * walk;
    if (actId === 'slam' || actId === 'roots') armL = armR = -2.9;
    else if (actId === 'hurl') armL = -3.0;
    else if (actId === 'roar') armL = armR = -1.2;
    if (a.slamT > 0) armL = armR = 0.4;
    m.arms[0].rotation.x = armL;
    m.arms[1].rotation.x = armR;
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
