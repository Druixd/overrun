// Headless smoke test: real Three.js, a fake DOM, a scripted aim-bot.
// Setup once: pnpm add -D three@0.170.0   then: pnpm run smoke
import { store } from './fakedom.mjs';
import * as THREE from 'three';
const Q1 = new URL('../../', import.meta.url).href.slice(0, -1);
const { Game } = await import(Q1 + '/src/game/game.js');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.03, 200);
scene.add(camera);
const renderer = { render() {}, clear() {}, clearDepth() {}, autoClear: true, domElement: document.createElement('canvas') };
const game = new Game({ renderer, scene, camera });
const log = (...a) => console.log(...a);
let god = true;
const realDamage = game.damagePlayer.bind(game);
let dmgTaken = 0;
game.damagePlayer = (a, s) => { dmgTaken += a; if (god) { game.player.hp = game.player.stats.maxHp + 999; } realDamage(a, s); if (god) game.player.hp = game.player.stats.maxHp; };
let picks = 0;
function autoOverlay() {
  if (!game.hud.overlayOpen) return;
  const h = game.hud.handlers;
  if (h.pick) { picks++; h.pick('0'); }
  else if (h.forge) h.forge('0');
}
function aim() {
  const p = game.player; const inp = game.input; inp.locked = true;
  let target = null; let best = 1e9;
  for (const z of game.horde.list) if (z.state === 'walk' || z.state === 'enter') { const d = Math.hypot(z.x - p.x, z.z - p.z); if (d < best) { best = d; target = { x: z.x, z: z.z, y: z.y + (z.crawling ? 0.4 : 1.1) }; } }
  const bf = game.bossFight;
  if (bf && bf.boss.state !== 'dead' && (!target || best > 4 || bf.boss.state === 'staggered')) target = { x: bf.boss.x, z: bf.boss.z, y: 1.8 };
  if (target) {
    const dx = target.x - p.x; const dz = target.z - p.z;
    p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(target.y - (p.y + 1.65), Math.hypot(dx, dz));
    inp.mouse.buttons[0] = true; inp.mouse.clicked[0] = true;
  } else inp.mouse.buttons[0] = false;
  if (Math.random() < 0.02) inp.pressed.add('KeyR');
}
function run(seconds, extra) {
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) { aim(); if (extra) extra(i); autoOverlay(); game.frame(1 / 60); }
}
log('title overlay open:', game.hud.overlayOpen, 'phase', game.phase);
game.startRun('daily');
log('run started; overlayOpen', game.hud.overlayOpen, 'map', game.mapId, 'guns', game.player.guns.map(g => g.id));
run(40);
log('after 40s: round', game.round, 'state', game.roundState, 'kills', game.stats.kills, 'points', game.points, 'level', game.level, 'picks', picks, 'alive', game.horde.aliveCount, 'toSpawn', game.toSpawn);
// economy: buy everything
game.points += 60000;
for (const d of game.world.doors) game.use({ kind: 'door', door: d });
log('doors open:', game.world.doors.map(d => d.open));
for (const g of game.world.gunWalls) game.use({ kind: 'gun', g });
log('guns:', game.player.guns.map(g => g.id), 'slot', game.player.slot);
for (const k of game.world.perks) { game.use({ kind: 'perk', k }); game.use({ kind: 'perk', k }); }
log('perks:', JSON.stringify(game.perks), 'maxHp', game.player.stats.maxHp);
game.use({ kind: 'crate' }); run(2.5); log('crate state', game.crateState.state, game.crateState.gun);
if (game.crateState.state === 'offer') { game.use({ kind: 'crate' }); log('took crate gun:', game.player.guns.map(g => g.id)); }
game.use({ kind: 'forge' }); autoOverlay(); log('forged gun:', game.player.gun.id, game.player.gun.cards, game.player.gun.element, 'mag', game.player.gun.mag, game.player.gun.stats.mag);
game.use({ kind: 'forge' }); autoOverlay(); log('forged twice:', game.player.gun.cards, game.player.gun.element);
log('sheet ok:', game.sheetHtml().length > 300);
// movement: sprint, slide, jump, double jump
{ const inp = game.input; const evs = [];
  const orig = game.player.handleMoveEvents.bind(game.player); game.player.handleMoveEvents = (e) => { evs.push(...e); orig(e); };
  for (let i = 0; i < 240; i++) { inp.keys.add('KeyW'); inp.keys.add('ShiftLeft'); if (i === 80) { inp.pressed.add('ControlLeft'); inp.keys.add('ControlLeft'); } if (i === 100) inp.pressed.add('Space'); if (i === 125) inp.pressed.add('Space'); if (i === 101) inp.keys.delete('ControlLeft'); game.frame(1/60); }
  inp.keys.clear(); game.player.handleMoveEvents = orig;
  log('movement events:', [...new Set(evs)].join(','), 'pos', game.player.x.toFixed(1), game.player.y.toFixed(2), game.player.z.toFixed(1)); }
