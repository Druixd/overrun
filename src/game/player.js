// First-person player: the movement-shooter controller (logic/movement.js),
// guns in hand, reloads, swaps, melee and ADS, with the viewmodel and camera
// motion (FOV kick at speed, roll on slides and wall-runs, landing dip).
import * as THREE from 'three';
import { createMover, stepMover, horizontalSpeed, MOVE } from '../logic/movement.js';
import { CELL } from '../logic/maps.js';
import { MAX_GUN_SLOTS, WEAPONS, computeGunStats, computePlayerStats } from '../logic/weapons.js';
import { createAim, fireAim, stepAim, aimProfile } from '../logic/recoil.js';
import { movementFlags } from '../logic/cards.js';
import { Viewmodel } from './viewmodel.js';

export const EYE = 1.65;
export const PLAYER_R = MOVE.radius;

export class Player {
  constructor(game) {
    this.game = game;
    this.vm = new Viewmodel(game.renderer);
    this.reset(0, 0, 0);
  }

  reset(x, z, yaw) {
    this.m = createMover(x, z, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.guns = [];
    this.slot = 0;
    this.fireCd = 0;
    this.reloadT = 0;
    this.reloadMax = 0;
    this.swapT = 0;
    this.meleeCd = 0;
    this.meleeAnim = 0;
    this.abilityCd = 0;
    this.ads = 0;
    this.recoil = 0;
    this.bloom = 0;
    this.aim = createAim(); // aim recoil: where the next bullet goes
    this.aimP = aimProfile('hornet');
    this.burstLeft = 0; // rounds still to come in a burst
    this.spin = 0; // rotary barrel speed, 0..1
    this.stepDist = 0;
    this.eyeDrop = 0;
    this.landDip = 0;
    this.landV = 0;
    this.regenT = 0;
    this.stats = computePlayerStats();
    this.hp = this.stats.maxHp;
    this.dead = false;
    this.lastMouse = { dx: 0, dy: 0 };
    this.vm.setGun(null, true);
  }

  get x() { return this.m.x; }
  get z() { return this.m.z; }
  get y() { return this.m.y; }
  get vx() { return this.m.vx; }
  get vz() { return this.m.vz; }
  get grounded() { return this.m.grounded; }
  get sliding() { return this.m.sliding; }
  get wallRunning() { return !!this.m.wallRun; }
  get speed() { return horizontalSpeed(this.m); }
  get moving() { return this.speed > 0.5; }
  get sprinting() { return this._sprint && this.m.grounded && !this.m.sliding; }
  // a scoped rifle swaps the viewmodel for a full-screen scope view
  get scoped() { return !!this.gun?.stats.scope && this.ads > 0.85 && this.reloadT <= 0; }

  place(x, z, yaw, y = null) {
    this.m.x = x;
    this.m.z = z;
    if (y !== null) this.m.y = y;
    this.m.vx = this.m.vz = 0;
    if (yaw !== undefined) this.yaw = yaw;
  }

  push(dx, dz) {
    this.m.vx += dx;
    this.m.vz += dz;
  }

  get gun() {
    return this.guns[this.slot];
  }

  refreshStats() {
    const g = this.game;
    const before = this.stats.maxHp;
    this.stats = computePlayerStats(g.perks, g.build);
    if (this.stats.maxHp > before) this.hp += this.stats.maxHp - before;
    this.hp = Math.min(this.hp, this.stats.maxHp);
    for (const gun of this.guns) {
      gun.stats = computeGunStats(gun, g.perks, g.build);
      gun.mag = Math.min(gun.mag, gun.stats.mag);
    }
    if (this.gun) this.vm.setGun(this.gun, true);
  }

  holds(id) {
    return this.guns.findIndex((g) => g.id === id);
  }

  giveGun(id) {
    const idx = this.holds(id);
    if (idx >= 0) {
      const gun = this.guns[idx];
      gun.mag = gun.stats.mag;
      gun.reserve = gun.stats.reserve;
      this.switchTo(idx);
      return 'ammo';
    }
    const gun = { id, cards: [], element: null, offer: null };
    gun.stats = computeGunStats(gun, this.game.perks, this.game.build);
    gun.mag = gun.stats.mag;
    gun.reserve = gun.stats.reserve;
    if (this.guns.length < MAX_GUN_SLOTS) {
      this.guns.push(gun);
      this.switchTo(this.guns.length - 1);
    } else {
      this.guns[this.slot] = gun;
      this.switchTo(this.slot, true);
    }
    return 'gun';
  }

  ammoFull(id) {
    const g = this.guns[this.holds(id)];
    return g && g.mag === g.stats.mag && g.reserve === g.stats.reserve;
  }

  switchTo(idx, force = false) {
    if (idx < 0 || idx >= this.guns.length || (idx === this.slot && !force && this.vm.gunId)) return;
    this.slot = idx;
    this.reloadT = 0;
    this.burstLeft = 0;
    this.spin = 0;
    this.vm.cancelReload();
    this.swapT = 0.38;
    this.vm.setGun(this.gun);
    this.game.hud.dirty = true;
  }

  // Gun state changed in place (Forge): rebuild the model now.
  rebuildGun() {
    this.vm.gunKey = '';
    this.vm.setGun(this.gun, true);
  }

  muzzleWorld(out) {
    const ud = this.vm.gun?.userData;
    if (!ud) return out.copy(this.game.camera.position);
    ud.muzzle.updateWorldMatrix(true, false);
    out.setFromMatrixPosition(ud.muzzle.matrixWorld);
    // viewmodel camera space -> world camera space (same orientation, origin at the eye)
    this.vm.camera.worldToLocal(out);
    out.z *= 1.6; // stretch toward the world a little so tracers start ahead of the eye
    return this.game.camera.localToWorld(out);
  }

  update(dt, input) {
    const g = this.game;
    const sens = input.sensitivity * (1 - this.ads * 0.4);
    this.lastMouse.dx = input.mouse.dx;
    this.lastMouse.dy = input.mouse.dy;
    this.yaw -= input.mouse.dx * sens;
    this.pitch -= input.mouse.dy * sens;
    // aim recoil moves the view itself; pulling down pays the climb off
    const kick = stepAim(this.aim, this.aimP, dt, -input.mouse.dy * sens);
    this.pitch += kick.pitch;
    this.yaw += kick.yaw;
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch));

