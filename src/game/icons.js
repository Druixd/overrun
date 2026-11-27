// Inline SVG icons (24x24, stroke = currentColor). Icons and colour carry the
// HUD so it needs very few words.
const S = (body) => `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  skull: S('<path d="M12 3a7 7 0 0 0-7 7v3l2 2v3h10v-3l2-2v-3a7 7 0 0 0-7-7z"/><circle cx="9" cy="11" r="1.5"/><circle cx="15" cy="11" r="1.5"/><path d="M10 18v2M14 18v2"/>'),
  coin: S('<circle cx="12" cy="12" r="8"/><path d="M12 7v10M9.5 9.5h3.5a1.5 1.5 0 0 1 0 3h-2a1.5 1.5 0 0 0 0 3H14"/>'),
  burrowers: S('<path d="M3 18h18"/><path d="M6 18c1-4 3-6 6-6s5 2 6 6"/><path d="M12 12V4M9 7l3-3 3 3"/>'),
  cutters: S('<rect x="4" y="3" width="16" height="6" rx="1"/><path d="M8 3v6M12 3v6M16 3v6"/><path d="M12 12v8M9 17l3 3 3-3"/>'),
  plated: S('<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="M9 12l2 2 4-4"/>'),
  sprinters: S('<path d="M5 6l6 6-6 6"/><path d="M12 6l6 6-6 6"/>'),
  crawlers: S('<path d="M3 17c2-3 5-4 9-4s7 1 9 4"/><circle cx="16" cy="12" r="2.5"/><path d="M5 17l-1 3M9 17l-1 3M15 17l1 3M19 17l1 3"/>'),
  leapers: S('<path d="M4 20c2-8 6-12 12-12"/><path d="M13 5l4 3-3 4"/><path d="M3 20h6"/>'),
  daily: S('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/><circle cx="12" cy="15" r="2"/>'),
  flame: S('<path d="M12 22c-4 0-7-2.8-7-6.6 0-3.6 2.6-5.4 3.6-8.4 1.8 1.4 2.4 3 2.4 4.6 1.2-1 1.8-2.6 1.6-4.6C16 9 19 12 19 15.4 19 19.2 16 22 12 22z"/><path d="M12 22c-1.7 0-3-1.2-3-2.8 0-1.8 1.6-2.6 2-4.2 1.6 1 4 2.4 4 4.2 0 1.6-1.3 2.8-3 2.8z"/>'),
  surge: S('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
  supply: S('<path d="M5 10h14v10H5z"/><path d="M5 10l7-4 7 4"/><path d="M12 6V2M8 2h8"/>'),
  elite: S('<path d="M12 2l3 4h4l-2 5 2 5h-4l-3 4-3-4H5l2-5-2-5h4z"/><circle cx="12" cy="11" r="2"/>'),
  tonic: S('<path d="M10 3h4v4l3 4v8a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-8l3-4z"/><path d="M7 14h10"/>'),
  hammer: S('<path d="M14 4l6 6-3 3-6-6z"/><path d="M11 7l-8 8 3 3 8-8"/>'),
  door: S('<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M5 9h14M5 15h14"/>'),
  crate: S('<rect x="3" y="7" width="18" height="12" rx="1"/><path d="M3 11h18M12 7v12"/><path d="M9 3h6"/>'),
  altar: S('<path d="M12 2l3 6-3 4-3-4z"/><path d="M5 22h14M7 22v-6h10v6"/>'),
  gun: S('<path d="M3 9h14l2 2v2H9l-1 6H5l1-6H3z"/>'),
  board: S('<path d="M4 6h16M4 12h16M4 18h16"/><path d="M6 4v16M18 4v16"/>'),
  heart: S('<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>'),
  up: S('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  // combat toys
  frag: S('<rect x="7" y="8" width="10" height="13" rx="2"/><path d="M9 8V5h6v3"/><path d="M15 5l3-2"/><path d="M7 12h10M7 17h10"/>'),
  fire: S('<path d="M9 3h6v3l2 3v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9l2-3z"/><path d="M12 18c-1.7 0-2.5-1.2-2.5-2.4 0-1.6 1.5-2.2 1.5-3.6 1.6.8 3.5 2.2 3.5 3.8 0 1.2-1 2.2-2.5 2.2z"/>'),
  lure: S('<rect x="7" y="11" width="10" height="10" rx="1"/><path d="M12 11V5"/><circle cx="12" cy="4" r="1.5"/><path d="M5 6a8 8 0 0 0 0 8M19 6a8 8 0 0 1 0 8"/>'),
  mine: S('<ellipse cx="12" cy="16" rx="7" ry="3"/><path d="M5 16v-2a7 3 0 0 1 14 0v2"/><path d="M2 12h3M19 12h3"/><circle cx="12" cy="12" r="1"/>'),
  turret: S('<rect x="8" y="5" width="8" height="6" rx="1"/><path d="M16 8h6"/><path d="M12 11v4M12 15l-5 6M12 15l5 6M12 15v6"/>'),
  dash: S('<path d="M13 5l7 7-7 7"/><path d="M3 12h15"/><path d="M3 8h5M3 16h5"/>'),
  double: S('<circle cx="12" cy="12" r="9"/><path d="M7 9.5a2 2 0 1 1 3.5 1.3L7 15h4"/><path d="M13.5 10l4 5M17.5 10l-4 5"/>'),
  ammo: S('<path d="M6 21V10l1.5-5L9 10v11z"/><path d="M10.5 21V10L12 5l1.5 5v11z"/><path d="M15 21V10l1.5-5L18 10v11z"/>'),
  nuke: S('<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"/>'),
  oneshot: S('<path d="M12 3a7 7 0 0 0-7 7v3l2 2v3h10v-3l2-2v-3a7 7 0 0 0-7-7z"/><path d="M8 10l3 2M16 10l-3 2"/><path d="M10 18v2M14 18v2"/>'),
  scatter: S('<circle cx="12" cy="12" r="2"/><path d="M12 9V3M9.5 10.5L5 6M14.5 10.5L19 6M9 13.5l-5 3M15 13.5l5 3"/>'),
};

export function icon(name) {
  return ICONS[name] || ICONS.skull;
}
