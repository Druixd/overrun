// Map data and the grid builder. Maps are rectangles in cell coordinates so
// they stay readable and testable. One cell = CELL metres. Cells carry a
// floor height. Every raised deck has two stair approaches for walkers.

import { createRng } from './rng.js';

export const CELL = 2;
export const WALL_H = 7;
export const FLOOR = 0;
export const WALL = 1;
export const COVER = 2; // solid cover and landmark footprints
export const DOOR = 3; // solid until bought
export const PROP = 4; // solid cell under a machine (crate, Forge, altar)
export const COVER_H = 1.2;
export const PROP_H = 2.3;

const MAP_BASES = {
  saltworks: {
    id: 'saltworks',
    name: 'The Saltworks',
    w: 44,
    h: 34,
    palette: { floor: '#34373b', wall: '#4f5459', cover: '#7a5c3a', fog: '#0a0f15', keyA: '#39d0ff', keyB: '#ff9a2e', keyC: '#b04cff', keyD: '#ff4a3a' },
    rooms: [
      { id: 'yard', name: 'Loading Yard', x: 1, z: 1, w: 14, d: 16 },
      { id: 'hall', name: 'Brine Hall', x: 16, z: 1, w: 27, d: 10 },
      { id: 'pump', name: 'Pump Room', x: 16, z: 12, w: 27, d: 21 },
      { id: 'shed', name: 'Salt Shed', x: 1, z: 18, w: 14, d: 15 },
    ],
    doors: [
      { id: 1, x: 15, z: 5, w: 1, d: 2, cost: 750, label: 'Brine Hall' },
      { id: 2, x: 7, z: 17, w: 2, d: 1, cost: 750, label: 'Salt Shed' },
      { id: 3, x: 24, z: 11, w: 2, d: 1, cost: 1000, label: 'Pump Room' },
      { id: 4, x: 36, z: 11, w: 2, d: 1, cost: 1250, label: 'Pump Room' },
      { id: 5, x: 15, z: 25, w: 1, d: 2, cost: 1000, label: 'Pump Room' },
    ],
    landmarks: [{ kind: 'tank', x: 28, z: 21, w: 3, d: 3 }, { kind: 'containers', x: 3, z: 6, w: 3, d: 2 }],
    pads: [[8, 12], [35, 14], [8, 31]],
    vents: [[7, 4], [7, 14], [24, 3], [34, 8], [22, 18], [36, 24], [26, 30], [10, 30], [6, 22]],
    // window barricades the horde tears through (wall cells), floor grates they crawl out of
    windows: [[0, 13], [14, 0], [24, 0], [36, 0], [43, 8], [43, 21], [43, 29], [27, 33], [40, 33], [0, 19], [0, 27], [13, 33]],
    grates: [[9, 4], [30, 3], [22, 22], [36, 22], [13, 23]],
    gunSlots: [[0, 9], [28, 0], [43, 25], [35, 33], [0, 22], [43, 5]],
    perkSlots: [[0, 4], [20, 0], [43, 18], [10, 33]],
    crateSlots: [[12, 13], [38, 2], [24, 31], [6, 25]],
    station: [18, 30],
    lockerSlots: [[0, 7], [43, 31]],
    altar: [31, 9],
    start: [6, 10],
    startRoom: 'yard',
    arena: 'pan',
    boss: 'saltback',
  },
  glasshouse: {
    id: 'glasshouse',
    name: 'The Glasshouse',
    w: 44,
    h: 36,
    palette: { floor: '#2c3630', wall: '#45524b', cover: '#58703a', fog: '#08110d', keyA: '#5dff9c', keyB: '#ff4fd8', keyC: '#ffd24f', keyD: '#39d0ff' },
    rooms: [
      { id: 'atrium', name: 'Atrium', x: 15, z: 12, w: 14, d: 13 },
      { id: 'palm', name: 'Palm Wing', x: 1, z: 1, w: 13, d: 34 },
      { id: 'vault', name: 'Seed Vault', x: 15, z: 1, w: 28, d: 10 },
      { id: 'shed', name: 'Potting Shed', x: 30, z: 12, w: 13, d: 23 },
      { id: 'frames', name: 'Cold Frames', x: 15, z: 27, w: 14, d: 8 },
    ],
    doors: [
      { id: 1, x: 14, z: 18, w: 1, d: 2, cost: 750, label: 'Palm Wing' },
      { id: 2, x: 29, z: 18, w: 1, d: 2, cost: 1000, label: 'Potting Shed' },
      { id: 3, x: 21, z: 11, w: 2, d: 1, cost: 1000, label: 'Seed Vault' },
      { id: 4, x: 21, z: 25, w: 2, d: 2, cost: 1000, label: 'Cold Frames' },
      { id: 5, x: 14, z: 4, w: 1, d: 2, cost: 1250, label: 'Seed Vault' },
      { id: 6, x: 36, z: 11, w: 2, d: 1, cost: 1250, label: 'Potting Shed' },
      { id: 7, x: 29, z: 30, w: 1, d: 2, cost: 1250, label: 'Potting Shed' },
    ],
    landmarks: [{ kind: 'tree', x: 21, z: 16, w: 2, d: 2 }],
    pads: [[6, 22], [22, 32], [36, 20]],
    vents: [[6, 8], [6, 28], [18, 19], [25, 18], [26, 2], [40, 5], [34, 19], [39, 31], [22, 30]],
    windows: [[0, 3], [0, 30], [7, 0], [18, 0], [30, 0], [40, 0], [43, 6], [43, 16], [43, 26], [33, 35], [16, 35], [22, 35]],
    grates: [[18, 14], [25, 22], [6, 11], [25, 8], [35, 24], [19, 33]],
    gunSlots: [[15, 25], [26, 25], [0, 10], [24, 0], [43, 22], [20, 35]],
    perkSlots: [[0, 24], [33, 0], [43, 30], [36, 35]],
    crateSlots: [[27, 15], [8, 30], [41, 32], [27, 8]],
    station: [40, 8],
    lockerSlots: [[24, 25], [43, 19]],
    altar: [36, 27],
    start: [19, 20],
    startRoom: 'atrium',
    arena: 'pit',
    boss: 'thornmother',
  },
};