    let fwd = 0;
    let right = 0;
    if (input.down('KeyW')) fwd += 1;
    if (input.down('KeyS')) fwd -= 1;
    if (input.down('KeyD')) right += 1;
    if (input.down('KeyA')) right -= 1;
    const throwing = g.toys.aiming;
    const wantAds = input.mouse.buttons[2] && this.reloadT <= 0 && this.meleeAnim <= 0 && !throwing;
    this.ads += ((wantAds ? 1 : 0) - this.ads) * Math.min(1, dt * 14);
    this._sprint = input.down('ShiftLeft') && fwd > 0 && !wantAds && !input.mouse.buttons[0];
    const crouchHeld = input.down('ControlLeft') || input.down('KeyC');
    const crouchPressed = input.hit('ControlLeft') || input.hit('KeyC');
    const thorns = g.inThorns ? 0.6 : 1;
    const P = { ...MOVE, ...movementFlags(g.build), walk: MOVE.walk * this.stats.move * thorns * (1 - this.ads * 0.35), sprint: MOVE.sprint * this.stats.move * thorns };
    const wasGrounded = this.m.grounded;
    g.toys.applyDash(this.m);
    const evs = stepMover(this.m, { fwd, right, yaw: this.yaw, jump: input.hit('Space'), jumpHeld: input.down('Space'), sprint: this._sprint, crouch: crouchHeld, crouchPressed }, dt, g.world.grid, P);
    this.handleMoveEvents(evs);

    // footsteps
    if (this.m.grounded && !this.m.sliding && this.speed > 1) {
      this.stepDist += this.speed * dt;
      const stride = this._sprint ? 2.6 : 2.0;
      if (this.stepDist > stride) {
        this.stepDist = 0;
        const cx = Math.floor(this.x / CELL);
        const cz = Math.floor(this.z / CELL);
        const deck = this.m.y > 0.5 && g.world.def.platforms.find(
          (p) => cx >= p.x && cx < p.x + p.w && cz >= p.z && cz < p.z + p.d,
        );
        g.sfx.footstep(this.speed, deck?.kind ?? 'ground');
      }
    }
    void wasGrounded;