// windows: break one and rebuild it
{ const w = game.world.windows[0]; game.world.setBoards(w, 1); for (let i = 0; i < 60; i++) game.rebuild(w, 1/30); log('window boards after rebuild:', w.count); }
// events: force each
for (const type of ['supply', 'surge', 'elite']) { game.fireEvent({ type, at: 0, fired: false }); }
run(3); log('drops', game.drops.length, 'surge', game.surgeT.toFixed(1), 'brutes', game.horde.list.filter(z => z.type === 'brute').length);
log('entries seen:', [...new Set(game.horde.list.map(z => z.entry.kind))].join(','));
// play to altar
let guard = 0;
while (!(game.world.altar && game.world.altar.active) && guard++ < 120) run(1);
if (!game.world.altar.active) { game.mapRounds = 3; game.world.setAltarActive(true); log('(forced the altar awake; the bot is slow)'); }
log('altar active at round', game.round, 'mapRounds', game.mapRounds, 'director', JSON.stringify(game.director.active.map(c => c.id)), 'kills', game.stats.kills);
game.use({ kind: 'altar' });
run(1.5);
log('boss fight:', !!game.bossFight, game.bossFight && game.bossFight.name, 'hp', game.bossFight && Math.round(game.bossFight.boss.hp), 'horde', game.horde.aliveCount);
const states = new Set();
guard = 0;
while (game.bossFight && game.bossFight.boss.state !== 'dead' && guard++ < 240) run(1, () => states.add(game.bossFight && game.bossFight.boss.state));
log('boss states seen', [...states], 'staggers', game.stats.staggers, 'charges', game.bossFight && game.bossFight.boss.stats.charges, 'boss state', game.bossFight && game.bossFight.boss.state, 'hp', game.bossFight && Math.round(game.bossFight.boss.hp));
run(6);
log('after boss: map', game.mapId, 'mapIndex', game.mapIndex, 'tier', game.tier, 'mapsCleared', game.stats.mapsCleared, 'roundState', game.roundState, 'round', game.round, 'bossFight', !!game.bossFight, 'unlocks', game.profile.unlocks);
run(30);
log('map2 30s: round', game.round, 'kills', game.stats.kills, 'alive', game.horde.aliveCount, 'build', JSON.stringify(game.buildOwned));
// undertow
game.buildOwned.undertow = 1; game.build.ability = 1; game.input.pressed.add('KeyQ'); game.frame(1 / 60); log('wells', game.wells.length); run(3); log('wells after', game.wells.length);
// die
god = false; game.player.hp = 1; realDamage(50, { x: game.player.x + 1, z: game.player.z });
log('phase', game.phase, 'overlay', game.hud.overlayOpen, 'profile', store.get('overrun.profile.v1'));
// practice both builds
for (const b of ['close', 'pierce']) {
  game.startRun('practice', b); god = true;
  run(2);
  log('practice', b, 'boss', !!game.bossFight, 'guns', game.player.guns.map(g => `${g.id}:${g.cards}:${g.element}`), 'horde', game.horde.aliveCount);
  // a Rattler thrown in the arena: the boss should line up on it
  { const T = game.toys; T.sel = 'lure'; const lures = T.inv.lure; game.input.pressed.add('KeyG'); game.frame(1 / 60);
    const foc = new Set(); run(6, () => game.bossFight && foc.add(game.bossFight.boss.focus));
    log('  rattler thrown', lures, '->', T.inv.lure, 'boss focus seen', [...foc].join(','));
    if (T.inv.lure !== lures - 1) throw new Error('lure throw failed'); }
  const st = new Set(); guard = 0;
  while (game.bossFight && game.bossFight.boss.state !== 'dead' && guard++ < 200) run(1, () => st.add(game.bossFight.boss.state));
  log('  ammo', game.player.guns.map(g => g.mag + '/' + g.reserve).join(' '), 'bossHp', game.bossFight && Math.round(game.bossFight.boss.hp));
  log('  states', [...st], 'staggers', game.stats.staggers, 'phase', game.phase, 'dmgTaken', Math.round(dmgTaken));
  run(4);
  log('  after: phase', game.phase, 'overlay', game.hud.overlayOpen);
}
game.quitToTitle(); log('title again', game.phase, game.hud.overlayOpen);
game.startRun('free'); run(20); log('free run round', game.round, 'map', game.mapId, 'kills', game.stats.kills);

