function noop() {}
function ctx2d() {
  return new Proxy({}, { get(t, k) {
    if (k === 'measureText') return () => ({ width: 40 });
    if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: noop });
    if (k in t) return t[k];
    return noop;
  }, set(t, k, v) { t[k] = v; return true; } });
}
function el(tag = 'div', id = '') {
  const e = {
    tagName: tag.toUpperCase(), id, hidden: id === 'overlay', children: [], dataset: {}, _html: '', textContent: '', className: '',
    style: { setProperty: noop }, classList: { toggle: noop, add: noop, remove: noop, contains: () => false },
    addEventListener: noop, removeEventListener: noop, appendChild(c) { c.parent = this; this.children.push(c); return c; }, remove() { if (this.parent) { const i = this.parent.children.indexOf(this); if (i >= 0) this.parent.children.splice(i, 1); this.parent = null; } }, focus: noop,
    querySelector: () => el(), querySelectorAll: () => [], matches: () => false, setAttribute: noop, contains: () => false, getContext: () => ctx2d(), requestPointerLock: () => Promise.resolve(),
    width: 0, height: 0, offsetWidth: 0, get firstChild() { return this.children[0]; }, get firstElementChild() { return el(); },
    set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html; }, closest: () => null,
  };
  return e;
}
const byId = new Map();
globalThis.document = {
  getElementById(id) { if (!byId.has(id)) byId.set(id, el('div', id)); return byId.get(id); },
  createElement: (t) => el(t),
  addEventListener: noop, exitPointerLock: noop, pointerLockElement: null,
};
const store = new Map();
globalThis.window = globalThis;
globalThis.innerWidth = 1280; globalThis.innerHeight = 720; globalThis.devicePixelRatio = 1;
globalThis.addEventListener = noop;
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
export { el, byId, store };