const STEP_RISE = 0.8;

function deck(kind, x, z, w, d, levels, approaches) {
  const h = levels * STEP_RISE;
  const stairs = approaches.map(([side, offset]) => {
    const alongX = side === 'north' || side === 'south';
    const sign = side === 'north' || side === 'west' ? -1 : 1;
    return Array.from({ length: levels - 1 }, (_, step) => {
      const run = sign < 0 ? -1 - step : (alongX ? d : w) + step;
      return {
        kind: 'stair',
        x: x + (alongX ? offset : run), z: z + (alongX ? run : offset),
        w: alongX ? 2 : 1, d: alongX ? 1 : 2, h: (levels - step - 1) * STEP_RISE,
      };
    });
  });
  return { kind, x, z, w, d, h, stairs };
}

const cover = (kind, x, z, w, d) => ({ kind, x, z, w, d });
const ROUTES = {
  saltworks: [
    {
      decks: [
        deck('dock', 2, 1, 10, 2, 2, [['east', 0], ['south', 4]]),
        deck('catwalk', 19, 5, 18, 2, 3, [['west', 0], ['east', 0]]),
        deck('mezzanine', 36, 13, 5, 5, 3, [['west', 2], ['south', 2]]),
        deck('ledge', 2, 28, 5, 4, 2, [['north', 1], ['east', 1]]),
      ],
      coverGroups: [
        cover('cargo', 9, 8, 4, 1), cover('cargo', 3, 12, 3, 1),
        cover('cargo', 22, 2, 4, 1), cover('machinery', 29, 8, 5, 1),
        cover('machinery', 20, 17, 1, 5), cover('machinery', 33, 26, 5, 1),
        cover('cargo', 4, 20, 4, 1), cover('cargo', 10, 23, 1, 5),
      ],
    },
    {
      decks: [
        deck('dock', 11, 8, 3, 5, 2, [['north', 0], ['west', 2]]),
        deck('catwalk', 24, 6, 5, 3, 3, [['north', 0], ['east', 1]]),
        deck('mezzanine', 18, 24, 5, 5, 3, [['north', 1], ['east', 2]]),
        deck('ledge', 9, 20, 4, 4, 2, [['west', 0], ['south', 0]]),
      ],
      coverGroups: [
        cover('cargo', 7, 5, 1, 4), cover('cargo', 9, 13, 3, 1),
        cover('machinery', 19, 3, 1, 4), cover('cargo', 33, 7, 5, 1),
        cover('machinery', 25, 16, 6, 1), cover('machinery', 37, 24, 1, 5),
        cover('cargo', 3, 24, 1, 5), cover('cargo', 8, 29, 4, 1),
      ],
    },
  ],
  glasshouse: [
    {
      decks: [
        deck('balcony', 16, 23, 5, 2, 2, [['north', 0], ['east', 0]]),
        deck('ledge', 4, 14, 5, 5, 3, [['west', 2], ['south', 2]]),
        deck('catwalk', 22, 3, 6, 4, 2, [['west', 2], ['east', 2]]),
        deck('catwalk', 33, 15, 6, 2, 3, [['west', 0], ['east', 0]]),
        deck('ledge', 24, 31, 5, 4, 2, [['west', 1], ['north', 2]]),
      ],
      coverGroups: [
        cover('planter', 17, 15, 1, 4), cover('planter', 25, 14, 4, 1),
        cover('planter', 3, 4, 1, 6), cover('planter', 10, 26, 1, 6),
        cover('bench', 17, 4, 5, 1), cover('bench', 30, 7, 7, 1),
        cover('bench', 32, 22, 6, 1), cover('bench', 37, 30, 5, 1),
        cover('bench', 17, 29, 4, 1),
      ],
    },
    {
      decks: [
        deck('balcony', 24, 19, 4, 3, 2, [['west', 1], ['south', 2]]),
        deck('ledge', 7, 23, 5, 5, 3, [['west', 1], ['north', 2]]),
        deck('catwalk', 34, 6, 6, 3, 2, [['north', 2], ['west', 0]]),
        deck('catwalk', 37, 26, 5, 4, 3, [['north', 1], ['south', 0]]),
        deck('ledge', 16, 28, 5, 4, 2, [['east', 0], ['south', 0]]),
      ],
      coverGroups: [
        cover('planter', 16, 16, 4, 1), cover('planter', 20, 22, 1, 3),
        cover('planter', 8, 4, 1, 6), cover('planter', 3, 20, 1, 6),
        cover('bench', 17, 4, 1, 5), cover('bench', 22, 8, 3, 1),
        cover('bench', 33, 18, 1, 5), cover('bench', 38, 19, 3, 1),
        cover('bench', 24, 29, 3, 1), cover('bench', 25, 33, 3, 1),
      ],
    },
  ],
};

