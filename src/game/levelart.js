// Level art for decks, stairs and cover. Everything here is merged per
// material or instanced, so draw calls stay flat as maps grow:
// - decks: one merged mesh per surface (top and side) per deck style
// - edges: one instanced mesh per edge strip type
// - cover: typed groups {kind, x, z, w, d}, merged per material
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CELL, WALL, COVER_H } from '../logic/maps.js';
import { crateTexture, deckTexture, deckSideTexture, hazardTexture, coverTexture } from './textures.js';
import { coverGroupsFor, edgeKind, stairUphill, cellRng } from './dressing.js';

const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const stdm = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.05, ...extra });
const basic = (color) => new THREE.MeshBasicMaterial({ color });

// A box with UVs in cells, so tiling textures keep their scale at any size.
// Side faces are anchored at the top edge, so a deck's fascia band always
// sits at its lip whatever its height.
export function cellBox(w, h, d) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  // face order: +x, -x, +y, -y, +z, -z; 4 vertices each
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      const u = (uv.getX(i) * dims[f][0]) / CELL;
      const side = f !== 2 && f !== 3;
      const vv = side ? 1 - ((1 - uv.getY(i)) * dims[f][1]) / CELL : (uv.getY(i) * dims[f][1]) / CELL;
      uv.setXY(i, u, vv);
    }
  }
  return geo;
}

// Keep only the faces of a box geometry whose material index passes `keep`.
function faces(geo, keep) {
  const out = geo.clone();
  const src = geo.index.array;
  const idx = [];
  for (const gr of geo.groups) if (keep(gr.materialIndex)) for (let i = gr.start; i < gr.start + gr.count; i++) idx.push(src[i]);
  out.setIndex(idx);
  out.clearGroups();
  return out;
}

function mergeInto(group, buckets, mats) {
  for (const [key, list] of Object.entries(buckets)) {
    if (!list.length) continue;
    const merged = mergeGeometries(list, false);
    list.forEach((g) => g.dispose());
    if (merged) group.add(new THREE.Mesh(merged, mats[key]));
  }
}

// ------------------------------------------------------------- decks & stairs
// Each deck kind has its own top and side, so what you stand on reads at a
// glance: grating over open framing for catwalks and balconies, planks for
// the mezzanine, concrete for docks and ledges, diamond plate for stairs.
const DECK_STYLE = {
  catwalk: { top: 'grate', side: 'truss', metal: 0.5 },
  balcony: { top: 'grate', side: 'truss', metal: 0.5 },
  mezzanine: { top: 'wood', side: 'truss', metal: 0.1 },
  dock: { top: 'concrete', side: 'concrete', metal: 0 },
  ledge: { top: 'concrete', side: 'concrete', metal: 0 },
  stair: { top: 'plate', side: 'stringer', metal: 0.55 },
};