// recoil: the viewmodel must visibly move while firing
{ const g = game; g.startRun('free'); for (let i = 0; i < 30; i++) g.frame(1/60);
  g.player.giveGun('wasp'); for (let i = 0; i < 30; i++) g.frame(1/60);
  const vm = g.player.vm; let maxRot = 0, maxZ = 0; const rest = { r: vm.holder.rotation.x, z: vm.holder.position.z };
  for (let i = 0; i < 40; i++) { g.input.locked = true; g.input.mouse.buttons[0] = true; g.input.mouse.clicked[0] = true; g.frame(1/60); if (g.hud.overlayOpen) g.hud.closeOverlay();
    maxRot = Math.max(maxRot, vm.holder.rotation.x - rest.r); maxZ = Math.max(maxZ, vm.holder.position.z - rest.z); }
  g.input.mouse.buttons[0] = false;
  log('recoil while firing: pitch', maxRot.toFixed(3), 'rad, kick', maxZ.toFixed(3), 'm', maxRot > 0.05 && maxZ > 0.02 ? 'OK' : 'TOO SMALL');
  if (!(maxRot > 0.05 && maxZ > 0.02)) throw new Error('viewmodel did not move while firing');
}
// supply drop: falls, lands, draws a crowd, opens with a hold, refills ammo
{ const g = game; const before = g.horde.list.length; g.player.gun.reserve = 0;
  g.fireEvent({ type: 'supply', at: 0, fired: false });
  const d = g.drops[g.drops.length - 1];
  for (let i = 0; i < 60 * 6 && d.state === 'falling'; i++) { g.frame(1/60); if (g.hud.overlayOpen) g.hud.closeOverlay(); }
  const crowd = g.horde.list.length - before;
  for (let i = 0; i < 90; i++) if (d.holdOpen(1/60)) g.collectDrop();
  log('supply drop:', d.state, 'crowd', crowd, 'reserve after', g.player.gun.reserve);
  if (d.state !== 'opened' || g.player.gun.reserve === 0) throw new Error('supply drop did not open');
}
// combat toys: a cooked Shrapnel Can, the locker, a Tripwire, a Sentry Post, power-ups, Hush, the dash, Scatter
{ const g = game; g.startRun('free'); god = true;
  const step = (n) => { for (let i = 0; i < n; i++) { g.frame(1 / 60); if (g.hud.overlayOpen) g.hud.closeOverlay(); } };
  step(180);
  const T = g.toys; const inp = g.input; inp.mouse.buttons[0] = false;
  T.sel = 'frag'; const cans = T.inv.frag;
  inp.pressed.add('KeyG'); inp.keys.add('KeyG');
  for (let i = 0; i < 30; i++) g.frame(1 / 60);
  const aiming = T.aiming; const arcShown = T.arc.visible;
  inp.keys.delete('KeyG'); g.frame(1 / 60);
  const flying = T.list.projectiles.length;
  let blasts = 0; const fb = T.fragBlast.bind(T); T.fragBlast = (pos) => { blasts++; fb(pos); };
  step(180);
  log('frag: aimed', aiming, 'arc', arcShown, 'flying', flying, 'blasts', blasts, 'cans', cans, '->', T.inv.frag);
  if (!aiming || !arcShown || flying !== 1 || blasts !== 1 || T.inv.frag !== cans - 1) throw new Error('frag throw failed');
  // cooked too long: it goes off in your hand
  T.inv.frag = 2; inp.pressed.add('KeyG'); inp.keys.add('KeyG'); const hurt0 = dmgTaken;
  for (let i = 0; i < 160; i++) g.frame(1 / 60);
  inp.keys.delete('KeyG'); g.frame(1 / 60);
  log('cooked in hand: cans', T.inv.frag, 'damage', dmgTaken - hurt0, 'blasts', blasts);
  if (T.inv.frag !== 1 || dmgTaken <= hurt0) throw new Error('cook-off failed');
  // locker: buy a Tripwire and a Sentry Post
  g.points += 20000; T.openLocker(); const h = g.hud.handlers; h.buy('mine'); g.hud.handlers.buy('turret'); g.hud.handlers.buy('fire'); g.hud.handlers.close();
  log('locker bought:', JSON.stringify(T.inv));
  if (T.inv.mine !== 1 || T.inv.turret !== 1 || T.inv.fire !== 1) throw new Error('locker purchase failed');
  // place both
  inp.pressed.add('KeyB'); g.frame(1 / 60);
  if (T.list.mines.length !== 1) throw new Error('placing the tripwire failed');
  const mine = T.list.mines[0].m;
  const zb = g.horde.spawn('walker', { kind: 'ground', x: mine.x + 4, z: mine.z }, { hp: 5000, speed: 0.4 });
  step(150);
  if (zb.state === 'walk') { zb.x = mine.x; zb.z = mine.z; }
  step(30);
  log('tripwire: armed', mine.armed, 'spent', mine.spent, 'mines left', T.list.mines.length, 'zombie hp', Math.round(zb.hp));
  if (!mine.spent || zb.hp >= 5000) throw new Error('tripwire did not trip');
  g.horde.kill(zb, { noReward: true });
  g.player.yaw += Math.PI; inp.pressed.add('KeyN'); g.frame(1 / 60);
  log('placed: turrets', T.list.turrets.length);
  if (T.list.turrets.length !== 1) throw new Error('placing the sentry failed');
  const tur = T.list.turrets[0].t;
  const ammo0 = tur.ammo;
  for (let k = 0; k < 4; k++) g.horde.spawn('walker', { kind: 'ground', x: tur.x + 6 + k, z: tur.z }, { hp: 300, speed: 1.2 });
  step(240);
  log('sentry: ammo', ammo0, '->', tur.ammo, 'hp', tur.hp);
  if (tur.ammo >= ammo0) throw new Error('sentry never fired');
  // power-ups: forced through the kill roll, then each one collected
  // a Sentry kill can roll a natural drop; clear it so the forced one is counted alone
  for (const pk of T.list.pickups) g.scene.remove(pk.mesh);
  T.list.pickups.length = 0;
  T.powerState = { ...T.powerState, sinceLast: 999, thisRound: 0 };
  g.roundState = 'active';
  T.onKill({ x: g.player.x, y: g.player.y, z: g.player.z });
  const dropped = T.list.pickups.length; step(2);
  log('power drop from a kill:', dropped, 'collected ->', JSON.stringify(Object.keys(T.powers)), 'left on floor', T.list.pickups.length);
  if (dropped !== 1 || T.list.pickups.length !== 0) throw new Error('power-up drop or pickup failed');
  T.spawnPickup('double', g.player.x, g.player.y, g.player.z); step(2);
  const pts0 = g.points; g.addPoints(10);
  log('Double Take: +10 gave', g.points - pts0, 'timer', T.powers.double?.toFixed(1));
  if (g.points - pts0 !== 20) throw new Error('double points failed');
  T.collect('oneshot'); const tough = g.horde.spawn('walker', { kind: 'ground', x: g.player.x + 5, z: g.player.z }, { hp: 5000, speed: 0.5 }); step(80);
  g.horde.damage(tough, 1, { weapon: 'hornet' });
  log('Glass Bones: 1 damage on 5000 hp ->', tough.state);
  if (tough.state !== 'dying') throw new Error('one-shot failed');
  for (let k = 0; k < 5; k++) g.horde.spawn('walker', { kind: 'ground', x: g.player.x + 3 + k, z: g.player.z + 2 }, { hp: 300, speed: 0.5 });
  step(80); const alive0 = g.horde.aliveCount; T.collect('nuke'); step(2);
  log('Hush:', alive0, '->', g.horde.aliveCount);
  if (g.horde.aliveCount >= alive0) throw new Error('Hush cleared nothing');
  g.world.setBoards(g.world.windows[0], 0); T.collect('board');
  T.collect('ammo'); log('Shutters: window', g.world.windows[0].count, 'Full Belt cans', T.inv.frag);
  // dash
  inp.keys.add('KeyW'); inp.pressed.add('KeyX'); g.frame(1 / 60); let top = 0;
  for (let i = 0; i < 12; i++) { g.frame(1 / 60); top = Math.max(top, g.player.speed); }
  inp.keys.delete('KeyW');
  log('dash: top speed', top.toFixed(1), 'charges', T.dash.charges);
  if (top < 12 || T.dash.charges !== 1) throw new Error('dash failed');
  // Scatter: the director's answer to toys
  g.director.active = [{ id: 'scatter', reason: 'smoke' }];
  for (let k = 0; k < 4; k++) g.horde.spawn('walker', { kind: 'ground', x: g.player.x + 8, z: g.player.z + k }, { hp: 300, speed: 1.6 });
  step(120); log('scatter on:', T.scatter, 'sides', [...new Set(g.horde.list.map(z => z.side))].join(','));
  g.director.active = [];
  log('toy hud:', document.getElementById('toys').innerHTML.length > 50, 'sheet toy row', g.sheetHtml().includes('Toy kills'));
}

