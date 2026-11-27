// The run: rounds, points, buying, cards, the director, mid-round events,
// bosses, the map chain, the daily outbreak and records.
import * as THREE from 'three';
import { Input } from './input.js';
import { Sfx } from './audio.js';
import { Hud, esc, deltaRows } from './hud.js';
import { Fx } from './fx.js';
import { Horde } from './enemies.js';
import { Player, EYE } from './player.js';
import { BossFight } from './bossfight.js';
import { SupplyDrop } from './supply.js';
import { Toys } from './toys.js';
import { buildWorld } from './world.js';
import { buildDisplayGun } from './guns.js';
import { icon } from './icons.js';
import { RIM } from './models.js';
import { fireShot, melee as doMelee, explode as doExplode } from './combat.js';
import { MAPS, ARENAS, buildRunMap, layoutRun, cellCenter, CELL, FLOOR, roomNameAt, WALL_H } from '../logic/maps.js';
import { raycastGrid, lineOfSight3D, UNREACHED } from '../logic/nav.js';
import { createRng, hashString } from '../logic/rng.js';
import {
  START_POINTS, ALTAR_ROUNDS, BREAK_SECONDS, killPoints, roundZombieCount, maxAlive, spawnInterval, zombieHealth, walkerSpeed, bossHealth, xpToNext, addXp, POINTS,
} from '../logic/economy.js';
import {
  WEAPONS, WALL_GUNS, PERKS, PERK_IDS, MAX_PERK_STACKS, perkCost, wallAmmoCost, CRATE_COST, cratePool, computeGunStats, computePlayerStats, gunSheet, playerSheet, diffSheets, SHEET_LABELS,
} from '../logic/weapons.js';
import { GUN_CARDS, ELEMENT_CARDS, LEVEL_CARDS, elementRows, forgeOffer, forgeCost, canForge, drawLevelCards, aggregateBuild, ensureMovementOffer } from '../logic/cards.js';
import { createTracker, trackTime, trackKill, trackDamage, trackUse, trackMobility, readSignals, decide, chooseSpawn, COUNTERS } from '../logic/director.js';
import { planRoundEvent, escalation, chooseSpawnPoint, EVENTS } from '../logic/events.js';
import { BOSSES } from '../logic/boss.js';
import { toyDef } from '../logic/toys.js';
import {
  utcDateKey, buildOutbreak, freeRunOutbreak, loadProfile, saveProfile, recordRun, checkUnlocks, grantUnlocks, todayVsYesterday, UNLOCKS,
} from '../logic/daily.js';

const SETTINGS_KEY = 'overrun.settings.v1';

function storage() {
  try {
    const s = window.localStorage;
    s.getItem('x');
    return s;
  } catch {
    return null;
  }
}

const PRACTICE_BUILDS = {
  close: {
    label: 'Close-range build',
    guns: [{ id: 'mule', cards: ['hollow'], element: 'fire' }, { id: 'wasp', cards: ['drum'], element: null }],
    cards: { knuckles: 1, thickskin: 2, secondleap: 1, climber: 1 },
    perks: { ironhide: 1, slipstream: 1 },
    tip: 'Stop it close, then shotgun the core',
  },
  pierce: {
    label: 'Piercing build',
    guns: [{ id: 'longreach', cards: ['through'], element: 'shock' }, { id: 'wasp', cards: ['hollow'], element: null }],
    cards: { graveshift: 1, steadyaim: 2, secondleap: 1, wallrunner: 1, aircontrol: 1 },
    perks: { quickdraw: 1 },
    tip: 'Stop it far, then line the core up with the horde',
  },
};

const TYPE_HP = { walker: 1, sprinter: 0.7, crawler: 0.8, burrower: 1, plated: 1.7, cutter: 1, leaper: 0.9, brute: 9 };

export class Game {
  constructor({ renderer, scene, camera }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.time = 0;
    this.input = new Input(renderer.domElement);
    this.sfx = new Sfx();
    this.hud = new Hud();
    this.fx = new Fx(scene, camera, document.getElementById('dmgLayer'));
    this.horde = new Horde(this);
    this.toys = new Toys(this);
    this.player = new Player(this);
    this.store = storage();
    this.profile = loadProfile(this.store);
    this.settings = { sens: 1, vol: 0.7 };
    try {
      Object.assign(this.settings, JSON.parse(this.store?.getItem(SETTINGS_KEY) || '{}'));
    } catch {
      /* defaults */
    }
    this.applySettings();
    this.phase = 'title';
    this.mode = 'daily';
    this.timers = [];
    this.wells = [];
    this.drops = [];
    this.hitstopT = 0;
    this.slowT = 0;
    this.surgeT = 0;
    this.transitioning = false;
    this.world = null;
    this.bossFight = null;
    this.inThorns = false;
    this.resetRunState();
    this.input.onLockChange = (locked) => {
      if (!locked && this.phase === 'play' && !this.hud.overlayOpen && !this.transitioning) this.openPause();
    };
    this.dayKey = utcDateKey();
    this.outbreak = buildOutbreak(this.dayKey);
    this.loadMap(this.outbreak.mapOrder[0]);
    this.openTitle();
  }

  resetRunState() {
    this.points = START_POINTS;
    this.level = 1;
    this.xp = 0;
    this.xpNeed = xpToNext(1);
    this.pendingLevels = 0;
    this.buildOwned = {};
    this.build = aggregateBuild({});
    this.perks = {};
    this.director = { active: [] };
    this.tracker = createTracker();
    this.stats = { kills: 0, headshots: 0, staggers: 0, bossKills: 0, mapsCleared: 0 };
    this.round = 0;
    this.mapIndex = 0;
    this.tier = 0;
    this.mapRounds = 0;
    this.roundState = 'idle';
    this.toSpawn = 0;
    this.spawnT = 0;
    this.breakT = 0;
    this.runUnlocks = [];
    this.zone = null;
    this.event = null;
    this.surgeT = 0;
    this.rebuildT = 0;
    this.crateState = { state: 'idle', uses: 0, t: 0, gun: null, display: null, cycleT: 0 };
  }

  applySettings() {
    this.input.sensitivity = 0.0022 * this.settings.sens;
    this.sfx.setVolume(this.settings.vol);
  }

  saveSettings() {
    try {
      this.store?.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      /* ignore */
    }
  }

  after(t, fn) {
    this.timers.push({ t, fn });
  }

  hitstop(t) {
    this.hitstopT = Math.max(this.hitstopT, t);
  }

  onResize() {
    this.player.vm.resize();
  }

  // ---------------------------------------------------------------- runs
  startRun(mode, practiceBuild = 'close') {
    this.sfx.unlock();
    this.mode = mode;
    this.dayKey = utcDateKey();
    if (mode === 'daily') this.outbreak = buildOutbreak(this.dayKey);
    else if (mode === 'free') this.outbreak = freeRunOutbreak((Math.random() * 4294967296) >>> 0);
    else this.outbreak = { ...buildOutbreak(this.dayKey), mapOrder: ['saltworks', 'glasshouse'], mutation: null, banned: [], featured: null };
    this.unlocks = [...this.profile.unlocks];
    const o = this.outbreak;
    this.drawRng = createRng(o.drawSeed);
    this.spawnRng = createRng(o.spawnSeed);
    this.eventRng = createRng(hashString('events:' + o.seed));
    this.forgeRng = createRng(hashString('forge:' + o.seed));
    // The crate is the one place a run should feel lucky: it is NOT part of the
    // daily seed, so each attempt rolls fresh guns (layout, spawns and cards stay seeded).
    this.crateRng = createRng(hashString('crate:' + o.seed + ':' + Math.random()));
    this.timers = [];
    this.resetRunState();
    this.toys.reset(createRng(hashString('toys:' + o.seed)));
    this.player.reset(0, 0, 0);
    this.fx.clear();
    this.horde.clear();
    if (this.bossFight) this.bossFight.dispose();
    this.bossFight = null;
    this.hud.bossBar(null);
    this.phase = 'play';
    this.hud.closeOverlay();
    this.hud.show(true);
    this.hud.dirty = true;
    if (mode === 'practice') this.setupPractice(practiceBuild);
    else {
      this.loadMap(o.mapOrder[0]);
      this.player.giveGun('hornet');
      this.hud.banner('1', MAPS[o.mapOrder[0]].name, 2600, 'round');
      this.after(2.2, () => this.startRound(1));
      this.after(0.6, () => this.hud.toast('Shift sprint · Ctrl slide · level-ups unlock double jump, wall-runs and more', '', 'up'));
      this.after(4.5, () => this.hud.toast('G throw (hold to aim) · T cycle · X dash · toy lockers sell more', '', 'frag'));
    }
    this.input.lock();
  }

