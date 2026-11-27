// Movement-shooter controller: sprint, momentum slide and slide-hop, bunny
// hop with Quake-style air strafing, double jump, wall-run and wall-jump,
// mantling onto ledges and jump pads. Pure and deterministic, so it is unit
// tested without a browser.

import { CELL, WALL, cellTop, cellType } from './maps.js';
import { moveCircle, bodySolid, groundHeight } from './nav.js';

export const MOVE = {
  radius: 0.4,
  walk: 5.2,
  sprint: 7.4,
  crouch: 3.0,
  accel: 70,
  friction: 7,
  airAccel: 80,
  airCap: 1.0, // Quake's trick: a small cap on air wishspeed is what makes strafing gain speed
  // abilities: everything is on by default; the game turns them on one card at a time
  doubleJumpOn: true,
  wallRunOn: true,
  mantleOn: true,
  airControlOn: true,
  gravity: 21,
  jump: 7.2,
  doubleJump: 7.0,
  slideBoost: 3.2,
  slideMin: 5.0,
  slideFriction: 1.1,
  slideMax: 1.15,
  slideCooldown: 0.6,
  slideHop: 0.6,
  wallRunMin: 4.5,
  wallRunTime: 1.6,
  wallRunGravity: 0.15,
  wallJumpOut: 6.5,
  wallJumpUp: 7.4,
  padUp: 15,
  padForward: 3,
  maxSpeed: 19,
  step: 0.9,
  mantleReach: 1.8,
  mantleTime: 0.26,
  coyote: 0.12,
  jumpBuffer: 0.12,
};

export function createMover(x, z, y = 0) {
  return {
    x, y, z, vx: 0, vy: 0, vz: 0,
    grounded: true, airJumps: 1, sliding: false, slideT: 0, slideCd: 0,
    wallRun: null, wallCd: 0, coyote: 0, jumpBuf: 0, groundTime: 1,
    mantle: null, padCd: 0, tilt: 0, airTime: 0,
  };
}

export function horizontalSpeed(m) {
  return Math.hypot(m.vx, m.vz);
}

function accelerate(m, wx, wz, wishSpeed, accel, dt, accelBase) {
  const current = m.vx * wx + m.vz * wz;
  const add = wishSpeed - current;
  if (add <= 0) return;
  const a = Math.min(accel * dt * (accelBase ?? wishSpeed), add);
  m.vx += wx * a;
  m.vz += wz * a;
}

function applyFriction(m, f, dt) {
  const sp = horizontalSpeed(m);
  if (sp < 1e-4) return;
  const drop = Math.max(sp, 1.5) * f * dt;
  const k = Math.max(0, sp - drop) / sp;
  m.vx *= k;
  m.vz *= k;
}

function isWallAt(grid, x, z) {
  return cellType(grid, Math.floor(x / CELL), Math.floor(z / CELL)) === WALL;
}