function footprint({ x, z, w, d }) {
  const cells = [];
  for (let dz = 0; dz < d; dz++) {
    for (let dx = 0; dx < w; dx++) cells.push([x + dx, z + dz]);
  }
  return cells;
}

export const MAP_VARIANTS = Object.fromEntries(Object.entries(MAP_BASES).map(([id, base]) => [
  id,
  ROUTES[id].map(({ decks, coverGroups }) => ({
    ...base,
    decks,
    platforms: decks.flatMap(({ stairs, ...top }) => [top, ...stairs.flat()]),
    coverGroups,
    cover: coverGroups.flatMap(footprint),
  })),
]));
export const MAPS = Object.fromEntries(Object.entries(MAP_VARIANTS).map(([id, [first]]) => [id, first]));

export function selectMap(id, geometrySeed, visit = 0) {
  const layouts = MAP_VARIANTS[id];
  return layouts[((geometrySeed % layouts.length) + visit) % layouts.length];
}

const WING_NAMES = {
  saltworks: ['Intake', 'Railhead', 'Settling Beds', 'Screening', 'Despatch', 'Washdown', 'Concentrators', 'Filter Bank', 'Dry Stores', 'Outfall'],
  glasshouse: ['Reception', 'Orchid House', 'Nursery', 'Fernery', 'Conservatory', 'Propagation', 'Rain House', 'Quarantine', 'Research', 'Overwintering'],
};

