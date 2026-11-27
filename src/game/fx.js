// Juice: gore chunks, sparks, blood decals, tracers, shock arcs, explosions,
// screen shake and floating damage numbers.
import * as THREE from 'three';

const MAX_CHUNKS = 600;
const MAX_SPARKS = 900;
const MAX_DECALS = 120;

export class Fx {
  constructor(scene, camera, numberLayer) {
    this.scene = scene;
    this.camera = camera;
    this.numberLayer = numberLayer;
    this.trauma = 0;
    this.shakeTime = 0;
    this.shake = { x: 0, y: 0, roll: 0 };
    this.punch = 0; // forward camera kick (fov) for big moments

    const cube = new THREE.BoxGeometry(1, 1, 1);
    this.chunks = new THREE.InstancedMesh(cube, new THREE.MeshLambertMaterial({ color: 0xffffff }), MAX_CHUNKS);
    this.sparks = new THREE.InstancedMesh(cube, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), MAX_SPARKS);
    for (const im of [this.chunks, this.sparks]) {
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(im.instanceMatrix.count * 3).fill(1), 3);
      im.frustumCulled = false;
      im.count = 0;
      scene.add(im);
    }
    this.chunkData = [];
    this.sparkData = [];

    const quad = new THREE.PlaneGeometry(1, 1);
    quad.rotateX(-Math.PI / 2);
    this.decals = new THREE.InstancedMesh(quad, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }), MAX_DECALS);
    this.decals.frustumCulled = false;
    this.decals.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DECALS * 3).fill(1), 3);
    this.decals.count = 0;
    this.decals.renderOrder = 1;
    scene.add(this.decals);
    this.decalData = [];
    this.decalNext = 0;

    this.tracers = [];
    const tracerGeo = new THREE.BoxGeometry(1, 1, 1);
    tracerGeo.translate(0, 0, 0.5);
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      m.visible = false;
      scene.add(m);
      this.tracers.push({ mesh: m, life: 0, max: 0.06 });
    }

    // lightning: each arc is two jagged strands of thin additive boxes,
    // re-jagged every frame so it crackles, plus a fork
    this.arcs = [];
    const segGeo = new THREE.BoxGeometry(1, 1, 1);
    segGeo.translate(0, 0, 0.5);
    this.arcSegs = new THREE.InstancedMesh(segGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 600);
    this.arcSegs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(600 * 3).fill(1), 3);
    this.arcSegs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.arcSegs.frustumCulled = false;
    this.arcSegs.count = 0;
    scene.add(this.arcSegs);

    this.blasts = [];
    const sphere = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      m.visible = false;
      scene.add(m);
      this.blasts.push({ mesh: m, life: 0, max: 0.35, radius: 1 });
    }

    this.flash = new THREE.PointLight(0xffb060, 0, 14, 1.5);
    scene.add(this.flash);
    this.flashLife = 0;

    this.numbers = [];
    for (let i = 0; i < 48; i++) {
      const el = document.createElement('div');
      el.className = 'dmg';
      numberLayer.appendChild(el);
      this.numbers.push({ el, pos: new THREE.Vector3(), life: 0, max: 0.8, vy: 0 });
    }
    this.numberNext = 0;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._c = new THREE.Color();
  }

  clear() {
    this.chunkData.length = 0;
    this.sparkData.length = 0;
    this.decalData.length = 0;
    this.decals.count = 0;
    this.chunks.count = 0;
    this.sparks.count = 0;
    for (const t of this.tracers) t.mesh.visible = false;
    this.arcs.length = 0;
    this.arcSegs.count = 0;
    for (const b of this.blasts) b.mesh.visible = false;
    for (const n of this.numbers) {
      n.life = 0;
      n.el.style.opacity = 0;
    }
    this.trauma = 0;
  }

  addTrauma(a) {
    this.trauma = Math.min(1, this.trauma + a);
  }

  chunk(pos, vel, color, size = 0.12, life = 3, bounce = true) {
    if (this.chunkData.length >= MAX_CHUNKS) this.chunkData.shift();
    this.chunkData.push({
      p: pos.clone(), v: vel.clone(), color: new THREE.Color(color), size, life, max: life, bounce,
      rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), spin: (Math.random() - 0.5) * 14, rest: false,
    });
  }

  spark(pos, vel, color, size = 0.05, life = 0.35, grav = 9) {
    if (this.sparkData.length >= MAX_SPARKS) this.sparkData.shift();
    this.sparkData.push({ p: pos.clone(), v: vel.clone(), color: new THREE.Color(color), size, life, max: life, g: grav });
  }

  // A tongue of flame: a bright cube that rises, cools from yellow to red and
  // shrinks. Burning bodies and Cinder Core hits use these.
  flame(pos, size = 0.16, spread = 0.25) {
    const p = this._v.set(pos.x + (Math.random() - 0.5) * spread, pos.y, pos.z + (Math.random() - 0.5) * spread);
    const hue = Math.random();
    const col = hue < 0.3 ? 0xffe27a : hue < 0.75 ? 0xff8a2a : 0xff4a14;
    this.spark(p, this._s.set((Math.random() - 0.5) * 0.6, 1.4 + Math.random() * 1.4, (Math.random() - 0.5) * 0.6), col, size * (0.6 + Math.random() * 0.6), 0.35 + Math.random() * 0.35, -2.5);
  }

  flameBurst(pos, count = 10, size = 0.2) {
    for (let i = 0; i < count; i++) this.flame(pos, size, 0.6);
    this.sparksBurst(pos, 0xffb040, Math.ceil(count / 2), 4);
  }

  // Blood and flesh flying away from a hit, biased along the shot direction.
  gore(pos, dir, count, { colors = [0x7a0f0f, 0x5a0a0a, 0x9a1a1a], flesh = null, speed = 4, size = 0.12 } = {}) {
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * 0.9 + 1, (Math.random() - 0.5) * speed);
      if (dir) v.addScaledVector(dir, speed * 0.6);
      const isFlesh = flesh && Math.random() < 0.45;
      this.chunk(pos, v, isFlesh ? flesh : colors[i % colors.length], size * (0.6 + Math.random() * 0.9), 2.5 + Math.random() * 2);
    }
  }

  sparksBurst(pos, color, count = 8, speed = 5) {
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.2), (Math.random() - 0.5)).normalize().multiplyScalar(speed * (0.4 + Math.random()));
      this.spark(pos, v, color, 0.04 + Math.random() * 0.04, 0.2 + Math.random() * 0.3);
    }
  }

  decal(x, z, size, color = 0x4a0606, y = 0) {
    const d = { x, z, y, size: size * (0.7 + Math.random() * 0.6), rot: Math.random() * Math.PI, color: new THREE.Color(color), life: 25 };
    if (this.decalData.length < MAX_DECALS) this.decalData.push(d);
    else {
      this.decalData[this.decalNext] = d;
      this.decalNext = (this.decalNext + 1) % MAX_DECALS;
    }
  }

  tracer(from, to, color = 0xfff2b0, width = 0.025) {
    const t = this.tracers.find((x) => x.life <= 0) || this.tracers[0];
    const len = from.distanceTo(to);
    t.mesh.position.copy(from);
    t.mesh.lookAt(to);
    t.mesh.scale.set(width, width, len);
    t.mesh.material.color.set(color);
    t.mesh.material.opacity = 1;
    t.mesh.visible = true;
    t.life = t.max;
  }

  arc(from, to, color = 0x9ff0ff, life = 0.16) {
    if (this.arcs.length >= 40) this.arcs.shift();
    this.arcs.push({ from: from.clone(), to: to.clone(), color: new THREE.Color(color), life, max: life, fork: Math.random() < 0.7 ? 2 + Math.floor(Math.random() * 5) : -1 });
  }

  // one jagged strand from a to b, written as instanced segments
  strand(a, b, pts, jitter, width, color, n) {
    const segs = this.arcSegs;
    let prev = this._av || (this._av = new THREE.Vector3());
    const cur = this._aw || (this._aw = new THREE.Vector3());
    const look = this._ax || (this._ax = new THREE.Object3D());
    prev.copy(a);
    for (let i = 1; i <= pts; i++) {
      const t = i / pts;
      const j = i === pts ? 0 : jitter * Math.sin(t * Math.PI);
      cur.set(a.x + (b.x - a.x) * t + (Math.random() - 0.5) * j, a.y + (b.y - a.y) * t + (Math.random() - 0.5) * j, a.z + (b.z - a.z) * t + (Math.random() - 0.5) * j);
      if (n >= 600) return n;
      look.position.copy(prev);
      look.lookAt(cur);
      look.scale.set(width, width, Math.max(0.001, prev.distanceTo(cur)));
      look.updateMatrix();
      segs.setMatrixAt(n, look.matrix);
      segs.setColorAt(n, color);
      n++;
      prev.copy(cur);
    }
    return n;
  }

  blast(pos, radius, color = 0xffa040) {
    const b = this.blasts.find((x) => x.life <= 0) || this.blasts[0];
    b.mesh.position.copy(pos);
    b.mesh.material.color.set(color);
    b.radius = radius;
    b.life = b.max;
    b.mesh.visible = true;
    this.light(pos, color, 30, 0.25);
    this.sparksBurst(pos, color, 24, 9);
  }

  light(pos, color, intensity, life = 0.05) {
    this.flash.position.copy(pos);
    this.flash.color.set(color);
    this.flash.intensity = intensity;
    this.flashLife = life;
    this.flashMax = life;
    this.flashPeak = intensity;
  }

  number(pos, text, cls = '') {
    const n = this.numbers[this.numberNext];
    this.numberNext = (this.numberNext + 1) % this.numbers.length;
    n.pos.copy(pos);
    n.pos.x += (Math.random() - 0.5) * 0.4;
    n.life = n.max;
    n.vy = 1.4;
    n.el.textContent = text;
    n.el.className = 'dmg ' + cls;
  }

  update(dt, grid) {
    // shake: trauma squared, decays
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    this.shakeTime += dt * 40;
    const s = this.trauma * this.trauma;
    this.shake.x = s * 0.05 * (Math.sin(this.shakeTime * 1.3) + Math.sin(this.shakeTime * 2.9) * 0.5);
    this.shake.y = s * 0.05 * (Math.sin(this.shakeTime * 1.7 + 3) + Math.sin(this.shakeTime * 3.3) * 0.5);
    this.shake.roll = s * 0.04 * Math.sin(this.shakeTime * 1.1 + 7);
    this.punch = Math.max(0, this.punch - dt * 3);

    const m = this._m;
    // chunks
    let n = 0;
    for (let i = this.chunkData.length - 1; i >= 0; i--) {
      const c = this.chunkData[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.chunkData.splice(i, 1);
        continue;
      }
      if (!c.rest) {
        c.v.y -= 18 * dt;
        c.p.addScaledVector(c.v, dt);
        c.rot.x += c.spin * dt;
        c.rot.y += c.spin * 0.7 * dt;
        if (c.p.y < c.size / 2) {
          c.p.y = c.size / 2;
          if (c.bounce && Math.abs(c.v.y) > 2) {
            c.v.y *= -0.35;
            c.v.x *= 0.6;
            c.v.z *= 0.6;
            if (Math.random() < 0.25) this.decal(c.p.x, c.p.z, 0.35, 0x3a0505);
          } else {
            c.rest = true;
            c.rot.x = 0;
            c.rot.z = 0;
          }
        }
      }
    }
    for (const c of this.chunkData) {
      const k = Math.min(1, c.life / 0.6);
      this._s.setScalar(c.size * k);
      this._q.setFromEuler(c.rot);
      m.compose(c.p, this._q, this._s);
      this.chunks.setMatrixAt(n, m);
      this.chunks.setColorAt(n, c.color);
      n++;
    }
    this.chunks.count = n;
    this.chunks.instanceMatrix.needsUpdate = true;
    if (this.chunks.instanceColor) this.chunks.instanceColor.needsUpdate = true;

    // sparks
    n = 0;
    for (let i = this.sparkData.length - 1; i >= 0; i--) {
      const sp = this.sparkData[i];
      sp.life -= dt;
      if (sp.life <= 0) {
        this.sparkData.splice(i, 1);
        continue;
      }
      sp.v.y -= sp.g * dt;
      sp.p.addScaledVector(sp.v, dt);
    }
    for (const sp of this.sparkData) {
      this._s.setScalar(sp.size * (sp.life / sp.max));
      this._q.identity();
      m.compose(sp.p, this._q, this._s);
      this.sparks.setMatrixAt(n, m);
      this.sparks.setColorAt(n, sp.color);
      n++;
    }
    this.sparks.count = n;
    this.sparks.instanceMatrix.needsUpdate = true;
    if (this.sparks.instanceColor) this.sparks.instanceColor.needsUpdate = true;

    // decals
    n = 0;
    for (const d of this.decalData) {
      d.life -= dt;
      const k = d.life <= 0 ? 0 : Math.min(1, d.life / 3);
      this._v.set(d.x, (d.y || 0) + 0.02 + (n % 7) * 0.001, d.z);
      this._e.set(0, d.rot, 0);
      this._q.setFromEuler(this._e);
      this._s.set(d.size * k, 1, d.size * k);
      m.compose(this._v, this._q, this._s);
      this.decals.setMatrixAt(n, m);
      this.decals.setColorAt(n, d.color);
      n++;
    }
    this.decals.count = n;
    this.decals.instanceMatrix.needsUpdate = true;
    if (this.decals.instanceColor) this.decals.instanceColor.needsUpdate = true;

    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      t.mesh.material.opacity = Math.max(0, t.life / t.max);
      if (t.life <= 0) t.mesh.visible = false;
    }
    n = 0;
    const white = this._c.set(0xffffff);
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i];
      a.life -= dt;
      if (a.life <= 0) {
        this.arcs.splice(i, 1);
        continue;
      }
      const k = a.life / a.max;
      const len = a.from.distanceTo(a.to);
      const jit = Math.min(0.9, 0.18 + len * 0.08);
      n = this.strand(a.from, a.to, 9, jit, 0.05 * (0.5 + k * 0.5), a.color, n); // glow strand
      n = this.strand(a.from, a.to, 9, jit * 0.8, 0.018, white, n); // hot core
      if (a.fork > 0) {
        const mid = this._s.copy(a.from).lerp(a.to, a.fork / 9);
        const end = this._v.set(mid.x + (Math.random() - 0.5) * 0.9, mid.y - 0.2 - Math.random() * 0.5, mid.z + (Math.random() - 0.5) * 0.9);
        n = this.strand(mid, end, 4, 0.2, 0.02, a.color, n);
      }
    }
    this.arcSegs.count = n;
    this.arcSegs.instanceMatrix.needsUpdate = true;
    this.arcSegs.instanceColor.needsUpdate = true;
    for (const b of this.blasts) {
      if (b.life <= 0) continue;
      b.life -= dt;
      const k = 1 - b.life / b.max;
      b.mesh.scale.setScalar(b.radius * (0.3 + 0.9 * k));
      b.mesh.material.opacity = Math.max(0, 1 - k) * 0.8;
      if (b.life <= 0) b.mesh.visible = false;
    }
    if (this.flashLife > 0) {
      this.flashLife -= dt;
      this.flash.intensity = Math.max(0, this.flashPeak * (this.flashLife / this.flashMax));
    } else this.flash.intensity = 0;

    // damage numbers
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (const num of this.numbers) {
      if (num.life <= 0) continue;
      num.life -= dt;
      num.pos.y += num.vy * dt;
      num.vy *= 0.92;
      this._v.copy(num.pos).project(this.camera);
      if (num.life <= 0 || this._v.z > 1) {
        num.el.style.opacity = 0;
        continue;
      }
      const x = (this._v.x * 0.5 + 0.5) * w;
      const y = (-this._v.y * 0.5 + 0.5) * h;
      const k = num.life / num.max;
      num.el.style.opacity = Math.min(1, k * 2.5);
      num.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${(0.8 + (1 - k) * 0.4).toFixed(2)})`;
    }
  }
}