    // health regen
    this.regenT += dt;
    if (this.regenT > this.stats.regenDelay && this.hp < this.stats.maxHp) this.hp = Math.min(this.stats.maxHp, this.hp + 45 * dt);

    this.fireCd -= dt;
    this.swapT = Math.max(0, this.swapT - dt);
    this.meleeCd -= dt;
    this.abilityCd = Math.max(0, this.abilityCd - dt);
    this.recoil *= Math.pow(0.0005, dt);
    this.bloom = Math.max(0, this.bloom - dt * 2.5);

    const gun = this.gun;
    for (let i = 0; i < 3; i++) if (input.hit('Digit' + (i + 1)) && i !== this.slot && this.guns[i]) this.switchTo(i);
    if (input.mouse.wheel && this.guns.length > 1) this.switchTo((this.slot + (input.mouse.wheel > 0 ? 1 : -1) + this.guns.length) % this.guns.length);

    if (gun) {
      if (this.reloadT > 0) {
        this.reloadT -= dt;
        if (this.reloadT <= 0) {
          const take = Math.min(gun.stats.mag - gun.mag, gun.reserve);
          gun.mag += take;
          gun.reserve -= take;
          g.hud.dirty = true;
        }
      } else if (input.hit('KeyR') && gun.mag < gun.stats.mag && gun.reserve > 0) this.startReload();
    }

    if ((input.hit('KeyV') || input.hit('KeyF')) && this.meleeCd <= 0) {
      this.meleeCd = this.stats.meleeCooldown;
      this.meleeAnim = 0.28;
      if (this.reloadT > 0) {
        this.reloadT = 0;
        this.vm.cancelReload();
      }
      g.sfx.melee();
      this.vm.meleeSwing();
      g.melee();
    }
    this.meleeAnim = Math.max(0, this.meleeAnim - dt);

    if (input.hit('KeyQ') && g.build.ability > 0 && this.abilityCd <= 0) {
      this.abilityCd = 20;
      g.throwWell();
    }

    // rotary guns spin up while the trigger is held and wind down after
    const held = !!(gun && input.mouse.buttons[0] && !throwing);
    if (gun?.stats.spinUp) this.spin = held && this.reloadT <= 0 ? Math.min(1, this.spin + dt / gun.stats.spinUp) : Math.max(0, this.spin - dt / 0.7);
    if (gun && this.swapT <= 0 && this.meleeAnim <= 0 && this.reloadT <= 0 && !this.m.mantle && !throwing) {
      const st = gun.stats;
      // a burst keeps firing after the click until its rounds are out
      const trigger = this.burstLeft > 0 || (st.auto ? input.mouse.buttons[0] : input.mouse.clicked[0]);
      if (trigger && this.fireCd <= 0) {
        if (gun.mag > 0) {
          if (st.burst && this.burstLeft <= 0) this.burstLeft = st.burst;
          gun.mag -= 1;
          let rate = st.rps;
          if (st.spinUp) rate *= st.spinFloor + (1 - st.spinFloor) * this.spin;
          if (st.burst) {
            this.burstLeft -= 1;
            // inside a burst: the cyclic rate; after it: the gap that makes up the sustained rate
            rate = this.burstLeft > 0 ? st.burstRate : 1 / Math.max(0.05, st.burst / st.rps - (st.burst - 1) / st.burstRate);
          }
          this.fireCd = 1 / rate;
          this.poseCamera(g.camera, g.fx);
          g.fireShot(gun, this.currentSpread());
          const profile = this.vm.fire(st);
          this.aimP = aimProfile(gun.id, st, WEAPONS[gun.id]);
          fireAim(this.aim, this.aimP, Math.random, this.ads);
          g.fx.addTrauma(profile.shake * (1 - this.ads * 0.5));
          this.bloom = Math.min(1, this.bloom + (st.auto || st.burst ? 0.12 : 0.25));
          g.hud.dirty = true;
          if (gun.mag === 0) {
            this.burstLeft = 0;
            if (gun.reserve > 0) this.startReload(0.15);
          }
        } else {
          this.burstLeft = 0;
          if (input.mouse.clicked[0]) {
            g.sfx.empty();
            if (gun.reserve > 0) this.startReload();
          }
        }
      }
    } else this.burstLeft = 0;

