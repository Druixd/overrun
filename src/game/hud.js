// DOM HUD and modal screens. Icons and colour first, few words. One
// interaction prompt in screen space; the director speaks through a short
// beat card, a screen pulse and an icon tray.
import { WEAPONS, PERKS, PERK_IDS, SHEET_LABELS } from '../logic/weapons.js';
import { GUN_CARDS, ELEMENT_CARDS } from '../logic/cards.js';
import { COUNTERS } from '../logic/director.js';
import { EVENTS } from '../logic/events.js';
import { icon } from './icons.js';

const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// "DMG 24 → 32" rows; green when better, red when worse
export function deltaRows(rows) {
  if (!rows.length) return '';
  return `<div class="deltas">${rows.map((r) => {
    const L = SHEET_LABELS[r.key];
    return `<span class="${r.better ? 'up' : 'down'}"><b>${L.label}</b> ${L.fmt(r.before)} → ${L.fmt(r.after)}</span>`;
  }).join('')}</div>`;
}

const OVERLAY_GRACE_MS = 400;

export class Hud {
  constructor() {
    this.root = $('hud');
    this.overlay = $('overlay');
    this.dirty = true;
    this.pointsShown = 0;
    this.handlers = {};
    this.keyHandler = null;
    // Overlays pop up mid-action (a level-up at the round break, the Forge),
    // so input that was already on its way must not pick anything: for a
    // moment after opening, clicks, number keys and Enter/Space are ignored,
    // and Space only presses a button the player tabbed to themselves.
    this.openedAt = -1e9;
    this.userFocused = false;
    const guarded = () => performance.now() - this.openedAt < OVERLAY_GRACE_MS;
    this.overlay.addEventListener('click', (e) => {
      if (guarded()) return;
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.disabled) return;
      const fn = this.handlers[btn.dataset.action];
      if (fn) fn(btn.dataset.arg, e);
    });
    const activation = (e) => {
      if (this.overlay.hidden) return;
      if (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
      const t = document.activeElement;
      if (!t || t.tagName !== 'BUTTON' || !this.overlay.contains(t)) return;
      if (guarded() || (e.code === 'Space' && !this.userFocused)) e.preventDefault();
    };
    window.addEventListener('keydown', activation, true);
    window.addEventListener('keyup', activation, true);
    window.addEventListener('keydown', (e) => {
      if (this.overlay.hidden) return;
      if (e.code === 'Tab' || e.code.startsWith('Arrow')) this.userFocused = true;
      if (!this.keyHandler || e.repeat || guarded()) return;
      this.keyHandler(e);
    });
    $('roundIcon').innerHTML = icon('skull');
    $('coinIcon').innerHTML = icon('coin');
  }

  show(on) {
    this.root.hidden = !on;
  }

  openOverlay(html, handlers = {}, keyHandler = null, cls = '') {
    this.overlay.className = cls;
    this.overlay.innerHTML = html;
    this.overlay.hidden = false;
    this.handlers = handlers;
    this.keyHandler = keyHandler;
    this.openedAt = performance.now();
    this.userFocused = false;
    // focus the dialog itself, not a choice, unless the screen names a safe default
    const first = this.overlay.querySelector('[data-autofocus]') || this.overlay.querySelector('.panel, [role="dialog"]');
    if (first) {
      if (!first.matches('button, input, select, textarea, [tabindex]')) first.setAttribute('tabindex', '-1');
      first.focus({ preventScroll: true });
    }
  }

  closeOverlay() {
    this.overlay.hidden = true;
    this.overlay.innerHTML = '';
    this.handlers = {};
    this.keyHandler = null;
  }

  get overlayOpen() {
    return !this.overlay.hidden;
  }