export function buildDecks(group, def, grid) {
  const mats = {};
  const buckets = {};
  for (const p of def.platforms || []) {
    const st = DECK_STYLE[p.kind] || DECK_STYLE.dock;
    const tk = 'top:' + st.top;
    const sk = 'side:' + st.side;
    mats[tk] ||= stdm(0xffffff, { map: deckTexture(st.top), metalness: st.metal, roughness: 0.7 });
    mats[sk] ||= stdm(0xffffff, { map: deckSideTexture(st.side), metalness: st.metal * 0.6, roughness: 0.8 });
    const box = cellBox(p.w * CELL, p.h, p.d * CELL);
    box.translate((p.x + p.w / 2) * CELL, p.h / 2, (p.z + p.d / 2) * CELL);
    (buckets[tk] ||= []).push(faces(box, (m) => m === 2));
    (buckets[sk] ||= []).push(faces(box, (m) => m !== 2 && m !== 3));
    box.dispose();
  }
  mergeInto(group, buckets, mats);

  // Edge language, the same on every map:
  //   yellow nosing        - a step you can walk up or down
  //   amber/black band     - a drop
  const edges = { step: [], drop: [] };
  const stairs = [];
  const kindAt = new Map();
  for (const p of def.platforms || []) for (let z = p.z; z < p.z + p.d; z++) for (let x = p.x; x < p.x + p.w; x++) kindAt.set(z * def.w + x, p.kind);
  for (let z = 0; z < def.h; z++) {
    for (let x = 0; x < def.w; x++) {
      const i = z * def.w + x;
      const h = grid.heights[i];
      if (h <= 0 || grid.cells[i] === WALL) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = edgeKind(grid, x, z, dx, dz);
        if (k !== 'none') edges[k].push({ x, z, dx, dz, h });
      }
      if (kindAt.get(i) === 'stair') {
        const up = stairUphill(grid, x, z);
        if (up) stairs.push({ x, z, h, ...up });
      }
    }
  }
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const unit = new THREE.BoxGeometry(1, 1, 1);
  // a strip along each edge, either lying on the top at the lip or hanging on the face
  const strips = (list, mat, { width = 0, height, top = false, face = 0 }) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(unit, mat, list.length);
    list.forEach((e, n) => {
      const cx = (e.x + 0.5) * CELL;
      const cz = (e.z + 0.5) * CELL;
      if (top) {
        v.set(cx + e.dx * (CELL / 2 - width / 2), e.h + height / 2 + 0.004, cz + e.dz * (CELL / 2 - width / 2));
        sc.set(e.dx ? width : CELL, height, e.dz ? width : CELL);
      } else {
        v.set(cx + e.dx * (CELL / 2 + face / 2 + 0.006), e.h - height / 2, cz + e.dz * (CELL / 2 + face / 2 + 0.006));
        sc.set(e.dx ? face : CELL, height, e.dz ? face : CELL);
      }
      m4.compose(v, q.identity(), sc);
      im.setMatrixAt(n, m4);
    });
    group.add(im);
  };
  const yellow = basic(0xffd24f);
  const hazard = new THREE.MeshBasicMaterial({ map: hazardTexture() });
  strips(edges.step, yellow, { width: 0.14, height: 0.025, top: true });
  strips(edges.step, yellow, { height: 0.05, face: 0.02 });
  strips(edges.drop, basic(0xffb02e), { width: 0.06, height: 0.02, top: true });
  strips(edges.drop, hazard, { height: 0.24, face: 0.02 });

  // stairs: a painted chevron on each tread pointing uphill
  if (stairs.length) {
    const im = new THREE.InstancedMesh(unit, basic(0xcfc6a0), stairs.length * 2);
    const yawQ = new THREE.Quaternion();
    const armQ = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const local = new THREE.Vector3();
    let n = 0;
    for (const s of stairs) {
      yawQ.setFromAxisAngle(up, Math.atan2(s.dx, s.dz));
      for (const side of [-1, 1]) {
        // two arms meeting at the uphill end: a V pointing the way up
        armQ.setFromAxisAngle(up, (side * Math.PI) / 4);
        local.set(side * 0.19, 0, 0.12).applyQuaternion(yawQ);
        v.set((s.x + 0.5) * CELL + local.x, s.h + 0.012, (s.z + 0.5) * CELL + local.z);
        m4.compose(v, q.copy(yawQ).multiply(armQ), sc.set(0.1, 0.02, 0.55));
        im.setMatrixAt(n++, m4);
      }
    }
    group.add(im);
  }
  return { edges: { step: edges.step.length, drop: edges.drop.length }, stairs: stairs.length };
}

