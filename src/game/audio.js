// Web Audio synthesis, sampled foley and an adaptive score.

const SAMPLES = {
  concrete: ['footstep_concrete_000', 'footstep_concrete_003'],
  deck: ['footstep_wood_001', 'footstep_wood_004'],
  debris: ['impactMining_001', 'impactMining_003'],
  latch: ['impactMetal_light_000', 'impactMetal_light_004'],
  plate: ['impactMetal_heavy_002'],
  glass: ['impactGlass_heavy_002'],
  flesh: ['impactPunch_medium_001', 'impactPunch_medium_003'],
  plank: ['impactWood_medium_001'],
  slam: ['impactPlate_heavy_002'],
  blast: ['explosionCrunch_001', 'explosionCrunch_003'],
  thrust: ['thrusterFire_001'],
  energy: ['forceField_002'],
};

const SCORE_RIFF = [
  0, null, 0, 12, 0, null, 3, 0,
  0, null, 6, 5, 0, 3, null, 10,
];
const AMBIENCE = { saltworks: [145, 0.15], glasshouse: [680, 0.075], pan: [220, 0.16], pit: [390, 0.12] };

const GUNS = {
  hornet: { crack: 3200, body: 1600, bodyDur: 0.11, thump: 160, thumpDur: 0.1, gain: 0.7, tail: 0.35, mech: 4200 },
  wasp: { crack: 3600, body: 1900, bodyDur: 0.07, thump: 140, thumpDur: 0.07, gain: 0.55, tail: 0.25, mech: 5000 },
  mule: { crack: 2200, body: 900, bodyDur: 0.32, thump: 95, thumpDur: 0.28, gain: 1.0, tail: 0.6, mech: 2500 },
  longreach: { crack: 4500, body: 1300, bodyDur: 0.2, thump: 120, thumpDur: 0.32, gain: 0.95, tail: 0.75, mech: 3000 },
  sawtooth: { crack: 2800, body: 1300, bodyDur: 0.1, thump: 110, thumpDur: 0.09, gain: 0.65, tail: 0.35, mech: 3800 },
  thumper: { crack: 900, body: 500, bodyDur: 0.15, thump: 260, thumpDur: 0.2, gain: 0.7, tail: 0.3, mech: 1800 },
  magpie: { crack: 4200, body: 2200, bodyDur: 0.05, thump: 170, thumpDur: 0.05, gain: 0.45, tail: 0.2, mech: 5600 },
  kestrel: { crack: 2600, body: 1100, bodyDur: 0.22, thump: 105, thumpDur: 0.24, gain: 0.95, tail: 0.7, mech: 2200 },
  ox: { crack: 1900, body: 750, bodyDur: 0.38, thump: 80, thumpDur: 0.34, gain: 1.1, tail: 0.75, mech: 2000 },
  hound: { crack: 3300, body: 1500, bodyDur: 0.09, thump: 125, thumpDur: 0.09, gain: 0.62, tail: 0.35, mech: 4300 },
  shrike: { crack: 3900, body: 1700, bodyDur: 0.08, thump: 135, thumpDur: 0.08, gain: 0.6, tail: 0.3, mech: 4800 },
  heron: { crack: 4100, body: 1400, bodyDur: 0.15, thump: 115, thumpDur: 0.2, gain: 0.85, tail: 0.6, mech: 3400 },
  ram: { crack: 2400, body: 1000, bodyDur: 0.22, thump: 100, thumpDur: 0.2, gain: 0.9, tail: 0.5, mech: 3000 },
  gale: { crack: 4600, body: 2400, bodyDur: 0.05, thump: 150, thumpDur: 0.05, gain: 0.48, tail: 0.2, mech: 6000 },
  anvil: { crack: 5200, body: 900, bodyDur: 0.3, thump: 70, thumpDur: 0.45, gain: 1.2, tail: 1.1, mech: 2400 },
  hailstorm: { crack: 3000, body: 1600, bodyDur: 0.04, thump: 120, thumpDur: 0.04, gain: 0.4, tail: 0.18, mech: 4000 },
};

