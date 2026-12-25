// Small line icons for the panel, drawn as inline SVG (no image files, nothing from another site). Each is a list of
// shapes on a 24 x 24 grid.

const SVG = 'http://www.w3.org/2000/svg';

/** @type {Record<string, [string, Record<string, string>][]>} */
const SHAPES = {
  bolt: [['path', { d: 'M13 2 4 14h7l-1 8 9-12h-7z' }]],
  status: [['path', { d: 'M3 12h4l3-8 4 16 3-8h4' }]],
  user: [['circle', { cx: '12', cy: '8', r: '4' }], ['path', { d: 'M4 21c0-4 4-6 8-6s8 2 8 6' }]],
  characters: [['circle', { cx: '9', cy: '8', r: '3.5' }], ['path', { d: 'M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5' }],
    ['path', { d: 'M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2 .7 3.5 2.4 3.5 5.2' }]],
  send: [['path', { d: 'M21 3 10 14' }], ['path', { d: 'M21 3l-7 18-4-7-7-4z' }]],
  log: [['path', { d: 'M8 6h13M8 12h13M8 18h13' }], ['path', { d: 'M3.5 6h.01M3.5 12h.01M3.5 18h.01' }]],
  logout: [['path', { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' }], ['path', { d: 'M16 17l5-5-5-5M21 12H9' }]],
  menu: [['path', { d: 'M4 6h16M4 12h16M4 18h16' }]],
  server: [['rect', { x: '3', y: '4', width: '18', height: '7', rx: '2' }], ['rect', { x: '3', y: '13', width: '18', height: '7', rx: '2' }],
    ['path', { d: 'M7 7.5h.01M7 16.5h.01' }]],
  players: [['circle', { cx: '12', cy: '7', r: '4' }], ['path', { d: 'M5.5 21a6.5 6.5 0 0 1 13 0' }]],
  database: [['ellipse', { cx: '12', cy: '5', rx: '8', ry: '3' }], ['path', { d: 'M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5' }],
    ['path', { d: 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3' }]],
  lock: [['rect', { x: '4', y: '11', width: '16', height: '10', rx: '2' }], ['path', { d: 'M8 11V7a4 4 0 0 1 8 0v4' }]],
  unlock: [['rect', { x: '4', y: '11', width: '16', height: '10', rx: '2' }], ['path', { d: 'M8 11V7a4 4 0 0 1 7.8-1.2' }]],
  gateway: [['path', { d: 'M5 12h14M13 6l6 6-6 6' }]],
  refresh: [['path', { d: 'M20 11a8 8 0 1 0-2.3 5.7' }], ['path', { d: 'M20 4v7h-7' }]],
  vip: [['path', { d: 'M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z' }]],
  quiz: [['circle', { cx: '12', cy: '12', r: '9' }], ['path', { d: 'M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 17h.01' }]],
  // 2026-12-25: an eye (Watch) and footsteps (Trail)
  eye: [['path', { d: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z' }], ['circle', { cx: '12', cy: '12', r: '3' }]],
  trail: [['circle', { cx: '5', cy: '18', r: '2' }], ['circle', { cx: '19', cy: '6', r: '2' }], ['path', { d: 'M7 18h6a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h6' }]],
  // 2026-12-25: coins (Economy) and bars (Reports)
  coins: [['circle', { cx: '9', cy: '9', r: '6' }], ['path', { d: 'M15.5 9.5a6 6 0 1 1-6 9' }]],
  chart: [['path', { d: 'M4 20V10M10 20V4M16 20v-7M22 20H2' }]],
  pulse: [['path', { d: 'M2 12h4l3-8 5 16 3-8h5' }]],
  // 2026-12-25: a ticket (redeem codes)
  ticket: [['path', { d: 'M3 9V6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v3a3 3 0 0 0 0 6v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-3a3 3 0 0 0 0-6z' }], ['path', { d: 'M14 5v2M14 11v2M14 17v2' }]],
  // 2026-12-10: a flag (the Event GM log)
  eventgm: [['path', { d: 'M5 21V4M5 4h13l-3 4.5 3 4.5H5' }]],
  // 2026-12-09 (bot service): a robot head
  bot: [['rect', { x: '4', y: '8', width: '16', height: '12', rx: '3' }], ['path', { d: 'M12 8V4M12 4h.01M2 13v3M22 13v3' }],
    ['path', { d: 'M9 13h.01M15 13h.01M9.5 17h5' }]],
};

/** An inline SVG icon by name (hidden from screen readers: the text next to it says what it is). */
export function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attributes] of SHAPES[name] ?? []) {
    const shape = document.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value);
    svg.append(shape);
  }
  return svg;
}

/** Puts the named icon into every `[data-icon]` placeholder under `root`. */
export function placeIcons(root = document) {
  for (const node of root.querySelectorAll('[data-icon]')) node.replaceChildren(icon(node.getAttribute('data-icon') ?? ''));
}