    // viewmodel
    this.vm.spin = this.spin;
    const vmEvents = this.vm.update({
      dt,
      mouseDx: input.mouse.dx,
      mouseDy: input.mouse.dy,
      grounded: this.m.grounded,
      sprint: this.sprinting && this.reloadT <= 0,
      sliding: this.m.sliding,
      ads: this.ads > 0.5,
      moving: this.moving,
      lower: throwing,
    });
    for (const e of vmEvents) g.sfx.foley(e);
  }

  handleMoveEvents(evs) {
    const g = this.game;
    for (const e of evs) {
      switch (e) {
        case 'jump':
          g.sfx.jump();
          break;
        case 'doubleJump':
          g.sfx.doubleJump();
          g.fx.sparksBurst(new THREE.Vector3(this.x, this.y + 0.1, this.z), 0x9ff0ff, 10, 3);
          break;
        case 'land':
        case 'landHard': {
          const imp = this.m.lastImpact || 0;
          g.sfx.land(e === 'landHard');
          this.vm.land(imp);
          this.landV -= Math.min(4, imp * 0.25);
          if (e === 'landHard') g.fx.addTrauma(0.15);
          break;
        }
        case 'slide':
          g.sfx.slide();
          break;
        case 'slideHop':
          g.sfx.doubleJump();
          break;
        case 'wallRun':
          g.sfx.wallRun();
          break;
        case 'wallJump':
          g.sfx.doubleJump();
          break;
        case 'mantle':
          g.sfx.mantle();
          this.vm.land(4);
          break;
        case 'pad':
          g.sfx.pad();
          g.fx.addTrauma(0.1);
          break;
        default:
      }
    }
  }

  startReload(delay = 0) {
    const gun = this.gun;
    if (!gun || gun.reserve <= 0 || gun.mag >= gun.stats.mag) return;
    this.reloadT = gun.stats.reload + delay;
    this.reloadMax = this.reloadT;
    const shells = Math.min(gun.stats.mag - gun.mag, gun.reserve);
    this.vm.startReload(this.reloadT, Math.min(6, shells));
  }

  currentSpread() {
    const gun = this.gun;
    if (!gun) return 0;
    let s = gun.stats.spread;
    if (this.moving) s *= this.sprinting ? 2.2 : 1.4;
    if (!this.m.grounded) s *= this.m.wallRun ? 1.3 : 1.8;
    if (this.m.sliding) s *= 1.2;
    s *= 1 - this.ads * 0.6;
    s += this.bloom * gun.stats.spread * 0.8;
    return s;
  }

  // Eye position and view direction, no side effects. Called every frame by
  // applyCamera and again right before a shot, so the bullet leaves along this
  // frame's aim (mouse + recoil) and matches the crosshair on screen.
  poseCamera(camera, fx) {
    camera.position.set(this.x, this.y + EYE - this.eyeDrop + this.landDip * 0.08, this.z);
    camera.rotation.order = 'YXZ';
    const rc = this.vm.recoilOut;
    camera.rotation.y = this.yaw + fx.shake.x + rc.camYaw;
    camera.rotation.x = this.pitch + rc.camPitch + fx.shake.y;
    camera.rotation.z = fx.shake.roll + this.m.tilt;
    camera.updateMatrixWorld();
  }

  applyCamera(camera, fx, dt = 1 / 60) {
    // landing dip spring and crouch while sliding
    this.landV += (-90 * this.landDip - 12 * this.landV) * dt;
    this.landDip += this.landV * dt;
    this.eyeDrop += ((this.m.sliding ? 0.65 : 0) - this.eyeDrop) * Math.min(1, dt * 12);
    this.poseCamera(camera, fx);
    const over = Math.max(0, this.speed - MOVE.walk);
    const fovTarget = this.scoped ? 24 : 76 - this.ads * 16 + fx.punch * 8 + Math.min(14, over * 1.6);
    if (Math.abs(camera.fov - fovTarget) > 0.05) {
      camera.fov += (fovTarget - camera.fov) * Math.min(1, dt * (this.scoped ? 25 : 10));
      camera.updateProjectionMatrix();
    }
  }
}