export function buildRunMap(id, geometrySeed, visit = 0) {
  const base = selectMap(id, geometrySeed, visit);
  const rng = createRng(geometrySeed);
  const { w, h } = base;
  const columns = 5;
  const xStep = w + 1;
  const zStep = h + 1;
  const names = WING_NAMES[id];
  const routeOrder = rng.shuffle(names.map((_, index) => index % MAP_VARIANTS[id].length));
  const def = {
    ...base, w: columns * xStep - 1, h: 2 * zStep - 1,
    wings: [], rooms: [], doors: [], decks: [], platforms: [], cover: [], coverGroups: [],
    landmarks: [], passages: [], pads: [], vents: [], windows: [], grates: [],
    gunSlots: [], perkSlots: [], lockerSlots: [], crateSlots: [],
  };

  for (const [index, name] of names.entries()) {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const wing = { name, x: col * xStep, z: row * zStep, w, d: h };
    def.wings.push(wing);
    const source = selectMap(id, geometrySeed + routeOrder[index], visit);
    const localGrid = buildGrid(source);
    const flipX = col % 2 !== 0;
    const flipZ = row !== 0;
    const point = ([x, z]) => [wing.x + (flipX ? w - 1 - x : x), wing.z + (flipZ ? h - 1 - z : z)];
    const rect = (r) => ({
      ...r,
      x: wing.x + (flipX ? w - r.x - r.w : r.x),
      z: wing.z + (flipZ ? h - r.z - r.d : r.z),
    });
    const roomId = (room) => `${index}:${room}`;
    def.rooms.push(...source.rooms.map((r) => ({ ...rect(r), id: roomId(r.id), name: `${r.name} · ${name}`, wing: index })));
    for (const door of source.doors) def.doors.push({ ...rect(door), id: def.doors.length + 1 });
    def.decks.push(...source.decks.map((deck) => ({ ...rect(deck), stairs: deck.stairs.map((route) => route.map(rect)) })));
    def.platforms.push(...source.platforms.map(rect));
    def.coverGroups.push(...source.coverGroups.map(rect));
    def.cover.push(...source.cover.map(point));
    def.landmarks.push(...source.landmarks.map(rect));
    for (const key of ['pads', 'lockerSlots']) def[key].push(...source[key].map(point));
    wing.perkSlots = source.perkSlots.map(point);
    def.perkSlots.push(...wing.perkSlots);
    for (const key of ['vents', 'windows', 'grates']) {
      // Keep at least one entrance of each available kind per room. The seed
      // decides which alternate entrances this run has.
      const byRoom = source.rooms.map(() => []);
      for (const [x, z] of source[key]) {
        const face = key === 'windows' ? wallFacing(localGrid, x, z) : null;
        const room = localGrid.roomAt[(z + (face?.dz ?? 0)) * w + x + (face?.dx ?? 0)];
        byRoom[room].push([x, z]);
      }
      for (const sites of byRoom) {
        def[key].push(...rng.shuffle(sites).slice(0, Math.ceil(sites.length / 2)).map(point));
      }
    }
    const crate = index === 0 ? source.crateSlots[0] : rng.pick(source.crateSlots);
    def.crateSlots.push(point(crate));
    if (index === 0) {
      def.start = point(source.start);
      def.startRoom = roomId(source.startRoom);
    }
    if (index === columns + 1) def.station = point(source.station);
    if (index === names.length - 1) def.altar = point(source.altar);
  }

  const grid = buildGrid(def);
  const reserved = new Set([...def.windows, ...def.perkSlots, ...def.lockerSlots].map(([x, z]) => cellIndex(grid, x, z)));
  const isGround = (x, z) => cellType(grid, x, z) === FLOOR && cellHeight(grid, x, z) === 0;
  const connect = (wing, next, east) => {
    const origin = east ? wing.z : wing.x;
    const span = east ? wing.d : wing.w;
    const edge = east ? wing.x + wing.w - 2 : wing.z + wing.d - 2;
    const place = (across, along) => east ? [across, along] : [along, across];
    const candidates = [];
    for (let at = origin + 2; at < origin + span - 3; at++) {
      // A passage must leave the walls beside it intact as well. Carving next
      // to a mounted item or window would give it a second floor neighbour.
      const clear = [edge + 1, edge + 3].every((across) =>
        [at - 1, at, at + 1, at + 2].every((along) =>
          !reserved.has(cellIndex(grid, ...place(across, along)))));
      if (!clear) continue;
      const open = [at, at + 1].every((along) => {
        const [ax, az] = place(edge, along);
        const [bx, bz] = place(edge + 4, along);
        return isGround(ax, az) && isGround(bx, bz);
      });
      if (open) candidates.push(at);
    }
    const at = rng.pick(candidates);
    if (at === undefined) throw new Error(`No connector from ${wing.name} to ${next.name}`);
    const [x, z] = place(edge + 2, at);
    const door = { id: def.doors.length + 1, x, z, w: east ? 1 : 2, d: east ? 2 : 1, cost: 350, label: `${wing.name} / ${next.name}` };
    def.doors.push(door);
    for (const c of [edge + 1, edge + 3]) {
      const [x, z] = place(c, at);
      def.passages.push({ x, z, w: door.w, d: door.d });
    }
  };
  for (const [i, wing] of def.wings.entries()) {
    if (i % columns < columns - 1) connect(wing, def.wings[i + 1], true);
    if (i < columns) connect(wing, def.wings[i + columns], false);
  }

  const linkedGrid = buildGrid(def);
  def.gunRoomSlots = def.rooms.map(() => []);
  for (let z = 0; z < def.h; z++) {
    for (let x = 0; x < def.w; x++) {
      if (cellType(linkedGrid, x, z) !== WALL || reserved.has(cellIndex(grid, x, z))) continue;
      const f = wallFacing(linkedGrid, x, z);
      if (!f || !isGround(x + f.dx, z + f.dz)) continue;
      const room = linkedGrid.roomAt[cellIndex(linkedGrid, x + f.dx, z + f.dz)];
      if (room >= 0) def.gunRoomSlots[room].push([x, z]);
    }
  }
  return def;
}