  setupPractice(key) {
    const b = PRACTICE_BUILDS[key];
    this.practiceKey = key;
    this.buildOwned = { ...b.cards };
    this.build = aggregateBuild(this.buildOwned);
    this.perks = { ...b.perks };
    this.round = 6;
    this.loadMap('saltworks');
    for (const g of b.guns) {
      this.player.giveGun(g.id);
      const gun = this.player.gun;
      gun.cards = [...g.cards];
      gun.element = g.element;
    }
    this.player.refreshStats();
    for (const gun of this.player.guns) {
      gun.mag = gun.stats.mag;
      gun.reserve = gun.stats.reserve;
    }
    this.player.switchTo(0, true);
    this.player.rebuildGun();
    this.player.hp = this.player.stats.maxHp;
    Object.assign(this.toys.inv, { frag: 3, lure: 2, mine: 1 });
    this.toys.sel = 'lure';
    this.summonBoss(true);
    this.after(1.5, () => this.hud.toast(b.tip, 'gold'));
  }

  loadMap(id, isArena = false) {
    if (this.bossFight) {
      this.bossFight.dispose();
      this.bossFight = null;
    }
    if (this.world) this.world.dispose();
    this.horde.clear();
    this.fx.clear();
    for (const w of this.wells) this.scene.remove(w.mesh);
    this.wells = [];
    for (const d of this.drops) d.dispose();
    this.drops = [];
    this.toys?.clearWorld();
    let def = isArena ? ARENAS[id] : MAPS[id];
    if (!isArena && this.mode !== 'practice') {
      const geometrySeed = hashString(`geometry:${this.outbreak.layoutSeed}:${id}`);
      const visit = Math.floor(this.mapIndex / this.outbreak.mapOrder.length);
      def = buildRunMap(id, geometrySeed, visit);
    }
    const layout = isArena ? { guns: [], perks: [], crateIndex: -1 } : layoutRun(
      def,
      createRng(hashString(`${this.outbreak.layoutSeed}:${id}:${this.tier}`)),
      WALL_GUNS,
      PERK_IDS,
      WALL_GUNS.filter((id) => WEAPONS[id].wallCost <= 2 * START_POINTS),
    );
    this.world = buildWorld(this.scene, def, layout);
    RIM.value.set(def.palette.keyA).lerp(new THREE.Color(0x8aa0ff), 0.5);
    if (!isArena) {
      this.mapId = id;
      this.mapRounds = 0;
      this.engagedWings = new Set([0]);
    }
    this.crateState = { state: 'idle', uses: 0, t: 0, gun: null, display: null, cycleT: 0 };
    const s = cellCenter(...def.start);
    this.player.place(s.x, s.z, 0, 0);
    this.horde.invalidateField();
    this.zone = def.startRoom;
  }

  // ---------------------------------------------------------------- rounds
  startRound(n) {
    this.round = n;
    this.roundState = 'active';
    this.toSpawn = roundZombieCount(n);
    this.roundTotal = this.toSpawn;
    this.roundKills = 0;
    this.spawnT = 0.5;
    this.tracker = createTracker();
    this.event = planRoundEvent(this.eventRng, n);
    this.toys.onRoundStart(n);
    this.hud.banner(String(n), '', 1800, 'round');
    this.sfx.roundStart();
    this.checkMilestones();
  }

  checkMilestones() {
    if (this.mode === 'practice') return;
    const earned = checkUnlocks(this.profile, { round: this.round, bossKills: this.stats.bossKills });
    if (!earned.length) return;
    this.profile = grantUnlocks(this.profile, earned);
    saveProfile(this.store, this.profile);
    for (const id of earned) {
      const u = UNLOCKS.find((x) => x.id === id);
      this.runUnlocks.push(id);
      this.hud.toast(`Unlocked: ${u.name}`, 'unlock', 'up');
    }
    this.sfx.unlockFanfare();
  }

  endRound() {
    this.roundState = 'break';
    this.breakT = BREAK_SECONDS;
    this.mapRounds += 1;
    const signals = readSignals(this.tracker);
    this.lastSignals = signals;
    const decision = decide(this.director, signals, { round: this.round, names: this.names() });
    this.director = { active: decision.active };
    if (decision.bonus) this.addPoints(decision.bonus);
    this.sfx.roundEnd();
    // the director's beat: adaptations first, then the new counter
    let delay = 0.8;
    for (const a of decision.adapted) {
      this.after(delay, () => {
        this.sfx.directorSting(true);
        this.hud.directorBeat({ kind: 'adapted', iconName: a.id, title: `+${POINTS.adaptBonus} adapted`, line: a.line });
      });
      delay += 2.6;
    }
    for (const c of decision.added) {
      this.after(delay, () => {
        this.sfx.directorSting(false);
        this.hud.directorBeat({ kind: 'added', iconName: c.id, title: COUNTERS[c.id].name, line: c.reason });
        this.fx.addTrauma(0.2);
        this.hud.dirty = true;
      });
      delay += 2.6;
    }
    if (this.world.altar && this.mapRounds >= ALTAR_ROUNDS && !this.world.altar.active) {
      this.world.setAltarActive(true);
      // capture the room now: the map may have changed by the time the toast fires
      const where = roomNameAt(this.world.def, this.world.altar.x, this.world.altar.z);
      this.after(delay, () => this.hud.toast(`The altar wakes in the ${where}`, 'red', 'altar'));
    }
    this.hud.dirty = true;
    if (this.pendingLevels > 0) this.after(Math.max(1.2, delay), () => this.openCardPick());
  }

  names() {
    const def = this.world?.def ?? MAPS.saltworks;
    return {
      weapon: (id) => (id === 'knife' ? 'Your knife' : WEAPONS[id]?.name || toyDef(id)?.name || id),
      zone: (id) => def.rooms.find((r) => r.id === id)?.name || id,
    };
  }

  roundLabel() {
    if (this.bossFight) return { big: '☠', left: '' };
    if (this.roundState === 'active') return { big: String(this.round), left: String(this.toSpawn + this.horde.aliveCount) };
    return { big: String(Math.max(1, this.round)), left: this.roundState === 'break' ? `${Math.ceil(this.breakT)}s` : '' };
  }

  // ---------------------------------------------------------------- spawning
  spawnOne() {
    const pick = chooseSpawn(this.spawnRng, { round: this.round, active: this.director.active, dailyMutation: this.outbreak.mutation, crawlerBonus: this.build.crawlerSpawn });
    const type = pick.type;
    let entry = null;
    if (type === 'burrower') entry = this.burrowEntry();
    else if (type === 'cutter') entry = this.ventEntry(true);
    else if (type === 'crawler') entry = this.pointEntry(['grate']) || this.pointEntry(['window']);
    else entry = this.spawnRng.chance(0.15) ? this.ventEntry(false) || this.pointEntry(['window', 'grate']) : this.pointEntry(['window', 'grate']);
    if (!entry) entry = this.groundEntry();
    if (!entry) return false;
    const base = zombieHealth(this.round, this.tier);
    const speed = { walker: walkerSpeed(this.round, this.spawnRng.next()), sprinter: 5.6, crawler: 1.6, burrower: 2.8, plated: 1.9, cutter: 4.0, leaper: 3.2 }[type];
    // a share of the horde can leap up ledges, more as rounds climb
    const leapable = ['walker', 'sprinter', 'cutter', 'burrower'].includes(type);
    const leap = leapable && this.spawnRng.chance(Math.min(0.55, 0.15 + 0.04 * this.round));
    this.horde.spawn(type, entry, { hp: base * TYPE_HP[type], speed, resist: pick.resist || null, damage: 30 + Math.min(20, this.round), leap });
    return true;
  }

  spawnCtx() {
    const p = this.player;
    this.horde.ensureField(p.x, p.z);
    const eye = { x: p.x, y: p.y + EYE, z: p.z };
    return {
      px: p.x, pz: p.z, fx: -Math.sin(p.yaw), fz: -Math.cos(p.yaw),
      reachable: (pt) => this.horde.reachable(pt.x, pt.z, 22) && !(pt.window && pt.window.busy),
      visible: (pt) => lineOfSight3D(this.world.grid, eye.x, eye.y, eye.z, pt.x, 1.4, pt.z),
    };
  }

  pointEntry(kinds) {
    const pts = this.entryPoints();
    const pt = chooseSpawnPoint(this.spawnRng, pts, this.spawnCtx(), kinds);
    if (!pt) return null;
    if (pt.window) pt.window.busy = true;
    return { kind: pt.kind, x: pt.x, z: pt.z, window: pt.window, vent: pt.vent };
  }

  entryPoints() {
    const w = this.world;
    if (!this._pts || this._ptsWorld !== w) {
      this._ptsWorld = w;
      this._pts = [
        ...w.windows.map((win) => ({ kind: 'window', x: win.x, z: win.z, window: win })),
        ...w.grates.map((g) => ({ kind: 'grate', x: g.x, z: g.z })),
        ...w.vents.map((v) => ({ kind: 'vent', x: v.x, z: v.z, vent: v })),
      ];
    }
    return this._pts;
  }

