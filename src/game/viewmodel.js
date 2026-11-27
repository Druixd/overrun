// The first-person viewmodel: gloved arms holding the current gun, rendered in
// its own pass so it never clips into walls. Layered motion: idle breathing,
// mouse sway, walk/sprint bob and sprint pose, spring recoil (kick, roll,
// return), slide tilt, landing dip, per-gun reloads (mag out, mag in, bolt,
// pump, breech), draw/holster, a knife swing, muzzle flash and spent shells.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildGun, setGunEnvironment } from './guns.js';
import { createRecoil, fireRecoil, stepRecoil, recoilProfile } from '../logic/recoil.js';
import { WEAPONS } from '../logic/weapons.js';

class Spring {
  constructor(k = 120, d = 14) {
    this.v = 0;
    this.vel = 0;
    this.k = k;
    this.d = d;
  }
  step(dt, target = 0) {
    const a = -this.k * (this.v - target) - this.d * this.vel;
    this.vel += a * dt;
    this.v += this.vel * dt;
    return this.v;
  }
}

function starTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,230,1)');
  grad.addColorStop(0.25, 'rgba(255,200,90,0.9)');
  grad.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = grad;
  g.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = i % 2 ? 22 : 64;
    g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const bell = (k, a, b) => (k <= a || k >= b ? 0 : Math.sin(((k - a) / (b - a)) * Math.PI));
const ramp = (k, a, b) => Math.max(0, Math.min(1, (k - a) / (b - a)));
const HIP = new THREE.Vector3(0.15, -0.155, -0.33);