// elements: a Cinder Core hit burns and chars; an Arc Coil gun gets its parts and crackles
{
  const g = game;
  g.toys.powers = {}; // no Glass Bones left over from the power-up checks
  const zb = g.horde.spawn('walker', { kind: 'ground', x: g.player.x + 5, z: g.player.z }, { hp: 60, speed: 0 });
  zb.state = 'walk';
  g.horde.damage(zb, 10, { part: 'body', point: new THREE.Vector3(zb.x, 1, zb.z), weapon: 'mule', element: 'fire' });
  const burning = !!zb.burn;
  const sparks0 = g.fx.sparkData.length;
  for (let i = 0; i < 400 && zb.state !== 'dying'; i++) g.frame(1 / 60);
  log('cinder core: burning', burning, 'flames', g.fx.sparkData.length > sparks0, 'burned out', zb.state, 'charred', !!zb.charred);
  if (!burning || zb.state !== 'dying' || !zb.charred) throw new Error('burn failed');
  const gun = g.player.gun;
  const was = gun.element;
  gun.element = 'shock'; g.player.rebuildGun(); g.hud.dirty = true;
  for (let i = 0; i < 30; i++) g.frame(1 / 60);
  const ef = g.player.vm.gun.userData.fx;
  g.fx.arc(new THREE.Vector3(0, 1, 0), new THREE.Vector3(3, 1, 0)); g.frame(1 / 60);
  log('arc coil: parts', ef.kind, ef.bars.length, 'arc segments', g.fx.arcSegs.count, 'hud tag', document.getElementById('gunEl').innerHTML.includes('Arc Coil'));
  if (ef.kind !== 'shock' || g.fx.arcSegs.count < 10) throw new Error('arc coil visuals failed');
  gun.element = was; g.player.rebuildGun();
}
log('SMOKE OK');
