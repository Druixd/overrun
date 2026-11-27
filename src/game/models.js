// Chunky stylised undead built from boxes at runtime: exaggerated silhouettes,
// purple / teal / bone palette, emissive eyes, tattered cloth, armour plates.
// Every enemy has jointed pivots so enemies.js can animate it.
import * as THREE from 'three';

const geoCache = new Map();
export function boxGeo(w, h, d) {
  const key = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(key);
}

export function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(boxGeo(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

function add(parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = box(w, h, d, mat, x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function pivot(parent, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// Rim light: a fresnel term added to emissive so enemies separate from the
// fog. One shared uniform so the game can tint it per map.
export const RIM = { value: new THREE.Color(0x6a8aff) };
export const RIM_STRENGTH = { value: 0.95 };
function rimify(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.rimColor = RIM;
    shader.uniforms.rimStrength = RIM_STRENGTH;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 rimColor;\nuniform float rimStrength;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float rimF = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.6); totalEmissiveRadiance += rimColor * rimF * rimStrength; }');
  };
  mat.customProgramCacheKey = () => 'rim';
  return mat;
}
export function enemyMat(color, extra = {}) {
  return rimify(new THREE.MeshLambertMaterial({ color, ...extra }));
}
const glow = (c) => new THREE.MeshBasicMaterial({ color: c, fog: false });

export const PALETTE = {
  walker: { skin: [0x9a84b8, 0x7f9aac, 0xa890c4], cloth: [0x2f5a62, 0x5a2f6a, 0x463a5a], eye: 0x5dffe0, bone: 0xe6dcc4 },
  sprinter: { skin: [0xc4b3a2, 0xb8a493], cloth: [0x5a2d3a], eye: 0xff5a2a, bone: 0xe6dcc4 },
  crawler: { skin: [0x8c6f9a, 0x76608a], cloth: [0x2a2235], eye: 0xffe14a, bone: 0xd9cfb4 },
  plated: { skin: [0x5e6f80], cloth: [0x26303a], eye: 0xff9a2e, bone: 0xd9cfb4 },
  burrower: { skin: [0x7a5f58, 0x6a5450], cloth: [0x3a2c1c], eye: 0x9dff5a, bone: 0xcfc2a2 },
  cutter: { skin: [0x5a6a8a, 0x52628a], cloth: [0x1e2430], eye: 0xff3030, bone: 0xd9cfb4 },
  leaper: { skin: [0x6a3f8a, 0x7a4a9a], cloth: [0x2a1a3a], eye: 0xff4fd8, bone: 0xe0d0e8 },
  brute: { skin: [0x6a7a5a], cloth: [0x30282a], eye: 0xff7a2a, bone: 0xd9cfb4 },
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// Humanoid rig. Returns pivots the animator drives.
function humanoid(type, o) {
  const P = PALETTE[type];
  const skin = enemyMat(pick(P.skin));
  const cloth = enemyMat(pick(P.cloth));
  const bone = enemyMat(P.bone);
  const eyeMat = glow(P.eye);
  const root = new THREE.Group();
  const s = o.scale || 1;
  const hips = pivot(root, 0, o.hipH, 0);
  const spine = pivot(hips, 0, 0.05, 0);
  spine.rotation.x = o.lean || 0;
  const torsoW = o.torsoW;
  const torso = add(spine, torsoW, o.torsoH, o.torsoD, cloth, 0, o.torsoH / 2, 0);
  torso.userData.part = 'body';
  const chest = pivot(spine, 0, o.torsoH, 0);
  // neck and head (jaw hangs)
  const neck = pivot(chest, 0, 0.05, o.headFwd || 0.05);
  const head = add(neck, o.headS, o.headS * 0.9, o.headS * 1.05, skin, 0, o.headS * 0.45, 0.02);
  head.userData.part = 'head';
  const jaw = pivot(head, 0, -o.headS * 0.32, 0.02);
  add(jaw, o.headS * 0.8, o.headS * 0.22, o.headS * 0.85, bone, 0, -0.06, 0.04);
  const eyes = [];
  for (const sx of [-1, 1]) {
    const e = add(head, o.headS * 0.2, o.headS * 0.12, 0.03, eyeMat, sx * o.headS * 0.22, o.headS * 0.08, o.headS * 0.53);
    eyes.push(e);
  }
  add(head, o.headS * 0.62, o.headS * 0.1, 0.03, bone, 0, -o.headS * 0.22, o.headS * 0.53); // teeth
  // ribs show through torn cloth
  for (let i = 0; i < 3; i++) add(spine, torsoW * 0.55, 0.035, 0.05, bone, 0, o.torsoH * (0.45 + i * 0.13), o.torsoD / 2 + 0.01);
  // a hunched back and bone spurs break the human outline
  add(spine, torsoW * 0.7, o.torsoH * 0.35, o.torsoD * 0.5, skin, 0, o.torsoH * 0.82, -o.torsoD * 0.45, -0.3);
  const spurSide = Math.random() < 0.5 ? -1 : 1;
  for (let i = 0; i < 3; i++) add(spine, 0.05, 0.18 + i * 0.05, 0.05, bone, spurSide * (torsoW / 2 - 0.05 - i * 0.08), o.torsoH + 0.08, -0.04, 0, 0, spurSide * -0.5);
  // tattered strips
  const strips = [];
  for (let i = 0; i < 4; i++) {
    const st = pivot(spine, (i - 1.5) * torsoW * 0.24, 0.02, (i % 2 ? 1 : -1) * o.torsoD * 0.4);
    add(st, torsoW * 0.18, 0.32 + Math.random() * 0.2, 0.03, cloth, 0, -0.18, 0);
    strips.push(st);
  }
  const mk = (side) => {
    const sh = pivot(chest, side * (torsoW / 2 + 0.06), -0.06, 0);
    const upper = add(sh, o.armW, o.armL, o.armW, skin, 0, -o.armL / 2, 0);
    upper.userData.part = 'arm';
    const elbow = pivot(sh, 0, -o.armL, 0);
    const fore = add(elbow, o.armW * 1.3, o.armL * 0.95, o.armW * 1.3, skin, 0, -o.armL * 0.47, 0); // chunky forearms
    fore.userData.part = 'arm';
    const hand = pivot(elbow, 0, -o.armL * 0.95, 0);
    const claws = [];
    for (let c = 0; c < 3; c++) claws.push(add(hand, 0.03, o.claw || 0.12, 0.03, bone, (c - 1) * 0.04, -(o.claw || 0.12) / 2, 0.02, 0.3, 0, 0));
    return { sh, elbow, hand, meshes: [upper, fore], claws };
  };
  const armL = mk(-1);
  const armR = mk(1);
  const legs = [-1, 1].map((side) => {
    const hip = pivot(hips, side * torsoW * 0.26, 0, 0);
    const thigh = add(hip, o.legW, o.hipH * 0.52, o.legW, cloth, 0, -o.hipH * 0.26, 0);
    thigh.userData.part = 'leg';
    const knee = pivot(hip, 0, -o.hipH * 0.52, 0);
    const shin = add(knee, o.legW * 0.85, o.hipH * 0.48, o.legW * 0.85, skin, 0, -o.hipH * 0.24, 0);
    shin.userData.part = 'leg';
    add(knee, o.legW, 0.08, o.legW * 1.5, skin, 0, -o.hipH * 0.48 + 0.04, 0.05);
    return { hip, knee, meshes: [thigh, shin] };
  });
  root.scale.setScalar(s);
  return {
    root, hips, spine, chest, neck, head, jaw, eyes, strips, armL, armR, legs,
    mats: { skin, cloth, bone }, eyeMat, eyeColor: P.eye, skinColor: skin.color.getHex(), clothColor: cloth.color.getHex(),
    hitMeshes: [torso, head, ...armL.meshes, ...armR.meshes, ...legs[0].meshes, ...legs[1].meshes],
  };
}

const TYPES = {
  walker: { hipH: 0.86, torsoW: 0.6, torsoH: 0.66, torsoD: 0.38, headS: 0.46, armW: 0.16, armL: 0.44, legW: 0.18, lean: 0.55, headFwd: 0.2 },
  sprinter: { hipH: 0.98, torsoW: 0.42, torsoH: 0.62, torsoD: 0.26, headS: 0.36, armW: 0.11, armL: 0.5, legW: 0.14, lean: 0.75, headFwd: 0.14, claw: 0.18 },
  plated: { hipH: 0.95, torsoW: 0.82, torsoH: 0.78, torsoD: 0.46, headS: 0.44, armW: 0.22, armL: 0.44, legW: 0.26, lean: 0.15, headFwd: 0.08, scale: 1.08 },
  burrower: { hipH: 0.78, torsoW: 0.6, torsoH: 0.62, torsoD: 0.4, headS: 0.4, armW: 0.18, armL: 0.42, legW: 0.2, lean: 0.55, headFwd: 0.12, claw: 0.32 },
  cutter: { hipH: 0.92, torsoW: 0.44, torsoH: 0.6, torsoD: 0.28, headS: 0.36, armW: 0.11, armL: 0.52, legW: 0.14, lean: 0.4, headFwd: 0.1, claw: 0.2 },
  leaper: { hipH: 0.7, torsoW: 0.5, torsoH: 0.56, torsoD: 0.34, headS: 0.38, armW: 0.13, armL: 0.48, legW: 0.2, lean: 0.6, headFwd: 0.12, claw: 0.16 },
  brute: { hipH: 1.1, torsoW: 1.15, torsoH: 0.95, torsoD: 0.75, headS: 0.46, armW: 0.32, armL: 0.55, legW: 0.34, lean: 0.25, headFwd: 0.2, scale: 1.45, claw: 0.2 },
};

export function buildZombie(type, opts = {}) {
  if (type === 'crawler') return buildCrawler();
  const o = TYPES[type] || TYPES.walker;
  const r = humanoid(type in TYPES ? type : 'walker', o);
  r.type = type;
  if (type === 'plated') {
    // armour tinted to the gun it resists, with an emissive trim of the same colour
    const tint = new THREE.Color(opts.tint || 0x8a929a);
    const plate = enemyMat(tint.clone().multiplyScalar(0.55).getHex(), { emissive: tint.clone().multiplyScalar(0.15) });
    const trim = glow(tint.getHex());
    const chestPlate = add(r.spine, o.torsoW + 0.08, o.torsoH * 0.62, 0.12, plate, 0, o.torsoH * 0.6, o.torsoD / 2 + 0.03);
    chestPlate.userData.part = 'body';
    add(r.spine, o.torsoW * 0.7, 0.04, 0.13, trim, 0, o.torsoH * 0.32, o.torsoD / 2 + 0.04);
    for (const arm of [r.armL, r.armR]) {
      const pa = add(arm.sh, 0.34, 0.16, 0.36, plate, 0, 0.02, 0, 0, 0, 0.2 * Math.sign(arm.sh.position.x));
      pa.userData.part = 'body';
      r.hitMeshes.push(pa);
    }
    const helm = add(r.head, o.headS * 1.15, o.headS * 0.45, o.headS * 1.15, plate, 0, o.headS * 0.42, 0);
    helm.userData.part = 'head';
    add(r.head, o.headS * 0.9, 0.04, 0.03, trim, 0, o.headS * 0.2, o.headS * 0.58);
    r.hitMeshes.push(chestPlate, helm);
    r.tint = tint.getHex();
  }
  if (type === 'burrower') {
    const dirt = enemyMat(0x3a2c1c);
    add(r.spine, o.torsoW * 0.9, 0.18, 0.2, dirt, 0, o.torsoH * 0.9, -o.torsoD / 2);
    for (const arm of [r.armL, r.armR]) add(arm.hand, 0.2, 0.1, 0.16, r.mats.bone, 0, -0.02, 0.02);
  }
  if (type === 'sprinter' || type === 'cutter') {
    // spine spikes break the silhouette
    for (let i = 0; i < 4; i++) add(r.spine, 0.05, 0.16, 0.05, r.mats.bone, 0, 0.2 + i * 0.13, -o.torsoD / 2 - 0.05, -0.5);
  }
  if (type === 'cutter') {
    const hood = enemyMat(0x161b24);
    add(r.head, o.headS * 1.2, o.headS * 1.05, o.headS * 1.25, hood, 0, o.headS * 0.5, -0.04);
    const cape = pivot(r.chest, 0, 0, -o.torsoD / 2 - 0.02);
    add(cape, o.torsoW * 1.1, 0.9, 0.03, hood, 0, -0.45, 0);
    r.strips.push(cape);
  }
  if (type === 'leaper') {
    for (const leg of r.legs) leg.knee.rotation.x = 1.1;
    add(r.head, 0.08, 0.3, 0.08, r.mats.bone, -0.12, 0.3, -0.05, -0.4, 0, -0.3);
    add(r.head, 0.08, 0.3, 0.08, r.mats.bone, 0.12, 0.3, -0.05, -0.4, 0, 0.3);
  }
  if (type === 'brute') {
    const iron = enemyMat(0x3a3d44);
    add(r.neck, o.headS * 1.6, 0.14, o.headS * 1.4, iron, 0, 0, 0);
    const crack = glow(0xff7a2a);
    add(r.spine, 0.08, o.torsoH * 0.6, 0.02, crack, 0.1, o.torsoH * 0.5, o.torsoD / 2 + 0.01, 0, 0, 0.3);
    add(r.spine, o.torsoW * 0.95, o.torsoH * 0.45, 0.2, r.mats.skin, 0, o.torsoH * 0.25, o.torsoD / 2 + 0.08); // belly
    r.hitMeshes.push(r.spine.children[r.spine.children.length - 1]);
  }
  return r;
}

// Low quadruped: crawls on long forelimbs, skull face, bony tail.
function buildCrawler() {
  const P = PALETTE.crawler;
  const skin = enemyMat(pick(P.skin));
  const bone = enemyMat(P.bone);
  const cloth = enemyMat(pick(P.cloth));
  const eyeMat = glow(P.eye);
  const root = new THREE.Group();
  const hips = pivot(root, 0, 0.5, -0.3);
  const spine = pivot(hips, 0, 0, 0);
  const torso = add(spine, 0.5, 0.36, 1.0, skin, 0, 0.05, 0.4);
  torso.userData.part = 'body';
  for (let i = 0; i < 4; i++) add(spine, 0.08, 0.12, 0.06, bone, 0, 0.27, 0.05 + i * 0.22);
  const chest = pivot(spine, 0, 0.05, 0.9);
  const neck = pivot(chest, 0, 0.05, 0.08);
  const head = add(neck, 0.4, 0.34, 0.44, bone, 0, 0.08, 0.18);
  head.userData.part = 'head';
  const jaw = pivot(head, 0, -0.14, 0.02);
  add(jaw, 0.34, 0.1, 0.4, bone, 0, -0.04, 0.04);
  const eyes = [-1, 1].map((sx) => add(head, 0.09, 0.06, 0.03, eyeMat, sx * 0.1, 0.04, 0.23));
  const tail = pivot(spine, 0, 0.05, -0.1);
  add(tail, 0.08, 0.08, 0.6, bone, 0, 0, -0.3, 0.3);
  const limb = (parent, x, z, len, forward) => {
    const sh = pivot(parent, x, 0, z);
    const up = add(sh, 0.13, len, 0.13, skin, 0, -len / 2, 0);
    up.userData.part = forward ? 'arm' : 'leg';
    const elbow = pivot(sh, 0, -len, 0);
    const lo = add(elbow, 0.11, len * 0.9, 0.11, skin, 0, -len * 0.45, 0);
    lo.userData.part = forward ? 'arm' : 'leg';
    const hand = pivot(elbow, 0, -len * 0.9, 0);
    for (let c = 0; c < 3; c++) add(hand, 0.03, 0.12, 0.03, bone, (c - 1) * 0.04, -0.03, 0.06, 1.2);
    return { sh, elbow, hand, meshes: [up, lo], claws: [] };
  };
  const armL = limb(chest, -0.3, 0, 0.36, true);
  const armR = limb(chest, 0.3, 0, 0.36, true);
  const legL = limb(hips, -0.28, 0, 0.3, false);
  const legR = limb(hips, 0.28, 0, 0.3, false);
  const rag = pivot(hips, 0, 0.15, 0);
  add(rag, 0.56, 0.2, 0.3, cloth, 0, 0, 0);
  return {
    type: 'crawler', quad: true, root, hips, spine, chest, neck, head, jaw, eyes, tail, strips: [rag], armL, armR,
    legs: [{ hip: legL.sh, knee: legL.elbow, meshes: legL.meshes }, { hip: legR.sh, knee: legR.elbow, meshes: legR.meshes }],
    mats: { skin, cloth, bone }, eyeMat, eyeColor: P.eye, skinColor: skin.color.getHex(), clothColor: cloth.color.getHex(),
    hitMeshes: [torso, head, ...armL.meshes, ...armR.meshes, ...legL.meshes, ...legR.meshes],
  };
}

// Bosses: big, ornate, readable at range. Same interface the boss fight drives.
export function buildBoss(kind) {
  const salt = kind === 'saltback';
  const hide = enemyMat(salt ? 0xb3aec4 : 0x3a2d52);
  const hide2 = enemyMat(salt ? 0x7d7896 : 0x2a2040);
  const accentHex = salt ? 0x5de0ff : 0xff4fd8;
  const accent = new THREE.MeshLambertMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.8 });
  const gold = enemyMat(0xc99a3a, { emissive: 0x3a2a08 });
  const bone = enemyMat(0xe6dcc4);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0x552a14 });
  const eyeMat = glow(salt ? 0x5dffe0 : 0x9dff5a);
  const root = new THREE.Group();
  const body = pivot(root, 0, 1.5, 0);
  const hitMeshes = [];
  const torso = add(body, 2.6, 1.9, 1.7, hide, 0, 0.95, 0);
  torso.userData.part = 'body';
  hitMeshes.push(torso);
  // ornate collar and crown
  add(body, 2.9, 0.28, 1.9, gold, 0, 1.85, 0);
  const head = add(body, 1.0, 0.85, 1.0, hide2, 0, 2.2, 0.6);
  head.userData.part = 'body';
  hitMeshes.push(head);
  for (const sx of [-1, 1]) add(head, 0.22, 0.12, 0.03, eyeMat, sx * 0.24, 0.06, 0.51);
  add(head, 0.76, 0.16, 0.05, bone, 0, -0.24, 0.51);
  if (salt) {
    for (const sx of [-1, 1]) {
      const horn = add(head, 0.18, 0.9, 0.18, bone, sx * 0.55, 0.55, -0.1, -0.4, 0, sx * -0.6);
      add(horn, 0.14, 0.4, 0.14, accent, 0, 0.55, 0, -0.5, 0, 0);
    }
    for (let i = 0; i < 12; i++) {
      const c = add(body, 0.22 + Math.random() * 0.3, 0.5 + Math.random() * 0.8, 0.22 + Math.random() * 0.3, i % 3 ? hide : accent, (Math.random() - 0.5) * 2.4, 1.9 + Math.random() * 0.4, -0.2 - Math.random() * 0.7);
      c.rotation.set(Math.random() - 0.5, Math.random(), Math.random() - 0.5);
    }
  } else {
    // antler crown and robe skirt for Thornmother
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * 2.2;
      add(head, 0.08, 0.9, 0.08, bone, Math.sin(a) * 0.5, 0.75, -0.1, 0, 0, a * 0.6);
    }
    const robe = enemyMat(0x241a36);
    add(root, 2.4, 1.3, 1.8, robe, 0, 0.7, 0);
    const cone = new THREE.ConeGeometry(0.16, 0.9, 5);
    for (let i = 0; i < 16; i++) {
      const t = new THREE.Mesh(cone, accent);
      t.position.set((Math.random() - 0.5) * 2.4, 1.1 + Math.random() * 0.9, -0.4 - Math.random() * 0.6);
      t.rotation.set(-0.9 + Math.random() * 0.5, 0, (Math.random() - 0.5) * 1.2);
      body.add(t);
    }
  }
  const arms = [];
  for (const side of [-1, 1]) {
    const sh = pivot(body, side * 1.55, 1.6, 0.1);
    add(sh, 1.0, 0.5, 1.0, gold, 0, 0.15, 0); // pauldron
    const arm = add(sh, 0.66, 2.1, 0.72, hide2, 0, -0.95, 0);
    arm.userData.part = 'body';
    add(sh, 0.78, 0.45, 0.85, hide, 0, -2.0, 0.1);
    for (let c = 0; c < 3; c++) add(sh, 0.1, 0.5, 0.1, bone, (c - 1) * 0.22, -2.35, 0.35, 0.5);
    arms.push(sh);
    hitMeshes.push(arm);
  }
  const legs = [];
  for (const side of [-1, 1]) {
    const hip = pivot(root, side * 0.72, 1.5, 0);
    const leg = add(hip, 0.9, 1.5, 1.0, hide2, 0, -0.75, 0);
    leg.userData.part = 'body';
    legs.push(hip);
    hitMeshes.push(leg);
  }
  const cores = [];
  const plates = [];
  for (const dir of [1, -1]) {
    const core = add(body, 1.0, 0.9, 0.5, coreMat, 0, 0.95, dir * 0.75);
    core.userData.part = 'core';
    cores.push(core);
    hitMeshes.push(core);
    const hinge = pivot(body, 0, 1.65, dir * 0.9);
    const plate = add(hinge, 1.55, 1.35, 0.24, hide, 0, -0.67, 0);
    add(hinge, 1.2, 0.08, 0.26, gold, 0, -0.2, 0);
    add(hinge, 0.12, 0.9, 0.26, accent, 0, -0.67, dir * 0.01);
    plate.userData.part = 'body';
    hinge.userData.dir = dir;
    plates.push(hinge);
    hitMeshes.push(plate);
  }
  return { root, body, arms, legs, cores, plates, coreMat, hitMeshes, accent, accentHex, materials: [hide, hide2] };
}