// ------------------------------------------------------------------- cover
// Cover fills its footprint up to COVER_H, so what you see is what stops
// bullets and what you can stand on: flat tops, no false gaps.
export function buildCover(group, def, grid, pal) {
  const groups = coverGroupsFor(def, grid);
  if (!groups.length) return { groups: 0 };
  const H = COVER_H;
  const base = new THREE.Color(pal.cover);
  const tint = (hex, k) => new THREE.Color(hex).lerp(base, k).getHex();
  const M = {
    crateA: lam(0xffffff, { map: crateTexture(pal.cover) }),
    crateB: lam(0xd8ccb8, { map: crateTexture(pal.cover) }),
    pallet: lam(0x4a3522),
    sack: lam(0xffffff, { map: coverTexture('sack', '#b8ad94') }),
    strap: lam(0x2a2620),
    drumA: stdm(tint(0x7a2e22, 0.15), { metalness: 0.5, roughness: 0.55 }),
    drumB: stdm(tint(0x2a4a6a, 0.15), { metalness: 0.5, roughness: 0.55 }),
    trough: lam(0xffffff, { map: coverTexture('cast', '#6a6862') }),
    rim: lam(0x86837a),
    soil: lam(0x2a1e14),
    leafA: lam(0x3f7a34),
    leafB: lam(0x5a9a3a),
    benchBody: lam(0xffffff, { map: coverTexture('plank', '#5e4630') }),
    benchTop: lam(0x3e2c1c),
    pot: lam(0xa0522d),
    housing: stdm(0xffffff, { map: coverTexture('panel', '#55606a'), metalness: 0.45, roughness: 0.55 }),
    plinth: stdm(0x23262b, { metalness: 0.4, roughness: 0.6 }),
    pipe: stdm(0x8a6a3a, { metalness: 0.7, roughness: 0.4 }),
    hazard: new THREE.MeshBasicMaterial({ map: hazardTexture() }),
    lampA: basic(0xffb02e),
    lampG: basic(0x6dff8a),
    gauge: basic(0xe8e2c8),
  };
  const buckets = {};
  const put = (key, geo, x, y, z, ry = 0, rx = 0, rz = 0) => {
    const g = geo.clone();
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    (buckets[key] ||= []).push(g);
  };
  const bx = (key, w, h, d, x, y, z, ry = 0) => put(key, new THREE.BoxGeometry(w, h, d), x, y, z, ry);
  const cbx = (key, w, h, d, x, y, z) => put(key, cellBox(w, h, d), x, y, z);
  const drum = new THREE.CylinderGeometry(0.42, 0.42, H - 0.14, 14);
  const drumRim = new THREE.TorusGeometry(0.42, 0.025, 4, 14);
  const pot = new THREE.CylinderGeometry(0.13, 0.09, 0.2, 10);

  for (const cg of groups) {
    const y0 = grid.heights[cg.z * def.w + cg.x] || 0;
    const W = cg.w * CELL;
    const D = cg.d * CELL;
    const ox = cg.x * CELL;
    const oz = cg.z * CELL;
    const cx = ox + W / 2;
    const cz = oz + D / 2;
    const rnd = cellRng(cg.x, cg.z, cg.w * 7 + cg.d);
    const eachCell = (fn) => {
      for (let j = 0; j < cg.d; j++) for (let i = 0; i < cg.w; i++) fn(ox + (i + 0.5) * CELL, oz + (j + 0.5) * CELL, cellRng(cg.x + i, cg.z + j, 3));
    };
    switch (cg.kind) {
      case 'cargo':
        // pallets of strapped sacks and drum clusters, one pallet per cell
        eachCell((x, z, r) => {
          bx('pallet', 1.86, 0.14, 1.86, x, y0 + 0.07, z, (r() - 0.5) * 0.12);
          const lh = H - 0.14;
          if (r() < 0.55) {
            cbx('sack', 1.76, lh, 1.76, x, y0 + 0.14 + lh / 2, z);
            for (const s of [-0.45, 0.45]) bx('strap', 0.07, lh + 0.02, 1.8, x + s, y0 + 0.14 + lh / 2, z);
          } else {
            const key = r() < 0.5 ? 'drumA' : 'drumB';
            for (const [ax, az] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) {
              put(key, drum, x + ax, y0 + 0.14 + lh / 2, z + az);
              put('strap', drumRim, x + ax, y0 + 0.14 + lh * 0.66, z + az, 0, Math.PI / 2);
            }
          }
        });
        break;
      case 'planter': {
        // a cast trough with a rim, dark soil and low leafy growth
        const th = H * 0.84;
        cbx('trough', W - 0.12, th, D - 0.12, cx, y0 + th / 2, cz);
        bx('rim', W - 0.04, 0.09, 0.14, cx, y0 + th + 0.045, oz + 0.09);
        bx('rim', W - 0.04, 0.09, 0.14, cx, y0 + th + 0.045, oz + D - 0.09);
        bx('rim', 0.14, 0.09, D - 0.04, ox + 0.09, y0 + th + 0.045, cz);
        bx('rim', 0.14, 0.09, D - 0.04, ox + W - 0.09, y0 + th + 0.045, cz);
        bx('soil', W - 0.3, 0.05, D - 0.3, cx, y0 + th + 0.02, cz);
        eachCell((x, z, r) => {
          const n = 3 + Math.floor(r() * 3);
          for (let k = 0; k < n; k++) {
            const px = x + (r() - 0.5) * 1.3;
            const pz = z + (r() - 0.5) * 1.3;
            for (let l = 0; l < 3; l++) {
              const len = 0.35 + r() * 0.3;
              put(r() < 0.5 ? 'leafA' : 'leafB', new THREE.BoxGeometry(0.22, 0.03, len), px, y0 + th + 0.12 + l * 0.05, pz, r() * Math.PI * 2, -0.5 - r() * 0.4);
            }
          }
        });
        break;
      }
      case 'bench':
        // potting bench: a closed cabinet front, a dark worktop, pots on top
        cbx('benchBody', W - 0.14, H - 0.08, D - 0.14, cx, y0 + (H - 0.08) / 2, cz);
        bx('benchTop', W, 0.08, D, cx, y0 + H - 0.04, cz);
        bx('benchTop', W - 0.1, 0.1, D - 0.1, cx, y0 + 0.05, cz);
        eachCell((x, z, r) => {
          const n = 1 + Math.floor(r() * 3);
          for (let k = 0; k < n; k++) put('pot', pot, x + (r() - 0.5) * 1.2, y0 + H + 0.1, z + (r() - 0.5) * 1.2);
        });
        break;
      case 'machinery': {
        // a riveted housing on a striped plinth, a motor along the top, a pipe
        // into the floor, a valve wheel, a gauge and a status lamp
        const hh = H * 0.74;
        const long = W >= D;
        bx('plinth', W - 0.04, 0.1, D - 0.04, cx, y0 + 0.05, cz);
        bx('hazard', W - 0.02, 0.06, D - 0.02, cx, y0 + 0.05, cz);
        cbx('housing', W - 0.18, hh, D - 0.18, cx, y0 + 0.1 + hh / 2, cz);
        const r = Math.max(0.06, Math.min(0.17, (H - hh - 0.1) / 2));
        const len = Math.max(0.6, (long ? W : D) - 0.7);
        put('housing', new THREE.CylinderGeometry(r, r, len, 14), cx, y0 + 0.1 + hh + r, cz, long ? 0 : Math.PI / 2, 0, Math.PI / 2);
        put('pipe', new THREE.CylinderGeometry(0.08, 0.08, H * 0.9, 10), ox + 0.2, y0 + H * 0.45, oz + 0.2);
        put('pipe', new THREE.TorusGeometry(0.16, 0.025, 6, 14), long ? cx + W * 0.25 : ox + 0.07, y0 + 0.1 + hh * 0.6, long ? oz + 0.07 : cz + D * 0.25, long ? 0 : Math.PI / 2);
        const face = long ? oz + 0.085 : ox + 0.085;
        put('gauge', new THREE.CylinderGeometry(0.07, 0.07, 0.02, 12), long ? cx - W * 0.2 : face, y0 + 0.1 + hh * 0.7, long ? face : cz - D * 0.2, 0, long ? Math.PI / 2 : 0, long ? 0 : Math.PI / 2);
        bx(rnd() < 0.5 ? 'lampA' : 'lampG', 0.08, 0.08, 0.08, cx, y0 + 0.1 + hh + 0.04, long ? oz + 0.2 : cz);
        break;
      }
      default:
        // crates: one big crate per cell, or a pair stacked to the same height
        eachCell((x, z, r) => {
          const key = r() < 0.5 ? 'crateA' : 'crateB';
          if (r() < 0.6) bx(key, 1.84, H, 1.84, x, y0 + H / 2, z, (r() - 0.5) * 0.12);
          else {
            const lo = H * 0.55;
            bx(key, 1.84, lo, 1.84, x, y0 + lo / 2, z, (r() - 0.5) * 0.08);
            bx(key === 'crateA' ? 'crateB' : 'crateA', 1.6, H - lo, 1.6, x + (r() - 0.5) * 0.15, y0 + lo + (H - lo) / 2, z + (r() - 0.5) * 0.15, (r() - 0.5) * 0.4);
          }
        });
    }
  }
  mergeInto(group, buckets, M);
  return { groups: groups.length };
}