// Boss arenas. Each has its own shape, built around how its boss fights:
// the floor is the boss's; raised decks are yours. Decks keep you out of the
// charge and the slam rings, but hurled rocks still reach them, and the roar
// sends walkers up the stairs, so you can't stay up there for good.
// bossBounds (cells, inclusive) keeps the boss on its floor and off the stairs.
function arena(id, name, palette, shape) {
  const decks = shape.decks;
  return {
    id,
    name,
    w: 26,
    h: 26,
    palette,
    rooms: [{ id: 'arena', name, x: 1, z: 1, w: 24, d: 24 }],
    doors: [],
    decks,
    platforms: decks.flatMap(({ stairs, ...top }) => [top, ...stairs.flat()]),
    cover: [],
    landmarks: [],
    pads: shape.pads,
    vents: [],
    windows: shape.windows,
    grates: [],
    gunSlots: [],
    perkSlots: [],
    crateSlots: [],
    station: null,
    lockerSlots: [],
    altar: null,
    start: [12, 20],
    bossStart: [12, 7],
    bossBounds: shape.bossBounds,
    startRoom: 'arena',
  };
}

export const ARENAS = {
  // Saltback's pan: a sunken floor with a low salt terrace in the middle of
  // each wall and open corners with jump pads. The windows feed the corners,
  // so fresh bait walks out into the open floor.
  pan: arena('pan', 'The Evaporation Pan', { floor: '#47423c', wall: '#655d54', cover: '#655d54', fog: '#160b09', keyA: '#ff3b2e', keyB: '#ffb02e', keyC: '#ff3b2e', keyD: '#ffb02e' }, {
    decks: [
      deck('ledge', 1, 9, 3, 8, 2, [['east', 1], ['east', 5]]),
      deck('ledge', 22, 9, 3, 8, 2, [['west', 1], ['west', 5]]),
      deck('ledge', 9, 1, 8, 3, 2, [['south', 1], ['south', 5]]),
      deck('ledge', 9, 22, 8, 3, 2, [['north', 0], ['north', 6]]),
    ],
    pads: [[3, 3], [22, 3], [3, 22], [22, 22]],
    windows: [[0, 5], [0, 20], [25, 5], [25, 20], [5, 0], [20, 0]],
    bossBounds: { x0: 5, z0: 5, x1: 20, z1: 20 },
  }),
  // The Thornmother's pit: a long trench between two tall galleries. Her
  // charge reaches further, so the trench gives it room; the galleries look
  // down on her lanes, and pads on the trench floor get you back up.
  pit: arena('pit', 'The Compost Pit', { floor: '#2b2720', wall: '#463b2d', cover: '#463b2d', fog: '#0d0912', keyA: '#b04cff', keyB: '#5dff9c', keyC: '#b04cff', keyD: '#5dff9c' }, {
    decks: [
      deck('balcony', 1, 1, 4, 24, 3, [['east', 4], ['east', 18]]),
      deck('balcony', 21, 1, 4, 24, 3, [['west', 4], ['west', 18]]),
    ],
    pads: [[8, 3], [17, 3], [8, 23], [17, 23]],
    windows: [[7, 0], [12, 0], [18, 0], [7, 25], [12, 25], [18, 25]],
    bossBounds: { x0: 7, z0: 2, x1: 18, z1: 23 },
  }),
};