export class Sfx {
  constructor() {
    this.ctx = null;
    this.volume = 0.7;
    this.listener = { x: 0, z: 0, yaw: 0 };
    this.lastGroan = -Infinity;
    this.music = null;
    this.horde = null;
    this.samples = new Map();
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 5;
    comp.attack.value = 0.002;
    comp.release.value = 0.15;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.dry = ctx.createGain();
    this.dry.connect(this.master);
    this.bedMix = ctx.createGain();
    this.bedMix.gain.value = 0;
    this.bedMix.connect(this.master);
    this.scoreMix = ctx.createGain();
    this.scoreMix.gain.value = 0.7;
    this.scoreMix.connect(this.bedMix);
    this.scoreBass = ctx.createBiquadFilter();
    this.scoreBass.type = 'lowpass';
    this.scoreBass.frequency.value = 550;
    // A short, bright room response keeps fast bursts separate.
    this.verb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 1.15);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4;
    }
    this.verb.buffer = ir;
    this.verbIn = ctx.createGain();
    this.verbIn.gain.value = 0.33;
    this.verbIn.connect(this.verb);
    this.verb.connect(this.master);
    const nlen = ctx.sampleRate * 4;
    this.noise = ctx.createBuffer(1, nlen, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;
    // soft clipper for gun bodies
    this.shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 3.5);
    }
    this.shaper.curve = curve;
    this.shaper.connect(this.dry);
    this.shaper.connect(this.verbIn);
    const bassDrive = ctx.createWaveShaper();
    bassDrive.curve = curve;
    this.scoreBass.connect(bassDrive);
    bassDrive.connect(this.scoreMix);
    this.loadSamples(ctx);
  }

  async loadSamples(ctx) {
    await Promise.all(Object.values(SAMPLES).flat().map(async (name) => {
      try {
        const url = new URL(`../../assets/sfx/${name}.ogg`, import.meta.url);
        const response = await fetch(url);
        if (response.ok) this.samples.set(name, await ctx.decodeAudioData(await response.arrayBuffer()));
      } catch {
        // Each cue also has a synthesized layer, so asset loading never blocks play.
      }
    }));
  }

  sample(key, { pos = null, gain = 0.25, rate = 1, delay = 0, verb = 0.12, maxDuration = Infinity } = {}) {
    if (!this.ctx) return;
    const available = SAMPLES[key].map((name) => this.samples.get(name)).filter(Boolean);
    if (!available.length) return;
    const src = this.ctx.createBufferSource();
    src.buffer = available[Math.floor(Math.random() * available.length)];
    src.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
    const out = this.out(pos, gain, verb);
    src.connect(out);
    const start = this.ctx.currentTime + delay;
    const duration = src.buffer.duration / src.playbackRate.value;
    src.start(start);
    if (duration > maxDuration) {
      const end = start + maxDuration;
      out.gain.setValueAtTime(out.gain.value, Math.max(start, end - 0.045));
      out.gain.linearRampToValueAtTime(0, end);
      src.stop(end);
    }
  }

  setMixActive(active) {
    if (!this.ctx || active === this.mixActive) return;
    this.mixActive = active;
    this.bedMix.gain.setTargetAtTime(active ? 1 : 0, this.ctx.currentTime, 0.08);
  }

  duckScore(amount) {
    const t = this.ctx.currentTime;
    const gain = this.scoreMix.gain;
    gain.cancelScheduledValues(t);
    gain.setTargetAtTime(0.7 - amount, t, 0.014);
    gain.setTargetAtTime(0.7, t + 0.07, 0.18);
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  setListener(x, z, yaw) {
    this.listener.x = x;
    this.listener.z = z;
    this.listener.yaw = yaw;
  }

  // Output for a sound; pos makes it spatial. verb is the reverb send level.
  out(pos, gain = 1, verb = 0.15, dest = null) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    let vol = gain;
    let target = dest || this.dry;
    if (pos) {
      const dx = pos.x - this.listener.x;
      const dz = pos.z - this.listener.z;
      const dist = Math.hypot(dx, dz);
      vol *= 1 / (1 + dist * 0.1);
      verb *= 1 + Math.min(2, dist * 0.06);
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (p) {
        const rx = Math.cos(this.listener.yaw);
        const rz = -Math.sin(this.listener.yaw);
        p.pan.value = dist > 0.01 ? Math.max(-0.9, Math.min(0.9, ((dx * rx + dz * rz) / dist) * 0.9)) : 0;
        g.connect(p);
        p.connect(target);
        if (verb > 0) {
          const s = ctx.createGain();
          s.gain.value = verb;
          p.connect(s);
          s.connect(this.verbIn);
        }
        g.gain.value = vol;
        return g;
      }
    }
    g.gain.value = vol;
    g.connect(target);
    if (verb > 0) {
      const s = ctx.createGain();
      s.gain.value = verb;
      g.connect(s);
      s.connect(this.verbIn);
    }
    return g;
  }

  noiseBurst({ dur = 0.1, type = 'bandpass', freq = 1500, q = 1, gain = 0.6, pos = null, attack = 0.002, sweepTo = null, delay = 0, verb = 0.15, dest = null, rate = 1 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = rate * (0.85 + Math.random() * 0.3);
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(20, sweepTo), t + dur);
    f.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(env);
    env.connect(dest && !pos ? dest : this.out(pos, 1, dest ? 0 : verb, dest));
    src.start(t, Math.random() * 1.2);
    src.stop(t + dur + 0.05);
  }

  tone({ freq = 440, to = null, dur = 0.2, type = 'sine', gain = 0.3, pos = null, attack = 0.005, delay = 0, verb = 0.1, dest = null }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(env);
    env.connect(dest && !pos ? dest : this.out(pos, 1, dest ? 0 : verb, dest));
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // ---------------------------------------------------------------- guns
  shot(gun) {
    if (!this.ctx) return;
    const P = GUNS[gun.id] || GUNS.hornet;
    const cards = gun.cards || [];
    const variation = 0.95 + Math.random() * 0.1;
    let pitch = variation;
    let weight = 1;
    if (cards.includes('slug')) {
      pitch *= 0.75;
      weight *= 1.3;
    }
    if (cards.includes('hairtrigger')) pitch *= 1.15;
    if (cards.includes('hollow')) weight *= 1.1;
    const g = P.gain * (0.9 + Math.random() * 0.15);
    this.duckScore(0.24);
    // transient
    this.noiseBurst({ dur: 0.012, type: 'highpass', freq: P.crack * pitch, gain: 0.9 * g, attack: 0.0005, verb: 0.05 });
    // body through the waveshaper
    this.noiseBurst({ dur: P.bodyDur * weight * 0.72, type: 'lowpass', freq: P.body * pitch, sweepTo: P.body * 0.25, q: 0.9, gain: 0.7 * g, attack: 0.001, dest: this.shaper });
    this.tone({ freq: P.thump * pitch, to: 43, dur: P.thumpDur * weight, type: 'sine', gain: 0.72 * g * weight, attack: 0.001, dest: this.shaper });
    // mechanism
    this.noiseBurst({ dur: 0.025, type: 'bandpass', freq: P.mech, q: 9, gain: 0.25, delay: 0.03, verb: 0 });
    // tail: low rumble that lingers in the room
    this.noiseBurst({ dur: P.tail * 0.75, type: 'bandpass', freq: 780 * pitch, sweepTo: 150, gain: 0.28 * g, attack: 0.007, delay: 0.024, verb: 0.68 });
    if (P.gain >= 0.85) this.sample('blast', { gain: 0.15 * g, rate: pitch * 1.25, verb: 0.24, maxDuration: 0.28 });
    if (cards.includes('through')) this.tone({ freq: 2400, to: 900, dur: 0.06, type: 'sawtooth', gain: 0.06 });
    if (gun.element === 'shock') {
      // capacitor discharge: a crack, a falling buzz and a few snaps
      this.noiseBurst({ dur: 0.07, type: 'highpass', freq: 5000, gain: 0.35, delay: 0.005 });
      this.tone({ freq: 1600, to: 220, dur: 0.1, type: 'sawtooth', gain: 0.08, delay: 0.005 });
      this.tone({ freq: 120, dur: 0.07, type: 'square', gain: 0.05, delay: 0.01 });
      for (let i = 0; i < 3; i++) this.noiseBurst({ dur: 0.01, type: 'highpass', freq: 4000 + Math.random() * 2500, gain: 0.2, delay: 0.03 + i * 0.025 });
    }
    if (gun.element === 'fire') {
      // a breathy whoosh under the shot and a sizzle after
      this.noiseBurst({ dur: 0.3, type: 'bandpass', freq: 700, sweepTo: 1600, q: 0.7, gain: 0.32, attack: 0.02, delay: 0.01 });
      this.noiseBurst({ dur: 0.2, type: 'highpass', freq: 6000, gain: 0.06, attack: 0.03, delay: 0.08, verb: 0 });
    }
  }

  // reload foley, named by the viewmodel's timeline
  foley(name) {
    if (name === 'magIn' || name === 'boltForward' || name === 'breechClose') {
      this.sample('latch', { gain: 0.2, rate: 1.25, verb: 0.04 });
    }
    switch (name) {
      case 'magOut':
        this.noiseBurst({ dur: 0.05, type: 'bandpass', freq: 2600, q: 6, gain: 0.35, verb: 0.05 });
        this.noiseBurst({ dur: 0.12, type: 'bandpass', freq: 1200, q: 2, gain: 0.15, delay: 0.04, verb: 0.05 });
        break;
      case 'magIn':
        this.noiseBurst({ dur: 0.04, type: 'bandpass', freq: 1800, q: 4, gain: 0.5, verb: 0.05 });
        this.tone({ freq: 220, to: 120, dur: 0.05, type: 'triangle', gain: 0.25 });
        break;
      case 'boltBack':
        this.noiseBurst({ dur: 0.05, type: 'bandpass', freq: 3200, q: 8, gain: 0.4, verb: 0.05 });
        break;
      case 'boltForward':
        this.noiseBurst({ dur: 0.04, type: 'bandpass', freq: 4200, q: 8, gain: 0.45, verb: 0.05 });
        this.tone({ freq: 900, dur: 0.03, type: 'square', gain: 0.05 });
        break;
      case 'shell':
        this.noiseBurst({ dur: 0.05, type: 'bandpass', freq: 1500, q: 5, gain: 0.35, verb: 0.05 });
        break;
      case 'pump':
        this.noiseBurst({ dur: 0.07, type: 'bandpass', freq: 1100, q: 3, gain: 0.45, verb: 0.05 });
        this.noiseBurst({ dur: 0.06, type: 'bandpass', freq: 1700, q: 4, gain: 0.45, delay: 0.12, verb: 0.05 });
        break;
      case 'breechOpen':
      case 'breechClose':
        this.noiseBurst({ dur: 0.07, type: 'bandpass', freq: 900, q: 3, gain: 0.45, verb: 0.05 });
        break;
      case 'draw':
        this.noiseBurst({ dur: 0.12, type: 'bandpass', freq: 2200, q: 1.5, gain: 0.12, attack: 0.03, verb: 0 });
        this.noiseBurst({ dur: 0.03, type: 'bandpass', freq: 3800, q: 8, gain: 0.25, delay: 0.1, verb: 0 });
        break;
      case 'shellClink':
        this.tone({ freq: 3600 + Math.random() * 1200, dur: 0.05, type: 'triangle', gain: 0.05, verb: 0.2 });
        this.tone({ freq: 5200 + Math.random() * 800, dur: 0.04, type: 'sine', gain: 0.03, delay: 0.05, verb: 0.2 });
        break;
      default:
    }
  }

  empty() {
    this.noiseBurst({ dur: 0.03, type: 'bandpass', freq: 3500, q: 10, gain: 0.3, verb: 0 });
  }

  // ---------------------------------------------------------------- movement
  footstep(speed, surface = 'ground') {
    const g = Math.min(0.35, 0.12 + speed * 0.025);
    const layer = surface === 'mezzanine' ? 'deck' : surface === 'ground' || surface === 'dock' || surface === 'ledge' ? 'concrete' : 'latch';
    this.sample(layer, { gain: g * 0.65, rate: 0.85 + speed * 0.025, maxDuration: 0.17 });
    this.noiseBurst({ dur: 0.08, type: 'lowpass', freq: layer === 'latch' ? 720 : 420, gain: g, verb: 0.08 });
    this.noiseBurst({ dur: 0.04, type: 'highpass', freq: 3500, gain: g * 0.25, delay: 0.01, verb: 0 });
  }
  jump() {
    this.noiseBurst({ dur: 0.18, type: 'bandpass', freq: 700, sweepTo: 1600, q: 0.8, gain: 0.12, attack: 0.03, verb: 0 });
  }
  doubleJump() {
    this.noiseBurst({ dur: 0.25, type: 'bandpass', freq: 600, sweepTo: 2400, q: 1.2, gain: 0.22, attack: 0.02, verb: 0.1 });
    this.tone({ freq: 300, to: 700, dur: 0.15, type: 'sine', gain: 0.08 });
  }
  land(hard) {
    this.noiseBurst({ dur: hard ? 0.22 : 0.1, type: 'lowpass', freq: hard ? 300 : 500, gain: hard ? 0.6 : 0.25, verb: 0.15 });
    if (hard) this.tone({ freq: 90, to: 40, dur: 0.2, gain: 0.35 });
  }
  slide() {
    this.noiseBurst({ dur: 0.7, type: 'bandpass', freq: 1400, sweepTo: 500, q: 0.8, gain: 0.25, attack: 0.03, verb: 0.05 });
  }
  wallRun() {
    this.noiseBurst({ dur: 0.5, type: 'bandpass', freq: 2200, sweepTo: 900, q: 1.5, gain: 0.14, attack: 0.05, verb: 0.05 });
  }
  pad() {
    this.tone({ freq: 140, to: 700, dur: 0.35, type: 'sine', gain: 0.3, verb: 0.3 });
    this.noiseBurst({ dur: 0.4, type: 'bandpass', freq: 500, sweepTo: 3000, gain: 0.3, attack: 0.02 });
  }
  mantle() {
    this.noiseBurst({ dur: 0.15, type: 'bandpass', freq: 900, q: 1, gain: 0.2, verb: 0 });
  }

  // ---------------------------------------------------------------- combat feedback
  hit(pos = null) {
    this.tone({ freq: 1850, to: 1350, dur: 0.035, type: 'triangle', gain: 0.16, verb: 0 });
    this.sample('flesh', { pos, gain: 0.38, rate: 1.25, verb: 0.06 });
    this.noiseBurst({ dur: 0.07, type: 'lowpass', freq: 800, gain: 0.25, pos, verb: 0.05 });
  }
  headshot(pos = null) {
    this.sample('flesh', { pos, gain: 0.44, rate: 0.92, verb: 0.06 });
    this.tone({ freq: 1550, to: 930, dur: 0.09, type: 'triangle', gain: 0.21, verb: 0.1 });
    this.noiseBurst({ dur: 0.10, type: 'bandpass', freq: 820, sweepTo: 270, q: 3, gain: 0.4, pos, verb: 0.1 });
  }
  worldImpact(pos) {
    this.sample('debris', { pos, gain: 0.33, rate: 1.55, maxDuration: 0.16 });
    this.noiseBurst({ dur: 0.035, type: 'bandpass', freq: 3600, sweepTo: 1100, q: 3, gain: 0.17, pos });
  }
  killConfirm() {
    this.tone({ freq: 180, to: 60, dur: 0.12, type: 'sine', gain: 0.35, verb: 0 });
    this.noiseBurst({ dur: 0.04, type: 'highpass', freq: 2500, gain: 0.2, verb: 0 });
  }
  armorHit(pos) {
    this.sample('plate', { pos, gain: 0.42, rate: 1.28 });
    this.tone({ freq: 2600, to: 1900, dur: 0.08, type: 'square', gain: 0.07, pos, verb: 0.3 });
    this.noiseBurst({ dur: 0.06, type: 'highpass', freq: 3500, gain: 0.3, pos });
  }
  gore(pos) {
    this.noiseBurst({ dur: 0.25, type: 'lowpass', freq: 900, sweepTo: 150, q: 2, gain: 0.6, pos });
  }
  gib(pos) {
    this.noiseBurst({ dur: 0.4, type: 'lowpass', freq: 1300, sweepTo: 120, q: 3, gain: 0.9, pos });
    this.noiseBurst({ dur: 0.18, type: 'bandpass', freq: 400, q: 4, gain: 0.5, pos, delay: 0.08 });
  }
  limb(pos) {
    this.noiseBurst({ dur: 0.14, type: 'bandpass', freq: 650, q: 3, gain: 0.6, pos });
    this.tone({ freq: 480, to: 160, dur: 0.08, type: 'square', gain: 0.08, pos });
  }
  melee() {
    this.noiseBurst({ dur: 0.16, type: 'bandpass', freq: 3200, sweepTo: 800, q: 1.4, gain: 0.3, verb: 0 });
  }
  hurt() {
    this.tone({ freq: 130, to: 55, dur: 0.2, type: 'sine', gain: 0.6, verb: 0 });
    this.noiseBurst({ dur: 0.14, type: 'lowpass', freq: 450, gain: 0.45, verb: 0 });
  }
  buy() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone({ freq: f, dur: 0.12, type: 'triangle', gain: 0.14, delay: i * 0.045, verb: 0.2 }));
  }
  deny() {
    this.tone({ freq: 110, dur: 0.2, type: 'square', gain: 0.12, verb: 0 });
    this.tone({ freq: 104, dur: 0.2, type: 'square', gain: 0.1, verb: 0 });
  }
  door() {
    this.sample('slam', { gain: 0.27, rate: 0.8, delay: 0.18, verb: 0.27 });
    this.noiseBurst({ dur: 0.6, type: 'lowpass', freq: 600, sweepTo: 120, gain: 0.8, verb: 0.4 });
    for (let i = 0; i < 3; i++) this.noiseBurst({ dur: 0.05, type: 'bandpass', freq: 900 + i * 300, q: 4, gain: 0.4, delay: 0.05 + i * 0.09 });
  }
  card() {
    this.tone({ freq: 660, to: 990, dur: 0.15, type: 'triangle', gain: 0.2 });
    this.tone({ freq: 1320, dur: 0.25, type: 'sine', gain: 0.12, delay: 0.08, verb: 0.3 });
  }
  levelUp() {
    [392, 523, 659, 784].forEach((f, i) => this.tone({ freq: f, dur: 0.25, type: 'triangle', gain: 0.14, delay: i * 0.07, verb: 0.3 }));
  }
  unlockFanfare() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone({ freq: f, dur: 0.35, type: 'square', gain: 0.06, delay: i * 0.09, verb: 0.4 }));
  }
  roundStart() {
    [55, 82.4, 110].forEach((f) => this.tone({ freq: f, dur: 1.8, type: 'sawtooth', gain: 0.1, attack: 0.2, verb: 0.6 }));
    this.noiseBurst({ dur: 1.4, type: 'lowpass', freq: 220, gain: 0.3, attack: 0.25, verb: 0.6 });
  }
  roundEnd() {
    [220, 196, 165].forEach((f, i) => this.tone({ freq: f, dur: 0.5, type: 'triangle', gain: 0.13, delay: i * 0.18, verb: 0.5 }));
  }
  // The director reacts: reversed swell into a low brass stab and a bell.
  directorSting(good = false) {
    this.noiseBurst({ dur: 0.6, type: 'bandpass', freq: 400, sweepTo: 3000, q: 0.7, gain: 0.35, attack: 0.55, verb: 0.4 });
    const base = good ? 110 : 73.4;
    [1, 1.5, 2.0].forEach((m, i) => this.tone({ freq: base * m, dur: 1.2, type: 'sawtooth', gain: 0.09, delay: 0.55 + i * 0.005, attack: 0.01, verb: 0.7 }));
    this.tone({ freq: good ? 1318 : 880, dur: 1.4, type: 'sine', gain: 0.1, delay: 0.58, verb: 0.8 });
  }
  explosion(pos) {
    this.noiseBurst({ dur: 0.9, type: 'lowpass', freq: 1800, sweepTo: 70, gain: 1, pos, verb: 0.6 });
    this.tone({ freq: 90, to: 25, dur: 0.8, gain: 0.9, pos, dest: this.shaper });
  }
  // a zap: a run of tiny snaps over a mains buzz, longer when it jumps
  shock(pos, jumps = 1) {
    const n = 3 + jumps * 2;
    for (let i = 0; i < n; i++) this.noiseBurst({ dur: 0.012, type: 'highpass', freq: 3500 + Math.random() * 3000, gain: 0.3, pos, delay: i * 0.022 + Math.random() * 0.01, verb: 0.05 });
    this.tone({ freq: 110, dur: 0.06 + jumps * 0.05, type: 'square', gain: 0.06, pos, attack: 0.002 });
    this.tone({ freq: 2400, to: 500, dur: 0.12, type: 'sawtooth', gain: 0.06, pos });
  }
  // a body catching fire: a soft whoomph and a crackle
  ignite(pos) {
    this.noiseBurst({ dur: 0.35, type: 'lowpass', freq: 300, sweepTo: 1400, gain: 0.35, pos, attack: 0.04, verb: 0.2 });
    this.crackle(pos);
  }

  // ---------------------------------------------------------------- the horde
  groan(pos, pitch = 1) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGroan < 0.5) return;
    this.lastGroan = now;
    const base = (70 + Math.random() * 50) * pitch;
    this.tone({ freq: base, to: base * (0.6 + Math.random() * 0.3), dur: 0.56, type: 'triangle', gain: 0.12, pos, attack: 0.07, verb: 0.22 });
    this.noiseBurst({ dur: 0.57, freq: (450 + Math.random() * 160) * pitch, sweepTo: 230 * pitch, q: 3.8, gain: 0.32, pos, attack: 0.045, verb: 0.25 });
    this.noiseBurst({ dur: 0.34, freq: 1150 * pitch, sweepTo: 740 * pitch, q: 5, gain: 0.14, pos, attack: 0.025, delay: 0.045, verb: 0.2 });
  }
  scream(pos) {
    this.tone({ freq: 320, to: 950, dur: 0.35, type: 'sawtooth', gain: 0.12, pos, attack: 0.02, verb: 0.5 });
    this.tone({ freq: 950, to: 420, dur: 0.4, type: 'sawtooth', gain: 0.1, pos, delay: 0.32, verb: 0.5 });
    this.noiseBurst({ dur: 0.7, type: 'bandpass', freq: 1800, q: 4, gain: 0.3, pos, attack: 0.03, verb: 0.5 });
  }
  roar(pos) {
    this.tone({ freq: 80, to: 42, dur: 1.4, type: 'sawtooth', gain: 0.35, pos, attack: 0.1, verb: 0.6, dest: null });
    this.noiseBurst({ dur: 1.3, type: 'bandpass', freq: 320, q: 2, gain: 0.55, pos, attack: 0.1, verb: 0.6 });
  }
  stomp(pos) {
    this.tone({ freq: 70, to: 35, dur: 0.25, gain: 0.5, pos, verb: 0.3 });
  }
  // entrances: each kind of spawn sounds different
  boardRip(pos) {
    this.sample('plank', { pos, gain: 0.37, rate: 0.9 });
    this.noiseBurst({ dur: 0.22, type: 'bandpass', freq: 900, q: 1.5, gain: 0.7, pos, verb: 0.3 });
    this.noiseBurst({ dur: 0.1, type: 'highpass', freq: 2500, gain: 0.4, pos, delay: 0.05 });
    this.tone({ freq: 300, to: 120, dur: 0.15, type: 'square', gain: 0.06, pos });
  }
  boardRattle(pos) {
    for (let i = 0; i < 4; i++) this.noiseBurst({ dur: 0.04, type: 'bandpass', freq: 700 + Math.random() * 400, q: 5, gain: 0.35, pos, delay: i * 0.07 });
  }
  boardPlace(pos) {
    this.noiseBurst({ dur: 0.08, type: 'bandpass', freq: 800, q: 3, gain: 0.5, pos });
    this.tone({ freq: 160, dur: 0.06, type: 'triangle', gain: 0.2, pos });
  }
  grateRattle(pos) {
    this.sample('latch', { pos, gain: 0.32, rate: 0.85 });
    for (let i = 0; i < 5; i++) this.tone({ freq: 1600 + Math.random() * 900, dur: 0.05, type: 'square', gain: 0.05, pos, delay: i * 0.06, verb: 0.3 });
    this.noiseBurst({ dur: 0.3, type: 'bandpass', freq: 2400, q: 3, gain: 0.25, pos });
  }
  ventClang(pos) {
    this.sample('slam', { pos, gain: 0.35, rate: 1.2 });
    [520, 780, 1170].forEach((f) => this.tone({ freq: f, to: f * 0.97, dur: 0.5, type: 'triangle', gain: 0.08, pos, verb: 0.5 }));
    this.noiseBurst({ dur: 0.12, type: 'lowpass', freq: 1500, gain: 0.5, pos });
  }
  dirtBurst(pos) {
    this.noiseBurst({ dur: 0.6, type: 'lowpass', freq: 300, gain: 0.7, pos, attack: 0.05, verb: 0.3 });
    this.noiseBurst({ dur: 0.25, type: 'bandpass', freq: 1200, q: 0.8, gain: 0.3, pos, delay: 0.3 });
  }
  rumble(pos) {
    this.noiseBurst({ dur: 1.0, type: 'lowpass', freq: 140, gain: 0.8, pos, attack: 0.25, verb: 0.4 });
  }
  // ---------------------------------------------------------------- events
  siren() {
    for (let i = 0; i < 4; i++) this.tone({ freq: i % 2 ? 620 : 880, dur: 0.45, type: 'square', gain: 0.06, delay: i * 0.45, verb: 0.5 });
  }
  whistle(pos) {
    this.tone({ freq: 2400, to: 700, dur: 1.2, type: 'sine', gain: 0.12, pos, verb: 0.4 });
  }
  thud(pos) {
    this.tone({ freq: 90, to: 40, dur: 0.4, gain: 0.7, pos, verb: 0.4 });
    this.noiseBurst({ dur: 0.3, type: 'lowpass', freq: 600, gain: 0.6, pos });
  }
  pickup() {
    [784, 988, 1318].forEach((f, i) => this.tone({ freq: f, dur: 0.2, type: 'triangle', gain: 0.14, delay: i * 0.06, verb: 0.3 }));
  }
  // ---------------------------------------------------------------- combat toys
  throwWhoosh() {
    this.noiseBurst({ dur: 0.18, type: 'bandpass', freq: 900, sweepTo: 2400, q: 1.2, gain: 0.35, attack: 0.03 });
  }
  fuseBeep(pos, urgent = false) {
    this.tone({ freq: urgent ? 2100 : 1500, dur: 0.05, type: 'square', gain: urgent ? 0.11 : 0.08, pos, verb: 0.15 });
  }
  clink(pos, k = 1) {
    this.tone({ freq: 2600 + Math.random() * 900, to: 1800, dur: 0.07, type: 'triangle', gain: 0.12 * k, pos, verb: 0.2 });
    this.noiseBurst({ dur: 0.04, type: 'highpass', freq: 3000, gain: 0.15 * k, pos });
  }
  // A frag: a hard crack, a deep body, a fizz of shrapnel and debris falling after.
  fragBlast(pos) {
    this.sample('blast', { pos, gain: 0.6, rate: 0.85, verb: 0.35 });
    this.noiseBurst({ dur: 0.06, type: 'highpass', freq: 2500, gain: 1, pos, attack: 0.001, verb: 0.3 });
    this.noiseBurst({ dur: 1.3, type: 'lowpass', freq: 2400, sweepTo: 60, gain: 1, pos, verb: 0.8 });
    this.tone({ freq: 110, to: 22, dur: 1.0, gain: 1, pos, dest: this.shaper });
    this.noiseBurst({ dur: 0.5, type: 'bandpass', freq: 5200, q: 2, gain: 0.25, pos, delay: 0.05 });
    for (let i = 0; i < 6; i++) this.noiseBurst({ dur: 0.05, type: 'bandpass', freq: 1200 + Math.random() * 2000, q: 4, gain: 0.12, pos, delay: 0.35 + Math.random() * 0.6 });
  }
  glassShatter(pos) {
    this.sample('glass', { pos, gain: 0.46, rate: 1.1 });
    for (let i = 0; i < 7; i++) this.tone({ freq: 3000 + Math.random() * 3000, dur: 0.12, type: 'triangle', gain: 0.05, pos, delay: Math.random() * 0.08 });
    this.noiseBurst({ dur: 0.25, type: 'highpass', freq: 3500, gain: 0.5, pos, verb: 0.3 });
    this.noiseBurst({ dur: 0.9, type: 'lowpass', freq: 500, sweepTo: 1800, gain: 0.7, pos, attack: 0.05, verb: 0.4, delay: 0.04 });
  }
  crackle(pos) {
    for (let i = 0; i < 3; i++) this.noiseBurst({ dur: 0.03, type: 'bandpass', freq: 1500 + Math.random() * 2500, q: 3, gain: 0.12, pos, delay: Math.random() * 0.3 });
    this.noiseBurst({ dur: 0.5, type: 'lowpass', freq: 400, gain: 0.12, pos, attack: 0.1 });
  }
  // The Rattler: a tin rattle under a two-tone squeal the horde can't resist.
  lureRattle(pos, k = 0) {
    for (let i = 0; i < 5; i++) this.noiseBurst({ dur: 0.035, type: 'bandpass', freq: 2200 + Math.random() * 1200, q: 6, gain: 0.3, pos, delay: i * 0.045 });
    this.tone({ freq: 900 + k * 300, to: 1500 + k * 300, dur: 0.22, type: 'square', gain: 0.06, pos, verb: 0.4 });
    this.tone({ freq: 1500 + k * 300, to: 900 + k * 300, dur: 0.22, type: 'square', gain: 0.06, pos, delay: 0.22, verb: 0.4 });
  }
  lurePop(pos) {
    this.tone({ freq: 1800, to: 120, dur: 0.35, type: 'sawtooth', gain: 0.15, pos });
    this.explosion(pos);
  }
  mineArm(pos) {
    [1200, 1800].forEach((f, i) => this.tone({ freq: f, dur: 0.06, type: 'square', gain: 0.07, pos, delay: i * 0.08 }));
  }
  mineClick(pos) {
    this.tone({ freq: 2400, dur: 0.03, type: 'square', gain: 0.14, pos });
    this.noiseBurst({ dur: 0.03, type: 'highpass', freq: 4000, gain: 0.3, pos });
  }
  stake() {
    this.noiseBurst({ dur: 0.08, type: 'lowpass', freq: 900, gain: 0.6 });
    this.tone({ freq: 180, to: 90, dur: 0.1, type: 'triangle', gain: 0.25 });
  }
  turretDeploy(pos) {
    this.noiseBurst({ dur: 0.1, type: 'lowpass', freq: 800, gain: 0.6, pos });
    this.tone({ freq: 200, to: 900, dur: 0.45, type: 'sawtooth', gain: 0.07, pos, delay: 0.1 });
    [1300, 1700, 2200].forEach((f, i) => this.tone({ freq: f, dur: 0.06, type: 'square', gain: 0.06, pos, delay: 0.6 + i * 0.07 }));
  }
  turretShot(pos) {
    this.noiseBurst({ dur: 0.05, type: 'highpass', freq: 3200, gain: 0.45, pos, attack: 0.001, verb: 0.2 });
    this.noiseBurst({ dur: 0.07, type: 'bandpass', freq: 1400, q: 1, gain: 0.35, pos, dest: this.shaper });
  }
  turretEmpty(pos) {
    this.tone({ freq: 900, to: 120, dur: 0.9, type: 'sawtooth', gain: 0.08, pos });
    for (let i = 0; i < 3; i++) this.tone({ freq: 2400, dur: 0.03, type: 'square', gain: 0.06, pos, delay: 0.2 + i * 0.15 });
  }
  turretBreak(pos) {
    this.explosion(pos);
    this.noiseBurst({ dur: 0.4, type: 'bandpass', freq: 3000, q: 2, gain: 0.3, pos });
  }
  // power-ups: each has its own chord so you know what you got without looking
  powerSpawn(pos) {
    [660, 990, 1320].forEach((f, i) => this.tone({ freq: f, dur: 0.5, type: 'sine', gain: 0.08, pos, delay: i * 0.05, verb: 0.6 }));
  }
  powerPickup(id) {
    const chords = { double: [523, 659, 784, 1046], oneshot: [220, 277, 330, 440], ammo: [392, 494, 587, 784], nuke: [131, 196, 262, 392], board: [330, 415, 494, 659] };
    const type = id === 'oneshot' ? 'sawtooth' : id === 'nuke' ? 'square' : 'triangle';
    (chords[id] || chords.double).forEach((f, i) => this.tone({ freq: f, dur: 0.7, type, gain: 0.1, delay: i * 0.07, verb: 0.6 }));
    this.noiseBurst({ dur: 0.5, type: 'bandpass', freq: 600, sweepTo: 4000, q: 0.8, gain: 0.25, attack: 0.05, verb: 0.5 });
  }
  powerEnd() {
    [784, 587, 392].forEach((f, i) => this.tone({ freq: f, dur: 0.25, type: 'triangle', gain: 0.08, delay: i * 0.09, verb: 0.4 }));
  }
  powerTick() {
    this.tone({ freq: 1760, dur: 0.04, type: 'sine', gain: 0.05 });
  }
  hush() {
    this.noiseBurst({ dur: 2.2, type: 'lowpass', freq: 3000, sweepTo: 40, gain: 1, verb: 0.9 });
    this.tone({ freq: 70, to: 20, dur: 2, gain: 0.8, dest: this.shaper });
    this.tone({ freq: 2093, dur: 2.4, type: 'sine', gain: 0.07, delay: 0.3, verb: 0.9 });
  }
  dash() {
    this.sample('thrust', { gain: 0.19, rate: 1.45, verb: 0.04, maxDuration: 0.27 });
    this.noiseBurst({ dur: 0.22, type: 'bandpass', freq: 500, sweepTo: 2600, q: 0.9, gain: 0.5, attack: 0.01 });
    this.tone({ freq: 140, to: 60, dur: 0.15, gain: 0.25 });
  }
  dashReady() {
    this.tone({ freq: 1320, dur: 0.06, type: 'triangle', gain: 0.06 });
  }
  locker() {
    this.noiseBurst({ dur: 0.18, type: 'bandpass', freq: 700, q: 2, gain: 0.4 });
    this.tone({ freq: 240, to: 180, dur: 0.2, type: 'square', gain: 0.05 });
  }
  // ---------------------------------------------------------------- boss
  bossTrack(pos, dur) {
    this.tone({ freq: 160, to: 620, dur, type: 'sawtooth', gain: 0.16, pos, attack: 0.05 });
    this.tone({ freq: 163, to: 630, dur, type: 'square', gain: 0.05, pos, attack: 0.05 });
  }
  bossLock(pos) {
    if (this.ctx) this.duckScore(0.47);
    this.sample('energy', { pos, gain: 0.36, rate: 1.28, verb: 0.24 });
    [1800, 2650, 3920].forEach((f) => this.tone({ freq: f, to: f * 0.97, dur: 0.35, type: 'square', gain: 0.09, pos, attack: 0.001 }));
    this.noiseBurst({ dur: 0.08, type: 'highpass', freq: 2500, gain: 0.8, pos, attack: 0.001 });
    this.tone({ freq: 70, dur: 0.6, type: 'sawtooth', gain: 0.2, pos });
  }
  bossCharge(pos) {
    this.noiseBurst({ dur: 1.0, type: 'lowpass', freq: 400, sweepTo: 120, gain: 0.9, pos, attack: 0.02 });
    this.tone({ freq: 55, to: 45, dur: 1.0, type: 'sawtooth', gain: 0.3, pos });
  }
  bossImpact(n, pos) {
    this.tone({ freq: [0, 220, 330, 494][n] || 220, dur: 0.25, type: 'square', gain: 0.14 });
    this.noiseBurst({ dur: 0.25, type: 'lowpass', freq: 600, gain: 0.9, pos });
  }
  bossStagger(pos) {
    this.explosion(pos);
    [988, 1318, 1976].forEach((f, i) => this.tone({ freq: f, dur: 0.6, type: 'triangle', gain: 0.12, delay: 0.05 + i * 0.06, verb: 0.5 }));
  }
  bossRoar(pos) {
    this.roar(pos);
  }
  swipe(pos) {
    this.noiseBurst({ dur: 0.25, type: 'bandpass', freq: 800, sweepTo: 200, q: 1, gain: 0.6, pos });
  }

  // ---------------------------------------------------------------- beds
  // Distant horde: a bed of moans whose level follows how many are alive.
  setHorde(level) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    if (!this.horde) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      src.playbackRate.value = 0.5;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 380;
      f.Q.value = 3;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.35;
      const lg = ctx.createGain();
      lg.gain.value = 140;
      lfo.connect(lg);
      lg.connect(f.frequency);
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f);
      f.connect(g);
      g.connect(this.bedMix);
      src.start();
      lfo.start();
      this.horde = { g };
    }
    this.horde.g.gain.setTargetAtTime(Math.min(1, level) * 0.24, ctx.currentTime, 0.42);
  }

  setRoom(id) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    if (!this.room) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      src.playbackRate.value = 0.42;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 4;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.bedMix);
      src.start();
      this.room = { filter, gain };
    }
    if (this.room.id === id) return;
    this.room.id = id;
    const [freq, gain] = AMBIENCE[id] || AMBIENCE.saltworks;
    this.room.filter.frequency.setTargetAtTime(freq, ctx.currentTime, 0.35);
    this.room.gain.gain.setTargetAtTime(gain, ctx.currentTime, 0.35);
  }

  // Schedule ahead on the audio clock. A paused or backgrounded game resumes
  // at the next subdivision without playing all the notes it missed.
  setMusic(on, level = 0, boss = false, fighting = true) {
    if (!this.ctx) return;
    if (!on) {
      this.music = null;
      this.setMixActive(false);
      return;
    }
    const now = this.ctx.currentTime;
    const key = `${level}|${boss}|${fighting}`;
    if (this.music?.key !== key) {
      const bpm = boss ? 154 : fighting ? 116 + level * 8 : 92;
      this.music = { key, next: now + 0.036, step: 0, interval: 15 / bpm };
    }
    const score = this.music;
    if (score.next < now) score.next = now + 0.018;
    while (score.next < now + 0.075) {
      const step = score.step++ % 32;
      const beat = step % 16;
      const delay = score.next - now;
      const kick = beat === 0 || (fighting && beat === 8) || (boss && [6, 14].includes(beat));
      if (kick) this.tone({ freq: 120, to: 42, dur: 0.18, gain: 0.43, attack: 0.001, delay, dest: this.scoreMix });
      if (fighting && (beat === 4 || beat === 12)) {
        this.noiseBurst({ dur: 0.12, freq: 1600, q: 0.9, gain: 0.22, delay, dest: this.scoreMix });
        this.tone({ freq: 188, to: 100, dur: 0.09, gain: 0.13, delay, dest: this.scoreMix });
      }
      if (fighting && (beat % 4 === 2 || ((level >= 2 || boss) && beat % 2 === 1))) {
        this.noiseBurst({ dur: 0.048, type: 'highpass', freq: 6300, gain: 0.075, delay, dest: this.scoreMix });
      }
      const note = SCORE_RIFF[beat];
      if (note !== null && (fighting || beat % 4 === 0)) {
        const root = boss ? 55 : 41.2;
        const shift = step >= 16 && beat >= 8 ? -2 : 0;
        const freq = root * 2 ** ((note + shift) / 12);
        this.tone({ freq, to: freq * 0.98, dur: fighting ? 0.15 : 0.33, type: 'sawtooth', gain: fighting ? 0.17 : 0.085, delay, dest: this.scoreBass });
        if ((boss || level >= 3) && beat % 4 === 0) {
          this.tone({ freq: freq * 3, dur: 0.19, type: 'square', gain: 0.045, delay, dest: this.scoreBass });
        }
      }
      score.next += score.interval;
    }
  }
}
