// Supply drops as a moment: a flare and siren, a crate on a parachute with a
// smoke beacon you can see over walls, a slam with dust, a contested pickup
// (hold E to open), a burst of loot icons, and a despawn ring.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { icon } from './icons.js';

const OPEN_TIME = 1.2;
export const DROP_LIFE = 35;

function stencilTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#3d4a2c';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 700; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.05)';
    g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  // stencils: a cross for health and three rounds for ammo
  g.fillStyle = 'rgba(232,226,200,0.85)';
  g.fillRect(18, 40, 30, 10);
  g.fillRect(28, 30, 10, 30);
  for (let i = 0; i < 3; i++) {
    g.fillRect(70 + i * 14, 34, 8, 22);
    g.beginPath();
    g.arc(74 + i * 14, 34, 4, Math.PI, 0);
    g.fill();
  }
  g.fillStyle = 'rgba(255,210,79,0.9)';
  for (let i = 0; i < 128; i += 16) {
    g.beginPath();
    g.moveTo(i, 96);
    g.lineTo(i + 8, 96);
    g.lineTo(i + 16, 112);
    g.lineTo(i + 8, 112);
    g.fill(); // hazard band
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function puffTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function iconTexture(name, color) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (typeof Image === 'undefined') return t;
  const img = new Image();
  img.onload = () => {
    g.drawImage(img, 8, 8, 48, 48);
    t.needsUpdate = true;
  };
  img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(icon(name).replace('currentColor', color).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
  return t;
}

let TEX = null;
function textures() {
  if (!TEX) TEX = { stencil: stencilTexture(), puff: puffTexture(), ammo: iconTexture('crate', '#ffd24f'), heart: iconTexture('heart', '#ff6a5a') };
  return TEX;
}

export class SupplyDrop {
  constructor(game, x, z) {
    this.game = game;
    this.x = x;
    this.z = z;
    this.y = 22;
    this.state = 'falling';
    this.life = DROP_LIFE;
    this.open = 0;
    this.t = 0;
    const T = textures();
    const g = (this.mesh = new THREE.Group());
    const body = new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.8, 0.95, 2, 0.06), new THREE.MeshStandardMaterial({ map: T.stencil, roughness: 0.8, metalness: 0.2 }));
    body.position.y = 0.4;
    g.add(body);
    const metal = new THREE.MeshStandardMaterial({ color: 0x8a9098, metalness: 0.8, roughness: 0.35 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.84, 0.08), metal);
      edge.position.set(sx * 0.62, 0.42, sz * 0.45);
      g.add(edge);
    }
    for (const sx of [-0.35, 0.35]) {
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.04), metal);
      latch.position.set(sx, 0.72, 0.49);
      g.add(latch);
    }
    this.lid = new THREE.Group();
    this.lid.position.set(0, 0.8, -0.47);
    const lidMesh = new THREE.Mesh(new RoundedBoxGeometry(1.34, 0.12, 0.99, 2, 0.04), new THREE.MeshStandardMaterial({ color: 0x4a5a34, roughness: 0.7 }));
    lidMesh.position.set(0, 0.06, 0.47);
    this.lid.add(lidMesh);
    g.add(this.lid);
    this.strobeMat = new THREE.MeshBasicMaterial({ color: 0x6dff8a });
    const strobe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.16), this.strobeMat);
    strobe.position.set(0.45, 0.93, 0.3);
    g.add(strobe);
    // parachute while falling
    this.chute = new THREE.Group();
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.4), new THREE.MeshLambertMaterial({ color: 0xd8c8a0, side: THREE.DoubleSide }));
    canopy.position.y = 3.2;
    this.chute.add(canopy);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.6, 0.02), new THREE.MeshBasicMaterial({ color: 0x333333 }));
      line.position.set(sx * 0.6, 2.1, sz * 0.45);
      line.rotation.set(sz * 0.25, 0, -sx * 0.25);
      this.chute.add(line);
    }
    g.add(this.chute);
    // despawn ring on the floor
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0x6dff8a, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.4, 48), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.03;
    this.ring.visible = false;
    g.add(this.ring);
    g.position.set(x, this.y, z);
    game.scene.add(g);
    // smoke beacon: puffs that climb forever and show over walls
    this.puffs = [];
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.puff, color: 0x6dff8a, transparent: true, opacity: 0.35, depthTest: false, depthWrite: false }));
      s.renderOrder = 30;
      s.userData.phase = i / 14;
      s.visible = false;
      game.scene.add(s);
      this.puffs.push(s);
    }
    this.light = new THREE.PointLight(0x6dff8a, 0, 8, 1.5);
    game.scene.add(this.light);
    this.loot = [];
  }

  dispose() {
    const s = this.game.scene;
    s.remove(this.mesh, this.light);
    for (const p of this.puffs) s.remove(p);
    for (const l of this.loot) s.remove(l.sprite);
  }

  update(dt) {
    const game = this.game;
    this.t += dt;
    if (this.state === 'falling') {
      this.y = Math.max(0, this.y - dt * 5.5);
      this.mesh.position.y = this.y;
      this.mesh.rotation.y += dt * 0.6;
      this.chute.rotation.z = Math.sin(this.t * 2) * 0.08;
      if (this.y <= 0) {
        this.state = 'landed';
        this.chute.visible = false;
        this.ring.visible = true;
        const pos = new THREE.Vector3(this.x, 0.3, this.z);
        game.sfx.thud(pos);
        game.sfx.explosion(pos);
        for (let i = 0; i < 26; i++) game.fx.chunk(pos, new THREE.Vector3((Math.random() - 0.5) * 7, 2 + Math.random() * 3, (Math.random() - 0.5) * 7), 0x5a5048, 0.12, 1.4);
        const d = Math.hypot(game.player.x - this.x, game.player.z - this.z);
        if (d < 14) game.fx.addTrauma(0.45 * (1 - d / 14));
        game.onDropLanded(this);
      }
    } else if (this.state === 'landed') {
      this.life -= dt;
      const k = Math.max(0, this.life / DROP_LIFE);
      // the ring shrinks to an arc as time runs out
      if (Math.floor(this.t * 4) !== this._ringStep) {
        this._ringStep = Math.floor(this.t * 4);
        this.ring.geometry.dispose();
        this.ring.geometry = new THREE.RingGeometry(1.25, 1.4, 48, 1, 0, Math.PI * 2 * k);
      }
      this.ringMat.color.setHex(k < 0.25 ? 0xff5a4a : 0x6dff8a);
      this.strobeMat.color.setHex(Math.sin(this.t * 10) > 0 ? 0xb8ffc8 : 0x1a4a22);
      this.light.position.set(this.x, 1.4, this.z);
      this.light.intensity = Math.sin(this.t * 10) > 0 ? 10 : 2;
      if (this.life <= 0) this.state = 'gone';
    } else if (this.state === 'opened') {
      this.lid.rotation.x = Math.max(-2.4, this.lid.rotation.x - dt * 10);
      this.light.intensity = Math.max(0, this.light.intensity - dt * 20);
      for (const l of this.loot) {
        l.t += dt;
        l.v.y -= 6 * dt;
        l.sprite.position.addScaledVector(l.v, dt);
        l.sprite.material.opacity = Math.max(0, 1 - l.t / 1.2);
      }
      if (this.t - this.openedAt > 1.4) this.state = 'gone';
    }
    // beacon smoke
    const showSmoke = this.state !== 'gone';
    for (const p of this.puffs) {
      p.visible = showSmoke;
      const ph = (p.userData.phase + this.t * 0.12) % 1;
      const by = this.state === 'falling' ? this.y : 0;
      p.position.set(this.x + Math.sin(ph * 9 + this.t) * 0.4 * ph * 3, by + 0.5 + ph * 18, this.z + Math.cos(ph * 7) * 0.4 * ph * 3);
      const sc = 1 + ph * 3.5;
      p.scale.set(sc, sc, 1);
      p.material.opacity = (this.state === 'opened' ? 0.15 : 0.35) * (1 - ph);
    }
    return this.state;
  }

  // returns true once opened
  holdOpen(dt) {
    if (this.state !== 'landed') return false;
    this.open += dt;
    if (this.open < OPEN_TIME) return false;
    this.state = 'opened';
    this.openedAt = this.t;
    this.ring.visible = false;
    const T = textures();
    const game = this.game;
    const pos = new THREE.Vector3(this.x, 1, this.z);
    game.fx.blast(pos, 2.4, 0x6dff8a);
    for (let i = 0; i < 6; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: i % 3 === 2 ? T.heart : T.ammo, transparent: true, depthTest: false }));
      sprite.renderOrder = 31;
      sprite.scale.setScalar(0.6);
      sprite.position.copy(pos);
      game.scene.add(sprite);
      this.loot.push({ sprite, t: 0, v: new THREE.Vector3((Math.random() - 0.5) * 3, 4 + Math.random() * 2, (Math.random() - 0.5) * 3) });
    }
    return true;
  }

  get progress() {
    return Math.min(1, this.open / OPEN_TIME);
  }
}
