// custom (owner 2026-12-25, Photo Mode): the toolbar's icons, drawn here as SVG (24 x 24, in the button's own colour) so
// they stay sharp at any phone's pixel ratio and need no file. Each has a small bold name under it (photoBar.ts).

/** The inside of each icon's `<svg viewBox="0 0 24 24">`: lines in `currentColor`, 1.8 wide, round ends. */
export const PHOTO_ICONS = {
  // a camera
  capture: '<path d="M4 8h3l1.6-2.4h6.8L17 8h3a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 4 8z"/>'
    + '<circle cx="12" cy="13.2" r="3.6"/>',
  // a face: head, eyes, shoulders
  front: '<circle cx="12" cy="8.4" r="4.2"/><path d="M4.5 20.5c.6-4 3.6-6 7.5-6s6.9 2 7.5 6"/>'
    + '<circle cx="10.4" cy="8.2" r=".7" fill="currentColor" stroke="none"/><circle cx="13.6" cy="8.2" r=".7" fill="currentColor" stroke="none"/>',
  // the back of a head: filled
  back: '<circle cx="12" cy="8.4" r="4.2" fill="currentColor"/><path d="M4.5 20.5c.6-4 3.6-6 7.5-6s6.9 2 7.5 6"/>',
  // a head in profile, its nose to the left; and to the right
  left: '<path d="M14.5 4.4a4.2 4.2 0 0 1 0 8.2h-3.2l-.6-2.2-2.2-.6 1.6-2.6a4.4 4.4 0 0 1 4.4-2.8z"/><path d="M6.5 20.5c.5-3.6 3-5.6 6.5-5.6s5.6 2 6 5.6"/>',
  right: '<path d="M9.5 4.4a4.2 4.2 0 0 0 0 8.2h3.2l.6-2.2 2.2-.6-1.6-2.6a4.4 4.4 0 0 0-4.4-2.8z"/><path d="M17.5 20.5c-.5-3.6-3-5.6-6.5-5.6s-5.6 2-6 5.6"/>',
  // a drone: four rotors on arms, a body with a lens
  drone: '<path d="M3 6h6M15 6h6M6 6v2.5l3.5 2.5M18 6v2.5L14.5 11"/><rect x="8.6" y="10.6" width="6.8" height="5" rx="1.6"/>'
    + '<circle cx="12" cy="13.1" r="1" fill="currentColor" stroke="none"/><path d="M9.6 15.6 7.5 19M14.4 15.6l2.1 3.4"/>',
  // a house: the camera's home
  default: '<path d="M3.5 11.5 12 4.2l8.5 7.3"/><path d="M6 10v9.5h12V10"/><path d="M10.2 19.5v-5h3.6v5"/>',
  // a magnifying glass with a plus; with a minus
  zoomIn: '<circle cx="10.6" cy="10.6" r="6.2"/><path d="m15.2 15.2 5.3 5.3M10.6 7.8v5.6M7.8 10.6h5.6"/>',
  zoomOut: '<circle cx="10.6" cy="10.6" r="6.2"/><path d="m15.2 15.2 5.3 5.3M7.8 10.6h5.6"/>',
  // an arrow going round, backwards
  reset: '<path d="M4.6 12a7.4 7.4 0 1 0 2.4-5.4"/><path d="M4.2 4.4v4h4"/>',
  // a cross
  exit: '<path d="M6 6l12 12M18 6 6 18"/>',
  // two players
  players: '<circle cx="9" cy="8.6" r="3.2"/><path d="M3 19.5c.4-3.4 2.8-5 6-5s5.6 1.6 6 5"/><circle cx="16.6" cy="7.4" r="2.6"/><path d="M17.4 13.2c2.2.5 3.4 2.2 3.7 4.6"/>',
  // a name tag
  names: '<path d="M3.5 7.5h17v9h-8.4L9 19.6v-3.1H3.5z"/><path d="M7 11h10M7 13.6h6"/>',
  // a stamp
  watermark: '<path d="M9.4 4.6a2.6 2.6 0 0 1 5.2 0c0 1.6-1 2.4-1 4.4v2h3.6a2 2 0 0 1 2 2V15H4.8v-2a2 2 0 0 1 2-2h3.6V9c0-2-1-2.8-1-4.4z"/><path d="M5 19h14"/>',
} as const;

export type PhotoIcon = keyof typeof PHOTO_ICONS;

const SVG = 'http://www.w3.org/2000/svg';

/** The icon's `<svg>`, in the colour of the text around it. */
export function photoIcon(doc: Document, icon: PhotoIcon): SVGSVGElement {
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = PHOTO_ICONS[icon];
  return svg;
}