  update(game) {
    const p = game.player;
    const gun = p.gun;
    const target = game.points;
    if (this.pointsShown !== target) {
      const diff = target - this.pointsShown;
      this.pointsShown += Math.abs(diff) < 4 ? diff : Math.round(diff * 0.25);
      $('pointsNum').textContent = this.pointsShown.toLocaleString('en-US');
    }
    const hpK = Math.max(0, p.hp / p.stats.maxHp);
    $('hpFill').style.width = `${(hpK * 100).toFixed(1)}%`;
    $('hpText').textContent = Math.ceil(p.hp);
    $('hurt').style.opacity = String(Math.max(0, 0.75 - hpK) * 1.2);
    $('xpFill').style.width = `${Math.min(100, (game.xp / game.xpNeed) * 100).toFixed(1)}%`;
    $('lvl').textContent = game.level;
    const r = game.roundLabel();
    $('roundNum').textContent = r.big;
    $('roundLeft').textContent = r.left;
    $('roundLeftWrap').hidden = r.left === '';

    const reload = p.reloadT > 0;
    $('reloadHint').hidden = !(gun && !reload && gun.mag <= Math.ceil(gun.stats.mag * 0.25));
    $('reloadHint').textContent = gun && gun.mag === 0 && gun.reserve === 0 ? 'NO AMMO' : 'R';
    const spreadPx = 8 + p.currentSpread() * 900;
    $('crosshair').style.setProperty('--gap', `${Math.min(70, spreadPx).toFixed(1)}px`);
    $('crosshair').classList.toggle('ads', p.ads > 0.5);
    $('scope').hidden = !p.scoped;
    const ab = $('ability');
    ab.hidden = !(game.build.ability > 0);
    if (!ab.hidden) {
      ab.textContent = p.abilityCd > 0 ? `Q ${Math.ceil(p.abilityCd)}` : 'Q';
      ab.classList.toggle('ready', p.abilityCd <= 0);
    }
    // speed lines at high speed
    $('speedLines').style.opacity = String(Math.max(0, Math.min(0.6, (p.speed - 8) / 8)));

    if (this.dirty) {
      this.dirty = false;
      if (gun) {
        const w = WEAPONS[gun.id];
        $('gunName').textContent = w.name;
        const pips = gun.cards.map((c) => `<i class="pip" title="${esc(GUN_CARDS[c].name)}"></i>`);
        if (gun.element) pips.push(`<i class="pip el ${gun.element}" title="${esc(ELEMENT_CARDS[gun.element].name)}"></i>`);
        $('gunCards').innerHTML = pips.join('');
        const ge = $('gunEl');
        ge.hidden = !gun.element;
        if (gun.element) {
          ge.className = gun.element;
          ge.innerHTML = `<span class="ti">${icon(gun.element === 'shock' ? 'surge' : 'flame')}</span>${esc(ELEMENT_CARDS[gun.element].name)}`;
        }
      }
      $('slots').innerHTML = p.guns.map((g, i) => `<span class="${i === p.slot ? 'on' : ''}">${i + 1}</span>`).join('');
      $('perks').innerHTML = PERK_IDS.filter((id) => game.perks[id]).map((id) => `<span class="chip" style="--c:${PERKS[id].color}" title="${esc(PERKS[id].name)}">${icon('tonic')}<b>${game.perks[id]}</b></span>`).join('');
      const tray = game.director.active.map((c) => `<span class="tray-i" title="${esc(COUNTERS[c.id].name)}">${icon(c.id)}</span>`);
      if (game.outbreak?.mutation && game.mode !== 'practice') tray.push(`<span class="tray-i daily" title="Daily: ${esc(COUNTERS[game.outbreak.mutation].name)}">${icon(game.outbreak.mutation)}</span>`);
      if (game.surgeT > 0) tray.push(`<span class="tray-i surge">${icon('surge')}</span>`);
      $('counters').innerHTML = tray.join('');
    }
    if (gun) {
      $('mag').textContent = gun.mag;
      $('mag').classList.toggle('low', gun.mag <= Math.ceil(gun.stats.mag * 0.25));
      if (this.reserveGun !== gun) {
        this.reserveGun = gun;
        this.reserveShown = gun.reserve;
      }
      const diff = gun.reserve - this.reserveShown;
      this.reserveShown += Math.abs(diff) < 2 ? diff : Math.sign(diff) * Math.max(1, Math.abs(diff) * 0.12);
      $('reserve').textContent = Math.round(this.reserveShown);
      $('reserve').classList.toggle('rolling', Math.abs(diff) >= 2);
    }
  }

  // One prompt, screen space: "[E] Wasp · 1,000" with an icon and optional deltas.
  prompt(p) {
    const el = $('prompt');
    if (!p) {
      el.hidden = true;
      this.lastPrompt = null;
      return;
    }
    const key = p.key + p.ok;
    el.hidden = false;
    if (this.lastPrompt === key) return;
    this.lastPrompt = key;
    el.innerHTML = `<span class="pi">${icon(p.icon)}</span>${p.action ? '<kbd>E</kbd>' : ''}<span class="pt">${p.text}</span>${p.cost !== undefined ? `<span class="pc">${p.cost.toLocaleString('en-US')}</span>` : ''}${p.extra || ''}`;
    el.classList.toggle('no', !p.ok);
  }

  hitmarker(kind) {
    const el = $('hitmarker');
    el.className = '';
    void el.offsetWidth;
    el.className = 'show ' + kind;
  }

  killmarker() {
    this.hitmarker('kill');
  }

  pointsPop(amount) {
    const feed = $('pointsFeed');
    const el = document.createElement('div');
    el.textContent = (amount > 0 ? '+' : '') + amount;
    el.className = amount < 0 ? 'neg' : '';
    feed.appendChild(el);
    setTimeout(() => el.remove(), 900);
    while (feed.children.length > 5) feed.firstChild.remove();
  }