export class Viewmodel {
  constructor(renderer) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.01, 10);
    this.scene.add(this.camera);
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      this.env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      setGunEnvironment(this.env);
    } catch {
      this.env = null;
    }
    this.hemi = new THREE.HemisphereLight(0x9ab0d0, 0x2a2018, 1.3);
    this.key = new THREE.DirectionalLight(0xffffff, 1.6);
    this.key.position.set(0.6, 1, 0.4);
    this.rim = new THREE.DirectionalLight(0x6a8aff, 1.4);
    this.rim.position.set(-1, 0.3, -0.6);
    this.flashLight = new THREE.PointLight(0xffc070, 0, 2, 2);
    this.camera.add(this.hemi, this.key, this.rim, this.flashLight);
    this.flashLight.position.set(0.1, -0.05, -0.6);

    this.rig = new THREE.Group();
    this.camera.add(this.rig);
    this.holder = new THREE.Group();
    this.rig.add(this.holder);
    this.gun = null;
    this.gunId = null;

    // arms
    const sleeve = new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.85, metalness: 0 });
    const glove = new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.7, metalness: 0.05 });
    const pad = new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.6, metalness: 0.1 });
    const makeArm = () => {
      const fore = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 1), sleeve);
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.05), pad);
      fore.add(cuff);
      cuff.position.z = 0.45;
      const hand = new THREE.Group();
      hand.add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.085), glove));
      for (let i = 0; i < 4; i++) {
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.016, 0.05), glove);
        f.position.set(-0.026 + i * 0.017, -0.012, -0.055);
        f.rotation.x = 0.9;
        hand.add(f);
        const k = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.008, 0.016), pad);
        k.position.set(-0.026 + i * 0.017, 0.016, -0.035);
        hand.add(k);
      }
      const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.045), glove);
      thumb.position.set(-0.04, 0.0, -0.02);
      thumb.rotation.y = 0.6;
      hand.add(thumb);
      this.rig.add(fore, hand);
      return { fore, hand };
    };
    this.armR = makeArm();
    this.armL = makeArm();
    this.elbowR = new THREE.Vector3(0.3, -0.42, 0.05);
    this.elbowL = new THREE.Vector3(-0.22, -0.42, 0.0);
    // knife
    this.knife = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.03, 0.2), new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.95, roughness: 0.2 }));
    blade.position.z = -0.12;
    this.knife.add(blade, new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.03, 0.09), glove));
    this.knife.visible = false;
    this.armL.hand.add(this.knife);
    this.knife.position.set(0, -0.01, -0.03);

    // muzzle flash
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.flash.visible = false;
    this.scene.add(this.flash);
    this.flashT = 0;

    // spent shells
    this.shellMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.005, 0.005, 0.022, 6), new THREE.MeshStandardMaterial({ color: 0xc9963a, metalness: 0.9, roughness: 0.3 }), 40);
    this.shellMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(120).fill(1), 3);
    this.shellMesh.count = 0;
    this.shellMesh.frustumCulled = false;
    this.camera.add(this.shellMesh);
    this.shells = [];

    // element effects: embers off a Cinder Core, heat and arc-coil charge
    this.emberMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }), 60);
    this.emberMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(180).fill(1), 3);
    this.emberMesh.count = 0;
    this.emberMesh.frustumCulled = false;
    this.camera.add(this.emberMesh);
    this.embers = [];
    this.emberAcc = 0;
    this.heat = 0; // Cinder Core: rises with each shot, cools over ~2 s
    this.zap = 0; // Arc Coil: a flare right after a shot
    this.charge = 1; // Arc Coil: the capacitor's three bars
    this.arcT = 0;

    // motion state
    this.s = { px: new Spring(90, 12), py: new Spring(90, 12), pz: new Spring(160, 16), rx: new Spring(140, 14), ry: new Spring(110, 13), rz: new Spring(110, 12), land: new Spring(80, 10) };
    this.swayX = 0;
    this.swayY = 0;
    this.recoil = createRecoil();
    this.recoilOut = { z: 0, pitch: 0, roll: 0, yaw: 0, camPitch: 0, camYaw: 0 };
    this.t = 0;
    this.bobPhase = 0;
    this.sprint = 0;
    this.ads = 0;
    this.slide = 0;
    this.lower = 0; // gun dipped out of the way while you wind up a throw
    this.swap = 0; // 1 = fully holstered
    this.swapDir = 0;
    this.pendingGun = null;
    this.reload = null;
    this.melee = 0;
    this.boltT = 0;
    this.events = [];
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
  }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }

  setTint(color) {
    this.hemi.color.copy(color).lerp(new THREE.Color(0x9ab0d0), 0.5);
  }

  // Build and draw a gun. With `instant` it appears without a holster.
  setGun(gunState, instant = false) {
    const key = gunState ? `${gunState.id}|${gunState.cards.join(',')}|${gunState.element}` : '';
    if (key === this.gunKey) return;
    this.gunKey = key;
    const make = () => {
      if (this.gun) this.holder.remove(this.gun);
      this.gun = gunState ? buildGun(gunState.id, gunState) : null;
      if (this.gun) {
        this.gun.traverse((o) => {
          if (o.isMesh && o.material.isMeshStandardMaterial && this.env) {
            o.material.envMap = this.env;
            o.material.envMapIntensity = 0.7;
          }
        });
        this.holder.add(this.gun);
      }
      this.gunId = gunState?.id;
      this.reload = null;
    };
    if (instant || !this.gun) {
      make();
      this.swap = 1;
      this.swapDir = -1;
      return;
    }
    this.pendingGun = make;
    this.swapDir = 1;
  }

  fire(stats) {
    const big = stats.pellets > 1 || stats.explosive;
    const heavy = big || stats.damage >= 60;
    const profile = recoilProfile(stats.id, stats, WEAPONS[stats.id]);
    fireRecoil(this.recoil, profile, Math.random, this.ads);
    void heavy;
    this.flashT = 0.045;
    this.flash.material.rotation = Math.random() * Math.PI;
    const sc = (big ? 0.34 : heavy ? 0.3 : stats.rps >= 14 ? 0.16 : 0.2) * (0.8 + Math.random() * 0.4);
    this.flash.scale.set(sc, sc, sc);
    this.flash.material.color.set(stats.element === 'shock' ? 0x9ff0ff : stats.element === 'fire' ? 0xffa060 : 0xffffff);
    this.flashLight.color.set(stats.element === 'shock' ? 0x7fe8ff : stats.element === 'fire' ? 0xff7a2a : 0xffc070);
    this.flashLight.intensity = stats.element ? 4.5 : 3;
    if (stats.element === 'fire') {
      this.heat = Math.min(1, this.heat + (stats.pellets > 1 ? 0.4 : 0.14));
      this.flash.scale.multiplyScalar(1.25);
      for (let i = 0; i < 6; i++) this.spawnEmber(2.2);
    } else if (stats.element === 'shock') {
      this.zap = 1;
      this.arcT = 0;
      this.charge = Math.max(0, this.charge - 0.34);
    }
    if (this.gun) {
      const ud = this.gun.userData;
      if (ud.shotgun) this.boltT = 0.0001; // pump after the shot
      else if (!ud.breech) {
        this.boltT = 0.0001;
        this.ejectShell(stats.pellets > 1 ? 0x9a1a14 : 0xc9963a);
      }
    }
    return profile;
  }

  ejectShell(color) {
    if (!this.gun) return;
    this.gun.userData.port.updateWorldMatrix(true, false);
    this.camera.updateMatrixWorld();
    const p = new THREE.Vector3().setFromMatrixPosition(this.gun.userData.port.matrixWorld);
    this.camera.worldToLocal(p);
    if (this.shells.length >= 40) this.shells.shift();
    this.shells.push({ p, v: new THREE.Vector3(0.9 + Math.random() * 0.5, 0.9 + Math.random() * 0.5, 0.2 + Math.random() * 0.3), rot: new THREE.Euler(Math.random() * 3, Math.random() * 3, 0), spin: 20 + Math.random() * 20, life: 0.7, color: new THREE.Color(color), clink: false });
  }

  // kind: 'mag' | 'shells' | 'breech'; T seconds; count shells for a shotgun
  startReload(T, count = 1) {
    if (!this.gun) return;
    const ud = this.gun.userData;
    const kind = ud.shotgun ? 'shells' : ud.breech ? 'breech' : 'mag';
    this.reload = { T, t: 0, kind, count: Math.max(1, count), fired: new Set() };
  }

  cancelReload() {
    this.reload = null;
    if (this.gun) {
      const ud = this.gun.userData;
      ud.mag.position.copy(ud.magHome);
      ud.mag.visible = !(ud.shotgun || ud.breech);
    }
  }

  meleeSwing() {
    this.melee = 0.3;
  }

  land(impact) {
    this.s.land.vel -= Math.min(3, impact * 0.18);
  }

  emit(name) {
    this.events.push(name);
  }

  // ctx: { dt, mouseDx, mouseDy, speed, grounded, sprint, sliding, tilt, ads, moving }
  update(ctx) {
    const dt = ctx.dt;
    this.t += dt;
    this.events.length = 0;
    const s = this.s;
    // blends
    this.sprint += ((ctx.sprint ? 1 : 0) - this.sprint) * Math.min(1, dt * 9);
    this.ads += ((ctx.ads ? 1 : 0) - this.ads) * Math.min(1, dt * 13);
    this.slide += ((ctx.sliding ? 1 : 0) - this.slide) * Math.min(1, dt * 10);
    this.lower += ((ctx.lower ? 1 : 0) - this.lower) * Math.min(1, dt * 14);
    // swap: holster then draw
    if (this.swapDir > 0) {
      this.swap = Math.min(1, this.swap + dt / 0.16);
      if (this.swap >= 1) {
        if (this.pendingGun) this.pendingGun();
        this.pendingGun = null;
        this.swapDir = -1;
        this.emit('draw');
      }
    } else if (this.swapDir < 0) {
      this.swap = Math.max(0, this.swap - dt / 0.24);
      if (this.swap <= 0) this.swapDir = 0;
    }
    // sway lags behind the mouse
    this.swayX += (-ctx.mouseDx * 0.0009 - this.swayX) * Math.min(1, dt * 10);
    this.swayY += (-ctx.mouseDy * 0.0009 - this.swayY) * Math.min(1, dt * 10);
    this.swayX = Math.max(-0.08, Math.min(0.08, this.swayX));
    this.swayY = Math.max(-0.08, Math.min(0.08, this.swayY));
    const swayK = 1 - this.ads * 0.7;
    const rc = (this.recoilOut = stepRecoil(this.recoil, dt));
    // bob
    const moving = ctx.moving && ctx.grounded && !ctx.sliding;
    if (moving) this.bobPhase += dt * (ctx.sprint ? 13 : 9);
    const bobAmt = moving ? (ctx.sprint ? 1 : 0.55) * (1 - this.ads * 0.85) : 0;
    const bx = Math.sin(this.bobPhase * 0.5) * 0.012 * bobAmt;
    const by = -Math.abs(Math.cos(this.bobPhase * 0.5)) * 0.012 * bobAmt;
    const breathe = Math.sin(this.t * 1.6) * 0.003 * (1 - this.ads * 0.8);
    s.px.step(dt);
    s.py.step(dt);
    s.pz.step(dt);
    s.rx.step(dt);
    s.ry.step(dt);
    s.rz.step(dt);
    s.land.step(dt);

    // ADS target puts the sight on the screen centre
    const ud = this.gun?.userData;
    const sight = ud ? ud.sight : new THREE.Vector3();
    const adsPos = new THREE.Vector3(0, -sight.y, ud?.scope ? -0.2 : -0.27);
    const pos = HIP.clone().lerp(adsPos, this.ads);
    // every layer adds: sway + bob + breathing + landing + recoil
    pos.x += bx + this.swayX * 0.4 * swayK;
    // Aiming down sights, the sight stays on the screen centre: recoil there is
    // the camera's aim moving (the crosshair climbs with the view), so the gun
    // itself only shoves back and rolls a touch. From the hip it tilts freely.
    const vis = 1 - this.ads * 0.92;
    pos.y += by + breathe + this.swayY * 0.4 * swayK + s.land.v * 0.05 - rc.pitch * 0.04 * vis;
    pos.z += rc.z * (1 - this.ads * 0.35);
    let rx = this.swayY * swayK + rc.pitch * vis;
    let ry = this.swayX * swayK + rc.yaw * vis;
    let rz = this.swayX * 0.5 * swayK + rc.roll * (1 - this.ads * 0.6);
    // sprint pose: gun tipped down and across
    pos.x -= 0.05 * this.sprint;
    pos.y -= 0.05 * this.sprint;
    rx -= 0.35 * this.sprint;
    ry += 0.55 * this.sprint;
    rz += 0.25 * this.sprint;
    // slide tilt
    rz += 0.35 * this.slide;
    pos.y -= 0.02 * this.slide;
    // throw wind-up: gun dropped low and right
    pos.y -= this.lower * 0.22;
    pos.x += this.lower * 0.08;
    rx -= this.lower * 0.7;
    rz -= this.lower * 0.3;
    // holster
    pos.y -= this.swap * 0.3;
    rx -= this.swap * 0.9;
    // melee dips the gun right
    if (this.melee > 0) {
      const k = bell(1 - this.melee / 0.3, 0, 1);
      pos.x += 0.08 * k;
      pos.y -= 0.12 * k;
      rz -= 0.4 * k;
    }

    // reload timeline
    let supportOverride = null;
    if (this.reload && this.gun) {
      const R = this.reload;
      R.t += dt;
      const k = Math.min(1, R.t / R.T);
      const once = (name, at) => {
        if (k >= at && !R.fired.has(name + at)) {
          R.fired.add(name + at);
          this.emit(name);
        }
      };
      const tilt = bell(k, 0.02, 0.98);
      rz += 0.45 * tilt;
      rx += 0.18 * tilt;
      pos.y -= 0.03 * tilt;
      const mag = ud.mag;
      if (R.kind === 'mag') {
        const out = ramp(k, 0.12, 0.3);
        const back = ramp(k, 0.5, 0.7);
        mag.position.copy(ud.magHome);
        if (k < 0.5) {
          mag.position.y -= out * 0.3;
          mag.visible = out < 1;
        } else {
          mag.visible = true;
          mag.position.y -= (1 - back) * 0.3;
        }
        const hand = ud.magHome.clone();
        hand.y -= k < 0.5 ? out * 0.3 + (k > 0.3 ? 0.2 : 0) : (1 - back) * 0.3;
        supportOverride = hand;
        once('magOut', 0.14);
        once('magIn', 0.68);
        if (k > 0.72 && k < 0.74) s.py.vel += 0.6;
        const rack = bell(k, 0.78, 0.94);
        ud.bolt.position.z = ud.boltHome.z + rack * 0.05;
        once('boltBack', 0.8);
        once('boltForward', 0.9);
      } else if (R.kind === 'shells') {
        const loadEnd = 0.82;
        const per = loadEnd / R.count;
        const i = Math.min(R.count - 1, Math.floor(k / per));
        const kk = (k - i * per) / per;
        if (k < loadEnd) {
          mag.visible = kk < 0.7;
          mag.position.set(0.035, -0.02 - (1 - bell(kk, 0, 1)) * 0.12, 0.0);
          supportOverride = mag.position.clone();
          once('shell', i * per + per * 0.6);
        } else {
          mag.visible = false;
          const pump = bell(k, 0.84, 0.98);
          ud.bolt.position.z = ud.boltHome.z + pump * 0.08;
          supportOverride = null;
          once('pump', 0.86);
        }
      } else {
        const open = bell(k, 0.08, 0.85);
        ud.bolt.rotation.x = open * 0.5;
        rx += open * 0.2;
        mag.visible = k > 0.35 && k < 0.6;
        mag.position.set(0, -0.06 + ramp(k, 0.35, 0.58) * 0.07, 0.02);
        if (mag.visible) supportOverride = mag.position.clone();
        once('breechOpen', 0.12);
        once('shell', 0.58);
        once('breechClose', 0.8);
      }
      if (k >= 1) {
        this.cancelReload();
      }
    }
    // bolt / slide / pump after a shot
    if (this.boltT > 0 && this.gun) {
      this.boltT += dt;
      const dur = ud.shotgun ? 0.38 : 0.07;
      const b = bell(this.boltT / dur, 0, 1);
      ud.bolt.position.z = ud.boltHome.z + b * (ud.shotgun ? 0.08 : 0.03);
      if (ud.shotgun && this.boltT > 0.12 && this.boltT - dt <= 0.12) this.emit('pump');
      if (this.boltT >= dur) {
        this.boltT = 0;
        ud.bolt.position.z = ud.boltHome.z;
        if (ud.shotgun) this.ejectShell(0x9a1a14);
      }
    }

    this.holder.position.copy(pos);
    this.holder.rotation.set(rx, ry, rz);

    // camera fov for ADS
    const fov = 56 - this.ads * (ud?.scope ? 22 : 12);
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    // arms follow the gun's hand anchors
    this.holder.updateMatrixWorld(true);
    const toRig = (local, out) => {
      out.copy(local);
      if (this.gun) out.applyMatrix4(this.gun.matrixWorld);
      this.rig.worldToLocal(out);
      return out;
    };
    this.camera.updateMatrixWorld(true);
    if (this.gun) {
      const gripR = toRig(ud.grip, this._v);
      this.placeArm(this.armR, this.elbowR, gripR, 0);
      if (this.melee > 0) {
        this.melee -= dt;
        const k = 1 - Math.max(0, this.melee) / 0.3;
        this.knife.visible = true;
        const p = new THREE.Vector3(0.25 - k * 0.55, -0.12 + Math.sin(k * Math.PI) * 0.06, -0.32);
        this.placeArm(this.armL, this.elbowL, p, -1.2 + k * 2.2);
      } else {
        this.knife.visible = false;
        const sup = toRig(supportOverride || ud.support, this._w);
        if (this.sprint > 0.6 && !this.reload) sup.add(new THREE.Vector3(-0.08, -0.15, 0.1).multiplyScalar(this.sprint));
        this.placeArm(this.armL, this.elbowL, sup, 0.3);
      }
    }
    this.armR.fore.visible = this.armR.hand.visible = !!this.gun;
    this.armL.fore.visible = this.armL.hand.visible = !!this.gun;

    // element effects
    this.updateElement(dt, ud?.fx);
    // a rotary's barrels turn with its spin-up
    if (ud?.spinner) ud.spinner.rotation.z += dt * 45 * (this.spin || 0);

    // muzzle flash
    if (this.flashT > 0 && this.gun) {
      this.flashT -= dt;
      ud.muzzle.updateWorldMatrix(true, false);
      this.flash.position.setFromMatrixPosition(ud.muzzle.matrixWorld);
      this.flash.visible = true;
    } else this.flash.visible = false;
    this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 60);

    // shells
    let n = 0;
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      sh.life -= dt;
      if (sh.life <= 0) {
        this.shells.splice(i, 1);
        continue;
      }
      sh.v.y -= 6 * dt;
      sh.p.addScaledVector(sh.v, dt);
      sh.rot.x += sh.spin * dt;
      sh.rot.z += sh.spin * 0.6 * dt;
      if (!sh.clink && sh.life < 0.35) {
        sh.clink = true;
        this.emit('shellClink');
      }
    }
    for (const sh of this.shells) {
      this._q.setFromEuler(sh.rot);
      this._m.compose(sh.p, this._q, new THREE.Vector3(1, 1, 1));
      this.shellMesh.setMatrixAt(n, this._m);
      this.shellMesh.setColorAt(n, sh.color);
      n++;
    }
    this.shellMesh.count = n;
    this.shellMesh.instanceMatrix.needsUpdate = true;
    this.shellMesh.instanceColor.needsUpdate = true;
    return this.events;
  }

  // Cinder Core: the core and muzzle collar glow with heat, the pilot flame
  // flickers and grows, embers drift up. Arc Coil: the capacitor bars show
  // charge, the coil flashes on a shot and the spark gap crackles.
  updateElement(dt, ef) {
    this.heat = Math.max(0, this.heat - dt * 0.5);
    this.zap = Math.max(0, this.zap - dt * 4);
    this.charge = Math.min(1, this.charge + dt * 1.1);
    if (ef?.kind === 'fire') {
      const flick = 0.82 + Math.random() * 0.36;
      ef.core.emissiveIntensity = (1 + this.heat * 2.6) * flick;
      ef.hot.emissiveIntensity = 0.15 + this.heat * 2.4;
      ef.pilot.scale.set((0.015 + this.heat * 0.014) * (0.9 + Math.random() * 0.2), (0.026 + this.heat * 0.04) * flick, 1);
      ef.pilot.material.opacity = 0.7 + Math.random() * 0.3;
      this.emberAcc += dt * (1.2 + this.heat * 26);
      while (this.emberAcc >= 1) {
        this.emberAcc -= 1;
        this.spawnEmber(1);
      }
    } else if (ef?.kind === 'shock') {
      ef.bars.forEach((bm, i) => {
        const lit = this.charge >= (i + 1) / 3 - 0.02;
        bm.emissiveIntensity = lit ? 1.6 + this.zap * 2 : 0.08;
      });
      ef.coil.emissiveIntensity = this.zap * 2.5;
      this.arcT -= dt;
      if (this.arcT <= 0) {
        this.arcT = 0.025 + Math.random() * 0.05;
        const live = this.zap > 0.05 || Math.random() < 0.4;
        ef.arc.visible = live;
        ef.glow.visible = live;
        if (live) {
          const pos = ef.arc.geometry.attributes.position;
          const amp = 0.004 + this.zap * 0.014;
          for (let i = 0; i < 8; i++) {
            const t = i / 7;
            const j = i === 0 || i === 7 ? 0 : 1;
            pos.setXYZ(i,
              ef.gapA.x + (ef.gapB.x - ef.gapA.x) * t,
              ef.gapA.y + (Math.random() - 0.5) * amp * j,
              ef.gapA.z + (Math.random() - 0.5) * amp * j - this.zap * 0.02 * Math.sin(t * Math.PI));
          }
          pos.needsUpdate = true;
          const k = 0.6 + this.zap * 1.6;
          ef.glow.scale.set(0.03 * k, 0.06 * k, 1);
          ef.glow.material.opacity = 0.5 + Math.random() * 0.5;
        }
      }
    }
    // embers drift up and fade
    let n = 0;
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.life -= dt;
      if (e.life <= 0) {
        this.embers.splice(i, 1);
        continue;
      }
      e.v.y += 0.25 * dt;
      e.v.x += (Math.random() - 0.5) * 0.4 * dt;
      e.p.addScaledVector(e.v, dt);
    }
    for (const e of this.embers) {
      const k = e.life / e.max;
      this._m.compose(e.p, this._q.identity(), this._w.setScalar(e.size * (0.4 + k * 0.6)));
      this.emberMesh.setMatrixAt(n, this._m);
      this._c = this._c || new THREE.Color();
      this._c.setRGB(1, 0.35 + k * 0.5, 0.08 * k);
      this.emberMesh.setColorAt(n, this._c);
      n++;
    }
    this.emberMesh.count = n;
    this.emberMesh.instanceMatrix.needsUpdate = true;
    this.emberMesh.instanceColor.needsUpdate = true;
  }

  spawnEmber(speed = 1) {
    const ef = this.gun?.userData?.fx;
    if (!ef?.emit || this.embers.length >= 60) return;
    const p = ef.emit.clone();
    this.gun.localToWorld(p);
    this.camera.worldToLocal(p);
    p.x += (Math.random() - 0.5) * 0.01;
    const v = new THREE.Vector3((Math.random() - 0.5) * 0.06 * speed, (0.04 + Math.random() * 0.06) * speed, (Math.random() - 0.5) * 0.04 * speed - (speed > 1 ? 0.12 : 0));
    const life = 0.4 + Math.random() * 0.5;
    this.embers.push({ p, v, life, max: life, size: 0.0018 + Math.random() * 0.0022 });
  }

  placeArm(arm, elbow, handPos, roll) {
    const mid = this._mid || (this._mid = new THREE.Vector3());
    mid.copy(elbow).add(handPos).multiplyScalar(0.5);
    const len = elbow.distanceTo(handPos);
    arm.fore.position.copy(mid);
    arm.fore.updateWorldMatrix(true, false);
    // lookAt takes a world point and accounts for the parent rig itself
    arm.fore.lookAt(this.rig.localToWorld(handPos.clone()));
    arm.fore.scale.set(1, 1, Math.max(0.05, len));
    arm.hand.position.copy(handPos);
    arm.hand.quaternion.copy(arm.fore.quaternion);
    arm.hand.rotateY(Math.PI); // fingers point along the gun, away from the elbow
    arm.hand.rotateZ(roll);
  }

  render(renderer) {
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }
}
