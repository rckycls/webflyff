// Invite Friends (2026-12-25): the four share buttons' pictures, drawn here (no picture files): a plain mark for each
// network in its colour, 28 x 28, for the game's window and the site's panel (so no game code here). The window's own Start-menu icon is a PNG as the other own icons are
// (scripts/drawWindowIcons.ts `icon_invite`).

import type { ShareNetwork } from './inviteShare';

const SVG = 'http://www.w3.org/2000/svg';

const MARKS: Record<ShareNetwork, string> = {
  facebook: '<circle cx="14" cy="14" r="13" fill="#1877f2"/>'
    + '<path d="M15.6 23.4v-7.2h2.5l.4-3h-2.9v-1.8c0-.9.3-1.4 1.5-1.4h1.5V7.3c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.2H10.4v3h2.3v7.2z" fill="#ffffff"/>',
  x: '<rect x="1" y="1" width="26" height="26" rx="6" fill="#111111"/>'
    + '<path d="M8 7.6 20 20.4M20 7.6 8 20.4" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" fill="none"/>',
  threads: '<rect x="1" y="1" width="26" height="26" rx="6" fill="#111111"/>'
    + '<circle cx="14" cy="14" r="3.4" fill="none" stroke="#ffffff" stroke-width="2"/>'
    + '<path d="M17.4 10.6v5c0 1.6 1 2.4 2.1 2.4 1.5 0 2.5-1.6 2.5-4 0-4.4-3.4-7.6-8-7.6s-8 3.300-8 7.600 3.400 7.600 8 7.600c1.700 0 3.200-.4 4.400-1.100" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>',
  tiktok: '<rect x="1" y="1" width="26" height="26" rx="6" fill="#111111"/>'
    + '<path d="M15.300 6.500v10.400a3 3 0 1 1-3-3" fill="none" stroke="#25f4ee" stroke-width="2.600" stroke-linecap="round" transform="translate(-.8 -.6)"/>'
    + '<path d="M15.300 6.500v10.400a3 3 0 1 1-3-3" fill="none" stroke="#fe2c55" stroke-width="2.600" stroke-linecap="round" transform="translate(.8 .6)"/>'
    + '<path d="M15.300 6.500v10.400a3 3 0 1 1-3-3M15.300 6.500c.4 2.300 1.900 3.800 4.200 4" fill="none" stroke="#ffffff" stroke-width="2.600" stroke-linecap="round"/>',
};

/** The network's picture for a share button (decorative: the button's name is below it). */
export function shareIcon(doc: Document, network: ShareNetwork, size = 28): SVGSVGElement {
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 28 28');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = MARKS[network];
  return svg;
}
