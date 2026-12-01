// Line icons for "What I do" cards. Pick one by name in public/content.json -> services[].icon.
// 24×24, stroke = currentColor (the accent).
const wrap = (d) => `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${d}</svg>`;

export const ICONS = {
  play: wrap('<rect x="2.75" y="4.75" width="18.5" height="14.5"/><path d="M10 9v6l5-3z"/>'),
  phone: wrap('<rect x="6.75" y="2.75" width="10.5" height="18.5"/><path d="M10.5 18.25h3"/>'),
  laptop: wrap('<rect x="4.75" y="4.75" width="14.5" height="10.5"/><path d="M2.75 19.25h18.5"/>'),
  type: wrap('<path d="M3.75 6.25V4.75h10.5v1.5M9 4.75v14.5M6.75 19.25h4.5"/><path d="M14.75 12.25v-1.5h6.5v1.5M18 10.75v8.5M16.5 19.25h3"/>'),
  logo: wrap('<circle cx="9" cy="9" r="5.25"/><rect x="11.75" y="11.75" width="9.5" height="9.5"/>'),
  chart: wrap('<path d="M3.75 20.25h16.5"/><path d="M6.75 16.25v-4M11.75 16.25v-9M16.75 16.25v-6"/>'),
  spark: wrap('<path d="M12 2.75l1.9 7.35 7.35 1.9-7.35 1.9L12 21.25l-1.9-7.35L2.75 12l7.35-1.9z"/>'),
  cube: wrap('<path d="M12 2.75l8.25 4.5v9.5L12 21.25l-8.25-4.5v-9.5z"/><path d="M3.75 7.25L12 11.75l8.25-4.5M12 11.75v9.5"/>'),
  cursor: wrap('<path d="M5.25 3.75l13 6.5-5.5 1.75-1.75 5.5z"/><path d="M13 13l5.25 5.25"/>'),
  layers: wrap('<path d="M12 3.75l8.75 4.5L12 12.75l-8.75-4.5z"/><path d="M3.25 12.25L12 16.75l8.75-4.5M3.25 16.25L12 20.75l8.75-4.5"/>'),
  sound: wrap('<path d="M3.75 9.25h3.5l5-4.5v14.5l-5-4.5h-3.5z"/><path d="M15.75 9a4 4 0 010 6M18.25 6.5a7.5 7.5 0 010 11"/>'),
  code: wrap('<path d="M8.25 7.25L3.75 12l4.5 4.75M15.75 7.25l4.5 4.75-4.5 4.75M13.25 4.75l-2.5 14.5"/>'),
};

export const icon = (name) => ICONS[name] || ICONS.spark;