export function buildGrid(def) {
  const { w, h } = def;
  const n = w * h;
  const cells = new Uint8Array(n).fill(WALL);
  const doorAt = new Int16Array(n).fill(-1);
  const roomAt = new Int16Array(n).fill(-1);
  const heights = new Float32Array(n);
  const pad = new Uint8Array(n);
  const landmarkTops = new Float32Array(n);
  def.rooms.forEach((r, ri) => {
    for (let z = r.z; z < r.z + r.d; z++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        cells[z * w + x] = FLOOR;
        roomAt[z * w + x] = ri;
      }
    }
  });
  for (const p of def.passages || []) {
    for (const [x, z] of footprint(p)) cells[z * w + x] = FLOOR;
  }
  for (const p of def.platforms || []) {
    for (let z = p.z; z < p.z + p.d; z++) {
      for (let x = p.x; x < p.x + p.w; x++) {
        heights[z * w + x] = p.h;
      }
    }
  }
  for (const [x, z] of def.cover) cells[z * w + x] = COVER;
  for (const lm of def.landmarks || []) {
    const top = { tank: 9, containers: 5.8 }[lm.kind] ?? 0;
    for (const [x, z] of footprint(lm)) {
      cells[z * w + x] = COVER;
      landmarkTops[z * w + x] = top;
    }
  }
  for (const d of def.doors) {
    for (let z = d.z; z < d.z + d.d; z++) {
      for (let x = d.x; x < d.x + d.w; x++) {
        cells[z * w + x] = DOOR;
        doorAt[z * w + x] = d.id;
      }
    }
  }
  for (const [x, z] of def.pads || []) pad[z * w + x] = 1;
  const props = [];
  if (def.station) props.push(def.station);
  if (def.altar) props.push(def.altar);
  for (const c of def.crateSlots) props.push(c);
  for (const [x, z] of props) cells[z * w + x] = PROP;
  return { w, h, cells, doorAt, roomAt, heights, pad, landmarkTops, def };
}

export function cellIndex(grid, x, z) {
  return z * grid.w + x;
}

export function cellType(grid, x, z) {
  if (x < 0 || z < 0 || x >= grid.w || z >= grid.h) return WALL;
  return grid.cells[z * grid.w + x];
}

export function cellHeight(grid, x, z) {
  if (x < 0 || z < 0 || x >= grid.w || z >= grid.h) return 0;
  return grid.heights[z * grid.w + x];
}