  banner(big, small = '', ms = 2200, cls = '') {
    const el = $('banner');
    el.innerHTML = `<div class="big">${esc(big)}</div>${small ? `<div class="small">${esc(small)}</div>` : ''}`;
    el.className = 'show ' + cls;
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => (el.className = ''), ms);
  }

  toast(text, cls = '', iconName = null) {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + cls;
    el.innerHTML = (iconName ? `<span class="ti">${icon(iconName)}</span>` : '') + esc(text);
    box.appendChild(el);
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => el.remove(), 3200);
    while (box.children.length > 3) box.firstChild.remove();
  }

  damageDir(angle) {
    const el = $('dmgDir');
    el.style.transform = `translate(-50%, -50%) rotate(${angle}rad)`;
    el.className = '';
    void el.offsetWidth;
    el.className = 'show';
  }

  // The director's beat: a pulse, a sting (game plays it), one big icon card.
  directorBeat({ kind, iconName, title, line }) {
    const card = $('beat');
    card.className = '';
    card.innerHTML = `<div class="bi">${icon(iconName)}</div><div class="bt">${esc(title)}</div><div class="bl">${esc(line)}</div>`;
    void card.offsetWidth;
    card.className = 'show ' + kind;
    const pulse = $('pulse');
    pulse.className = '';
    void pulse.offsetWidth;
    pulse.className = 'show ' + kind;
    clearTimeout(this.beatT);
    this.beatT = setTimeout(() => (card.className = ''), 2600);
  }

  eventCard(id) {
    const e = EVENTS[id];
    this.directorBeat({ kind: 'event', iconName: id, title: e.name, line: e.short });
  }

  bossBar(fight) {
    const el = $('bossBar');
    if (!fight) {
      el.hidden = true;
      $('opening').hidden = true;
      this.bossArrow(false);
      return;
    }
    el.hidden = false;
    const b = fight.boss;
    el.querySelector('.name').textContent = fight.kind.name;
    el.querySelector('.bar i').style.width = `${((b.hp / b.maxHp) * 100).toFixed(1)}%`;
    el.dataset.state = b.state;
    const op = $('opening');
    op.hidden = b.state !== 'staggered';
    if (!op.hidden) op.querySelector('i').style.width = `${((b.timer / b.rules.staggerTime) * 100).toFixed(1)}%`;
  }

  bossCue(kind) {
    const el = $('bossCue');
    const text = { track: 'CHARGE', lock: 'LOCKED · MOVE', charge: 'CHARGE', stagger: 'STAGGERED' }[kind];
    if (!text) {
      el.className = '';
      return;
    }
    el.textContent = text;
    el.className = 'show ' + kind;
  }

  bossNotch(n) {
    const el = $('bossCue');
    el.textContent = `${'■'.repeat(n)}${'□'.repeat(Math.max(0, 3 - n))}`;
    el.className = 'show charge';
  }

  bossArrow(show, angle, state) {
    const el = $('bossArrow');
    el.hidden = !show;
    if (!show) {
      $('sideWarn').className = '';
      return;
    }
    el.style.setProperty('--a', `${angle}rad`);
    el.dataset.state = state;
    const side = $('sideWarn');
    side.className = Math.abs(angle) < 0.6 ? '' : Math.abs(angle) > 2.4 ? 'back ' + state : angle > 0 ? 'right ' + state : 'left ' + state;
  }

  // edge arrow toward a supply drop (null hides it)
  dropArrow(angle) {
    const el = $('dropArrow');
    el.hidden = angle === null || Math.abs(angle) < 0.35;
    if (!el.hidden) el.style.setProperty('--a', `${angle}rad`);
  }

  holdRing(k) {
    const el = $('holdRing');
    el.hidden = !(k > 0);
    if (!el.hidden) el.style.setProperty('--k', k.toFixed(3));
  }

  // Toys row above the gun: throwables, placeables and dash charges.
  toyBar(html) {
    $('toys').innerHTML = html;
  }

  // Active power-ups with a draining bar each.
  powerTimers(list) {
    $('powers').innerHTML = list.map((p) => `<div class="pw${p.left <= 3 ? ' ending' : ''}" style="--c:${p.color}"><span class="ico">${icon(p.id)}</span><b>${esc(p.name)}</b><span class="pbar"><i style="width:${(p.k * 100).toFixed(1)}%"></i></span><span class="ps">${p.left}</span></div>`).join('');
  }

  // Fuse ring around the crosshair while a Shrapnel Can cooks.
  cook(k) {
    const el = $('cook');
    el.hidden = !(k > 0);
    if (!el.hidden) {
      el.style.setProperty('--k', Math.min(1, k).toFixed(3));
      el.classList.toggle('hot', k > 0.65);
    }
  }

  // Power-up pickup: a full-screen tint in its colour and a big card.
  powerCard(id, name, text, color) {
    const card = $('powerCard');
    card.className = '';
    card.style.setProperty('--c', color);
    card.innerHTML = `<div class="bi">${icon(id)}</div><div class="bt">${esc(name)}</div><div class="bl">${esc(text)}</div>`;
    void card.offsetWidth;
    card.className = 'show';
    const flash = $('powerFlash');
    flash.style.setProperty('--c', color);
    flash.className = '';
    void flash.offsetWidth;
    flash.className = 'show' + (id === 'nuke' ? ' white' : '');
    clearTimeout(this.powerT);
    this.powerT = setTimeout(() => (card.className = ''), 2200);
  }

  sheet(show, html = '') {
    const el = $('sheet');
    el.hidden = !show;
    if (show) el.innerHTML = html;
  }

  fade(on) {
    $('fade').className = on ? 'on' : '';
  }
}