// input: { fwd, right, yaw, jump (pressed this frame), jumpHeld, sprint, crouch (held), crouchPressed }
export function stepMover(m, input, dt, grid, P = MOVE) {
  const ev = [];
  const r = P.radius;
  const sin = Math.sin(input.yaw);
  const cos = Math.cos(input.yaw);
  const fx = -sin;
  const fz = -cos;
  let wx = fx * (input.fwd || 0) + cos * (input.right || 0);
  let wz = fz * (input.fwd || 0) - sin * (input.right || 0);
  const wl = Math.hypot(wx, wz);
  if (wl > 0) {
    wx /= wl;
    wz /= wl;
  }
  m.slideCd = Math.max(0, m.slideCd - dt);
  m.wallCd = Math.max(0, m.wallCd - dt);
  m.padCd = Math.max(0, m.padCd - dt);
  m.coyote = Math.max(0, m.coyote - dt);
  m.jumpBuf = input.jump ? P.jumpBuffer : Math.max(0, m.jumpBuf - dt);

  // mantle: a short scripted climb onto a ledge
  if (m.mantle) {
    const mt = m.mantle;
    mt.t += dt;
    const k = Math.min(1, mt.t / P.mantleTime);
    m.y = mt.y0 + (mt.y1 - mt.y0) * Math.sin(k * Math.PI / 2);
    const p = moveCircle(grid, m.x, m.z, mt.dx * dt * 3, mt.dz * dt * 3, r, bodySolid(grid, m.y, 0.05));
    m.x = p.x;
    m.z = p.z;
    if (k >= 1) {
      m.mantle = null;
      m.grounded = true;
      m.vy = 0;
      m.vx = mt.dx * 4;
      m.vz = mt.dz * 4;
    }
    m.tilt += (0 - m.tilt) * Math.min(1, dt * 10);
    return ev;
  }

  if (m.grounded) {
    m.groundTime += dt;
    m.airTime = 0;
    const sp = horizontalSpeed(m);
    if (input.crouchPressed && !m.sliding && sp >= P.slideMin && m.slideCd <= 0) {
      m.sliding = true;
      m.slideT = 0;
      const boost = Math.min(P.maxSpeed, sp + P.slideBoost) / sp;
      m.vx *= boost;
      m.vz *= boost;
      ev.push('slide');
    }
    if (m.sliding) {
      m.slideT += dt;
      applyFriction(m, P.slideFriction, dt);
      if (wl > 0) accelerate(m, wx, wz, 1.2, 10, dt, P.walk);
      if (m.slideT > P.slideMax || horizontalSpeed(m) < 3 || !input.crouch) {
        m.sliding = false;
        m.slideCd = P.slideCooldown;
        ev.push('slideEnd');
      }
    } else {
      // skip friction for the landing frame when a jump is queued: bunny hops keep speed
      // bunny hops keep speed only with air control
      if (!(P.airControlOn && m.jumpBuf > 0 && m.groundTime < P.jumpBuffer)) applyFriction(m, P.friction, dt);
      const wish = input.crouch ? P.crouch : input.sprint && (input.fwd || 0) > 0 ? P.sprint : P.walk;
      if (wl > 0) accelerate(m, wx, wz, wish, P.accel / wish, dt, wish);
    }
    if (m.jumpBuf > 0) {
      m.jumpBuf = 0;
      m.vy = P.jump;
      m.grounded = false;
      if (m.sliding) {
        const sp2 = horizontalSpeed(m) || 1;
        const k = (sp2 + P.slideHop) / sp2;
        m.vx *= k;
        m.vz *= k;
        m.sliding = false;
        m.slideCd = P.slideCooldown * 0.5;
        ev.push('slideHop');
      }
      ev.push('jump');
    }
  } else {
    m.airTime += dt;
    const sp = horizontalSpeed(m);
    if (m.wallRun) {
      const w = m.wallRun;
      w.t += dt;
      // keep running along the wall
      const tx = -w.nz;
      const tz = w.nx;
      const along = m.vx * tx + m.vz * tz;
      const dir = along >= 0 ? 1 : -1;
      const runSpeed = Math.max(Math.abs(along), P.wallRunMin + 0.5);
      m.vx = tx * dir * runSpeed;
      m.vz = tz * dir * runSpeed;
      m.vy -= P.gravity * P.wallRunGravity * dt;
      m.vy = Math.max(m.vy, -2.5);
      const still = isWallAt(grid, m.x - w.nx * (r + 0.45), m.z - w.nz * (r + 0.45));
      if (m.jumpBuf > 0) {
        m.jumpBuf = 0;
        m.vx += w.nx * P.wallJumpOut;
        m.vz += w.nz * P.wallJumpOut;
        m.vy = P.wallJumpUp;
        m.airJumps = 1;
        m.wallRun = null;
        m.wallCd = 0.3;
        ev.push('wallJump');
      } else if (w.t > P.wallRunTime || !still) {
        m.wallRun = null;
        m.wallCd = 0.35;
        ev.push('wallRunEnd');
      }
    } else {
      // jump: coyote time first, then the double jump
      if (m.jumpBuf > 0 && m.coyote > 0) {
        m.jumpBuf = 0;
        m.coyote = 0;
        m.vy = P.jump;
        ev.push('jump');
      } else if (P.doubleJumpOn && m.jumpBuf > 0 && m.airJumps > 0) {
        m.jumpBuf = 0;
        m.airJumps -= 1;
        m.vy = P.doubleJump;
        if (wl > 0) {
          // redirect part of your momentum where you're steering
          const keep = Math.max(sp, P.walk);
          m.vx = m.vx * 0.5 + wx * keep * 0.5;
          m.vz = m.vz * 0.5 + wz * keep * 0.5;
        }
        ev.push('doubleJump');
      }
      // without air control you can steer a little but never gain speed in the air
      if (wl > 0) accelerate(m, wx, wz, P.airControlOn ? P.airCap : 0.35, P.airControlOn ? P.airAccel : 30, dt, P.walk);
      m.vy -= P.gravity * dt;

      // start a wall-run when skimming a wall at speed
      // Probes go straight out to each side and at 45° forward, so meeting a
      // wall at an angle catches too; the run then snaps to the wall's real face.
      if (P.wallRunOn && m.wallCd <= 0 && sp >= P.wallRunMin && m.vy < 5.5 && m.airTime > 0.06) {
        const ux = m.vx / sp;
        const uz = m.vz / sp;
        const reach = r + 0.45;
        const cx = Math.floor(m.x / CELL);
        const cz = Math.floor(m.z / CELL);
        found: for (const side of [-1, 1]) {
          const px = -uz * side;
          const pz = ux * side;
          for (const k of [0, 0.7071]) {
            const dx = px * (k ? 0.7071 : 1) + ux * k;
            const dz = pz * (k ? 0.7071 : 1) + uz * k;
            const hx = m.x + dx * reach;
            const hz = m.z + dz * reach;
            if (!isWallAt(grid, hx, hz)) continue;
            // the face we hit: whichever axis the probe crossed into the wall cell
            const wx = Math.floor(hx / CELL) - cx;
            const wz = Math.floor(hz / CELL) - cz;
            let nx = 0;
            let nz = 0;
            if (wx && (!wz || Math.abs(dx) >= Math.abs(dz))) nx = -Math.sign(wx);
            else if (wz) nz = -Math.sign(wz);
            else continue;
            // a wall dead ahead is for mantling, not running
            if (Math.abs(ux * nx + uz * nz) > 0.8) continue;
            if (!isWallAt(grid, m.x - nx * reach, m.z - nz * reach)) continue;
            m.wallRun = { nx, nz, side, t: 0 };
            m.vy = Math.max(m.vy, 1.2);
            m.airJumps = 1;
            ev.push('wallRun');
            break found;
          }
        }
      }

      // mantle onto a ledge in front of you
      if (P.mantleOn && (input.fwd || 0) > 0 && !m.wallRun) {
        const ax = m.x + fx * (r + 0.45);
        const az = m.z + fz * (r + 0.45);
        const top = cellTop(grid, Math.floor(ax / CELL), Math.floor(az / CELL));
        if (top !== Infinity && top > m.y + 0.35 && top <= m.y + P.mantleReach && m.vy < 5) {
          m.mantle = { t: 0, y0: m.y, y1: top + 0.02, dx: fx, dz: fz };
          m.vx = m.vz = 0;
          m.vy = 0;
          ev.push('mantle');
          return ev;
        }
      }
    }
  }

  const spNow = horizontalSpeed(m);
  if (spNow > P.maxSpeed) {
    m.vx *= P.maxSpeed / spNow;
    m.vz *= P.maxSpeed / spNow;
  }

  // horizontal move against walls and anything taller than we can step onto
  const step = m.grounded ? P.step : 0.35;
  const want = { x: m.vx * dt, z: m.vz * dt };
  const p = moveCircle(grid, m.x, m.z, want.x, want.z, r, bodySolid(grid, m.y, step));
  if (Math.abs(p.x - m.x) < Math.abs(want.x) * 0.5) m.vx = 0;
  if (Math.abs(p.z - m.z) < Math.abs(want.z) * 0.5) m.vz = 0;
  m.x = p.x;
  m.z = p.z;

  // vertical
  if (m.grounded) {
    const g = groundHeight(grid, m.x, m.z, r, m.y + P.step);
    if (g >= m.y - P.step) {
      if (g > m.y + 0.05) ev.push('stepUp');
      m.y = g;
    } else {
      m.grounded = false;
      m.coyote = P.coyote;
      m.sliding = false;
    }
  }
  if (!m.grounded) {
    m.y += m.vy * dt;
    const g = groundHeight(grid, m.x, m.z, r, m.y + 0.35);
    if (m.y <= g && m.vy <= 0) {
      const impact = -m.vy;
      m.y = g;
      m.vy = 0;
      m.grounded = true;
      m.groundTime = 0;
      m.airJumps = 1;
      if (m.wallRun) m.wallRun = null;
      ev.push(impact > 9 ? 'landHard' : 'land');
      m.lastImpact = impact;
    }
  }

  // jump pads
  if (m.grounded && m.padCd <= 0 && grid.pad) {
    const ci = Math.floor(m.z / CELL) * grid.w + Math.floor(m.x / CELL);
    if (grid.pad[ci]) {
      m.vy = P.padUp;
      m.vx += fx * P.padForward;
      m.vz += fz * P.padForward;
      m.grounded = false;
      m.airJumps = 1;
      m.padCd = 0.6;
      m.sliding = false;
      ev.push('pad');
    }
  }

  // camera roll: lean into slides and away from the wall you're running on
  const tiltTarget = m.sliding ? 0.07 : m.wallRun ? 0.16 * m.wallRun.side : 0;
  m.tilt += (tiltTarget - m.tilt) * Math.min(1, dt * 10);
  return ev;
}