// Height a ray or a body must clear to pass over a cell.
export function cellTop(grid, x, z) {
  const t = cellType(grid, x, z);
  const h = cellHeight(grid, x, z);
  if (t === WALL || t === DOOR) return Infinity;
  if (t === COVER) return grid.landmarkTops?.[z * grid.w + x] || h + COVER_H;
  if (t === PROP) return h + PROP_H;
  return h;
}

export function openDoor(grid, doorId) {
  for (let i = 0; i < grid.cells.length; i++) {
    if (grid.doorAt[i] === doorId) grid.cells[i] = FLOOR;
  }
}

// Which side of a wall cell an item faces: the single floor neighbour.
export function wallFacing(grid, x, z) {
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const open = dirs.filter(([dx, dz]) => cellType(grid, x + dx, z + dz) === FLOOR);
  return open.length === 1 ? { dx: open[0][0], dz: open[0][1] } : null;
}

export function roomAtWorld(def, worldX, worldZ) {
  const cx = Math.floor(worldX / CELL);
  const cz = Math.floor(worldZ / CELL);
  for (const r of def.rooms) {
    if (cx >= r.x - 1 && cx <= r.x + r.w && cz >= r.z - 1 && cz <= r.z + r.d) return r;
  }
  return def.rooms[0];
}

export function roomNameAt(def, worldX, worldZ) {
  return roomAtWorld(def, worldX, worldZ)?.name ?? 'the open';
}

export function cellCenter(x, z) {
  return { x: (x + 0.5) * CELL, z: (z + 0.5) * CELL };
}

// Seeded wall guns and perk machines. Expanded maps stock every room.
export function layoutRun(def, rng, wallGuns, perkIds, starterGuns = wallGuns) {
  const gunSlots = def.gunRoomSlots
    ? def.gunRoomSlots.map((slots) => rng.pick(slots)).filter(Boolean)
    : rng.shuffle(def.gunSlots).slice(0, wallGuns.length);
  const stock = [];
  if (wallGuns.length && def.gunRoomSlots) {
    const start = def.rooms.findIndex((room) => room.id === def.startRoom);
    while (stock.length < gunSlots.length) {
      const bag = rng.shuffle(wallGuns);
      const index = start - stock.length;
      if (index >= 0 && index < bag.length) {
        const affordable = bag.findIndex((gun) => starterGuns.includes(gun));
        if (affordable >= 0) [bag[index], bag[affordable]] = [bag[affordable], bag[index]];
      } else if (bag.length > 1 && bag[0] === stock.at(-1)) {
        [bag[0], bag[1]] = [bag[1], bag[0]];
      }
      stock.push(...bag);
    }
  } else {
    stock.push(...wallGuns);
  }
  const guns = stock.length ? gunSlots.map((slot, i) => ({ gun: stock[i], slot })) : [];
  const tonicSlots = def.wings
    ? def.wings.flatMap((wing) => rng.shuffle(wing.perkSlots).slice(0, perkIds.length))
    : rng.shuffle(def.perkSlots).slice(0, perkIds.length);
  const perks = perkIds.length ? tonicSlots.map((slot, i) => ({ perk: perkIds[i % perkIds.length], slot })) : [];
  // Keep the crate in the first wing initially so players can find it early.
  const crateIndex = !def.crateSlots.length ? -1 : def.wings ? 0 : rng.int(0, def.crateSlots.length - 1);
  return { guns, perks, crateIndex };
}

// Every place the horde can enter from. Windows sit on a wall and deliver
// zombies to the floor cell in front; grates and vents are floor cells.
export function spawnPoints(def) {
  const grid = buildGrid(def);
  const out = [];
  for (const [x, z] of def.windows || []) {
    const f = wallFacing(grid, x, z);
    if (!f) continue;
    const c = cellCenter(x + f.dx, z + f.dz);
    out.push({ kind: 'window', wx: x, wz: z, cx: x + f.dx, cz: z + f.dz, x: c.x, z: c.z, face: f });
  }
  for (const [x, z] of def.grates || []) out.push({ kind: 'grate', cx: x, cz: z, ...cellCenter(x, z) });
  for (const [x, z] of def.vents || []) out.push({ kind: 'vent', cx: x, cz: z, ...cellCenter(x, z) });
  return out;
}