  // Cut-offs drop from the vent ahead of where you're running.
  ventEntry(ahead) {
    const p = this.player;
    const ctx = this.spawnCtx();
    let vx = p.vx;
    let vz = p.vz;
    let len = Math.hypot(vx, vz);
    if (len < 0.5) {
      vx = ctx.fx;
      vz = ctx.fz;
      len = 1;
    }
    vx /= len;
    vz /= len;
    const vents = this.entryPoints().filter((pt) => pt.kind === 'vent' && ctx.reachable(pt));
    const ranked = vents
      .map((pt) => ({ pt, d: Math.hypot(pt.x - p.x, pt.z - p.z) }))
      .filter(({ pt, d }) => d >= 7 && d <= 26
        && (!ahead || ((pt.x - p.x) * vx + (pt.z - p.z) * vz) / d > 0.4)
        && (d >= 18 || !ctx.visible(pt)));
    const pick = this.spawnRng.weighted(ranked, ({ d }) => 1 / d)?.pt;
    return pick ? { kind: 'vent', x: pick.x, z: pick.z, vent: pick.vent } : null;
  }

  // Burrowers surface behind you, with a rumble and dirt eruptions first.
  burrowEntry() {
    const p = this.player;
    const back = Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw));
    this.horde.ensureField(p.x, p.z);
    for (let i = 0; i < 30; i++) {
      const a = back + this.spawnRng.float(-1, 1);
      const d = this.spawnRng.float(4.5, 8);
      const x = p.x + Math.sin(a) * d;
      const z = p.z + Math.cos(a) * d;
      const ci = Math.floor(z / CELL) * this.world.grid.w + Math.floor(x / CELL);
      if (this.world.grid.cells[ci] !== FLOOR || !this.horde.reachable(x, z)) continue;
      return { kind: 'burrow', x, z };
    }
    return null;
  }

  // Fallback: dirt rising somewhere reachable, out of view.
  groundEntry(minD = 10, maxD = 22) {
    const p = this.player;
    const ctx = this.spawnCtx();
    const g = this.world.grid;
    for (let i = 0; i < 40; i++) {
      const a = this.spawnRng.float(0, Math.PI * 2);
      const d = this.spawnRng.float(minD, maxD);
      const x = p.x + Math.sin(a) * d;
      const z = p.z + Math.cos(a) * d;
      const cx = Math.floor(x / CELL);
      const cz = Math.floor(z / CELL);
      if (cx < 0 || cz < 0 || cx >= g.w || cz >= g.h || g.cells[cz * g.w + cx] !== FLOOR || g.heights[cz * g.w + cx] > 0) continue;
      if (!this.horde.reachable(x, z)) continue;
      const ahead = ((x - p.x) * ctx.fx + (z - p.z) * ctx.fz) / d;
      if (ahead > 0.55 && ctx.visible({ x, z })) continue;
      return { kind: 'ground', x, z };
    }
    return null;
  }

  // ---------------------------------------------------------------- mid-round events
  fireEvent(ev) {
    ev.fired = true;
    this.hud.eventCard(ev.type);
    this.sfx.directorSting(true);
    const p = this.player;
    if (ev.type === 'surge') {
      this.surgeT = EVENTS.surge.duration;
      this.sfx.siren();
      this.hud.dirty = true;
    } else if (ev.type === 'elite') {
      const entry = this.groundEntry(12, 24) || this.pointEntry(['window', 'grate']);
      if (!entry) return;
      if (entry.window) entry.window.busy = null;
      entry.kind = 'ground';
      entry.window = null;
      this.horde.spawn('brute', entry, { hp: zombieHealth(this.round, this.tier) * TYPE_HP.brute, speed: 2.0, damage: 60 });
      this.after(0.8, () => this.sfx.roar({ x: entry.x, z: entry.z }));
    } else if (ev.type === 'supply') {
      const spot = this.groundEntry(8, 16) || this.groundEntry(5, 24);
      if (!spot) return;
      this.drops.push(new SupplyDrop(this, spot.x, spot.z));
      this.sfx.whistle({ x: spot.x, z: spot.z });
      this.sfx.siren();
    }
  }

  // The drop draws a crowd: a few zombies burst out of the ground around it.
  onDropLanded(drop) {
    const g = this.world.grid;
    let n = this.spawnRng.int(3, 5);
    for (let i = 0; i < 30 && n > 0; i++) {
      const a = this.spawnRng.float(0, Math.PI * 2);
      const d = this.spawnRng.float(5, 9);
      const x = drop.x + Math.sin(a) * d;
      const z = drop.z + Math.cos(a) * d;
      const cx = Math.floor(x / CELL);
      const cz = Math.floor(z / CELL);
      if (cx < 0 || cz < 0 || cx >= g.w || cz >= g.h || g.cells[cz * g.w + cx] !== FLOOR || g.heights[cz * g.w + cx] > 0) continue;
      if (!this.horde.reachable(x, z) || Math.hypot(x - this.player.x, z - this.player.z) < 6) continue;
      const zb = this.horde.spawn('walker', { kind: 'ground', x, z }, { hp: zombieHealth(this.round, this.tier), speed: walkerSpeed(this.round, this.spawnRng.next()), damage: 30 + Math.min(20, this.round) });
      zb.t = 0.4 + i * 0.05;
      n--;
    }
  }

  collectDrop() {
    const p = this.player;
    for (const gun of p.guns) {
      gun.mag = gun.stats.mag;
      gun.reserve = gun.stats.reserve;
    }
    p.hp = Math.min(p.stats.maxHp, p.hp + 50);
    this.sfx.pickup();
    this.sfx.buy();
    this.hud.toast('Max ammo · +50', 'gold', 'supply');
    this.toys.onSupplyDrop();
    this.hud.dirty = true;
  }

  updateDrops(dt) {
    const p = this.player;
    let arrow = null;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      if (d.update(dt) === 'gone') {
        d.dispose();
        this.drops.splice(i, 1);
        continue;
      }
      if (d.state === 'falling' || d.state === 'landed') {
        const dx = d.x - p.x;
        const dz = d.z - p.z;
        arrow = Math.atan2(dx * Math.cos(p.yaw) + dz * -Math.sin(p.yaw), dx * -Math.sin(p.yaw) + dz * -Math.cos(p.yaw));
      }
    }
    this.hud.dropArrow(arrow);
  }

  // ---------------------------------------------------------------- economy
  // Double Take doubles what you earn; refunds pass raw so they stay exact.
  addPoints(n, raw = false) {
    if (n > 0 && !raw) n *= this.toys.pointsMult();
    this.points += n;
    if (n) this.hud.pointsPop(n);
  }

  spend(cost) {
    if (this.points < cost) {
      this.sfx.deny();
      return false;
    }
    this.points -= cost;
    this.hud.pointsPop(-cost);
    this.sfx.buy();
    return true;
  }

  onZombieKilled(z, info) {
    if (info.noReward) return;
    const head = info.part === 'head';
    const melee = !!info.melee;
    const surge = this.surgeT > 0 ? 2 : 1;
    this.addPoints(killPoints({ head, melee }, this.player.stats.pointsMult) * surge + (z.type === 'brute' ? 500 : 0));
    this.stats.kills += 1;
    this.roundKills = (this.roundKills || 0) + 1;
    if (head) this.stats.headshots += 1;
    this.hud.killmarker();
    this.sfx.killConfirm();
    this.toys.onKill(z);
    const r = addXp({ level: this.level, xp: this.xp }, head ? 2 : 1);
    this.level = r.level;
    this.xp = r.xp;
    this.xpNeed = xpToNext(this.level);
    if (r.ups) {
      this.pendingLevels += r.ups;
      this.sfx.levelUp();
      this.hud.toast(`Level ${this.level}`, 'gold', 'up');
    }
    if (this.roundState === 'active') {
      trackKill(this.tracker, { weapon: melee ? 'knife' : info.weapon || z.lastHitBy || 'unknown', distance: Math.hypot(z.x - this.player.x, z.z - this.player.z), melee });
    }
    if (this.build.lifesteal > 0) this.player.hp = Math.min(this.player.stats.maxHp, this.player.hp + this.build.lifesteal);
    if (!info.chain && this.build.explode > 0 && Math.random() < this.build.explode) {
      const pos = new THREE.Vector3(z.x, z.y + 1, z.z);
      this.after(0.06, () => this.explode(pos, 3.2, 260 + this.round * 25, { weapon: info.weapon, chain: true }));
    }
  }

  damagePlayer(amount, src) {
    const p = this.player;
    if (p.dead || this.phase !== 'play') return;
    p.hp -= amount;
    p.regenT = 0;
    this.fx.addTrauma(0.32);
    this.sfx.hurt();
    const dx = src.x - p.x;
    const dz = src.z - p.z;
    const rel = Math.atan2(dx * Math.cos(p.yaw) + dz * -Math.sin(p.yaw), dx * -Math.sin(p.yaw) + dz * -Math.cos(p.yaw));
    if (!src.thorns) this.hud.damageDir(rel);
    if (this.roundState === 'active') trackDamage(this.tracker, amount, Math.abs(rel) > 1.9);
    if (p.hp <= 0) this.die();
  }

  fireShot(gun, spread) {
    fireShot(this, gun, spread);
  }

  melee() {
    doMelee(this);
  }

  explode(pos, radius, damage, opts) {
    doExplode(this, pos, radius, damage, opts);
  }

  throwWell() {
    const p = this.player;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const d = Math.max(1.5, Math.min(8, raycastGrid(this.world.grid, p.x, p.z, fx, fz, 8) - 0.8));
    const x = p.x + fx * d;
    const z = p.z + fz * d;
    const mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 12), new THREE.MeshBasicMaterial({ color: 0x12001f })));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.08, 6, 32), new THREE.MeshBasicMaterial({ color: 0xb04cff }));
    ring.rotation.x = Math.PI / 2;
    mesh.add(ring);
    mesh.position.set(x, p.y + 1.2, z);
    this.scene.add(mesh);
    this.wells.push({ x, z, radius: 9, t: 2.2, mesh, ring });
    this.sfx.rumble({ x, z });
  }

  // ---------------------------------------------------------------- interaction
  // Only what you're looking at and close to.
  lookTarget() {
    const p = this.player;
    const w = this.world;
    const fx = -Math.sin(p.yaw) * Math.cos(p.pitch);
    const fy = Math.sin(p.pitch);
    const fz = -Math.cos(p.yaw) * Math.cos(p.pitch);
    const eye = { x: p.x, y: p.y + EYE, z: p.z };
    let best = null;
    const consider = (x, y, z, max, item) => {
      const dx = x - eye.x;
      const dy = y - eye.y;
      const dz = z - eye.z;
      const d = Math.hypot(dx, dy, dz);
      const flat = Math.hypot(dx, dz);
      if (flat > max) return;
      const dot = d > 0.01 ? (dx * fx + dy * fy + dz * fz) / d : 1;
      if (dot < 0.8) return;
      const score = flat * (2 - dot);
      if (!best || score < best.score) best = { score, ...item };
    };
    for (const door of w.doors) if (!door.open) consider(door.x, 1.6, door.z, 3.0, { kind: 'door', door });
    for (const g of w.gunWalls) consider(g.x, g.y, g.z, 2.2, { kind: 'gun', g });
    for (const lk of w.lockers || []) consider(lk.x, lk.y, lk.z, 2.4, { kind: 'locker', lk });
    for (const k of w.perks) consider(k.x, k.y, k.z, 2.2, { kind: 'perk', k });
    for (const win of w.windows) if (win.count < 5) consider(win.fx, 1.6, win.fz, 2.6, { kind: 'window', win });
    if (w.crate.mesh) consider(w.crate.x, w.crate.y + 0.8, w.crate.z, 2.6, { kind: 'crate' });
    if (w.station) consider(w.station.x, w.station.y + 0.9, w.station.z, 2.8, { kind: 'forge' });
    if (w.altar) consider(w.altar.x, 1.2, w.altar.z, 3.0, { kind: 'altar' });
    for (const drop of this.drops) if (drop.state === 'landed') consider(drop.x, 0.8, drop.z, 2.6, { kind: 'drop', drop });
    return best;
  }

  describe(it) {
    const pts = this.points;
    const p = this.player;
    switch (it.kind) {
      case 'door':
        return { key: 'd' + it.door.id, icon: 'door', text: esc(it.door.def.label), cost: it.door.def.cost, ok: pts >= it.door.def.cost, action: true };
      case 'gun': {
        const wpn = WEAPONS[it.g.gun];
        if (p.holds(it.g.gun) >= 0) {
          if (p.ammoFull(it.g.gun)) return { key: 'gf' + it.g.gun, icon: 'gun', text: `${esc(wpn.name)} ammo full`, ok: false, noop: true };
          return { key: 'ga' + it.g.gun, icon: 'gun', text: `${esc(wpn.name)} ammo`, cost: wallAmmoCost(it.g.gun), ok: pts >= wallAmmoCost(it.g.gun), action: true };
        }
        const swap = p.guns.length >= 3 ? ` <small>replaces ${esc(WEAPONS[p.gun.id].name)}</small>` : '';
        const cur = p.gun ? gunSheet(p.gun.stats) : null;
        const next = gunSheet(computeGunStats({ id: it.g.gun, cards: [], element: null }, this.perks, this.build));
        const extra = cur ? deltaRows(diffSheets(cur, next).filter((r) => ['dps', 'mag', 'damage'].includes(r.key))) : '';
        return { key: 'g' + it.g.gun, icon: 'gun', text: `${esc(wpn.name)} ${esc(wpn.kind)}${swap}`, cost: wpn.wallCost, ok: pts >= wpn.wallCost, action: true, extra };
      }
      case 'perk': {
        const pk = PERKS[it.k.perk];
        const st = this.perks[it.k.perk] || 0;
        if (st >= MAX_PERK_STACKS) return { key: 'pm' + it.k.perk, icon: 'tonic', text: `${esc(pk.name)} maxed`, ok: false, noop: true };
        const perks2 = { ...this.perks, [it.k.perk]: st + 1 };
        const rows = [
          ...diffSheets(playerSheet(computePlayerStats(this.perks, this.build)), playerSheet(computePlayerStats(perks2, this.build))),
          ...(p.gun ? diffSheets(gunSheet(p.gun.stats), gunSheet(computeGunStats(p.gun, perks2, this.build))).filter((r) => r.key !== 'damage') : []),
        ];
        return { key: 'p' + it.k.perk + st, icon: 'tonic', text: `${esc(pk.name)} <small>${st}/${MAX_PERK_STACKS}</small>`, cost: perkCost(it.k.perk, st), ok: pts >= perkCost(it.k.perk, st), action: true, extra: deltaRows(rows) };
      }
      case 'locker':
        return { key: 'lk', icon: 'frag', text: 'Toy locker <small>throwables, Tripwires, Sentry Post</small>', ok: true, action: true };
      case 'drop':
        return { key: 'drop', icon: 'supply', text: 'Hold to open', ok: true, action: true, hold: true };
      case 'window':
        return { key: 'w', icon: 'board', text: 'Hold to rebuild', cost: undefined, ok: true, action: true, hold: true };
      case 'crate': {
        const c = this.crateState;
        if (c.state === 'rolling') return { key: 'cr', icon: 'crate', text: '…', ok: true, noop: true };
        if (c.state === 'offer') return { key: 'co' + c.gun, icon: 'gun', text: `Take ${esc(WEAPONS[c.gun].name)}`, ok: true, action: true };
        return { key: 'c', icon: 'crate', text: 'Scrap Crate', cost: CRATE_COST, ok: pts >= CRATE_COST, action: true };
      }
      case 'forge': {
        const gun = p.gun;
        if (!canForge(gun)) return { key: 'ff', icon: 'hammer', text: `${esc(WEAPONS[gun.id].name)} fully forged`, ok: false, noop: true };
        const cost = forgeCost(gun.cards.length + (gun.element ? 1 : 0));
        return { key: 'f' + gun.id + gun.cards.length, icon: 'hammer', text: `Forge ${esc(WEAPONS[gun.id].name)}`, cost, ok: pts >= cost, action: true };
      }
      case 'altar':
        if (!this.world.altar.active) return { key: 'ad', icon: 'altar', text: `Wakes in ${ALTAR_ROUNDS - this.mapRounds} round${ALTAR_ROUNDS - this.mapRounds === 1 ? '' : 's'}`, ok: false, noop: true };
        return { key: 'aa', icon: 'altar', text: `Summon ${esc(BOSSES[this.world.def.boss].name)}`, ok: true, action: true };
      default:
        return null;
    }
  }

  use(it) {
    const p = this.player;
    switch (it.kind) {
      case 'door': {
        if (!this.spend(it.door.def.cost)) return;
        this.world.openDoor(it.door);
        this.horde.invalidateField();
        trackUse(this.tracker, 'door');
        this.sfx.door();
        this.fx.gore(new THREE.Vector3(it.door.x, 1.5, it.door.z), null, 22, { colors: [0x5a3e24, 0x6e4d2d, 0x3a2a18], speed: 6, size: 0.24 });
        this.fx.addTrauma(0.2);
        break;
      }
      case 'gun': {
        const id = it.g.gun;
        const has = p.holds(id) >= 0;
        if (has && p.ammoFull(id)) return;
        if (!this.spend(has ? wallAmmoCost(id) : WEAPONS[id].wallCost)) return;
        p.giveGun(id);
        trackUse(this.tracker, 'machine');
        this.hud.dirty = true;
        break;
      }
      case 'perk': {
        const id = it.k.perk;
        const st = this.perks[id] || 0;
        if (st >= MAX_PERK_STACKS || !this.spend(perkCost(id, st))) return;
        this.perks[id] = st + 1;
        p.refreshStats();
        trackUse(this.tracker, 'machine');
        this.fx.sparksBurst(new THREE.Vector3(it.k.x, 1.4, it.k.z), it.k.color, 24, 4);
        this.hud.toast(`${PERKS[id].name} ×${st + 1}`, 'gold', 'tonic');
        this.hud.dirty = true;
        break;
      }
      case 'locker':
        this.toys.openLocker();
        break;
      case 'crate':
        this.useCrate();
        break;
      case 'forge':
        this.openForge();
        break;
      case 'altar':
        if (this.world.altar.active) this.summonBoss(false);
        break;
      default:
    }
  }

  // Hold E at a broken window: one board every 0.55 s, 10 points each.
  rebuild(win, dt) {
    this.rebuildT -= dt;
    if (this.rebuildT > 0 || win.count >= 5) return;
    this.rebuildT = 0.55;
    this.world.setBoards(win, win.count + 1);
    this.sfx.boardPlace({ x: win.fx, z: win.fz });
    if (this.roundState === 'active') this.addPoints(POINTS.hit);
  }

  useCrate() {
    const c = this.crateState;
    const w = this.world;
    if (c.state === 'offer') {
      this.player.giveGun(c.gun);
      this.sfx.buy();
      this.closeCrate();
      return;
    }
    if (c.state !== 'idle' || !this.spend(CRATE_COST)) return;
    trackUse(this.tracker, 'machine');
    c.uses += 1;
    c.state = 'rolling';
    c.t = 2.2;
    c.cycleT = 0;
    const pool = cratePool(this.unlocks, this.player.guns.map((g) => g.id));
    c.pool = pool.length ? pool : ['wasp'];
    c.moves = w.crate.slots.length > 1 && c.uses >= 4 && this.crateRng.chance(0.3);
    // never the same gun twice in a row
    const fresh = c.pool.filter((id) => id !== c.last);
    c.gun = this.crateRng.pick(fresh.length ? fresh : c.pool);
    c.last = c.gun;
    this.sfx.rumble({ x: w.crate.x, z: w.crate.z });
  }

  closeCrate() {
    const c = this.crateState;
    if (c.display) this.world.group.remove(c.display);
    c.display = null;
    c.state = 'idle';
    if (this.world.crate.mesh) this.world.crate.mesh.userData.lid.rotation.x = 0;
  }

  updateCrate(dt) {
    const c = this.crateState;
    const w = this.world;
    if (c.state === 'idle' || !w.crate.mesh) return;
    const lid = w.crate.mesh.userData.lid;
    c.t -= dt;
    if (c.state === 'rolling') {
      lid.rotation.x = Math.max(lid.rotation.x - dt * 6, -2.2); // swing the lid right back, out of the gun's way
      c.cycleT -= dt;
      if (c.cycleT <= 0) {
        c.cycleT = 0.09 + (2.2 - c.t) * 0.05;
        if (c.display) w.group.remove(c.display);
        c.display = buildDisplayGun(c.pool[Math.floor(Math.random() * c.pool.length)]);
        c.display.scale.setScalar(1.7);
        c.display.rotation.y = Math.PI / 2; // along the crate's long side
        w.group.add(c.display);
        this.sfx.tone({ freq: 700 + Math.random() * 400, dur: 0.05, type: 'triangle', gain: 0.06 });
      }
      if (c.display) c.display.position.set(w.crate.x, w.crate.y + 1.45 + (2.2 - c.t) * 0.2, w.crate.z);
      if (c.t <= 0) {
        if (c.moves) {
          this.closeCrate();
          this.addPoints(CRATE_COST, true);
          const next = this.crateRng.pick(w.crate.slots.filter((s) => s.index !== w.crate.index));
          this.fx.blast(new THREE.Vector3(w.crate.x, 1, w.crate.z), 2, 0x9a6bff);
          w.crate.place(next.index);
          c.uses = 0;
          this.hud.toast(`The crate moved to the ${roomNameAt(w.def, next.x, next.z)}`, 'purple', 'crate');
          return;
        }
        if (c.display) w.group.remove(c.display);
        c.display = buildDisplayGun(c.gun);
        c.display.scale.setScalar(1.8);
        c.display.rotation.y = Math.PI / 2;
        c.display.position.set(w.crate.x, w.crate.y + 1.95, w.crate.z);
        w.group.add(c.display);
        c.state = 'offer';
        c.t = 7;
        this.sfx.buy();
      }
    } else if (c.state === 'offer') {
      // hover and bob in place, turned to show its side to you; no spinning through the lid
      if (c.display) {
        const p = this.player;
        c.display.position.y = w.crate.y + 1.95 + Math.sin(this.time * 3) * 0.06;
        c.display.rotation.y = Math.atan2(p.x - w.crate.x, p.z - w.crate.z) + Math.PI / 2;
      }
      if (c.t <= 0) this.closeCrate();
    }
  }

  // ---------------------------------------------------------------- bosses and the map chain
  summonBoss(practice) {
    const def = MAPS[this.mapId];
    const kind = def.boss;
    this.roundState = 'boss';
    this.toSpawn = 0;
    this.transitioning = true;
    this.hud.fade(true);
    this.after(practice ? 0.05 : 0.7, () => {
      this.loadMap(def.arena, true);
      const hp = bossHealth(BOSSES[kind].baseHp, Math.max(this.round, 5), this.tier);
      this.bossFight = new BossFight(this, kind, hp);
      for (const gun of this.player.guns) {
        gun.mag = gun.stats.mag;
        gun.reserve = gun.stats.reserve;
      }
      this.spawnBaitWave();
      this.arenaSpawnT = 5;
      this.hud.fade(false);
      this.transitioning = false;
      this.hud.banner(BOSSES[kind].name.toUpperCase(), 'Bait its charge through the horde', 3200, 'boss');
      this.sfx.bossRoar({ x: this.bossFight.boss.x, z: this.bossFight.boss.z });
      this.hud.dirty = true;
    });
  }

  // The first wave rises between you and the boss so the first charge can
  // plausibly be baited through three of them (Q3 onboarding rule).
  spawnBaitWave() {
    const b = this.bossFight.boss;
    const p = this.player;
    for (let i = 0; i < 6; i++) {
      const t = 0.3 + (i / 5) * 0.4;
      const lat = this.spawnRng.float(-1.5, 1.5);
      const dx = p.x - b.x;
      const dz = p.z - b.z;
      const len = Math.hypot(dx, dz) || 1;
      const x = b.x + dx * t + (-dz / len) * lat;
      const z = b.z + dz * t + (dx / len) * lat;
      const zb = this.horde.spawn('walker', { kind: 'ground', x, z }, { hp: zombieHealth(Math.max(this.round, 3), this.tier) * 0.8, speed: 1.6, damage: 30 });
      zb.t = 0.2 + i * 0.12;
    }
  }

  // Keep ordinary zombies arriving from beyond the boss so there's always a
  // crowd between you and it.
  updateArenaSpawns(dt) {
    this.arenaSpawnT -= dt;
    if (this.arenaSpawnT > 0 || this.horde.aliveCount >= 8) return;
    this.arenaSpawnT = 2.4;
    const b = this.bossFight.boss;
    const p = this.player;
    const bounds = this.bossFight.arena;
    let nx = b.x - p.x;
    let nz = b.z - p.z;
    const len = Math.hypot(nx, nz) || 1;
    nx /= len;
    nz /= len;
    const count = this.spawnRng.int(1, 2);
    for (let i = 0; i < count; i++) {
      const back = this.spawnRng.float(2, 6);
      const lat = this.spawnRng.float(-5, 5);
      const x = Math.max(bounds.minX + 1, Math.min(bounds.maxX - 1, b.x + nx * back - nz * lat));
      const z = Math.max(bounds.minZ + 1, Math.min(bounds.maxZ - 1, b.z + nz * back + nx * lat));
      if (Math.hypot(x - p.x, z - p.z) < 6) continue;
      this.spawnArenaWalker(x, z);
    }
  }

  spawnArenaWalker(x, z) {
    return this.horde.spawn('walker', { kind: 'ground', x, z }, { hp: zombieHealth(Math.max(this.round, 3), this.tier) * 0.8, speed: Math.min(2.6, walkerSpeed(this.round, this.spawnRng.next())), damage: 30 });
  }

  onBossKilled(fight) {
    const b = fight.boss;
    this.slowT = 1.4;
    this.hitstop(0.12);
    const pos = new THREE.Vector3(b.x, 2, b.z);
    this.fx.gore(pos, null, 60, { flesh: fight.model.accentHex, speed: 9, size: 0.3 });
    this.fx.blast(pos, 5, 0xffe14a);
    this.fx.addTrauma(1);
    this.sfx.gib(pos);
    this.sfx.explosion(pos);
    this.addPoints(POINTS.bossKill);
    this.stats.bossKills += 1;
    this.hud.banner(`${fight.name.toUpperCase()} FALLS`, `+${POINTS.bossKill}`, 3400, 'boss');
    for (const z of [...this.horde.list]) if (z.state !== 'dying') this.horde.kill(z, { gib: true, noReward: true });
    if (this.mode === 'practice') {
      this.after(3, () => this.openPracticeDone());
      return;
    }
    this.stats.mapsCleared += 1;
    this.checkMilestones();
    this.after(3, () => {
      this.pendingLevels += 1;
      this.openCardPick({ minRarity: 'rare', title: 'Boss reward' }, () => this.nextMap());
    });
  }

  restockOnStagger() {
    for (const gun of this.player.guns) gun.reserve = Math.min(gun.stats.reserve, gun.reserve + Math.ceil(gun.stats.reserve / 3));
    this.hud.dirty = true;
  }

  nextMap() {
    this.mapIndex += 1;
    this.tier = this.stats.mapsCleared;
    const id = this.outbreak.mapOrder[this.mapIndex % this.outbreak.mapOrder.length];
    this.transitioning = true;
    this.hud.fade(true);
    this.after(0.8, () => {
      this.loadMap(id);
      this.hud.bossBar(null);
      this.hud.fade(false);
      this.transitioning = false;
      this.roundState = 'break';
      this.breakT = 4;
      this.hud.banner(MAPS[id].name.toUpperCase(), `Tier ${this.tier + 1} · your build comes with you`, 3600, 'map');
      this.hud.dirty = true;
    });
  }

  // ---------------------------------------------------------------- screens
  cardDeltas(card) {
    const p = this.player;
    const owned2 = { ...this.buildOwned, [card.id]: (this.buildOwned[card.id] || 0) + 1 };
    const b2 = aggregateBuild(owned2);
    const rows = diffSheets(playerSheet(computePlayerStats(this.perks, this.build)), playerSheet(computePlayerStats(this.perks, b2)));
    if (p.gun) rows.push(...diffSheets(gunSheet(computeGunStats(p.gun, this.perks, this.build)), gunSheet(computeGunStats(p.gun, this.perks, b2))));
    return deltaRows(rows);
  }

  openCardPick(opts = {}, onDone = null) {
    const cards = ensureMovementOffer(this.drawRng, drawLevelCards(this.drawRng, {
      owned: this.buildOwned, unlocks: this.unlocks, banned: this.outbreak.banned, featured: this.outbreak.featured, minRarity: opts.minRarity || 'common',
    }), this.buildOwned, this.level);
    if (!cards.length) {
      this.pendingLevels = 0;
      if (onDone) onDone();
      return;
    }
    this.input.unlock();
    const title = opts.title || `Level ${this.level - this.pendingLevels + 1}`;
    const html = `
      <div class="panel cards-panel" role="dialog" aria-label="Pick a card">
        <h2>${esc(title)}</h2>
        <div class="cards">
          ${cards.map((c, i) => `
            <button class="card ${c.rarity}${c.move ? ' move' : ''}${c.id === this.outbreak.featured ? ' featured' : ''}" data-action="pick" data-arg="${i}">
              <span class="key">${i + 1}</span>
              <span class="rarity">${c.move ? 'movement · ' : ''}${c.rarity}${c.id === this.outbreak.featured ? ' · featured' : ''}</span>
              <span class="name">${esc(c.name)}</span>
              <span class="text">${esc(c.text)}</span>
              ${this.buildOwned[c.id] ? `<span class="owned">×${this.buildOwned[c.id]} owned</span>` : ''}
              ${this.cardDeltas(c)}
            </button>`).join('')}
        </div>
      </div>`;
    const pick = (i) => {
      const c = cards[Number(i)];
      if (!c) return;
      this.buildOwned[c.id] = (this.buildOwned[c.id] || 0) + 1;
      this.build = aggregateBuild(this.buildOwned);
      this.player.refreshStats();
      this.pendingLevels = Math.max(0, this.pendingLevels - 1);
      this.sfx.card();
      this.hud.dirty = true;
      this.hud.closeOverlay();
      if (this.pendingLevels > 0) this.openCardPick(opts, onDone);
      else {
        this.input.lock();
        if (onDone) onDone();
      }
    };
    this.hud.openOverlay(html, { pick }, (e) => {
      const n = Number(e.key);
      if (n >= 1 && n <= cards.length) pick(n - 1);
    });
  }

  openForge() {
    const p = this.player;
    const gun = p.gun;
    if (!canForge(gun)) return;
    if (!gun.offer) gun.offer = forgeOffer(this.forgeRng, gun);
    const cost = forgeCost(gun.cards.length + (gun.element ? 1 : 0));
    const afford = this.points >= cost;
    const w = WEAPONS[gun.id];
    const options = [...gun.offer.stat.map((c) => ({ ...c, el: false })), ...gun.offer.elements.map((c) => ({ ...c, el: true }))];
    const before = gunSheet(gun.stats);
    const deltas = (c) => {
      if (c.el) return `<div class="deltas el">${elementRows(c.element, gun.stats).map(([k, v]) => `<span class="up"><b>${esc(k)}</b> ${esc(v)}</span>`).join('')}</div>`;
      const after = gunSheet(computeGunStats({ ...gun, cards: [...gun.cards, c.id] }, this.perks, this.build));
      return deltaRows(diffSheets(before, after));
    };
    this.input.unlock();
    const html = `
      <div class="panel forge-panel" role="dialog" aria-label="The Forge">
        <h2><span class="ico" style="width:36px;height:36px">${icon('hammer')}</span> ${esc(w.name)}</h2>
        <p class="sub"><b>${cost.toLocaleString('en-US')}</b> · you have ${this.points.toLocaleString('en-US')} · refills ammo</p>
        <div class="owned-cards">${gun.cards.map((id) => `<span>${esc(GUN_CARDS[id].name)}</span>`).join('')}${gun.element ? `<span class="el ${gun.element}">${esc(ELEMENT_CARDS[gun.element].name)}</span>` : ''}</div>
        <div class="cards forge">
          ${options.map((c, i) => `
            <button class="card ${c.el ? 'element ' + c.element : 'gun'}" data-action="forge" data-arg="${i}" ${afford ? '' : 'disabled'}>
              <span class="key">${i + 1}</span>
              <span class="rarity">${c.el ? 'element · one per gun' : 'gun card'}</span>
              ${c.el ? `<span class="el-ico">${icon(c.element === 'shock' ? 'surge' : 'flame')}</span>` : ''}
              <span class="name">${esc(c.name)}</span>
              <span class="text">${esc(c.text)}</span>
              ${c.el ? `<span class="el-look">${c.element === 'shock' ? 'Copper coil and spark gap on the barrel; cyan tracers; blue lightning between targets.' : 'Heat shroud and a glowing fuel cell; orange tracers; targets burn with flames.'}</span>` : ''}
              ${deltas(c)}
            </button>`).join('')}
        </div>
        <div class="row"><button class="ghost" data-action="close">Close (Esc)</button></div>
      </div>`;
    const close = () => {
      this.hud.closeOverlay();
      this.input.lock();
    };
    const forge = (i) => {
      const c = options[Number(i)];
      if (!c || !this.spend(cost)) return;
      if (c.el) gun.element = c.element;
      else gun.cards.push(c.id);
      gun.offer = null;
      p.refreshStats();
      p.rebuildGun();
      gun.mag = gun.stats.mag;
      gun.reserve = gun.stats.reserve;
      const at = new THREE.Vector3(this.world.station.x, this.world.station.y + 1.3, this.world.station.z);
      this.fx.sparksBurst(at, 0xff8a2a, 34, 6);
      this.fx.light(at, 0xff8a2a, 40, 0.4);
      if (c.el) this.hud.toast(`${w.name}: ${c.name}. ${c.element === 'shock' ? 'Hits now jump to nearby enemies' : 'Hits now set enemies alight'}`, `el-${c.element}`, c.element === 'shock' ? 'surge' : 'flame');
      else this.hud.toast(`${w.name}: ${c.name}`, 'gold', 'hammer');
      this.hud.dirty = true;
      close();
    };
    this.hud.openOverlay(html, { forge, close }, (e) => {
      if (e.key === 'Escape') close();
      const n = Number(e.key);
      if (afford && n >= 1 && n <= options.length) forge(n - 1);
    });
  }

  openPause() {
    const html = `
      <div class="panel pause-panel" role="dialog" aria-label="Paused">
        <h2>Paused</h2>
        ${this.settingsHtml()}
        <div class="row">
          <button data-action="resume" data-autofocus>Resume</button>
          <button class="ghost" data-action="quit">Quit to title</button>
        </div>
      </div>`;
    this.hud.openOverlay(html, {
      resume: () => {
        this.hud.closeOverlay();
        this.input.lock();
      },
      quit: () => this.quitToTitle(),
    });
    this.bindSettings();
  }

  settingsHtml() {
    return `
      <div class="settings">
        <label>Mouse sensitivity <input type="range" id="setSens" min="0.3" max="2.5" step="0.05" value="${this.settings.sens}"></label>
        <label>Volume <input type="range" id="setVol" min="0" max="1" step="0.05" value="${this.settings.vol}"></label>
      </div>`;
  }

  bindSettings() {
    const sens = document.getElementById('setSens');
    const vol = document.getElementById('setVol');
    if (sens) sens.addEventListener('input', () => {
      this.settings.sens = Number(sens.value);
      this.applySettings();
      this.saveSettings();
    });
    if (vol) vol.addEventListener('input', () => {
      this.settings.vol = Number(vol.value);
      this.applySettings();
      this.saveSettings();
    });
  }

  quitToTitle() {
    this.phase = 'title';
    this.sfx.setMusic(false);
    this.sfx.setHorde(0);
    this.horde.clear();
    this.toys.clearWorld();
    if (this.bossFight) this.bossFight.dispose();
    this.bossFight = null;
    this.hud.bossBar(null);
    this.hud.show(false);
    this.hud.fade(false);
    this.transitioning = false;
    this.timers = [];
    this.outbreak = buildOutbreak(utcDateKey());
    this.loadMap(this.outbreak.mapOrder[0]);
    this.openTitle();
  }

  die() {
    const p = this.player;
    p.dead = true;
    this.phase = 'dead';
    this.sfx.setMusic(false);
    this.sfx.setHorde(0);
    this.sfx.explosion({ x: p.x, z: p.z });
    this.input.unlock();
    const run = { mode: this.mode, dayKey: this.dayKey, round: this.round, mapsCleared: this.stats.mapsCleared, kills: this.stats.kills, bossKills: this.stats.bossKills };
    const res = recordRun(this.profile, run);
    this.profile = res.profile;
    saveProfile(this.store, this.profile);
    const earned = [...new Set([...this.runUnlocks, ...res.newUnlocks])];
    const { today, yesterday } = todayVsYesterday(this.profile, this.dayKey);
    const nextUnlock = UNLOCKS.find((u) => !this.profile.unlocks.includes(u.id));
    const html = `
      <div class="panel over-panel" role="dialog" aria-label="Run over">
        <h2>Overrun</h2>
        <p class="sub">${this.mode === 'daily' ? `Daily #${esc(this.outbreak.label)}` : this.mode === 'free' ? 'Free run' : 'Practice'}</p>
        <div class="stats">
          <div><b>${this.round}</b><span>round</span></div>
          <div><b>${this.stats.mapsCleared}</b><span>maps</span></div>
          <div><b>${this.stats.kills}</b><span>kills</span></div>
          <div><b>${this.stats.headshots}</b><span>heads</span></div>
          <div><b>${this.stats.staggers}</b><span>staggers</span></div>
        </div>
        ${res.dailyBest ? '<p class="best">Best today</p>' : ''}${res.allTimeBest ? '<p class="best">Personal best</p>' : ''}
        ${this.mode === 'daily' ? `<div class="vs"><div><span>Today</span><b>${today ? `R${today.bestRound}` : '-'}</b><small>${today ? `${today.attempts} tries` : ''}</small></div><div><span>Yesterday</span><b>${yesterday ? `R${yesterday.bestRound}` : '-'}</b><small>${yesterday ? `${yesterday.bestMaps} maps` : 'no run'}</small></div></div>` : ''}
        ${earned.length ? `<div class="unlocked">${earned.map((id) => { const u = UNLOCKS.find((x) => x.id === id); return `<div><b>Unlocked: ${esc(u.name)}</b><span>${esc(u.kind)} · next run</span></div>`; }).join('')}</div>` : ''}
        ${nextUnlock ? `<p class="next-unlock">Next: <b>${esc(nextUnlock.name)}</b> · ${esc(nextUnlock.hint)}</p>` : ''}
        <div class="row">
          <button data-action="again" data-autofocus>Run it again</button>
          <button class="ghost" data-action="title">Title</button>
        </div>
      </div>`;
    this.hud.openOverlay(html, { again: () => this.startRun(this.mode, this.practiceKey), title: () => this.quitToTitle() }, null, 'dim');
  }

  openPracticeDone() {
    this.input.unlock();
    this.phase = 'dead';
    this.sfx.setMusic(false);
    const html = `
      <div class="panel over-panel" role="dialog" aria-label="Practice complete">
        <h2>Saltback falls</h2>
        <p class="sub">${esc(PRACTICE_BUILDS[this.practiceKey].label)} · ${this.stats.staggers} stagger${this.stats.staggers === 1 ? '' : 's'}</p>
        <div class="row">
          <button data-action="close" data-autofocus>Close-range build</button>
          <button data-action="pierce">Piercing build</button>
          <button class="ghost" data-action="title">Title</button>
        </div>
      </div>`;
    this.hud.openOverlay(html, { close: () => this.startRun('practice', 'close'), pierce: () => this.startRun('practice', 'pierce'), title: () => this.quitToTitle() }, null, 'dim');
  }

  openTitle() {
    this.phase = 'title';
    this.hud.show(false);
    const o = buildOutbreak(this.dayKey);
    const { today, yesterday } = todayVsYesterday(this.profile, this.dayKey);
    const dateText = new Date(this.dayKey + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const R = (r) => (r ? `R${r.bestRound}` : '–');
    const unl = UNLOCKS.map((u) => {
      const have = this.profile.unlocks.includes(u.id);
      const k = have ? 1 : u.progress(this.profile);
      return `<li class="${have ? 'have' : ''}" title="${esc(u.name)} · ${esc(u.kind)} · ${have ? 'unlocked' : esc(u.hint)}" style="--k:${k}"><span class="ring"></span><b>${esc(u.name)}</b><small>${have ? 'unlocked' : esc(u.hint)}</small></li>`;
    }).join('');
    const key = (k, label) => `<span><kbd>${k}</kbd>${label}</span>`;
    const html = `
      <div class="title-screen">
        <h1>OVERRUN</h1>
        <p class="tag">The horde learns. The boss is a weapon.</p>
        <section class="daily">
          <div class="d-top">
            <span class="d-label">Daily</span>
            <span class="d-date">${esc(dateText)}</span>
            <code>#${esc(o.label)}</code>
          </div>
          <div class="d-chips">
            <span class="chipx">${o.mapOrder.map((m) => esc(MAPS[m].name.replace('The ', ''))).join(' → ')}</span>
            <span class="chipx mut" title="${esc(COUNTERS[o.mutation].short)}"><i class="ico">${icon(o.mutation)}</i>${esc(COUNTERS[o.mutation].name)}</span>
          </div>
          <div class="d-scores">
            <span><small>Today</small><b>${R(today)}</b></span>
            <span><small>Yesterday</small><b>${R(yesterday)}</b></span>
            <span><small>Best</small><b>${this.profile.best.round ? `R${this.profile.best.round}` : '–'}</b></span>
          </div>
          <button class="primary" data-action="daily" data-autofocus>Play</button>
        </section>
        <div class="t-row">
          <button data-action="free">Free run</button>
          <span class="t-split"><span>Boss</span><button data-action="pclose" title="Boss practice, close-range build">Close</button><button data-action="ppierce" title="Boss practice, piercing build">Pierce</button></span>
        </div>
        <ul class="t-unlocks" aria-label="Unlocks">${unl}</ul>
        <div class="t-corner">
          <button class="iconbtn" data-action="toggle" data-arg="t-keys" aria-label="Controls" title="Controls">⌨</button>
          <button class="iconbtn" data-action="toggle" data-arg="t-set" aria-label="Settings" title="Settings">⚙</button>
        </div>
        <div class="t-pop" id="t-keys" hidden>
          ${key('WASD', 'move')}${key('Shift', 'sprint')}${key('Ctrl', 'slide')}${key('Space', 'jump')}${key('Click', 'shoot')}${key('RMB', 'aim')}${key('R', 'reload')}${key('E', 'use')}${key('V', 'knife')}${key('1-3', 'swap')}${key('Q', 'ability')}${key('G', 'throw · hold to aim')}${key('T', 'cycle throwable')}${key('B', 'Tripwire')}${key('N', 'Sentry Post')}${key('X', 'dash')}${key('Tab', 'stats')}${key('Esc', 'pause')}
        </div>
        <div class="t-pop" id="t-set" hidden>${this.settingsHtml()}</div>
      </div>`;
    const toggle = (id) => {
      for (const pid of ['t-keys', 't-set']) {
        const el = document.getElementById(pid);
        if (el) el.hidden = pid === id ? !el.hidden : true;
      }
    };
    this.hud.openOverlay(html, {
      daily: () => this.startRun('daily'),
      free: () => this.startRun('free'),
      pclose: () => this.startRun('practice', 'close'),
      ppierce: () => this.startRun('practice', 'pierce'),
      toggle,
    }, (e) => {
      if (e.key === 'Escape') toggle('');
    }, 'title');
    this.bindSettings();
  }

  // ---------------------------------------------------------------- frame
  frame(dtReal) {
    let scale = 1;
    if (this.hitstopT > 0) {
      this.hitstopT -= dtReal;
      scale = 0.05;
    } else if (this.slowT > 0) {
      this.slowT -= dtReal;
      scale = 0.3;
    }
    const dt = dtReal * scale;
    this.time += dtReal;
    const live = this.phase === 'play' && !this.hud.overlayOpen;
    if (live) {
      for (let i = this.timers.length - 1; i >= 0; i--) {
        const t = this.timers[i];
        t.t -= dtReal;
        if (t.t <= 0) {
          this.timers.splice(i, 1);
          t.fn();
        }
      }
      if (!this.transitioning && this.phase === 'play' && !this.hud.overlayOpen) this.update(dt);
    } else if (this.phase === 'title') {
      this.player.yaw += dtReal * 0.06;
      this.player.pitch = 0.05;
      this.world?.updateLights(this.player.x, this.player.z, dtReal, escalation(1), this.time);
    }
    this.fx.update(live ? dt : 0, this.world?.grid);
    this.player.applyCamera(this.camera, this.fx, dtReal);
    this.sfx.setListener(this.player.x, this.player.z, this.player.yaw);
    this.sfx.setMixActive(this.phase === 'play' && !this.hud.overlayOpen && !this.transitioning);
    this.renderer.autoClear = false;
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (this.phase === 'play' && !this.player.scoped) this.player.vm.render(this.renderer);
    this.input.endFrame();
  }

  update(dt) {
    const p = this.player;
    const input = this.input;
    p.update(dt, input);
    if (this.phase !== 'play') return;
    this.toys.update(dt, input);
    if (this.phase !== 'play' || this.hud.overlayOpen) return;

    const g = this.world.grid;
    const room = this.world.def.rooms[g.roomAt[Math.floor(p.z / CELL) * g.w + Math.floor(p.x / CELL)]];
    if (room) this.zone = room.id;
    if (this.roundState === 'active') {
      if (room?.wing !== undefined && !this.engagedWings.has(room.wing)) {
        this.engagedWings.add(room.wing);
        const extra = this.spawnRng.int(3, 5);
        this.toSpawn += extra;
        this.roundTotal += extra;
        this.spawnT = Math.min(this.spawnT, 0.7);
        this.hud.toast(`${this.world.def.wings[room.wing].name} · ${extra} more incoming`, 'red');
      }
      trackTime(this.tracker, this.zone || 'unknown', dt, p.moving);
      trackMobility(this.tracker, { airborne: !p.grounded, high: p.grounded && p.y >= 1.5, wallRunning: p.wallRunning }, dt);
    }

    // interaction: look at it, be close
    if (!this.bossFight) {
      const it = this.lookTarget();
      const d = it ? this.describe(it) : null;
      this.hud.prompt(d);
      if (d && !d.noop) {
        if (d.hold) {
          if (input.down('KeyE')) {
            if (it.kind === 'drop') {
              if (it.drop.holdOpen(dt)) this.collectDrop();
            } else this.rebuild(it.win, dt);
          }
        } else if (input.hit('KeyE')) this.use(it);
      }
    } else this.hud.prompt(null);

    // rounds
    if (this.roundState === 'active') {
      this.spawnT -= dt;
      if (this.toSpawn > 0 && this.horde.aliveCount < maxAlive(this.round) && this.spawnT <= 0) {
        if (this.spawnOne()) this.toSpawn -= 1;
        this.spawnT = spawnInterval(this.round);
      }
      if (this.event && !this.event.fired && this.roundKills >= this.roundTotal * this.event.at) this.fireEvent(this.event);
      if (this.toSpawn <= 0 && this.horde.aliveCount === 0) this.endRound();
    } else if (this.roundState === 'break') {
      this.breakT -= dt;
      if (this.breakT <= 0) this.startRound(this.round + 1);
    }
    if (this.surgeT > 0) {
      this.surgeT -= dt;
      if (this.surgeT <= 0) this.hud.dirty = true;
    }

    if (this.bossFight) {
      this.bossFight.update(dt);
      if (this.bossFight && this.bossFight.boss.state !== 'dead') this.updateArenaSpawns(dt);
    }
    if (this.phase !== 'play') return;
    this.horde.update(dt);
    const held = this.drops.find((x) => x.state === 'landed' && x.open > 0 && x.open < 1.2);
    this.hud.holdRing(held ? held.progress : 0);
    this.updateWells(dt);
    this.updateCrate(dt);
    this.updateDrops(dt);

    // atmosphere follows the round
    const esc2 = escalation(this.bossFight ? 12 : this.round);
    if (this.surgeT > 0) esc2.red = 1;
    this.world.updateLights(p.x, p.z, dt, esc2, this.time);
    this.player.vm.setTint(new THREE.Color(this.world.def.palette.keyA));
    this.sfx.setRoom(this.world.def.id);
    this.sfx.setMusic(true, esc2.level, !!this.bossFight, !!this.bossFight || this.roundState === 'active');
    this.sfx.setHorde(this.horde.aliveCount / 24);

    this.hud.update(this);
    if (this.bossFight) {
      this.hud.bossBar(this.bossFight);
      const b = this.bossFight.boss;
      if (b.state === 'tracking' || b.state === 'locked' || b.state === 'charging') {
        const dx = b.x - p.x;
        const dz = b.z - p.z;
        const rel = Math.atan2(dx * Math.cos(p.yaw) + dz * -Math.sin(p.yaw), dx * -Math.sin(p.yaw) + dz * -Math.cos(p.yaw));
        this.hud.bossArrow(true, rel, b.state);
      } else this.hud.bossArrow(false);
    }
    if (input.down('Tab')) this.hud.sheet(true, this.sheetHtml());
    else this.hud.sheet(false);
  }

  updateWells(dt) {
    for (let i = this.wells.length - 1; i >= 0; i--) {
      const w = this.wells[i];
      w.t -= dt;
      w.ring.rotation.z += dt * 6;
      w.mesh.scale.setScalar(1 + Math.sin(w.t * 20) * 0.08);
      for (let k = 0; k < 3; k++) {
        const a = Math.random() * Math.PI * 2;
        const r = 3 + Math.random() * 5;
        const from = new THREE.Vector3(w.x + Math.cos(a) * r, 0.3 + Math.random() * 2, w.z + Math.sin(a) * r);
        this.fx.spark(from, new THREE.Vector3((w.x - from.x) * 2, 0, (w.z - from.z) * 2), 0xb04cff, 0.06, 0.45);
      }
      if (w.t <= 0) {
        this.scene.remove(w.mesh);
        this.wells.splice(i, 1);
        this.explode(new THREE.Vector3(w.x, 1, w.z), 4.2, 650 + this.round * 40, { weapon: 'undertow' });
      }
    }
  }

  // Tab: your numbers next to what the director sees.
  sheetHtml() {
    const p = this.player;
    const ps = playerSheet(p.stats);
    const L = SHEET_LABELS;
    const rows = (sheet, keys) => keys.map((k) => `<tr><td>${L[k].label}</td><td>${L[k].fmt(sheet[k])}</td></tr>`).join('');
    const guns = p.guns.map((g) => `<div class="gunhead">${esc(WEAPONS[g.id].name)}${g.cards.length || g.element ? ` · ${[...g.cards.map((c) => GUN_CARDS[c].name), g.element ? ELEMENT_CARDS[g.element].name : null].filter(Boolean).map(esc).join(', ')}` : ''}</div><table>${rows(gunSheet(g.stats), ['damage', 'rps', 'dps', 'mag', 'reload', 'pierce', 'head'])}</table>`).join('');
    const s = readSignals(this.tracker);
    const n = this.names();
    const pct = (v) => `${Math.round(v * 100)}%`;
    const row = (label, value, hot) => `<tr class="${hot ? 'hot' : ''}"><td>${label}</td><td>${value}</td></tr>`;
    return `
      <section>
        <h3><span class="ico">${icon('heart')}</span>You</h3>
        <table>${rows(ps, ['maxHp', 'move', 'melee'])}<tr><td>REGEN</td><td>after ${p.stats.regenDelay.toFixed(1)}s</td></tr></table>
        ${guns}
      </section>
      <section>
        <h3><span class="ico">${icon('skull')}</span>The director sees</h3>
        <table>
          ${row('Most-held room', s.campZone ? `${esc(n.zone(s.campZone))} · ${pct(s.campShare)}` : '-', s.campShare >= 0.6)}
          ${row('Moving', pct(s.movingShare))}
          ${row('Airborne', pct(s.airShare || 0), (s.airShare || 0) >= 0.35)}
          ${row('High ground', pct(s.highShare || 0), (s.highShare || 0) >= 0.45)}
          ${row('Kills in bursts', `${pct(s.burstShare)} of ${s.kills}`, s.burstShare >= 0.5 && s.kills >= 10)}
          ${row('Top gun', s.topWeapon ? `${esc(n.weapon(s.topWeapon))} · ${pct(s.topWeaponShare)}` : '-', s.topWeaponShare >= 0.6 && s.kills >= 8)}
          ${row('Kill distance', `${s.avgKillDistance.toFixed(1)} m`, s.avgKillDistance >= 11 && s.kills >= 6)}
          ${row('Knife kills', s.meleeKills, s.meleeKills === 0 && s.kills >= 12)}
          ${row('Toy kills', `${pct(s.toyShare || 0)} of ${s.kills}${s.topToy ? ` · ${esc(n.weapon(s.topToy))}` : ''}`, (s.toyShare || 0) >= 0.3 && s.kills >= 8)}
          ${row('Hit from behind', s.damageTaken ? pct(s.behindShare) : '-')}
        </table>
        ${this.director.active.length ? this.director.active.map((c) => `<p><span class="ico">${icon(c.id)}</span> <b>${esc(COUNTERS[c.id].name)}</b> · ${esc(c.reason)}</p>`).join('') : '<p>Red rows are over a counter\'s line. It judges when the round ends.</p>'}
      </section>`;
  }
}

export { UNREACHED, WALL_H };
