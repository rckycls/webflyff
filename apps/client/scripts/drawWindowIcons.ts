// `npx tsx apps/client/scripts/drawWindowIcons.ts`: draws FlyffWeb's own Start-menu icons (hud/ownIcons.ts) for the three
// windows V15 has no icon for (owner 2026-11-17): Siege Ranking (a castle with a flag), Auto Play (a gear with a play
// sign) and the Pet Filter (a paw over a funnel); 2026-11-20 the Teleport window (a blue portal) and the Awaken window (a
// sword in a violet glow), 2026-12-14 the Party Finder's (a magnifying glass over three players) and the Guild Finder's (a
// guild shield and a magnifying glass). They copy Client/Icon's look (Icon_Status.dds, Icon_Housing.dds and the
// rest): 32 x 32, a white panel (2..29, 3..29) in a peach and red rim, an orange orb (centre 15.5, 16.2, radius 12.9) and
// the picture over it, outlined in a dark shade of its own colour. Each is also written frameless (`ui/bare/`, as the
// converter's `stripIconFrame` makes the phone shortcuts' icons): the orb and the picture alone.
//
// Chromium draws the SVG at 32 x 32 (its edges smoothed, as the game's downscaled pictures are); the rim is whole pixels.
// The PNGs go to src/icons/ and src/icons/bare/, where the build takes them from; run this again after changing a picture.
// `--only icon_a,icon_b` draws only those pictures (custom (owner 2026-12-08): Advance Assist 3).

import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { WING_CAPE_ICONS } from '../src/world/items/wingCards';

const icons = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/icons');

/** Client/Icon's rim, pixel by pixel (Icon_Applet.dds): light on the top and left, dark on the right and bottom. */
const RIM = `
<g shape-rendering="crispEdges">
  <rect x="2" y="1" width="28" height="1" fill="#ffa58c"/><rect x="1" y="2" width="28" height="1" fill="#ffa58c"/>
  <rect x="2" y="2" width="1" height="1" fill="#ffceb5"/><rect x="29" y="2" width="1" height="1" fill="#f77363"/>
  <rect x="30" y="2" width="1" height="1" fill="#f74a39"/><rect x="1" y="3" width="1" height="27" fill="#ffa58c"/>
  <rect x="30" y="3" width="1" height="26" fill="#c63931"/><rect x="30" y="29" width="1" height="1" fill="#f74a39"/>
  <rect x="2" y="30" width="28" height="1" fill="#c63931"/><rect x="2" y="30" width="1" height="1" fill="#f74a39"/>
  <rect x="29" y="30" width="1" height="1" fill="#f74a39"/>
  <rect x="2" y="3" width="28" height="27" fill="#fff"/>
</g>`;

/** The orange orb behind the picture: pale at the centre and the top, an orange ring, a pink edge. */
const ORB = `
<defs>
  <radialGradient id="orb" cx="15.5" cy="16.2" r="12.9" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff9f4"/><stop offset=".48" stop-color="#ffe9d8"/><stop offset=".68" stop-color="#ffc79e"/>
    <stop offset=".84" stop-color="#ff9c5c"/><stop offset=".94" stop-color="#ff9452"/><stop offset="1" stop-color="#ffa48a"/>
  </radialGradient>
  <linearGradient id="orbTop" x1="0" y1="3" x2="0" y2="16" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffd2d6" stop-opacity=".95"/><stop offset=".55" stop-color="#ffe8dc" stop-opacity=".5"/>
    <stop offset="1" stop-color="#fff" stop-opacity="0"/>
  </linearGradient>
</defs>
<circle cx="15.5" cy="16.2" r="12.9" fill="url(#orb)"/>
<circle cx="15.5" cy="16.2" r="12.9" fill="url(#orbTop)"/>
<circle cx="15.5" cy="16.2" r="12.5" fill="none" stroke="#ffadad" stroke-width=".8" opacity=".55"/>`;

/** A gear's outline: `teeth` teeth from radius `r0` to `r1` around (cx, cy). */
function gearPath(cx: number, cy: number, r0: number, r1: number, teeth: number): string {
  const step = 360 / teeth;
  const at = (r: number, degrees: number): string => {
    const a = ((degrees - 90) * Math.PI) / 180;
    return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  };
  const points: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    points.push(at(r0, a - step * 0.3), at(r1, a - step * 0.17), at(r1, a + step * 0.17), at(r0, a + step * 0.3), at(r0, a + step * 0.5));
  }
  return `M${points.join('L')}Z`;
}

/** `arms` spiral arms round (cx, cy), from radius `r` in to the middle, each turning 200 degrees, the first from `start`. */
function spiralArms(cx: number, cy: number, r: number, arms: number, start: number): string {
  return [...Array(arms)].map((_, arm) => {
    const points = [...Array(13)].map((_, i) => {
      const t = i / 12;
      const a = ((start + arm * (360 / arms) + t * 200) * Math.PI) / 180;
      const radius = r * (1 - t) + 1.2 * t;
      return `${(cx + radius * Math.cos(a)).toFixed(2)},${(cy + radius * Math.sin(a)).toFixed(2)}`;
    });
    return `M${points.join('L')}`;
  }).join(' ');
}

/** The full screen icons' corners' blue (custom, 2026-11-27). */
const CORNER_GRADIENT = `<linearGradient id="fsCorner" x1="0" y1="5" x2="0" y2="27" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#8ad8ff"/><stop offset=".5" stop-color="#3a8cf0"/><stop offset="1" stop-color="#2a50c8"/>
  </linearGradient>`;

/** The full screen icons' four corners (custom, 2026-11-27): each three points (x, y), a dark rim under a blue stroke. */
function corners(lines: ReadonlyArray<readonly number[]>): string {
  const paths = lines.map((p) => `M${p[0]} ${p[1]} L${p[2]} ${p[3]} L${p[4]} ${p[5]}`);
  const draw = (stroke: string, width: number): string =>
    paths.map((d) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  return draw('#1c2a7a', 4) + draw('url(#fsCorner)', 2.3);
}

/** custom (owner 2026-12-08): Advance Assist 3: an arc round (cx, cy) of radius `r` from `from` to `to` degrees
 *  (clockwise, 0 = right), and its arrowhead at `to`, `head` long. */
function arcArrow(cx: number, cy: number, r: number, from: number, to: number, head: number): { arc: string; head: string } {
  const at = (degrees: number, radius: number): string => {
    const a = (degrees * Math.PI) / 180;
    return `${(cx + radius * Math.cos(a)).toFixed(2)} ${(cy + radius * Math.sin(a)).toFixed(2)}`;
  };
  const large = (to - from + 360) % 360 > 180 ? 1 : 0;
  const tip = to + ((head / r) * 180) / Math.PI;
  return {
    arc: `M${at(from, r)} A${r} ${r} 0 ${large} 1 ${at(to, r)}`,
    head: `M${at(to, r + head * 0.85)} L${at(tip, r)} L${at(to, r - head * 0.85)} Z`,
  };
}

/** custom (owner 2026-12-08): Advance Assist 3: a footprint pointing up at (0, 0): the sole, the heel and four toes. */
const FOOTPRINT = `<path d="M-.4 -5 C1.6 -5 2.6 -3.2 2.4 -1 C2.2 1 1.2 1.8 .4 1.8 C-.6 1.8 -2 1 -2.2 -1 C-2.4 -3.2 -1.8 -5 -.4 -5 Z"/>
<ellipse cx=".1" cy="4.5" rx="1.65" ry="1.6"/>
<circle cx="-1.5" cy="-6.9" r="1.15"/><circle cx=".7" cy="-7.3" r=".9"/><circle cx="2.4" cy="-6.2" r=".75"/>`;

/** The pictures, by the icons' web names (`themeKey('Icon_SiegeRanking.png')` is `ui/icon_siegeranking.png`). */
const PICTURES: Record<string, string> = {
  // Siege Ranking: a castle of pale blue stone, its gate, a red flag on the keep
  icon_siegeranking: `
<defs>
  <linearGradient id="stone" x1="5" y1="0" x2="26" y2="0" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#f4f5fb"/><stop offset=".45" stop-color="#c9cee3"/><stop offset="1" stop-color="#8189ab"/>
  </linearGradient>
  <linearGradient id="keep" x1="10" y1="0" x2="21" y2="0" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#d3d8ec"/><stop offset="1" stop-color="#8e96b8"/>
  </linearGradient>
  <linearGradient id="flag" x1="16" y1="3" x2="22" y2="7" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ff8a6e"/><stop offset=".5" stop-color="#ec3d33"/><stop offset="1" stop-color="#b8231d"/>
  </linearGradient>
  <linearGradient id="gate" x1="0" y1="19" x2="0" y2="27" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#8a4a2a"/><stop offset="1" stop-color="#4a2210"/>
  </linearGradient>
</defs>
<line x1="15.5" y1="3.2" x2="15.5" y2="8.5" stroke="#5b3a1e" stroke-width="1.2"/>
<path d="M16 3.4 L22.4 5.2 L16 7.2 Z" fill="url(#flag)" stroke="#7d1712" stroke-width=".8" stroke-linejoin="round"/>
<path d="M5 26.6 V11.4 H6.8 V13 H8.4 V11.4 H10 V13 H10.6 V8.4 H12.4 V10 H14.2 V8.4 H16.8 V10 H18.6 V8.4 H20.4 V13 H21 V11.4 H22.6 V13 H24.2 V11.4 H26 V26.6 Z"
  fill="url(#stone)" stroke="#424a72" stroke-width="1" stroke-linejoin="round"/>
<path d="M10.6 26.6 V8.4 H12.4 V10 H14.2 V8.4 H16.8 V10 H18.6 V8.4 H20.4 V26.6 Z" fill="url(#keep)" stroke="#424a72" stroke-width="1" stroke-linejoin="round"/>
<path d="M12.9 26.6 V21.6 A2.6 2.6 0 0 1 18.1 21.6 V26.6 Z" fill="url(#gate)" stroke="#3a1a0c" stroke-width=".9"/>
<rect x="14.8" y="13.2" width="1.4" height="3" fill="#3d4466"/>
<rect x="7.2" y="16" width="1.2" height="2.6" fill="#4b5378"/>
<rect x="22.6" y="16" width="1.2" height="2.6" fill="#3d4466"/>
<path d="M5.6 20.5 H10.4 M20.6 20.5 H25.4 M10.9 18 H20.1" stroke="#9aa1c0" stroke-width=".6" opacity=".7"/>`,

  // Auto Play: a steel gear, a green play sign on its hub
  icon_autoplay: `
<defs>
  <linearGradient id="steel" x1="6" y1="6" x2="25" y2="27" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#c3cddb"/><stop offset="1" stop-color="#6e7c93"/>
  </linearGradient>
  <radialGradient id="hub" cx="14.2" cy="14.6" r="7.5" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d4dbe6"/>
  </radialGradient>
  <linearGradient id="play" x1="13" y1="12" x2="20" y2="21" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#9ef59a"/><stop offset=".5" stop-color="#34c04e"/><stop offset="1" stop-color="#1b8a35"/>
  </linearGradient>
</defs>
<path d="${gearPath(15.5, 16.2, 9, 11.6, 8)}" fill="url(#steel)" stroke="#36425a" stroke-width="1" stroke-linejoin="round"/>
<circle cx="15.5" cy="16.2" r="6.2" fill="url(#hub)" stroke="#5c6a82" stroke-width=".9"/>
<path d="M13.4 12.4 L20.2 16.2 L13.4 20 Z" fill="url(#play)" stroke="#11602a" stroke-width=".9" stroke-linejoin="round"/>`,

  // Pet Filter: a brown paw print over a blue funnel
  icon_petfilter: `
<defs>
  <linearGradient id="glass" x1="7" y1="0" x2="24" y2="0" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#bfe4ff"/><stop offset=".45" stop-color="#5aa4ec"/><stop offset="1" stop-color="#2a5fb0"/>
  </linearGradient>
  <linearGradient id="mouth" x1="0" y1="13" x2="0" y2="17" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#1d4a90"/><stop offset="1" stop-color="#3c7fd0"/>
  </linearGradient>
  <linearGradient id="paw" x1="9" y1="3" x2="22" y2="15" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#d9946a"/><stop offset=".55" stop-color="#a45c3a"/><stop offset="1" stop-color="#743a22"/>
  </linearGradient>
</defs>
<path d="M7.6 17.2 Q15.5 19.8 23.4 17.2 L17.3 23.2 V27.6 H13.7 V23.2 Z" fill="url(#glass)" stroke="#1a3878" stroke-width="1" stroke-linejoin="round"/>
<ellipse cx="15.5" cy="17.2" rx="7.9" ry="2.1" fill="url(#mouth)" stroke="#1a3878" stroke-width="1"/>
<g fill="url(#paw)" stroke="#4a2214" stroke-width=".9">
  <path d="M15.5 9.6 C20.4 9.6 22 14.6 20.2 16 C18.8 17 17.2 15.9 15.5 15.9 C13.8 15.9 12.2 17 10.8 16 C9 14.6 10.6 9.6 15.5 9.6 Z"/>
  <ellipse cx="8.3" cy="9.8" rx="1.9" ry="2.4" transform="rotate(-30 8.3 9.8)"/>
  <ellipse cx="12.3" cy="5.9" rx="1.9" ry="2.5" transform="rotate(-12 12.3 5.9)"/>
  <ellipse cx="18.7" cy="5.9" rx="1.9" ry="2.5" transform="rotate(12 18.7 5.9)"/>
  <ellipse cx="22.7" cy="9.8" rx="1.9" ry="2.4" transform="rotate(30 22.7 9.8)"/>
</g>
<g fill="#f2bc96" opacity=".7"><ellipse cx="14" cy="11.8" rx="1.6" ry=".9"/><ellipse cx="11.8" cy="5" rx=".5" ry=".7"/><ellipse cx="7.9" cy="9" rx=".5" ry=".7"/></g>
<path d="M9.8 18.6 L13 21.8" stroke="#e8f6ff" stroke-width=".9" opacity=".8"/>`,

  // 2026-11-20 (owner, "make one for Teleporter window and Awaken window"):
  // Teleport: a blue portal swirling in to a white-hot middle, two sparkles
  icon_teleport: `
<defs>
  <radialGradient id="warp" cx="15.5" cy="16.2" r="9.6" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff"/><stop offset=".22" stop-color="#c8f6ff"/><stop offset=".5" stop-color="#4ab8ff"/>
    <stop offset=".8" stop-color="#3a52dc"/><stop offset="1" stop-color="#2c1c8e"/>
  </radialGradient>
</defs>
<circle cx="15.5" cy="16.2" r="9.4" fill="url(#warp)" stroke="#1c1a6a" stroke-width="1"/>
<path d="${spiralArms(15.5, 16.2, 8.8, 4, 0)}" fill="none" stroke="#2434a8" stroke-width="1.1" stroke-linecap="round" opacity=".55"/>
<path d="${spiralArms(15.5, 16.2, 8.8, 4, 45)}" fill="none" stroke="#f0fcff" stroke-width=".9" stroke-linecap="round" opacity=".9"/>
<circle cx="15.5" cy="16.2" r="2" fill="#fff"/>
<path d="${starPath(24.6, 6.6, 2.6, 0.6, 4)}" fill="#fff" stroke="#2a3ab8" stroke-width=".5" stroke-linejoin="round"/>
<path d="${starPath(6.6, 25, 1.9, 0.45, 4)}" fill="#fff" stroke="#2a3ab8" stroke-width=".45" stroke-linejoin="round"/>`,

  // Awaken: a steel sword, hilt down at the left, in a violet glow, a gold burst on its blade, sparkles
  icon_awaken: `
<defs>
  <radialGradient id="aura" cx="15.5" cy="15.2" r="11" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#d8b4ff" stop-opacity=".95"/><stop offset=".6" stop-color="#a86aff" stop-opacity=".45"/>
    <stop offset="1" stop-color="#a86aff" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="blade" x1="0" y1="-1.7" x2="0" y2="1.7" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#c8d2e6"/><stop offset="1" stop-color="#6a7896"/>
  </linearGradient>
  <linearGradient id="hilt" x1="0" y1="-4" x2="0" y2="4" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff2a8"/><stop offset=".5" stop-color="#f4b42a"/><stop offset="1" stop-color="#a8640a"/>
  </linearGradient>
</defs>
<ellipse cx="15.5" cy="15.2" rx="12" ry="6.2" transform="rotate(-45 15.5 15.2)" fill="url(#aura)"/>
<g transform="translate(9.4 22.4) rotate(-45)">
  <path d="M1.4 -1.7 H17.6 L20.4 0 L17.6 1.7 H1.4 Z" fill="url(#blade)" stroke="#2c2a4a" stroke-width=".9" stroke-linejoin="round"/>
  <path d="M2.4 0 H17.8" stroke="#8a96b4" stroke-width=".6"/>
  <path d="M2 -1 H17.4" stroke="#fff" stroke-width=".5" opacity=".9"/>
  <path d="M-.4 -4.2 H1.4 V4.2 H-.4 Z" fill="url(#hilt)" stroke="#5a3006" stroke-width=".8" stroke-linejoin="round"/>
  <rect x="-4.6" y="-.95" width="4.2" height="1.9" fill="#7a3e1a" stroke="#3a1a08" stroke-width=".7"/>
  <circle cx="-5.6" cy="0" r="1.35" fill="url(#hilt)" stroke="#5a3006" stroke-width=".7"/>
</g>
<path d="${starPath(18.4, 13.2, 5, 1.1, 4)}" fill="#fffbe0" stroke="#c87a08" stroke-width=".6" stroke-linejoin="round"/>
<circle cx="18.4" cy="13.2" r="1.2" fill="#fff"/>
<path d="${starPath(24.6, 21.4, 2, 0.5, 4)}" fill="#f4e6ff" stroke="#7a3ad8" stroke-width=".45" stroke-linejoin="round"/>
<path d="${starPath(8.4, 8.4, 1.7, 0.42, 4)}" fill="#f4e6ff" stroke="#7a3ad8" stroke-width=".45" stroke-linejoin="round"/>`,

  // custom (owner 2026-11-20): the Quick Job Change window: a steel sword and a wooden staff crossed, a gold arrow rising
  // over them (the next job)
  icon_jobchange: `
<defs>
  <linearGradient id="jcBlade" x1="0" y1="-1.5" x2="0" y2="1.5" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#c8d2e6"/><stop offset="1" stop-color="#6a7896"/>
  </linearGradient>
  <linearGradient id="jcStaff" x1="0" y1="-1.2" x2="0" y2="1.2" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#e8b878"/><stop offset=".55" stop-color="#a8682c"/><stop offset="1" stop-color="#6a3a12"/>
  </linearGradient>
  <linearGradient id="jcArrow" x1="0" y1="4" x2="0" y2="20" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff6b8"/><stop offset=".45" stop-color="#ffc42a"/><stop offset="1" stop-color="#c87a08"/>
  </linearGradient>
</defs>
<g transform="translate(7.6 24.6) rotate(-45)">
  <path d="M1.2 -1.5 H16.6 L19 0 L16.6 1.5 H1.2 Z" fill="url(#jcBlade)" stroke="#2c2a4a" stroke-width=".8" stroke-linejoin="round"/>
  <path d="M-.3 -3.4 H1.2 V3.4 H-.3 Z" fill="#f4b42a" stroke="#5a3006" stroke-width=".7" stroke-linejoin="round"/>
  <rect x="-3.8" y="-.8" width="3.5" height="1.6" fill="#7a3e1a" stroke="#3a1a08" stroke-width=".6"/>
</g>
<g transform="translate(24.4 24.6) rotate(-135)">
  <rect x="0" y="-1.1" width="18" height="2.2" rx="1" fill="url(#jcStaff)" stroke="#3a1a08" stroke-width=".7"/>
  <circle cx="19.2" cy="0" r="2.3" fill="#7ad8ff" stroke="#1c5a8a" stroke-width=".7"/>
  <circle cx="18.6" cy="-.6" r=".7" fill="#fff"/>
</g>
<path d="M15.5 4.2 L21.4 11 H18 V19.6 H13 V11 H9.6 Z" fill="url(#jcArrow)" stroke="#7a4206" stroke-width=".9" stroke-linejoin="round"/>
<path d="M15.5 6.4 L18.6 10.2" stroke="#fff" stroke-width=".7" opacity=".85" stroke-linecap="round"/>`,

  // 2026-11-28 (owner, "create icons for Redeem Code, Item Directory and Vote"):
  // Redeem Code: a gold coupon, tilted, notched at both ends, its red stub torn along a dotted line, a red star on it
  icon_redeemcode: `
<defs>
  <linearGradient id="rcTicket" x1="0" y1="-6" x2="0" y2="6" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff6c0"/><stop offset=".5" stop-color="#ffcc3a"/><stop offset="1" stop-color="#d88a10"/>
  </linearGradient>
  <linearGradient id="rcStub" x1="0" y1="-6" x2="0" y2="6" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ff9a8a"/><stop offset=".5" stop-color="#e8322a"/><stop offset="1" stop-color="#a8141a"/>
  </linearGradient>
</defs>
<g transform="translate(15.5 16.6) rotate(-18)">
  <path d="M-10.5 -6 H10.5 V-2 A2 2 0 0 0 10.5 2 V6 H-10.5 V2 A2 2 0 0 0 -10.5 -2 Z" fill="url(#rcTicket)"/>
  <path d="M-10.5 -6 H-4.5 V6 H-10.5 V2 A2 2 0 0 0 -10.5 -2 Z" fill="url(#rcStub)"/>
  <path d="M-10.5 -6 H10.5 V-2 A2 2 0 0 0 10.5 2 V6 H-10.5 V2 A2 2 0 0 0 -10.5 -2 Z" fill="none" stroke="#6a3a06" stroke-width=".9" stroke-linejoin="round"/>
  <path d="M-4.5 -5.3 V5.3" stroke="#6a3a06" stroke-width=".7" stroke-dasharray="1.1 .9"/>
  <path d="${starPath(3.2, 0.2, 3.7, 1.55)}" fill="#e8322a" stroke="#7a1010" stroke-width=".7" stroke-linejoin="round"/>
  <path d="M-3.4 -4.6 H9" stroke="#fff" stroke-width=".7" opacity=".75" stroke-linecap="round"/>
  <circle cx="-7.6" cy="0" r="1" fill="#ffe0d8" stroke="#7a1010" stroke-width=".5"/>
</g>
<path d="${starPath(25, 6.8, 2.4, 0.55, 4)}" fill="#fff" stroke="#c87a08" stroke-width=".5" stroke-linejoin="round"/>`,

  // Item Directory: a blue book with gold corners and pages showing, a magnifying glass over its lower right
  icon_itemdirectory: `
<defs>
  <linearGradient id="idCover" x1="7" y1="0" x2="21" y2="0" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#2a4a9a"/><stop offset=".3" stop-color="#4a7ade"/><stop offset="1" stop-color="#2a4aa8"/>
  </linearGradient>
  <radialGradient id="idLens" cx="19.4" cy="18.8" r="4.8" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset=".7" stop-color="#cdeeff" stop-opacity=".85"/>
    <stop offset="1" stop-color="#8ac8f0" stop-opacity=".9"/>
  </radialGradient>
  <linearGradient id="idRing" x1="0" y1="14" x2="0" y2="25" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#b8c4d8"/><stop offset="1" stop-color="#5a6680"/>
  </linearGradient>
</defs>
<path d="M9.4 7.4 H22.4 V25 H9.4 Z" fill="#fffaf0" stroke="#5a4a3a" stroke-width=".8"/>
<path d="M21 9 V24 M19.8 9 V24" stroke="#c8b8a0" stroke-width=".5"/>
<path d="M7 5.6 H20.6 V23.6 H7 Z" fill="url(#idCover)" stroke="#142050" stroke-width="1" stroke-linejoin="round"/>
<path d="M9.2 5.6 V23.6" stroke="#142050" stroke-width=".7"/>
<path d="M7.6 6.4 V22.8" stroke="#8ab0ff" stroke-width=".6" opacity=".8"/>
<path d="M17.6 5.6 H20.6 V8.6 Z M20.6 20.6 V23.6 H17.6 Z" fill="#ffc42a" stroke="#7a4a06" stroke-width=".5" stroke-linejoin="round"/>
<path d="M14.8 9 L17 11.4 L14.8 13.8 L12.6 11.4 Z" fill="#ffd84a" stroke="#7a4a06" stroke-width=".6" stroke-linejoin="round"/>
<path d="M11.6 16.4 H17.6 M11.6 18.4 H16" stroke="#9ab8ff" stroke-width=".7" opacity=".7"/>
<path d="M22.6 22.2 L27.2 26.8" stroke="#2a1606" stroke-width="3.6" stroke-linecap="round"/>
<path d="M22.6 22.2 L27.2 26.8" stroke="#a8682c" stroke-width="2.2" stroke-linecap="round"/>
<circle cx="19.4" cy="18.8" r="4.8" fill="url(#idLens)" stroke="url(#idRing)" stroke-width="1.6"/>
<circle cx="19.4" cy="18.8" r="5.6" fill="none" stroke="#2c2a4a" stroke-width=".7"/>
<circle cx="19.4" cy="18.8" r="4" fill="none" stroke="#2c2a4a" stroke-width=".5"/>
<path d="M17 16.6 A3 3 0 0 1 20 15.6" stroke="#fff" stroke-width=".8" fill="none" stroke-linecap="round"/>`,

  // Vote: a white card with a green tick going into the slot of a blue ballot box with a gold star
  icon_vote: `
<defs>
  <linearGradient id="vtBox" x1="7" y1="0" x2="24" y2="0" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#8ac8ff"/><stop offset=".45" stop-color="#3a84e0"/><stop offset="1" stop-color="#1e4aa0"/>
  </linearGradient>
  <linearGradient id="vtLid" x1="0" y1="13.4" x2="0" y2="16.8" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#4a8ae8"/><stop offset="1" stop-color="#1a3a8a"/>
  </linearGradient>
</defs>
<g transform="translate(0 1.2) rotate(-8 15.5 10)">
  <rect x="11" y="3.6" width="9" height="12" rx=".8" fill="#ffffff" stroke="#3a3a5a" stroke-width=".8"/>
  <path d="M13 9.6 L15 11.8 L18.4 6.8" fill="none" stroke="#1f9a3a" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
</g>
<rect x="7" y="16.2" width="17" height="10.4" rx=".8" fill="url(#vtBox)" stroke="#102a6a" stroke-width="1" stroke-linejoin="round"/>
<rect x="5.8" y="13.6" width="19.4" height="3.2" rx=".8" fill="url(#vtLid)" stroke="#102a6a" stroke-width=".9"/>
<rect x="10.6" y="14.6" width="9.8" height="1.2" rx=".5" fill="#0a1030"/>
<path d="${starPath(15.5, 21.6, 3.3, 1.4)}" fill="#ffd84a" stroke="#7a4a06" stroke-width=".6" stroke-linejoin="round"/>
<path d="M8 18 V25" stroke="#c8e6ff" stroke-width=".7" opacity=".7"/>`,

  // custom (owner 2026-12-23): the GM Panel: a steel gear with a gold star in its middle
  icon_gmpanel: `
<defs>
  <linearGradient id="gmGear" x1="7" y1="6" x2="24" y2="26" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#f4f8ff"/><stop offset=".45" stop-color="#9fb2cc"/><stop offset="1" stop-color="#4c5f80"/>
  </linearGradient>
  <radialGradient id="gmHub" cx="14.4" cy="14.6" r="8" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#5a7cf0"/><stop offset="1" stop-color="#16246a"/>
  </radialGradient>
</defs>
<path d="${gearPath(16, 16.4, 8.8, 11.4, 8)}" fill="url(#gmGear)" stroke="#1c2840" stroke-width="1" stroke-linejoin="round"/>
<circle cx="16" cy="16.4" r="6.8" fill="url(#gmHub)" stroke="#1c2840" stroke-width=".9"/>
<path d="${starPath(16, 16.7, 5.4, 2.4)}" fill="#ffd84a" stroke="#7a4a06" stroke-width=".7" stroke-linejoin="round"/>
<path d="M9.2 11.4 A8.6 8.6 0 0 1 14 8.2" fill="none" stroke="#ffffff" stroke-width=".9" stroke-linecap="round" opacity=".9"/>`,

  // custom (owner 2026-12-23): the VIP Drops window: a violet gift box with a gold ribbon, a gold star over it
  icon_vipdrops: `
<defs>
  <linearGradient id="giftBox" x1="7" y1="15" x2="24" y2="27" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#b98cff"/><stop offset=".55" stop-color="#7a3fd8"/><stop offset="1" stop-color="#451a94"/>
  </linearGradient>
  <linearGradient id="giftGold" x1="0" y1="7" x2="0" y2="27" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff0a0"/><stop offset=".5" stop-color="#ffc832"/><stop offset="1" stop-color="#c47a08"/>
  </linearGradient>
</defs>
<rect x="7.6" y="17" width="16.8" height="9.6" rx=".8" fill="url(#giftBox)" stroke="#2a0c5c" stroke-width="1"/>
<rect x="6.4" y="13.4" width="19.2" height="4.4" rx=".8" fill="url(#giftBox)" stroke="#2a0c5c" stroke-width="1"/>
<rect x="14.2" y="13.6" width="3.6" height="12.8" fill="url(#giftGold)" stroke="#7a4a06" stroke-width=".6"/>
<path d="M16 13.2 C12 12.8 9.4 11 10.4 9 C11.6 7 15 9.4 16 13.2 Z M16 13.2 C20 12.8 22.6 11 21.6 9 C20.4 7 17 9.4 16 13.2 Z"
  fill="url(#giftGold)" stroke="#7a4a06" stroke-width=".8" stroke-linejoin="round"/>
<path d="${starPath(23.4, 8.2, 3.6, 1.5)}" fill="#ffe26a" stroke="#7a4a06" stroke-width=".6" stroke-linejoin="round"/>
<path d="M8.6 14.6 H13" stroke="#e6d4ff" stroke-width=".8" stroke-linecap="round" opacity=".9"/>`,

  // 2026-12-25 (Invite Friends): the Invite Friends window: two players side by side (a blue one in front, a green one
  // behind) and a gold plus over them
  icon_invite: `
<defs>
  <linearGradient id="invBlue" x1="0" y1="9" x2="0" y2="27" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#9fd0ff"/><stop offset=".5" stop-color="#3f8fe8"/><stop offset="1" stop-color="#1b4fa8"/>
  </linearGradient>
  <linearGradient id="invGreen" x1="0" y1="8" x2="0" y2="26" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#c4f29a"/><stop offset=".5" stop-color="#5fbf3a"/><stop offset="1" stop-color="#2c7a1c"/>
  </linearGradient>
  <linearGradient id="invGold" x1="0" y1="4" x2="0" y2="14" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff0a0"/><stop offset=".5" stop-color="#ffc832"/><stop offset="1" stop-color="#c47a08"/>
  </linearGradient>
</defs>
<circle cx="19.6" cy="12.6" r="3.5" fill="url(#invGreen)" stroke="#17480e" stroke-width=".9"/>
<path d="M13.6 25.6 C13.6 19.6 16 17 19.6 17 C23.2 17 25.6 19.6 25.6 25.6 Z" fill="url(#invGreen)" stroke="#17480e" stroke-width=".9" stroke-linejoin="round"/>
<circle cx="12.2" cy="14" r="4" fill="url(#invBlue)" stroke="#0f2f6a" stroke-width=".9"/>
<path d="M5.4 27 C5.4 21 8.2 18.8 12.2 18.8 C16.2 18.8 19 21 19 27 Z" fill="url(#invBlue)" stroke="#0f2f6a" stroke-width=".9" stroke-linejoin="round"/>
<path d="M22.4 4.6 H25 V7.2 H27.6 V9.8 H25 V12.4 H22.4 V9.8 H19.8 V7.2 H22.4 Z" fill="url(#invGold)" stroke="#7a4a06" stroke-width=".7" stroke-linejoin="round"/>
<path d="M10 11.8 A3 3 0 0 1 12.4 11" fill="none" stroke="#ffffff" stroke-width=".8" stroke-linecap="round" opacity=".9"/>`,

  // custom (owner 2026-12-08): the Quick Sell window: a brown penya pouch tied at the neck, a gold coin in front of it and
  // a yellow lightning bolt beside it (quick)
  icon_quicksell: `
<defs>
  <linearGradient id="qsBag" x1="8" y1="0" x2="24" y2="0" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#e8b67a"/><stop offset=".45" stop-color="#b8743a"/><stop offset="1" stop-color="#6e3c16"/>
  </linearGradient>
  <linearGradient id="qsNeck" x1="0" y1="7" x2="0" y2="13" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#f0c48c"/><stop offset="1" stop-color="#9a5a26"/>
  </linearGradient>
  <radialGradient id="qsCoin" cx="19.4" cy="19.8" r="6" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fffbe0"/><stop offset=".45" stop-color="#ffd84a"/><stop offset="1" stop-color="#c88a10"/>
  </radialGradient>
  <linearGradient id="qsBolt" x1="0" y1="3" x2="0" y2="15" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fffcc0"/><stop offset=".5" stop-color="#ffe23a"/><stop offset="1" stop-color="#f0a010"/>
  </linearGradient>
</defs>
<path d="M12.2 12.6 C8.4 15 7 19.6 8.4 23.4 C9.8 26.8 13.4 27.4 16 27.4 C18.6 27.4 22.2 26.8 23.6 23.4 C25 19.6 23.6 15 19.8 12.6 Z"
  fill="url(#qsBag)" stroke="#4a2408" stroke-width="1" stroke-linejoin="round"/>
<path d="M12.4 7.4 L13.6 12.6 H18.4 L19.6 7.4 Q17.8 8.8 16 7.6 Q14.2 8.8 12.4 7.4 Z" fill="url(#qsNeck)" stroke="#4a2408" stroke-width=".9" stroke-linejoin="round"/>
<rect x="12.6" y="11.6" width="6.8" height="1.8" rx=".8" fill="#c8302a" stroke="#5a0c08" stroke-width=".6"/>
<path d="M10 17 C9.6 19.4 10 22 11.2 23.8" fill="none" stroke="#f6d2a2" stroke-width=".8" stroke-linecap="round" opacity=".8"/>
<circle cx="20.4" cy="21.2" r="5.4" fill="url(#qsCoin)" stroke="#6a4006" stroke-width=".9"/>
<circle cx="20.4" cy="21.2" r="3.7" fill="none" stroke="#b07810" stroke-width=".7"/>
<path d="M20.4 18.8 L21.1 20.5 L22.8 21.2 L21.1 21.9 L20.4 23.6 L19.7 21.9 L18 21.2 L19.7 20.5 Z" fill="#fffbe0" stroke="#a06a08" stroke-width=".4" stroke-linejoin="round"/>
<path d="M8.6 3.2 L4.4 10.4 H7.6 L5.8 15.6 L11.6 8 H8.4 L10.8 3.2 Z" fill="url(#qsBolt)" stroke="#7a4a06" stroke-width=".8" stroke-linejoin="round"/>`,

  // custom (owner 2026-11-27, "a full screen button"): the full screen button (hud/fullscreenButton.ts): a pale blue
  // screen with four blue corners pointing out; and, while in full screen, the four corners pointing in
  icon_fullscreen: `
<defs>
  <linearGradient id="fsScreen" x1="0" y1="11.6" x2="0" y2="20.8" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#c8ecff"/><stop offset="1" stop-color="#6ab4f0"/>
  </linearGradient>
  ${CORNER_GRADIENT}
</defs>
<rect x="10.6" y="11.6" width="9.8" height="9.2" rx=".9" fill="url(#fsScreen)" stroke="#1c2a7a" stroke-width=".9"/>
${corners([[6, 11.6, 6, 6.8, 10.8, 6.8], [20.2, 6.8, 25, 6.8, 25, 11.6], [25, 20.8, 25, 25.6, 20.2, 25.6], [10.8, 25.6, 6, 25.6, 6, 20.8]])}`,
  icon_fullscreenexit: `
<defs>${CORNER_GRADIENT}</defs>
${corners([[6.6, 12.4, 11.4, 12.4, 11.4, 7.6], [19.6, 7.6, 19.6, 12.4, 24.4, 12.4], [24.4, 20, 19.6, 20, 19.6, 24.8], [11.4, 24.8, 11.4, 20, 6.6, 20]])}`,

  // custom (owner 2026-12-25, Photo Mode): the Photo Mode button (photo/photoButton.ts): a camera in the full screen
  // button's blues, its lens a dark glass with a white glint, a small yellow flash lamp at its top right
  icon_photo: `
<defs>
  <linearGradient id="phBody" x1="0" y1="10.6" x2="0" y2="23.6" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#c8ecff"/><stop offset="1" stop-color="#5aa4ea"/>
  </linearGradient>
  <radialGradient id="phLens" cx="14.6" cy="15.8" r="5.4" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#9ad8ff"/><stop offset=".45" stop-color="#2a5ad0"/><stop offset="1" stop-color="#14205e"/>
  </radialGradient>
</defs>
<path d="M11.6 10.8 L12.8 8.2 H18.6 L19.8 10.8 Z" fill="#8ad0ff" stroke="#1c2a7a" stroke-width=".9" stroke-linejoin="round"/>
<rect x="5.6" y="10.6" width="20.2" height="13" rx="2.2" fill="url(#phBody)" stroke="#1c2a7a" stroke-width=".9"/>
<circle cx="15.7" cy="17.1" r="4.9" fill="#f4fbff" stroke="#1c2a7a" stroke-width=".9"/>
<circle cx="15.7" cy="17.1" r="3.4" fill="url(#phLens)" stroke="#14205e" stroke-width=".6"/>
<circle cx="14.5" cy="15.9" r="1" fill="#ffffff"/>
<rect x="21.6" y="12.3" width="2.6" height="1.8" rx=".5" fill="#ffe36a" stroke="#8a6a08" stroke-width=".5"/>`,

  // custom (owner 2026-12-08, "New icon for Advance Assist System"): Advance Assist 3: a Ringmaster's staff (wood, gold
  // bands, a gold ring holding a sky-blue gem) rising to the right, a glowing pink heart with a white plus at its top left
  // and a small silver chain link (the main and the Assist) at its bottom right
  icon_advanceassist: `
<defs>
  <linearGradient id="aaStaff" x1="0" y1="-1.2" x2="0" y2="1.2" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#f0c48a"/><stop offset=".55" stop-color="#b0702e"/><stop offset="1" stop-color="#6a3a12"/>
  </linearGradient>
  <linearGradient id="aaGold" x1="0" y1="-3.6" x2="0" y2="3.6" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff6b8"/><stop offset=".5" stop-color="#f4b42a"/><stop offset="1" stop-color="#a8640a"/>
  </linearGradient>
  <radialGradient id="aaGem" cx="-.6" cy="-.6" r="2.2" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#8ae0ff"/><stop offset="1" stop-color="#2a7ad0"/>
  </radialGradient>
  <radialGradient id="aaGlow" cx="10.2" cy="10.6" r="7.4" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffd0e4" stop-opacity=".95"/><stop offset=".55" stop-color="#ff8ab8" stop-opacity=".45"/>
    <stop offset="1" stop-color="#ff8ab8" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="aaHeart" x1="0" y1="-4.6" x2="0" y2="3.8" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffa8c8"/><stop offset=".5" stop-color="#f0407a"/><stop offset="1" stop-color="#b01a4a"/>
  </linearGradient>
  <linearGradient id="aaLink" x1="19" y1="18" x2="28" y2="27" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#bcd0ea"/><stop offset="1" stop-color="#6a7c9e"/>
  </linearGradient>
</defs>
<g transform="translate(6.2 25.8) rotate(-45)">
  <rect x="0" y="-1.15" width="16.4" height="2.3" rx="1.1" fill="url(#aaStaff)" stroke="#3a1a08" stroke-width=".75"/>
  <path d="M.8 -.5 H15.6" stroke="#ffe2b4" stroke-width=".5" opacity=".75" stroke-linecap="round"/>
  <rect x="3.2" y="-1.6" width="1.4" height="3.2" rx=".4" fill="url(#aaGold)" stroke="#5a3006" stroke-width=".55"/>
  <rect x="14.6" y="-1.8" width="1.8" height="3.6" rx=".5" fill="url(#aaGold)" stroke="#5a3006" stroke-width=".6"/>
  <g transform="translate(19.6 0)">
    <circle r="3.3" fill="none" stroke="#5a3006" stroke-width="2.4"/>
    <circle r="3.3" fill="none" stroke="url(#aaGold)" stroke-width="1.3"/>
    <circle r="1.7" fill="url(#aaGem)" stroke="#1c4a8a" stroke-width=".55"/>
  </g>
</g>
<circle cx="10.2" cy="10.6" r="7.4" fill="url(#aaGlow)"/>
<g transform="translate(10.2 10.8)">
  <path d="M0 3.8 C-1.2 2.8 -4.8 .6 -4.8 -1.8 C-4.8 -3.7 -3.4 -4.7 -2 -4.7 C-1 -4.7 -.3 -4.1 0 -3.4 C.3 -4.1 1 -4.7 2 -4.7 C3.4 -4.7 4.8 -3.7 4.8 -1.8 C4.8 .6 1.2 2.8 0 3.8 Z"
    fill="url(#aaHeart)" stroke="#6a0828" stroke-width=".85" stroke-linejoin="round"/>
  <path d="M0 -2.9 V.9 M-1.9 -1 H1.9" stroke="#ffffff" stroke-width="1.35" stroke-linecap="round"/>
  <path d="M-3.6 -2.6 Q-3.4 -3.8 -2.2 -3.9" fill="none" stroke="#ffe4ee" stroke-width=".6" stroke-linecap="round" opacity=".9"/>
</g>
<g fill="none" stroke-linecap="round">
  <rect x="17.6" y="21.2" width="6.6" height="3.6" rx="1.8" transform="rotate(-45 20.9 23)" stroke="#2c3450" stroke-width="2.4"/>
  <rect x="17.6" y="21.2" width="6.6" height="3.6" rx="1.8" transform="rotate(-45 20.9 23)" stroke="url(#aaLink)" stroke-width="1.2"/>
  <rect x="21.4" y="17.6" width="6.6" height="3.6" rx="1.8" transform="rotate(45 24.7 19.4)" stroke="#2c3450" stroke-width="2.4"/>
  <rect x="21.4" y="17.6" width="6.6" height="3.6" rx="1.8" transform="rotate(45 24.7 19.4)" stroke="url(#aaLink)" stroke-width="1.2"/>
  <path d="M19.6 21.6 L21.4 19.8" stroke="#2c3450" stroke-width="2.4"/>
  <path d="M19.6 21.6 L21.4 19.8" stroke="url(#aaLink)" stroke-width="1.2"/>
</g>
<path d="${starPath(25.2, 7.4, 2.1, 0.5, 4)}" fill="#fff" stroke="#c87a08" stroke-width=".45" stroke-linejoin="round"/>`,

  // custom (owner 2026-12-08, "New dedicated icon for Rebuff All button"): Advance Assist 3: two green arrows circling a
  // gold sparkle rising on a short trail
  icon_assistrebuff: (() => {
    const top = arcArrow(15.5, 16.2, 8.4, 200, 318, 3.6);
    const bottom = arcArrow(15.5, 16.2, 8.4, 20, 138, 3.6);
    return `
<defs>
  <linearGradient id="rbArrow" x1="6" y1="6" x2="25" y2="27" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#c8ffd8"/><stop offset=".5" stop-color="#3ad07a"/><stop offset="1" stop-color="#14904a"/>
  </linearGradient>
  <linearGradient id="rbStar" x1="0" y1="9" x2="0" y2="18.4" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fffbe0"/><stop offset=".45" stop-color="#ffd23a"/><stop offset="1" stop-color="#e08a10"/>
  </linearGradient>
  <linearGradient id="rbTrail" x1="0" y1="14" x2="0" y2="23" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffd23a" stop-opacity=".95"/><stop offset="1" stop-color="#ffd23a" stop-opacity="0"/>
  </linearGradient>
</defs>
<g fill="none" stroke-linecap="round">
  <path d="${top.arc} ${bottom.arc}" stroke="#0c4a2a" stroke-width="3.8"/>
  <path d="${top.arc} ${bottom.arc}" stroke="url(#rbArrow)" stroke-width="2.2"/>
</g>
<path d="${top.head} ${bottom.head}" fill="#3ad07a" stroke="#0c4a2a" stroke-width=".85" stroke-linejoin="round"/>
<path d="M15.5 17.6 V22.4 M13.2 18.8 V21.2 M17.8 18.8 V21.2" stroke="url(#rbTrail)" stroke-width="1.2" stroke-linecap="round"/>
<path d="${starPath(15.5, 13.8, 4.6, 1.25, 4)}" fill="url(#rbStar)" stroke="#8a4a06" stroke-width=".65" stroke-linejoin="round"/>
<circle cx="15.5" cy="13.8" r=".95" fill="#fff"/>`;
  })(),

  // custom (owner 2026-12-08, "Make icons for Stay and Follow button"): Advance Assist 3: Follow: two brown footprints
  // stepping up, a green arrow rising beside them
  icon_assistfollow: `
<defs>
  <linearGradient id="flFoot" x1="0" y1="-8" x2="0" y2="6" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#c8844e"/><stop offset=".5" stop-color="#8a4626"/><stop offset="1" stop-color="#5a2a14"/>
  </linearGradient>
  <linearGradient id="flArrow" x1="20" y1="26" x2="25" y2="11" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#1b8a35"/><stop offset=".5" stop-color="#34c04e"/><stop offset="1" stop-color="#9ef59a"/>
  </linearGradient>
</defs>
<g fill="url(#flFoot)" stroke="#4a2214" stroke-width=".75">
  <g transform="translate(7.6 19.4) rotate(10) scale(-.9 .9)">${FOOTPRINT}</g>
  <g transform="translate(15 12.2) rotate(10) scale(.9)">${FOOTPRINT}</g>
</g>
<path d="M20.14 24.92 L22.34 16.71 L20.5 16.21 L24.57 11.6 L26.3 17.77 L24.46 17.27 L22.26 25.48 Z" fill="url(#flArrow)" stroke="#0c5a20" stroke-width=".85" stroke-linejoin="round"/>
<path d="M21 23.6 L22.9 16.6" stroke="#d8ffd8" stroke-width=".55" opacity=".8" stroke-linecap="round"/>`,

  // custom (owner 2026-12-08, "Make icons for Stay and Follow button"): Advance Assist 3: Stay: a red flag on a wooden
  // pole with a gold tip, planted in a green mound
  icon_assiststay: `
<defs>
  <linearGradient id="stFlag" x1="12" y1="5" x2="24" y2="15" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ff8a6e"/><stop offset=".5" stop-color="#ec3d33"/><stop offset="1" stop-color="#b8231d"/>
  </linearGradient>
  <linearGradient id="stPole" x1="10.6" y1="0" x2="12.6" y2="0" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#e8b878"/><stop offset=".55" stop-color="#a8682c"/><stop offset="1" stop-color="#6a3a12"/>
  </linearGradient>
  <radialGradient id="stMound" cx="14" cy="22.6" r="10" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#b8f08a"/><stop offset=".55" stop-color="#5ab840"/><stop offset="1" stop-color="#2a7a22"/>
  </radialGradient>
</defs>
<path d="M5.4 26.4 C6.8 21.6 11 20.6 15.5 20.6 C20 20.6 24.2 21.6 25.6 26.4 Z" fill="url(#stMound)" stroke="#1a4a14" stroke-width=".9" stroke-linejoin="round"/>
<path d="M8.6 23.4 L9.2 22.2 M19.8 22.6 L20.6 21.6 M22.4 24.2 L23.2 23.2" stroke="#2a7a22" stroke-width=".6" stroke-linecap="round"/>
<rect x="10.6" y="6" width="2" height="17.2" rx=".6" fill="url(#stPole)" stroke="#3a1a08" stroke-width=".7"/>
<path d="M12.6 7 C15.4 5.6 18 8.4 23.8 6.8 C22.6 9.4 22.6 11.4 23.8 14 C18 15.6 15.4 12.8 12.6 14.2 Z" fill="url(#stFlag)" stroke="#7d1712" stroke-width=".85" stroke-linejoin="round"/>
<path d="M13.6 8.2 C15.6 7.4 17.4 9 20.6 8.4" fill="none" stroke="#ffd2c4" stroke-width=".6" opacity=".85" stroke-linecap="round"/>
<circle cx="11.6" cy="5.2" r="1.6" fill="#ffc42a" stroke="#7a4206" stroke-width=".65"/>
<circle cx="11.1" cy="4.7" r=".5" fill="#fff"/>`,

  // custom (owner 2026-12-08, "make icons for Quiz Event and Dungeons"):
  // Quiz Event: a pale blue speech bubble with a big gold question mark, a gold sparkle at its corner
  icon_quiz: `
<defs>
  <linearGradient id="qzBubble" x1="0" y1="5" x2="0" y2="22" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#d6eeff"/><stop offset="1" stop-color="#78b4ee"/>
  </linearGradient>
  <linearGradient id="qzMark" x1="0" y1="7" x2="0" y2="21" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff6b8"/><stop offset=".45" stop-color="#ffc42a"/><stop offset="1" stop-color="#e07808"/>
  </linearGradient>
</defs>
<path d="M8.4 5.2 H22.6 A3.2 3.2 0 0 1 25.8 8.4 V17.6 A3.2 3.2 0 0 1 22.6 20.8 H13.6 L8 26.4 L9.2 20.8 H8.4 A3.2 3.2 0 0 1 5.2 17.6 V8.4 A3.2 3.2 0 0 1 8.4 5.2 Z"
  fill="url(#qzBubble)" stroke="#1c3a7a" stroke-width="1" stroke-linejoin="round"/>
<path d="M7 8.2 A2 2 0 0 1 9 6.4 H14" stroke="#fff" stroke-width=".8" fill="none" stroke-linecap="round" opacity=".9"/>
<path d="M12.4 10.6 A3.2 3.2 0 1 1 17.2 13.4 Q15.5 14.2 15.5 15.8" fill="none" stroke="#5a2e04" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M12.4 10.6 A3.2 3.2 0 1 1 17.2 13.4 Q15.5 14.2 15.5 15.8" fill="none" stroke="url(#qzMark)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="15.5" cy="18.4" r="1.75" fill="url(#qzMark)" stroke="#5a2e04" stroke-width=".85"/>
<path d="M13.6 9.4 A1.8 1.8 0 0 1 15.4 8.4" stroke="#fffbe0" stroke-width=".7" fill="none" stroke-linecap="round"/>
<path d="${starPath(25.6, 6, 2.6, 0.6, 4)}" fill="#fffbe0" stroke="#c87a08" stroke-width=".55" stroke-linejoin="round"/>`,

  // Dungeons: a stone archway, its iron gate half raised over a violet glow, two red eyes in the dark under it
  icon_dungeons: `
<defs>
  <linearGradient id="dgStone" x1="5" y1="0" x2="26" y2="0" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ece4d6"/><stop offset=".45" stop-color="#b4a692"/><stop offset="1" stop-color="#6e604c"/>
  </linearGradient>
  <radialGradient id="dgGlow" cx="15.5" cy="24" r="9" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#d890ff"/><stop offset=".4" stop-color="#7a2ec8"/><stop offset="1" stop-color="#1c0634"/>
  </radialGradient>
  <linearGradient id="dgIron" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#9aa0b4"/><stop offset=".5" stop-color="#5a6074"/><stop offset="1" stop-color="#2a2e3c"/>
  </linearGradient>
  <clipPath id="dgDoor"><path d="M10.2 27 V17.6 A5.3 5.3 0 0 1 20.8 17.6 V27 Z"/></clipPath>
</defs>
<path d="M10.2 27 V17.6 A5.3 5.3 0 0 1 20.8 17.6 V27 Z" fill="url(#dgGlow)"/>
<g clip-path="url(#dgDoor)">
  <ellipse cx="15.5" cy="23.6" rx="4.2" ry="1.9" fill="#ff5a3a" opacity=".35"/>
  <ellipse cx="13.6" cy="23.6" rx="1.25" ry=".9" fill="#ff3a1a"/><ellipse cx="17.4" cy="23.6" rx="1.25" ry=".9" fill="#ff3a1a"/>
  <circle cx="13.6" cy="23.6" r=".5" fill="#fff2a0"/><circle cx="17.4" cy="23.6" r=".5" fill="#fff2a0"/>
  <g fill="url(#dgIron)" stroke="#14161e" stroke-width=".55">
    <path d="M11.4 11 H13 V19.4 L12.2 20.8 L11.4 19.4 Z"/><path d="M14.7 11 H16.3 V19.4 L15.5 20.8 L14.7 19.4 Z"/>
    <path d="M18 11 H19.6 V19.4 L18.8 20.8 L18 19.4 Z"/>
  </g>
  <rect x="9" y="15.6" width="13" height="1.3" fill="#4a5064" stroke="#14161e" stroke-width=".5"/>
  <rect x="9" y="18.2" width="13" height="1.1" fill="#4a5064" stroke="#14161e" stroke-width=".5"/>
</g>
<path d="M4.8 27 V15.6 A10.7 10.7 0 0 1 26.2 15.6 V27 H20.8 V17.6 A5.3 5.3 0 0 0 10.2 17.6 V27 Z"
  fill="url(#dgStone)" stroke="#3a2e1e" stroke-width="1" stroke-linejoin="round"/>
<path d="M10.7 14.8 L6.6 10.4 M13.2 12.5 L11.1 6.2 M17.8 12.5 L19.9 6.2 M20.3 14.8 L24.4 10.4 M4.8 20.6 H10.2 M20.8 20.6 H26.2 M4.8 23.8 H10.2 M20.8 23.8 H26.2 M7.4 20.6 V23.8 M23.6 20.6 V23.8 M6 17.4 H10.2 M20.8 17.4 H25.2"
  stroke="#6a5a44" stroke-width=".6" opacity=".85"/>
<path d="M5.6 15.2 A9.9 9.9 0 0 1 12 6.2" stroke="#fffaf0" stroke-width=".7" fill="none" stroke-linecap="round" opacity=".5"/>
<path d="M14 5 H17 L16.6 8.4 H14.4 Z" fill="#c890ff" stroke="#3a1060" stroke-width=".6" stroke-linejoin="round"/>
<path d="M4.4 27 H26.6" stroke="#3a2e1e" stroke-width="1" stroke-linecap="round"/>`,

  // custom (owner 2026-12-14, "create new icons for guild finder and party finder"):
  // Party Finder: a gold-rimmed magnifying glass over three players, the middle one in front
  icon_partyfinder: `
<defs>
  <radialGradient id="pfGlass" cx="11.4" cy="10.6" r="11" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#d4eeff"/><stop offset="1" stop-color="#84bcf0"/>
  </radialGradient>
  <linearGradient id="pfGold" x1="6" y1="5" x2="23" y2="23" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff2a8"/><stop offset=".5" stop-color="#f8b820"/><stop offset="1" stop-color="#b86a08"/>
  </linearGradient>
  <clipPath id="pfLens"><circle cx="14" cy="14" r="8.6"/></clipPath>
</defs>
<path d="M20.2 20.2 L26 26" stroke="#4a2408" stroke-width="4.8" stroke-linecap="round"/>
<path d="M20.4 20.4 L25.8 25.8" stroke="#a8642a" stroke-width="2.7" stroke-linecap="round"/>
<path d="M22 21.4 L25.6 25" stroke="#e0a060" stroke-width=".8" stroke-linecap="round"/>
<circle cx="14" cy="14" r="9" fill="url(#pfGlass)"/>
<g clip-path="url(#pfLens)" stroke-width=".75" stroke-linejoin="round">
  <circle cx="8.8" cy="12.6" r="2.1" fill="#f0683c" stroke="#6a1c08"/>
  <path d="M5.2 22 C5.2 17.6 6.8 15.6 8.8 15.6 C10.8 15.6 12.4 17.6 12.4 22 Z" fill="#f0683c" stroke="#6a1c08"/>
  <circle cx="19.2" cy="12.6" r="2.1" fill="#3cb44c" stroke="#0e4a18"/>
  <path d="M15.6 22 C15.6 17.6 17.2 15.6 19.2 15.6 C21.2 15.6 22.8 17.6 22.8 22 Z" fill="#3cb44c" stroke="#0e4a18"/>
  <circle cx="14" cy="11.6" r="2.9" fill="#3a78e8" stroke="#0e1e5a"/>
  <path d="M9.2 24 C9.2 17.8 11.2 15.4 14 15.4 C16.8 15.4 18.8 17.8 18.8 24 Z" fill="#3a78e8" stroke="#0e1e5a"/>
  <circle cx="13" cy="10.6" r=".9" fill="#bcd8ff" stroke="none"/>
</g>
<circle cx="14" cy="14" r="9" fill="none" stroke="#4a2c04" stroke-width="2.9"/>
<circle cx="14" cy="14" r="9" fill="none" stroke="url(#pfGold)" stroke-width="1.6"/>
<path d="M7.6 12 A6.8 6.8 0 0 1 12 7.4" fill="none" stroke="#fff" stroke-width=".9" stroke-linecap="round"/>`,

  // Guild Finder: the guild's red and gold shield with its crown, a magnifying glass at its lower right
  icon_guildfinder: `
<defs>
  <linearGradient id="gfShield" x1="5" y1="0" x2="23" y2="0" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ff8a6e"/><stop offset=".45" stop-color="#d8322c"/><stop offset="1" stop-color="#8a1418"/>
  </linearGradient>
  <linearGradient id="gfGold" x1="0" y1="8" x2="0" y2="18" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#fff6b8"/><stop offset=".45" stop-color="#ffc42a"/><stop offset="1" stop-color="#d07808"/>
  </linearGradient>
  <radialGradient id="gfGlass" cx="19.6" cy="18.6" r="6.6" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#d4eeff"/><stop offset="1" stop-color="#6aa8e8"/>
  </radialGradient>
</defs>
<path d="M4.6 5.4 Q9.4 6.8 13.8 4.4 Q18.2 6.8 23 5.4 V14.4 C23 20.6 18.8 24.6 13.8 26.8 C8.8 24.6 4.6 20.6 4.6 14.4 Z"
  fill="url(#gfShield)" stroke="#4a080c" stroke-width="1.1" stroke-linejoin="round"/>
<path d="M6.2 7.4 Q10.2 8.2 13.8 6.4 Q17.4 8.2 21.4 7.4 V14.4 C21.4 19.4 18.2 22.8 13.8 25 C9.4 22.8 6.2 19.4 6.2 14.4 Z"
  fill="none" stroke="#ffcc3a" stroke-width=".8" stroke-linejoin="round"/>
<path d="M8.4 17 L7.8 10.4 L11 13 L13.4 9 L15.8 13 L19 10.4 L18.4 17 Z" fill="url(#gfGold)" stroke="#5a2e04" stroke-width=".8" stroke-linejoin="round"/>
<path d="M23.8 24.4 L27 27.6" stroke="#4a2408" stroke-width="4.2" stroke-linecap="round"/>
<path d="M24 24.6 L26.8 27.4" stroke="#b8743a" stroke-width="2.2" stroke-linecap="round"/>
<circle cx="20.8" cy="21.2" r="5.2" fill="url(#gfGlass)" stroke="#1c2a5a" stroke-width="2.4"/>
<circle cx="20.8" cy="21.2" r="5.2" fill="none" stroke="#dfe6f4" stroke-width="1"/>
<path d="M17.6 20.4 A3.4 3.4 0 0 1 20 18" fill="none" stroke="#fff" stroke-width=".9" stroke-linecap="round"/>`,
};

/** custom (owner 2026-12-08): Advance Assist 3: the pictures also drawn at BIG_SIZE into icons/big/ (the HUD buttons). */
const BIG_PICTURES = ['icon_autoplay', 'icon_advanceassist'];

/** custom (owner 2026-12-08): Advance Assist 3: `--only a,b` draws only those pictures (framed, bare and big) and skips
 *  the stars, banners and item icons, so the other PNGs are left as they are. */
const onlyArg = process.argv.indexOf('--only');
// custom (owner 2026-12-08): Quick Sell: `DRAW_ONLY=icon_quicksell npx tsx ...` does the same as --only
const onlyList = onlyArg >= 0 ? process.argv[onlyArg + 1] ?? '' : process.env.DRAW_ONLY;
const ONLY = onlyList !== undefined ? new Set(onlyList.split(',').map((name) => name.trim()).filter(Boolean)) : null;

/** An SVG of 32 x 32: the rim and panel (framed only), then the orb and the picture, kept inside the panel. */
const svg = (picture: string, framed: boolean): string => `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
${framed ? RIM : ''}<clipPath id="panel"><rect x="2" y="3" width="28" height="27"/></clipPath><g clip-path="url(#panel)">${ORB}${picture}</g></svg>`;

// 2026-11-17 (owner, "4 icons that is like the mvp medal but smaller ... for VIP1 to VIP4", then "make it a star", then
// "remove the border for VIP just the star"): the VIP stars beside a VIP player's name (render/nameTags.ts `vipKey`), at
// MEDAL_SIZE, with the siege MVP medal's (Theme/Default/TexGuildCombatBest.bmp, 25 x 25) shading and dark drop shadow 1 px
// right and down, without its gold frame. Each tier has its metal and its number on the star: VIP1 bronze, VIP2 silver,
// VIP3 gold, VIP4 purple.

/** The pictures' size: smaller than the MVP medal's 25. */
const MEDAL_SIZE = 18;

/** The numbers on the stars, 3 x 5 pixels. */
const DIGITS: Record<number, readonly string[]> = {
  1: ['.#.', '##.', '.#.', '.#.', '###'],
  2: ['##.', '..#', '.#.', '#..', '###'],
  3: ['##.', '..#', '.#.', '..#', '##.'],
  4: ['#.#', '#.#', '###', '..#', '..#'],
};

/** A tier's colours: the star's light, middle and dark metal, its outline and its number. */
interface StarColors { metal: [string, string, string]; outline: string; digit: string }
const STARS: Record<number, StarColors> = {
  1: { metal: ['#ffe2c2', '#dd9058', '#8a4a22'], outline: '#5a2a10', digit: '#4a1e08' },
  2: { metal: ['#ffffff', '#cdd5e2', '#7c879a'], outline: '#3e4658', digit: '#262c3a' },
  3: { metal: ['#fffbb0', '#ffc644', '#c07a20'], outline: '#79472a', digit: '#5a2a08' },
  4: { metal: ['#ffffff', '#d9b8ff', '#8a52d8'], outline: '#4a1a80', digit: '#34105e' },
};

/** A star's outline round (cx, cy): `n` points (five by default) `outer` out, notches `inner` in, one point up. */
function starPath(cx: number, cy: number, outer: number, inner: number, n = 5): string {
  const points = [...Array(2 * n)].map((_, i) => {
    const r = i % 2 === 0 ? outer : inner;
    const a = ((i * (180 / n) - 90) * Math.PI) / 180;
    return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  });
  return `M${points.join('L')}Z`;
}

/** A VIP star of 18 x 18: its shadow, the star and its number (x 7..9, y 7..11). */
function medal(tier: number): string {
  const { metal: [light, middle, deep], outline, digit } = STARS[tier]!;
  const star = starPath(8.5, 9.2, 8, 3.9);
  const number = DIGITS[tier]!.flatMap((row, y) => [...row].map((c, x) => c === '#' ? `<rect x="${7 + x}" y="${7 + y}" width="1" height="1" fill="${digit}"/>` : '')).join('');
  return `<defs><radialGradient id="metal" cx="7" cy="6.5" r="9" gradientUnits="userSpaceOnUse">
  <stop offset="0" stop-color="${light}"/><stop offset=".55" stop-color="${middle}"/><stop offset="1" stop-color="${deep}"/></radialGradient></defs>
<path d="${star}" transform="translate(1 1)" fill="#483a17"/>
<path d="${star}" fill="url(#metal)" stroke="${outline}" stroke-width=".8" stroke-linejoin="round"/>
<g shape-rendering="crispEdges">${number}</g>`;
}

// 2026-11-17/18 (owner, "the icon for weekly champs and mvp should be a longer icon on top of the name", a few rounds of
// crests, then "let's just go back to these [the winged CHAMP / MVP crests] but instead of text in the middle just use
// aibatt eyes", "make the eye fiery with lots of details", "lessen the full circle to consistent edges, a little more
// artistic"): the weekly crests over the name (render/NameTagLayer.ts `BANNER_SIZE`, `bannerPlace`), with no words.
// A soft glow and rays behind; two bat wings each side (a big front one with its bones, a darker one under it); on top the
// emblem (champion: a jewelled gold crown; MVP: a faceted gold star); in the middle a gold-rimmed plaque (red for the
// champion, blue for the MVP) holding Aibatt (Mvr_Aibatt-01.dds: a purple ball, one big eye) with its eye on fire: one
// mirrored flame rising from behind the ball in bands of even width, the eye bloodshot with a ring of fire for an iris
// (details below). Sapphires on the plaque's sides, a ruby at its point, confetti and sparkles round it. All outlined dark. Drawn at
// twice their size (BANNER_SCALE), so that a phone's tag, drawn at a pixel ratio of 2, keeps them sharp.

/** The crests' size (`BANNER_SIZE` in NameTagLayer.ts) and scale. */
const BANNER_WIDTH = 72;
const BANNER_HEIGHT = 36;
const BANNER_SCALE = 2;
/** The crests' middle line, where the wings mirror. */
const CREST_X = BANNER_WIDTH / 2;
interface Crest {
  emblem: 'crown' | 'star';
  /** The front wings' colours from the tip to the shoulder; the back wings' from the tip in. */
  wing: [string, string, string, string, string];
  wingBack: [string, string, string];
  /** The plaque, lighter to darker; the glow behind; the confetti. */
  plaque: [string, string, string];
  glow: string;
  confetti: [string, string, string, string];
}
const BANNERS: Record<string, Crest> = {
  weeklychampion: {
    emblem: 'crown',
    wing: ['#fff7b0', '#ffd23a', '#ff8a2a', '#ff3a5a', '#a81c78'], wingBack: ['#ffb04a', '#c8284a', '#5a0c3a'],
    plaque: ['#ff5a6a', '#c8183a', '#5a0620'], glow: '#ffe08a', confetti: ['#ffd23a', '#ff4a6a', '#3ad0ff', '#ffffff'],
  },
  weeklymvp: {
    emblem: 'star',
    wing: ['#e6fdff', '#6ad8ff', '#3a8cff', '#7a4af0', '#b03ad8'], wingBack: ['#4ac0ff', '#4a3ad0', '#24105a'],
    plaque: ['#7a9aff', '#2a3ad0', '#140a5a'], glow: '#a8ecff', confetti: ['#ffd23a', '#6ad8ff', '#c87aff', '#ffffff'],
  },
};

/** A crest's SVG, BANNER_WIDTH x BANNER_HEIGHT drawn at BANNER_SCALE. */
function banner({ emblem, wing, wingBack, plaque, glow, confetti }: Crest): string {
  const ink = '#1a0a28';
  const cx = CREST_X;
  const p2 = (n: number): string => n.toFixed(2);
  const mirror = `transform="translate(${BANNER_WIDTH} 0) scale(-1 1)"`;
  const rays = [...Array(12)].map((_, i) => {
    const a = ((i * 30 + 15) * Math.PI) / 180, b = a + 0.12, r = 30;
    return `M${cx} 19 L${p2(cx + r * Math.cos(a))} ${p2(19 + r * Math.sin(a) * 0.6)} L${p2(cx + r * Math.cos(b))} ${p2(19 + r * Math.sin(b) * 0.6)}Z`;
  }).join('');
  // the left wings (the right ones mirrored): the front one from behind the plaque up to the top corner, its lower edge
  // in five fingers; a back one, lower and darker
  const front = 'M27 23 C24 12 15 4.4 1.4 1.6 C3.4 4.6 4 7.6 3.2 10.8 C6.2 10 8.4 11 9.4 13.6 C11.8 12.8 14 13.8 15 16.4 C17.4 16 19.4 17.2 20.4 19.8 C22.4 19.8 24 21 24.6 23.6 Z';
  const membrane = 'M25.6 22.4 C22 14 15 8.6 3.6 4.4 C4.6 7 4.8 8.6 4.4 10.2 C7.2 9.8 9.2 10.8 10.2 12.8 C12.4 12.2 14.4 13.2 15.4 15.4 C17.6 15.2 19.6 16.4 20.6 18.6 C22.2 18.8 23.8 20 24.6 22 Z';
  const back = 'M27 25 C22 18 14 14.6 4.6 15 C6.4 16.6 7 18.2 6.6 20 C9 19.6 11 20.4 12 22.4 C14.4 21.8 16.6 22.8 17.6 25 C20.6 24.4 23.4 25.4 24.6 27.4 Z';
  const bones = 'M26 22.4 C22.6 12.8 14.6 6 2.2 2.2 M7.6 5 L9.4 13.4 M12.6 7.6 L15 16.2 M17.2 11 L20.4 19.6';
  const plaqueRim = 'M21 16.4 H51 L55.4 22.4 L51 28.8 L36 33.8 L21 28.8 L16.6 22.4 Z';
  const plaqueFace = 'M22.2 18 H49.8 L53.2 22.4 L49.8 27.6 L36 32.2 L22.2 27.6 L18.8 22.4 Z';
  const crown = `
<path d="M27.4 14.6 L26 6.2 L30.2 9.6 L33.4 4.4 L36 8.6 L38.6 4.4 L41.8 9.6 L46 6.2 L44.6 14.6 Z" fill="url(#gold)" stroke="${ink}" stroke-width=".9" stroke-linejoin="round"/>
<path d="M28.2 13.4 L27.4 8.4 L30.4 10.8 L33.4 6.4 L36 10.2 L38.6 6.4 L41.6 10.8 L44.6 8.4 L43.8 13.4 Z" fill="#c84a1a" opacity=".35"/>
<rect x="27.2" y="12.4" width="17.6" height="2.8" rx=".6" fill="url(#goldDeep)" stroke="${ink}" stroke-width=".7"/>
${[[26, 6.2], [33.4, 4.4], [38.6, 4.4], [46, 6.2]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1" fill="url(#pearl)" stroke="${ink}" stroke-width=".4"/>`).join('')}
<path d="M36 6.4 L37.4 8.8 L36 11.2 L34.6 8.8 Z" fill="url(#ruby)" stroke="${ink}" stroke-width=".4"/>
<ellipse cx="31" cy="13.8" rx="1.2" ry=".8" fill="url(#sapphire)"/><ellipse cx="36" cy="13.8" rx="1.3" ry=".9" fill="url(#ruby)"/><ellipse cx="41" cy="13.8" rx="1.2" ry=".8" fill="url(#sapphire)"/>
<path d="M29.2 9 L30.2 12.2 M42.8 9 L41.8 12.2" stroke="#fff" stroke-width=".5" opacity=".7"/>`;
  // the star: each point in a light and a dark half
  const starTips = [...Array(10)].map((_, i) => {
    const r = i % 2 === 0 ? 7.4 : 3.1, a = ((i * 36 - 90) * Math.PI) / 180;
    return [cx + r * Math.cos(a), 10 + r * Math.sin(a)] as const;
  });
  const facets = starTips.map(([x, y], i) => {
    const [x2, y2] = starTips[(i + 1) % 10]!;
    return `<path d="M${cx} 10 L${p2(x)} ${p2(y)} L${p2(x2)} ${p2(y2)} Z" fill="${i % 2 === 0 ? '#fff6b0' : '#e09a14'}"/>`;
  }).join('');
  const star = `
<circle cx="${cx}" cy="10" r="8.6" fill="url(#halo)"/>
<path d="${starPath(cx, 10, 7.4, 3.1)}" fill="url(#gold)" stroke="${ink}" stroke-width="1" stroke-linejoin="round"/>
${facets}
<path d="${starPath(cx, 10, 7.4, 3.1)}" fill="none" stroke="${ink}" stroke-width="1" stroke-linejoin="round"/>
<circle cx="${cx}" cy="10" r="1.1" fill="#fff"/>`;
  // Aibatt in the plaque, its eye on fire: a hot glow, one flame rising from behind its purple ball (mirrored: a long
  // tongue sweeping out to each side, a shorter one above it, a tall tip in the middle; three layers, one even outline),
  // embers; the eye (radius r) warm-lit and bloodshot, its iris a ring of fire (white-hot at the pupil, through yellow and
  // orange to a dark red rim) streaked with wisps of flame, a hot ring round the pupil, its purple lid lowered to a frown
  const ey = 24.6, r = 5.4, ir = r * 0.6, pr = r * 0.24;
  /**
   * A flame tongue from (x, y) towards `deg` (0 right, 90 down), `len` long, `wid` either side at the base, bending
   * `bend` to its left (negative: to its right) as it goes, so that its tip curls.
   */
  const tongue = (x: number, y: number, deg: number, len: number, wid: number, bend: number): string => {
    const a = (deg * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
    const pt = (t: number, s: number): string => {
      const side = s + bend * t * t;
      return `${p2(x + ux * len * t + nx * side)} ${p2(y + uy * len * t + ny * side)}`;
    };
    return `M${pt(0, wid)} C${pt(0.4, wid * 1.15)} ${pt(0.78, wid * 0.45)} ${pt(1, 0)} C${pt(0.72, -wid * 0.25)} ${pt(0.38, -wid)} ${pt(0, -wid)} Z`;
  };
  /**
   * The flame's left half from the eye's middle, as curves (two controls and an end): from under the ball out along the
   * long side tongue to its tip, back in, up the upper tongue, in again, and up to the middle tip.
   */
  type Point = readonly [number, number];
  const FLAME_LEFT: ReadonlyArray<readonly [Point, Point, Point]> = [
    [[-4.4, 6.6], [-9.6, 4.4], [-12.2, -2.8]],
    [[-10.6, -0.8], [-9.4, 0.2], [-7.8, -0.4]],
    [[-9.2, -3], [-9.4, -5.6], [-8.2, -8]],
    [[-7.2, -6.6], [-5.8, -6.2], [-4.2, -6.6]],
    [[-4, -8], [-1.4, -8.2], [0, -9.8]],
  ];
  const FLAME_START: Point = [0, 6.2];
  /** The whole flame: the left half, then the same curves backwards and mirrored. */
  const flamePath = ((): string => {
    const at = ([x, y]: Point): string => `${p2(cx + x)} ${p2(ey + y)}`;
    const mirrored = ([x, y]: Point): Point => [-x, y];
    const starts = [FLAME_START, ...FLAME_LEFT.map((curve) => curve[2])];
    const left = FLAME_LEFT.map(([a, b, end]) => `C${at(a)} ${at(b)} ${at(end)}`);
    const right = FLAME_LEFT.map(([a, b], i) => `C${at(mirrored(b))} ${at(mirrored(a))} ${at(mirrored(starts[i]!))}`).reverse();
    return `M${at(FLAME_START)} ${left.join(' ')} ${right.join(' ')} Z`;
  })();
  /**
   * The flame in bands of even width all along its edge: a yellow core, then an orange band and a red rim drawn as
   * strokes kept inside it, then its dark outline; a light line just inside the rim.
   */
  const band = (width: number, colour: string, extra = ''): string =>
    `<path d="${flamePath}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="round"${extra}/>`;
  const flame = `<path d="${flamePath}" fill="url(#flameCore)"/>
<g clip-path="url(#flameInside)">${band(3.6, '#ff8a1a')}${band(2.6, '#ffd060', ' opacity=".6"')}${band(1.8, '#d01e0c')}</g>
${band(0.6, ink)}`;
  const embers = ([[-11, -7.6, 0.45], [11.2, -7.2, 0.45], [-14.2, 1.2, 0.4], [14.4, 0.8, 0.4], [-6.6, -9.8, 0.35], [6.8, -9.6, 0.35]] as const)
    .map(([x, y, s]) => `<circle cx="${p2(cx + x)}" cy="${p2(ey + y)}" r="${s}" fill="#fff2a0" stroke="#ff6a1a" stroke-width=".3"/>`).join('');
  // red veins from the eyeball's sides and bottom towards the iris, each with a twig
  const veins = [160, 195, 125, 20, 345, 55, 92].map((deg, i) => {
    const a = (deg * Math.PI) / 180, b = a + (i % 2 ? 0.35 : -0.35);
    const [x0, y0] = [cx + Math.cos(a) * r, ey + Math.sin(a) * r], [x1, y1] = [cx + Math.cos(b) * (ir + 0.5), ey + 0.3 + Math.sin(b) * (ir + 0.5)];
    const [mx, my] = [(x0 + x1) / 2 + Math.sin(a) * 0.5, (y0 + y1) / 2 - Math.cos(a) * 0.5];
    return `M${p2(x0)} ${p2(y0)} Q${p2(mx)} ${p2(my)} ${p2(x1)} ${p2(y1)} M${p2(mx)} ${p2(my)} L${p2(mx + Math.cos(a + 1.2) * 0.9)} ${p2(my + Math.sin(a + 1.2) * 0.9)}`;
  }).join(' ');
  // flame streaks in the iris, from the pupil out: light and dark by turns
  const streaks = [...Array(18)].map((_, i) => {
    const deg = i * 20 + (i % 2) * 7;
    const a = (deg * Math.PI) / 180;
    const d = tongue(cx + Math.cos(a) * pr * 1.1, ey + 0.3 + Math.sin(a) * pr * 1.1, deg, (ir - pr) * (i % 2 ? 0.8 : 1), 0.3, i % 3 === 0 ? 0.4 : -0.4);
    return `<path d="${d}" fill="${i % 2 ? '#8a0a04' : '#fff0a0'}" opacity="${i % 2 ? 0.6 : 0.85}"/>`;
  }).join('');
  const lidSide = ey - r * 0.86, lidMiddle = ey - r * 0.24;
  const lidEdge = `M${p2(cx - r - 1)} ${p2(lidSide)} Q${p2(cx - r * 0.5)} ${p2(lidSide + r * 0.1)} ${cx} ${p2(lidMiddle)} Q${p2(cx + r * 0.5)} ${p2(lidSide + r * 0.1)} ${p2(cx + r + 1)} ${p2(lidSide)}`;
  const rimLight = (from: number, to: number, radius: number): string => {
    const [a, b] = [(from * Math.PI) / 180, (to * Math.PI) / 180];
    return `M${p2(cx + Math.cos(a) * radius)} ${p2(ey + Math.sin(a) * radius)} A${radius} ${radius} 0 0 1 ${p2(cx + Math.cos(b) * radius)} ${p2(ey + Math.sin(b) * radius)}`;
  };
  const aibatt = `
<circle cx="${cx}" cy="${ey}" r="12" fill="url(#heat)"/>
${flame}
${embers}
<circle cx="${cx}" cy="${ey}" r="${p2(r + 1.1)}" fill="url(#body)" stroke="${ink}" stroke-width=".8"/>
<path d="${rimLight(200, 285, r + 1)}" stroke="#d8d0ff" stroke-width=".6" fill="none" opacity=".8" stroke-linecap="round"/>
<path d="${rimLight(5, 115, r + 1.15)}" stroke="#ff9a3a" stroke-width=".7" fill="none" opacity=".85" stroke-linecap="round"/>
<circle cx="${p2(cx + 0.4)}" cy="${p2(ey + 0.6)}" r="${r}" fill="${ink}" opacity=".55"/>
<g clip-path="url(#eyeball)">
  <circle cx="${cx}" cy="${ey}" r="${r}" fill="url(#sclera)"/>
  <path d="${veins}" stroke="#d01e1e" stroke-width=".22" fill="none" opacity=".75" stroke-linecap="round"/>
  <circle cx="${cx}" cy="${p2(ey + 0.3)}" r="${p2(ir + 0.45)}" fill="none" stroke="#ffcf6a" stroke-width=".35" opacity=".6"/>
  <circle cx="${cx}" cy="${p2(ey + 0.3)}" r="${p2(ir)}" fill="url(#iris)"/>
  ${streaks}
  <circle cx="${cx}" cy="${p2(ey + 0.3)}" r="${p2(ir)}" fill="none" stroke="#4a0604" stroke-width=".55"/>
  <circle cx="${cx}" cy="${p2(ey + 0.3)}" r="${p2(pr + 0.3)}" fill="none" stroke="#fff6c0" stroke-width=".4" opacity=".9"/>
  <circle cx="${cx}" cy="${p2(ey + 0.3)}" r="${p2(pr)}" fill="#160202"/>
  <ellipse cx="${p2(cx - ir * 0.45)}" cy="${p2(ey - ir * 0.05)}" rx="${p2(ir * 0.28)}" ry="${p2(ir * 0.2)}" fill="#fff" opacity=".95"/>
  <circle cx="${p2(cx + ir * 0.45)}" cy="${p2(ey + ir * 0.6)}" r="${p2(ir * 0.12)}" fill="#fff" opacity=".8"/>
  <path d="${lidEdge}" transform="translate(0 .55)" stroke="${ink}" stroke-width="1.1" fill="none" opacity=".35"/>
  <path d="M${p2(cx - r - 1)} ${p2(ey - r - 1)} H${p2(cx + r + 1)} V${p2(lidSide)} Q${p2(cx + r * 0.5)} ${p2(lidSide + r * 0.1)} ${cx} ${p2(lidMiddle)} Q${p2(cx - r * 0.5)} ${p2(lidSide + r * 0.1)} ${p2(cx - r - 1)} ${p2(lidSide)} Z" fill="url(#lid)"/>
  <path d="${lidEdge}" stroke="${ink}" stroke-width=".8" fill="none"/>
  <path d="M${p2(cx - r * 0.75)} ${p2(ey - r * 0.86)} Q${cx} ${p2(ey - r * 1.04)} ${p2(cx + r * 0.55)} ${p2(ey - r * 0.9)}" stroke="#e8e0ff" stroke-width=".5" fill="none" opacity=".75" stroke-linecap="round"/>
</g>
<circle cx="${cx}" cy="${ey}" r="${r}" fill="none" stroke="${ink}" stroke-width=".9"/>`;
  const sparkle = (x: number, y: number, s: number): string => `<path d="${starPath(x, y, s, s * 0.26, 4)}" fill="#fffbe0" stroke="${ink}" stroke-width=".3"/>`;
  const bits = ([[6, 30, 20, 0], [64, 31, -25, 1], [12, 34, 40, 2], [59, 4, 10, 3], [14, 1.6, -30, 1], [67, 21, 35, 0], [3, 22, -15, 2]] as const)
    .map(([x, y, deg, c]) => `<rect x="${x}" y="${y}" width="2" height="1.1" rx=".3" fill="${confetti[c]}" stroke="${ink}" stroke-width=".25" transform="rotate(${deg} ${x + 1} ${y + 0.5})"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${BANNER_WIDTH * BANNER_SCALE}" height="${BANNER_HEIGHT * BANNER_SCALE}" viewBox="0 0 ${BANNER_WIDTH} ${BANNER_HEIGHT}">
<defs>
  <radialGradient id="glow" cx="${cx}" cy="19" r="26" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${glow}" stop-opacity=".9"/><stop offset=".55" stop-color="${glow}" stop-opacity=".35"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient>
  <linearGradient id="wing" x1="2" y1="1" x2="25" y2="23" gradientUnits="userSpaceOnUse">${wing.map((c, i) => `<stop offset="${i / 4}" stop-color="${c}"/>`).join('')}</linearGradient>
  <linearGradient id="membrane" x1="0" y1="4" x2="0" y2="23" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="${ink}" stop-opacity=".35"/></linearGradient>
  <linearGradient id="wingBack" x1="4" y1="15" x2="26" y2="27" gradientUnits="userSpaceOnUse">${wingBack.map((c, i) => `<stop offset="${i / 2}" stop-color="${c}"/>`).join('')}</linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffde0"/><stop offset=".35" stop-color="#ffe066"/><stop offset=".7" stop-color="#f0a818"/><stop offset="1" stop-color="#a85e06"/></linearGradient>
  <linearGradient id="goldDeep" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe680"/><stop offset="1" stop-color="#b86a08"/></linearGradient>
  <linearGradient id="rim" x1="0" y1="16" x2="0" y2="34" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff6c0"/><stop offset=".4" stop-color="#ffc83a"/><stop offset="1" stop-color="#9a5404"/></linearGradient>
  <linearGradient id="plaque" x1="0" y1="18" x2="0" y2="32" gradientUnits="userSpaceOnUse">${plaque.map((c, i) => `<stop offset="${i / 2}" stop-color="${c}"/>`).join('')}</linearGradient>
  <linearGradient id="gloss" x1="0" y1="18" x2="0" y2="23" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <radialGradient id="ruby" cx=".35" cy=".35" r=".8"><stop offset="0" stop-color="#ffd0d8"/><stop offset=".4" stop-color="#ff2a4a"/><stop offset="1" stop-color="#7a0018"/></radialGradient>
  <radialGradient id="sapphire" cx=".35" cy=".35" r=".8"><stop offset="0" stop-color="#d8f6ff"/><stop offset=".4" stop-color="#2ab0ff"/><stop offset="1" stop-color="#0a3a8a"/></radialGradient>
  <radialGradient id="pearl" cx=".35" cy=".35" r=".8"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#e0b84a"/></radialGradient>
  <radialGradient id="halo" cx="${cx}" cy="10" r="8.6" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient>
  <radialGradient id="sclera" cx=".42" cy=".42" r=".62"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#fff6e0"/><stop offset=".82" stop-color="#ffc890"/><stop offset="1" stop-color="#c8603a"/></radialGradient>
  <radialGradient id="iris" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fffbe0"/><stop offset=".3" stop-color="#ffe24a"/><stop offset=".55" stop-color="#ff8a1a"/><stop offset=".78" stop-color="#c8180a"/><stop offset="1" stop-color="#3a0402"/></radialGradient>
  <radialGradient id="heat" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffb04a" stop-opacity=".9"/><stop offset=".6" stop-color="#ff6a1a" stop-opacity=".45"/><stop offset="1" stop-color="#ff4a0a" stop-opacity="0"/></radialGradient>
  <radialGradient id="flameCore" cx="${cx}" cy="${ey + 2}" r="12" gradientUnits="userSpaceOnUse"><stop offset=".4" stop-color="#fffbd0"/><stop offset="1" stop-color="#ffd23a"/></radialGradient>
  <linearGradient id="lid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b0a4f0"/><stop offset=".6" stop-color="#7a6ac8"/><stop offset="1" stop-color="#4a3a8a"/></linearGradient>
  <radialGradient id="body" cx=".38" cy=".32" r=".7"><stop offset="0" stop-color="#c4baff"/><stop offset=".5" stop-color="#7a6ac8"/><stop offset="1" stop-color="#3a2a6a"/></radialGradient>
  <clipPath id="flameInside"><path d="${flamePath}"/></clipPath>
  <clipPath id="eyeball"><circle cx="${cx}" cy="${ey}" r="${r}"/></clipPath>
</defs>
<ellipse cx="${cx}" cy="19" rx="30" ry="17" fill="url(#glow)"/>
<path d="${rays}" fill="#fff" opacity=".35"/>
<g stroke="${ink}" stroke-width=".9" stroke-linejoin="round"><path d="${back}" fill="url(#wingBack)"/><path d="${back}" fill="url(#wingBack)" ${mirror}/></g>
<g stroke="${ink}" stroke-width="1.1" stroke-linejoin="round"><path d="${front}" fill="url(#wing)"/><path d="${front}" fill="url(#wing)" ${mirror}/></g>
<path d="${membrane}" fill="url(#membrane)"/><path d="${membrane}" fill="url(#membrane)" ${mirror}/>
<g stroke="#fff" stroke-opacity=".6" stroke-width=".45" fill="none" stroke-linecap="round"><path d="${bones}"/><path d="${bones}" ${mirror}/></g>
<g stroke="#fff" stroke-opacity=".85" stroke-width=".6" fill="none" stroke-linecap="round"><path d="M24.6 13.4 C21.4 8.6 14 4.4 4.4 2.6"/><path d="M24.6 13.4 C21.4 8.6 14 4.4 4.4 2.6" ${mirror}/></g>
${emblem === 'crown' ? crown : star}
<path d="${plaqueRim}" fill="url(#rim)" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/>
<path d="${plaqueFace}" fill="url(#plaque)" stroke="#5a2a04" stroke-width=".5" stroke-linejoin="round"/>
<path d="M22.2 18 H49.8 L52.2 21.2 C45 22.6 27 22.6 19.8 21.2 Z" fill="url(#gloss)"/>
<path d="M17.4 22.4 L18.8 20.6 L20.2 22.4 L18.8 24.2 Z M54.6 22.4 L53.2 20.6 L51.8 22.4 L53.2 24.2 Z" fill="url(#sapphire)" stroke="${ink}" stroke-width=".4"/>
<path d="M36 30.6 L37.2 32 L36 33.4 L34.8 32 Z" fill="url(#ruby)" stroke="${ink}" stroke-width=".35"/>
${aibatt}
${bits}
${sparkle(8, 26, 2.2)}${sparkle(63.6, 26.6, 2.6)}${sparkle(53.4, 6.4, 1.8)}${sparkle(19.4, 5.6, 1.3)}${sparkle(66, 12, 1.2)}
</svg>`;
}

/** The AUTO button's copy of Auto Play's icon: three times the Start menu's 32 px. */
const BIG_SIZE = 96;

// 2026-11-29 (owner, "change the icons for wing cards and also the wing capes add a distinction for inventory icons"):
// item icons, 32 x 32 with no frame as Client/Item's (src/icons/items/; ownIcons.ts `ui/ownitem/<name>.png`):
// - the four wing cards (items/wingCards.ts), which had the element cards' icons: a card leaning as V15's cards do, framed
//   in its kind's wisp colour (STR red, DEX green, INT purple, STA blue), a pair of white wings glowing in that colour on
//   its dark face, a gem under them;
// - the wing capes (20250-20260), which had the flying wings' own icons (items/wingCards.ts WING_CAPE_ICONS): each icon as converted
//   (dist/assets/ui/item), with a small crimson cape and its gold clasp in the bottom right corner.

/** The cards' kinds: their light, middle and dark shades (the middle is the wisps' colour, wingCards.ts). */
const WING_CARD_COLOURS: Record<string, readonly [string, string, string]> = {
  wingcard_str: ['#ffb8a0', '#ff5a3c', '#8a1a0a'],
  wingcard_dex: ['#d8ffe2', '#6dff9a', '#127a3a'],
  wingcard_int: ['#ecdcff', '#b98bff', '#4a1e9a'],
  wingcard_sta: ['#d4eeff', '#4fb6ff', '#0f4a8a'],
};

/**
 * custom (owner 2026-12-15): the four golden cards: the same card in gold, its own sign large between the wings, in its own
 * colours (light, middle, dark) and glow: a bolt for speed, a sword for attack, a heart for HP, a drop for MP.
 */
const GOLDEN_CARD_SIGNS: Record<string, readonly [light: string, middle: string, dark: string, sign: string]> = {
  wingcard_speed: ['#f4ffe0', '#7dff5a', '#1c7a1a', 'M1.8 -7.4 L-4.2 1 L-0.6 1 L-2 7.6 L4.4 -1.6 L0.7 -1.6 Z'],
  wingcard_attack: ['#ffffff', '#ff8a3a', '#a02a08', 'M0 -8 L1.8 -5.4 L1.5 2 L4.4 2 L4.4 3.9 L1.2 3.9 L1.2 7.4 L-1.2 7.4 L-1.2 3.9 L-4.4 3.9 L-4.4 2 L-1.5 2 L-1.8 -5.4 Z'],
  wingcard_hp: ['#ffd0d8', '#ff3a5a', '#8a0a24', 'M0 6.8 C-7.4 1.4 -6.4 -5.4 -3.2 -5.6 C-1.4 -5.7 -0.4 -4.4 0 -3 C0.4 -4.4 1.4 -5.7 3.2 -5.6 C6.4 -5.4 7.4 1.4 0 6.8 Z'],
  wingcard_mp: ['#dcf4ff', '#3a9aff', '#0c3a9a', 'M0 -7.8 C1.6 -4 5 -0.8 5 2.6 C5 5.4 2.8 7.2 0 7.2 C-2.8 7.2 -5 5.4 -5 2.6 C-5 -0.8 -1.6 -4 0 -7.8 Z'],
  // custom (owner 2026-12-22): the World Boss cards: crosshair, burst, twin chevrons, shield, four-point star, paw
  wingcard_critrate: ['#fff0f0', '#ff4a4a', '#8a0f0f', 'M-1.3 -7.8 H1.3 V-4.6 H-1.3 Z M-1.3 4.6 H1.3 V7.8 H-1.3 Z M-7.8 -1.3 H-4.6 V1.3 H-7.8 Z M4.6 -1.3 H7.8 V1.3 H4.6 Z M0 -3 L3 0 L0 3 L-3 0 Z'],
  wingcard_critdmg: ['#fff4d8', '#ff6a1a', '#8a2402', 'M0 -8 L1.9 -3.3 L6.4 -5.4 L4.2 -0.9 L8 1.2 L3.2 2.2 L4.6 6.8 L0.8 3.9 L-1.6 7.8 L-2.2 3 L-6.8 4.4 L-4.2 0.4 L-7.8 -2.4 L-2.9 -2.6 L-3.6 -7 L-0.4 -3.8 Z'],
  wingcard_aspd: ['#fffbe0', '#ffe23a', '#8a6a02', 'M-6.6 -6.4 L0.2 0 L-6.6 6.4 L-6.6 2.6 L-3.8 0 L-6.6 -2.6 Z M0.2 -6.4 L7 0 L0.2 6.4 L0.2 2.6 L3 0 L0.2 -2.6 Z'],
  wingcard_def: ['#e8f0ff', '#7a9aff', '#1c2c8a', 'M0 -7.8 L6.4 -5.4 C6.4 1 4.2 5.2 0 7.8 C-4.2 5.2 -6.4 1 -6.4 -5.4 Z'],
  wingcard_cast: ['#f4e8ff', '#c05aff', '#4a0c8a', 'M0 -8 L1.9 -1.9 L8 0 L1.9 1.9 L0 8 L-1.9 1.9 L-8 0 L-1.9 -1.9 Z'],
  wingcard_pve: ['#f0ffe8', '#5ad84a', '#145c12', 'M0 -0.4 C3.4 -0.4 6.2 3 5 5.8 C3.9 8.2 1.7 5.8 0 5.8 C-1.7 5.8 -3.9 8.2 -5 5.8 C-6.2 3 -3.4 -0.4 0 -0.4 Z M-8 -2.6 a1.7 2.1 0 1 0 3.4 0 a1.7 2.1 0 1 0 -3.4 0 Z M-4.2 -5.8 a1.7 2.1 0 1 0 3.4 0 a1.7 2.1 0 1 0 -3.4 0 Z M0.8 -5.8 a1.7 2.1 0 1 0 3.4 0 a1.7 2.1 0 1 0 -3.4 0 Z M4.6 -2.6 a1.7 2.1 0 1 0 3.4 0 a1.7 2.1 0 1 0 -3.4 0 Z'],
  // custom (owner 2026-12-29): the job cards: a double axe (two-hand), a drawn bow, a yo-yo on its string, a six-point star (magic)
  wingcard_twohand: ['#ffe9e0', '#ff5a3a', '#7a1408', 'M-0.9 -8 H0.9 V8 H-0.9 Z M-1 -6.2 C-4.6 -7.4 -7.6 -5 -7.4 -1.6 C-7.2 1 -4.4 2.4 -1 1.2 Z M1 -6.2 C4.6 -7.4 7.6 -5 7.4 -1.6 C7.2 1 4.4 2.4 1 1.2 Z'],
  wingcard_bow: ['#f0ffe0', '#8ae04a', '#2a6a10', 'M-3 -7.8 C5 -5.6 5 5.6 -3 7.8 L-3.8 6.2 C2.4 4 2.4 -4 -3.8 -6.2 Z M-7.8 -0.8 H3.4 V-2.8 L8 0 L3.4 2.8 V0.8 H-7.8 Z'],
  wingcard_yoyo: ['#ffe8fb', '#ff5ad0', '#7a0c5c', 'M-0.6 -8 H0.6 V-1.6 H-0.6 Z M-4.8 2.8 a4.8 4.8 0 1 0 9.6 0 a4.8 4.8 0 1 0 -9.6 0 Z M-1.9 2.8 a1.9 1.9 0 1 1 3.8 0 a1.9 1.9 0 1 1 -3.8 0 Z'],
  wingcard_magic: ['#e0fbff', '#3ad8ff', '#0a5c8a', 'M0 -8 L2 -3.5 L6.9 -4 L4 0 L6.9 4 L2 3.5 L0 8 L-2 3.5 L-6.9 4 L-4 0 L-6.9 -4 L-2 -3.5 Z'],
};
const GOLD_CARD = ['#fff3b8', '#ffc644', '#8a5206'] as const;

/**
 * custom (owner 2026-12-29, "make the icons as close as the original weapon cards and do it as well for the suit cards"): the job
 * cards (items/jobGear.ts: 21570-21577 and the weapon cards' B and A grades, 21620-21627) are the original cards' own pictures,
 * pixel for pixel, with two things changed (scripts/jobCardPixels.js): the frame's gold becomes the job's colour, and the
 * picture inside becomes the job's sign as pixel art on a dark ground, lying along the leaning card as the candle and the
 * spark do: a double axe (two-hand), a bow and its arrow, a yo-yo on its string, a rune (magic). The weapon cards are made
 * from the Electric Card's picture and the suit cards from the Lightning Card's. An S card has the small gold S of the S
 * weapon cards; a B and an A card share one picture, as the original B and A cards do.
 */
interface JobCardLook {
  /** The frame: the job's hue in degrees, and what the gold's saturation and brightness are multiplied by. */
  readonly frame: readonly [number, number, number];
  /** The picture's ground: dark, middle, glow. */
  readonly ground: readonly [string, string, string];
  /** The dark edge around the sign. */
  readonly edge: string;
  /** The sign's parts, each a path in a box of 16 (-8 to 8, its top up the card) and its light, middle and dark shade. */
  readonly parts: readonly { readonly d: string; readonly ink: readonly [string, string, string] }[];
  /** The sign on a weapon card and on a suit card's smaller picture: degrees turned, then pixels for each of its units across and along. */
  readonly weapon: readonly [number, number, number];
  readonly suit: readonly [number, number, number];
}
const SILVER = ['#ffffff', '#cfd8ea', '#8a96b6'] as const, GOLD_WOOD = ['#ffe9a0', '#e0a03c', '#93601a'] as const;
const JOB_CARD_LOOKS = {
  // a gold handle up the card, a silver blade on each side of its upper half
  twohand: {
    frame: [352, 0.95, 0.74], ground: ['#141c34', '#22305a', '#3a4c86'], edge: '#0c0c16', weapon: [-45, 0.74, 1.0], suit: [-45, 0.58, 0.72],
    parts: [
      { d: 'M-1.3 -8 H1.3 V8 H-1.3 Z', ink: GOLD_WOOD },
      { d: 'M-1.3 -4.6 C-3.2 -4.8 -5.6 -5.8 -7 -7.4 C-8.6 -4.4 -8.6 -0.4 -7 2.4 C-5.6 0.8 -3.2 -0.2 -1.3 -0.4 Z M1.3 -4.6 C3.2 -4.8 5.6 -5.8 7 -7.4 C8.6 -4.4 8.6 -0.4 7 2.4 C5.6 0.8 3.2 -0.2 1.3 -0.4 Z', ink: SILVER },
    ],
  },
  // a wooden bow along the card with its string, a white arrow across it (pointing up and right)
  bow: {
    frame: [100, 0.82, 0.88], ground: ['#10240f', '#1c3d18', '#2f6426'], edge: '#0a1408', weapon: [-45, 0.74, 0.98], suit: [-45, 0.66, 0.72],
    parts: [
      { d: 'M-3.2 -7.4 H-1.8 V7.4 H-3.2 Z', ink: ['#ffffff', '#e4f0dc', '#b4c8aa'] },
      { d: 'M-3.4 -8.4 C3.6 -7 6.4 -2.8 6.4 0 C6.4 2.8 3.6 7 -3.4 8.4 L-3.8 5.8 C1.4 4.8 3.6 2.2 3.6 0 C3.6 -2.2 1.4 -4.8 -3.8 -5.8 Z', ink: GOLD_WOOD },
      { d: 'M-6 -1 H4.6 V1 H-6 Z M8.4 0 L4 -3 V3 Z', ink: ['#ffffff', '#ffffff', '#cfe0c8'] },
    ],
  },
  // a pink yo-yo with its ring and white hub, hanging down the card on its string
  yoyo: {
    frame: [312, 0.78, 1], ground: ['#22103a', '#3a1c62', '#5c2e96'], edge: '#1c0820', weapon: [-45, 0.9, 1.0], suit: [-45, 0.64, 0.72],
    parts: [
      { d: 'M-1 -8.4 H1 V-1 H-1 Z', ink: ['#ffffff', '#f0e4ff', '#b8a4d8'] },
      { d: 'M-5.6 2.6 a5.6 5.6 0 1 0 11.2 0 a5.6 5.6 0 1 0 -11.2 0 Z', ink: ['#ffc4f0', '#f070c8', '#b03c92'] },
      { d: 'M-3.6 2.6 a3.6 3.6 0 1 0 7.2 0 a3.6 3.6 0 1 0 -7.2 0 Z', ink: ['#c04aa0', '#a03088', '#7a1e6a'] },
      { d: 'M-2.1 2.6 a2.1 2.1 0 1 0 4.2 0 a2.1 2.1 0 1 0 -4.2 0 Z', ink: ['#ffffff', '#ffffff', '#ffd8f4'] },
    ],
  },
  // a rune: a cyan diamond ring around a white four-point star
  magic: {
    frame: [192, 0.8, 1], ground: ['#0e1440', '#1a2470', '#2a3cae'], edge: '#060e2a', weapon: [-45, 0.82, 1.0], suit: [-45, 0.84, 0.78],
    parts: [
      { d: 'M0 -8.6 L6.6 0 L0 8.6 L-6.6 0 Z M0 -5.6 L-4.3 0 L0 5.6 L4.3 0 Z', ink: ['#7ae4ff', '#4cc8f2', '#2a9ad8'] },
      { d: 'M0 -3.8 L1 -1 L3.8 0 L1 1 L0 3.8 L-1 1 L-3.8 0 L-1 -1 Z', ink: ['#ffffff', '#ffffff', '#d8f8ff'] },
    ],
  },
} as const satisfies Record<string, JobCardLook>;
const WEAPON_CARD = 'itm_genmatelesparkatk', SUIT_CARD = 'itm_genmatelegenerator';
const JOB_CARD_ICONS: readonly (readonly [name: string, template: string, look: keyof typeof JOB_CARD_LOOKS, s: boolean])[] = [
  ...([['juggernaut', 'twohand'], ['falcon', 'bow'], ['viper', 'yoyo'], ['glyph', 'magic']] as const).flatMap(([word, look]) => [
    [`jobcard_${word}`, WEAPON_CARD, look, true], [`jobcard_${word}_plain`, WEAPON_CARD, look, false]] as const),
  ['jobcard_vanguard', SUIT_CARD, 'twohand', false],
  ['jobcard_huntsman', SUIT_CARD, 'bow', false],
  ['jobcard_harlequin', SUIT_CARD, 'yoyo', false],
  ['jobcard_archmage', SUIT_CARD, 'magic', false],
];
/** The small gold S of an S weapon card, in the bottom-right corner: a dark outline under a gold stroke so it reads on any card. */
const S_MARK = '<path d="M29 21.6 C27.6 20.2 24 20.4 24 22.6 C24 24.8 29 24 29 26.4 C29 28.6 25.2 28.8 23.8 27.4" fill="none" stroke="#000" stroke-width="4" stroke-linecap="round"/>'
  + '<path d="M29 21.6 C27.6 20.2 24 20.4 24 22.6 C24 24.8 29 24 29 26.4 C29 28.6 25.2 28.8 23.8 27.4" fill="none" stroke="#ffd23c" stroke-width="2" stroke-linecap="round"/>';

/** A golden card's picture: the wing card in gold, and its sign. */
function goldenCard([light, middle, dark, sign]: readonly [string, string, string, string]): string {
  return `${wingCard(GOLD_CARD)}
<defs><linearGradient id="gcSign" x1="0" y1="-7" x2="0" y2="7" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${light}"/><stop offset=".5" stop-color="${middle}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
<radialGradient id="gcGlow"><stop offset="0" stop-color="${middle}" stop-opacity=".9"/><stop offset="1" stop-color="${middle}" stop-opacity="0"/></radialGradient></defs>
<g transform="translate(16 16)"><circle r="9" fill="url(#gcGlow)"/>
  <path d="${sign}" fill="none" stroke="#1a0c10" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="${sign}" fill="url(#gcSign)" stroke="#ffffff" stroke-width=".5" stroke-linejoin="round"/></g>`;
}

/** A wing card's picture: the card, its frame in `light`/`middle`/`dark`, the glowing wings, the gem, a sparkle. */
function wingCard([light, middle, dark]: readonly [string, string, string]): string {
  // the left wing from the middle, its feathers' tips scalloped along its lower edge; the right one mirrored
  const wing = 'M0 1.2 C-1.6 -0.8 -3.8 -3.6 -7.6 -6 C-7.9 -3.4 -7.4 -0.8 -6 1 C-4.4 2.8 -2.2 3.2 0 2.8 Z';
  return `<defs>
  <linearGradient id="wcFrame" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${light}"/><stop offset=".45" stop-color="${middle}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
  <linearGradient id="wcFace" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${dark}"/><stop offset="1" stop-color="#0c0a1e"/></linearGradient>
  <radialGradient id="wcGlow" cx="16" cy="14.6" r="8" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${middle}" stop-opacity=".95"/><stop offset="1" stop-color="${middle}" stop-opacity="0"/></radialGradient>
  <linearGradient id="wcWing" x1="0" y1="-5" x2="0" y2="2.4" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="${light}"/></linearGradient>
</defs>
<g transform="rotate(-30 16 16)">
  <rect x="7.4" y="3.6" width="17.2" height="24.8" rx="1.8" fill="url(#wcFrame)" stroke="#1a1020" stroke-width=".9"/>
  <rect x="9.2" y="5.4" width="13.6" height="21.2" rx="1" fill="url(#wcFace)" stroke="${dark}" stroke-width=".6"/>
  <circle cx="16" cy="14.6" r="8" fill="url(#wcGlow)"/>
  <g transform="translate(16 15.2) rotate(30) scale(.95)" stroke="#1a1020" stroke-width=".55" stroke-linejoin="round" fill="url(#wcWing)">
    <path d="${wing}"/><path d="${wing}" transform="scale(-1 1)"/>
    <path d="M-1.4 1.6 L-6.6 -3.4 M-2.6 2.6 L-7.2 -0.6 M-1 0.4 L-5 -3.6" transform="scale(1 1)" stroke="${middle}" stroke-width=".5" fill="none"/>
    <path d="M-1.4 1.6 L-6.6 -3.4 M-2.6 2.6 L-7.2 -0.6 M-1 0.4 L-5 -3.6" transform="scale(-1 1)" stroke="${middle}" stroke-width=".5" fill="none"/>
  </g>
  <circle cx="16" cy="15.6" r="1.3" fill="#ffffff" stroke="${dark}" stroke-width=".5"/>
  <path d="M16 21.2 L17.8 23.4 L16 25.6 L14.2 23.4 Z" fill="${middle}" stroke="#1a1020" stroke-width=".55" stroke-linejoin="round"/>
  <path d="M16 21.5 L17 22.9 L16 23.4 Z" fill="#ffffff" opacity=".8"/>
  <path d="M8.6 4.8 H23.4" stroke="#ffffff" stroke-width=".6" opacity=".6" stroke-linecap="round"/>
  <path d="${starPath(20.6, 8, 1.7, 0.4, 4)}" fill="#ffffff"/>
  <path d="${starPath(11.6, 22.6, 1.1, 0.28, 4)}" fill="${light}"/>
</g>`;
}

/** The small crimson cape with its gold clasp, in the bottom right corner, over a wing's icon. */
const CAPE_BADGE = `<defs>
  <linearGradient id="cbCloth" x1="0" y1="-6" x2="0" y2="7" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#ff6a78"/><stop offset=".5" stop-color="#c81e36"/><stop offset="1" stop-color="#6a0820"/>
  </linearGradient>
  <radialGradient id="cbClasp" cx=".35" cy=".35" r=".8"><stop offset="0" stop-color="#fffbe0"/><stop offset=".5" stop-color="#ffcc3a"/><stop offset="1" stop-color="#a86006"/></radialGradient>
</defs>
<g transform="translate(25.2 24.8)">
  <path d="M-2.8 -5.6 Q0 -4.4 2.8 -5.6 Q5 -5 5.2 -2.6 L6.4 5.4 Q4.4 6.6 2.2 5.6 Q0 6.8 -2.2 5.6 Q-4.4 6.6 -6.4 5.4 L-5.2 -2.6 Q-5 -5 -2.8 -5.6 Z" fill="none" stroke="#fff6e8" stroke-width="2.4" stroke-linejoin="round" opacity=".85"/>
  <path d="M-2.8 -5.6 Q0 -4.4 2.8 -5.6 Q5 -5 5.2 -2.6 L6.4 5.4 Q4.4 6.6 2.2 5.6 Q0 6.8 -2.2 5.6 Q-4.4 6.6 -6.4 5.4 L-5.2 -2.6 Q-5 -5 -2.8 -5.6 Z" fill="url(#cbCloth)" stroke="#2a0610" stroke-width=".9" stroke-linejoin="round"/>
  <path d="M-1.2 -3.6 L-2.6 4.8 M1.2 -3.6 L2.6 4.8" stroke="#6a0820" stroke-width=".55"/>
  <path d="M-2.4 -4.2 L-4.4 3.6" stroke="#ffc0c8" stroke-width=".6" opacity=".75" stroke-linecap="round"/>
  <path d="M-3.4 -5.8 Q0 -4.2 3.4 -5.8" fill="none" stroke="#2a0610" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M-3.4 -5.8 Q0 -4.2 3.4 -5.8" fill="none" stroke="#ffcc3a" stroke-width=".7" stroke-linecap="round"/>
  <circle cx="0" cy="-4.9" r="1.35" fill="url(#cbClasp)" stroke="#5a3006" stroke-width=".5"/>
</g>`;

/** custom (owner 2026-12-07): the new scrolls' icons (items/newScrolls.ts), their parents' converted icons tinted: the
 * Scroll of Triple Awakening the Scroll of Awakening's in gold, the Scroll of Greater Smelting the Scroll of Smelting's
 * in red. Each pixel keeps its brightness and alpha; its colour becomes the tint times that brightness. */
const NEW_SCROLL_ICONS: readonly (readonly [string, string, readonly [number, number, number]])[] = [
  ['itm_syssysscrawake3', 'itm_syssysscrawake', [1.4, 1.08, 0.36]],
  ['itm_syssysscrgreatersmelt', 'itm_syssysscrsmelti', [1.55, 0.36, 0.34]],
];

/**
 * custom (owner 2026-12-21, after drawing it as a scroll several ways: "just make it a stone", then "a more game stone ... make
 * piercing like a card"): the Transfer Stone (Piercing)'s and the Transfer Stone (Awakening, Same Kind)'s icons (items/newScrolls.ts,
 * items 20998 and 20999), drawn like the game's glossy upgrade stones: a teal rock chunk with a card (gold edge, a ruby) slotted into
 * it (piercing: cards go into the pierced slots), and a faceted violet crystal with a glowing star inlaid (awakening). Drawn on a
 * 64 x 64 grid and shown at 32 x 32.
 */
/** Stone texture filters (a grain that lights the surface, dark flecks, pale flecks), clipped to the shape they are drawn on. */
function stoneFilters(id: string, seed: number, scale = 0.55): string {
  const clip = '<feComposite in2="SourceAlpha" operator="in"/>';
  return `<filter id="${id}Bump" x="0" y="0" width="64" height="64" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency="${scale}" numOctaves="4" seed="${seed}" result="n"/><feDiffuseLighting in="n" surfaceScale="3" diffuseConstant="1.15" lighting-color="#ffffff" result="l"><feDistantLight azimuth="235" elevation="50"/></feDiffuseLighting><feComposite in="l" in2="SourceAlpha" operator="in"/></filter>
<filter id="${id}Dark" x="0" y="0" width="64" height="64" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="${seed + 3}" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3.4 0 0 0 -1.95"/>${clip}</filter>
<filter id="${id}Pale" x="0" y="0" width="64" height="64" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="2" seed="${seed + 9}" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 3.4 0 0 -2.15"/>${clip}</filter>`;
}

/** The three texture layers over `shape` (a path's d). */
function stoneTexture(id: string, shape: string): string {
  return `<path d="${shape}" fill="#000" filter="url(#${id}Bump)" style="mix-blend-mode:multiply" opacity=".6"/>
<path d="${shape}" fill="#000" filter="url(#${id}Dark)" opacity=".5"/>
<path d="${shape}" fill="#fff" filter="url(#${id}Pale)" opacity=".55"/>`;
}

const PIERCE_ROCK = 'M8 34 L13 17 L29 8 L47 11 L57 26 L55 46 L43 58 L22 59 L9 49 Z';
const PIERCE_LIP = 'M10 41 L21 36 L43 36 L55 42 L53 47 L43 58 L22 59 L9 49 Z';
const AWAKEN_BASE = 'M6 47 L14 41 L24 44 L32 40 L42 44 L51 40 L58 48 L55 58 L44 62 L20 62 L9 58 Z';
const AWAKEN_CRYSTAL = 'M32 3 L50 15 L51 36 L32 52 L13 36 L14 15 Z';

const TRANSFER_STONE_ART: Readonly<Record<string, string>> = {
  itm_syssysscrtransferpierce: `<defs><radialGradient id="tpAura" cx="16" cy="17" r="15" gradientUnits="userSpaceOnUse"><stop offset=".55" stop-color="#7affd0" stop-opacity=".3"/><stop offset="1" stop-color="#7affd0" stop-opacity="0"/></radialGradient></defs><circle cx="16" cy="17" r="15.5" fill="url(#tpAura)"/>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="32" height="32"><defs>
  ${stoneFilters('tp', 7)}
  <linearGradient id="tpRock" x1="10" y1="8" x2="54" y2="60" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#9ae6cc"/><stop offset=".45" stop-color="#3fa88a"/><stop offset="1" stop-color="#145040"/></linearGradient>
  <linearGradient id="tpCard" x1="0" y1="10" x2="0" y2="46" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff2a8"/><stop offset=".5" stop-color="#ffc83c"/><stop offset="1" stop-color="#b9780e"/></linearGradient>
  <linearGradient id="tpFace" x1="0" y1="14" x2="0" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1c6a5c"/><stop offset="1" stop-color="#08201c"/></linearGradient>
  <linearGradient id="tpGem" x1="0" y1="18" x2="0" y2="34" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ff9aa8"/><stop offset=".55" stop-color="#e01a3c"/><stop offset="1" stop-color="#8a0a22"/></linearGradient>
  <radialGradient id="tpSlot" cx="32" cy="30" r="22" gradientUnits="userSpaceOnUse"><stop offset=".5" stop-color="#7affd0" stop-opacity="0"/><stop offset="1" stop-color="#7affd0" stop-opacity=".55"/></radialGradient>
</defs><g stroke-linejoin="round" stroke-linecap="round">
  <path d="${PIERCE_ROCK}" fill="url(#tpRock)" stroke="#0a2a22" stroke-width="2"/>
  <path d="M13 17 L29 8 L47 11 L36 21 L20 24 Z" fill="#fff" opacity=".3"/>
  <path d="M8 34 L13 17 L20 24 L16 40 Z" fill="#fff" opacity=".14"/>
  <path d="M57 26 L55 46 L43 58 L44 40 Z" fill="#000" opacity=".28"/>
  <path d="M9 49 L16 40 L44 40 L43 58 L22 59 Z" fill="#000" opacity=".2"/>
  <path d="M20 24 L36 21 M16 40 L9 49 M44 40 L55 46 M47 11 L52 19 L57 26" fill="none" stroke="#0a2a22" stroke-width="1.2" opacity=".6"/>
  ${stoneTexture('tp', PIERCE_ROCK)}
  <path d="M15 20 L28 11" stroke="#eafff6" stroke-width="2.2" opacity=".9"/>
  <path d="M49 30 L52 36 L48 40 L51 44 M14 44 L18 47 L15 50 M19 27 L16 31 L18 35" fill="none" stroke="#9dfff0" stroke-width="1.6" opacity=".9"/>
  <path d="M49 30 L52 36 L48 40 L51 44 M19 27 L16 31 L18 35" fill="none" stroke="#fff" stroke-width=".6" opacity=".9"/>
  <path d="M10.6 31 l2.4 -.6 M11 38 l2.2 1 M52.6 16 l-2 2.4 M55.6 33 l-2.2 .6 M53 50 l-2 -1.6" fill="none" stroke="#0a2a22" stroke-width="1.5" opacity=".7"/>
  <path d="M10 26 q2 -1.6 3 .4 M12 27.4 v3" fill="none" stroke="#7dffe0" stroke-width="1" opacity=".75"/><path d="M52 24 l2.4 2.2 -2.4 2.2 M52 24 v4.4" fill="none" stroke="#7dffe0" stroke-width="1" opacity=".75"/>
  <circle cx="45" cy="16" r="1.4" fill="#0a2a22" opacity=".55"/><circle cx="13" cy="50" r="1.2" fill="#0a2a22" opacity=".5"/>
  <g transform="rotate(-10 32 30)">
    <rect x="18" y="7" width="28" height="38" rx="4" fill="url(#tpSlot)"/>
    <rect x="20" y="9" width="24" height="34" rx="3" fill="url(#tpCard)" stroke="#5a3804" stroke-width="1.8"/>
    <path d="M20.6 14 L25 9.6 M43.4 14 L39 9.6 M20.6 38 L25 42.4 M43.4 38 L39 42.4" stroke="#fff6c8" stroke-width="1.2" opacity=".9"/>
    <rect x="23.4" y="12.4" width="17.2" height="27.2" rx="1.6" fill="url(#tpFace)" stroke="#5a3804" stroke-width="1"/>
    <path d="M24.6 14 L27.6 14 M36.4 14 L39.4 14 M24.6 38 L27.6 38 M36.4 38 L39.4 38" stroke="#6ff0d0" stroke-width="1" opacity=".8"/>
    <path d="M32 17.4 L37.4 24 L32 30.6 L26.6 24 Z" fill="url(#tpGem)" stroke="#4a0614" stroke-width="1.3"/>
    <path d="M32 17.4 L32 30.6 M26.6 24 H37.4" stroke="#ff7a8e" stroke-width=".7" opacity=".7"/>
    <path d="M29 22.6 L32 19.4 L33.4 22 Z" fill="#fff" opacity=".85"/>
    <path d="M26.4 34.4 H37.6 M28.4 37 H35.6" stroke="#6ff0d0" stroke-width="1.3" opacity=".8"/>
    <path d="M22.4 11 L32 10.6" stroke="#fffbe0" stroke-width="1.4" opacity=".9"/>
  </g>
  <path d="${PIERCE_LIP}" fill="url(#tpRock)" stroke="#0a2a22" stroke-width="2"/>
  <path d="M21 36 L43 36 L55 42 L22 44 Z" fill="#fff" opacity=".25"/>
  <path d="M24 44 L40 43.6 L52 46" fill="none" stroke="#0a2a22" stroke-width="1.2" opacity=".5"/>
  <path d="M43 58 L55 42 L53 47 Z" fill="#000" opacity=".3"/>
  ${stoneTexture('tp', PIERCE_LIP)}
  <path d="M13 44 L19 40" stroke="#eafff6" stroke-width="1.6" opacity=".8"/>
  <path d="M30 46 L28 50 L31 53 M40 47 L42 52" fill="none" stroke="#0a2a22" stroke-width="1.1" opacity=".6"/>
  <path d="M23 52 l3 1.4 M34 55 l3 -1" stroke="#0a2a22" stroke-width="1.2" opacity=".5"/>
</g></svg>
<path d="${starPath(28.6, 3.4, 2.4, .6, 4)}" fill="#fff" stroke="#2a9a80" stroke-width=".3" stroke-linejoin="round"/><path d="${starPath(3.6, 26, 1.6, .5, 4)}" fill="#fff" stroke="#2a9a80" stroke-width=".3" stroke-linejoin="round"/>`,
  itm_syssysscrtransferawake: `<defs><radialGradient id="taAura" cx="16" cy="16" r="15" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffe98a" stop-opacity="0"/><stop offset=".62" stop-color="#d9a0ff" stop-opacity=".4"/><stop offset="1" stop-color="#b070ff" stop-opacity="0"/></radialGradient></defs><circle cx="16" cy="16" r="15.5" fill="url(#taAura)"/>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="32" height="32"><defs>
  ${stoneFilters('ta', 21, 0.6)}
  <radialGradient id="taGlow" cx="32" cy="27" r="15" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset=".5" stop-color="#ffe98a" stop-opacity=".7"/><stop offset="1" stop-color="#ff9be0" stop-opacity="0"/></radialGradient>
  <linearGradient id="taBase" x1="0" y1="40" x2="0" y2="62" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#8a7aa8"/><stop offset=".5" stop-color="#52456e"/><stop offset="1" stop-color="#241a3a"/></linearGradient>
</defs><g stroke-linejoin="round" stroke-linecap="round">
  <path d="${AWAKEN_BASE}" fill="url(#taBase)" stroke="#120a22" stroke-width="2"/>
  <path d="M6 47 L14 41 L24 44 L32 40 L42 44 L51 40 L58 48 L50 50 L32 47 L14 50 Z" fill="#fff" opacity=".22"/>
  <path d="M14 50 L12 58 M32 47 L33 56 M50 50 L52 57 M24 44 L22 52" fill="none" stroke="#120a22" stroke-width="1.2" opacity=".6"/>
  ${stoneTexture('ta', AWAKEN_BASE)}
  <path d="M11 45 L17 42.6 M44 43 L50 41.6" stroke="#e8dcff" stroke-width="1.6" opacity=".8"/>
  <path d="M13 54 q3 -1 5 1 M40 57 q3 -1.4 6 0" fill="none" stroke="#b894ff" stroke-width="1" opacity=".7"/>
  <path d="M26 50 L24 55 M38 49 L40 53" fill="none" stroke="#d9baff" stroke-width="1" opacity=".8"/>
  <path d="${AWAKEN_CRYSTAL}" fill="#6a38c0" stroke="#1c0a46" stroke-width="2"/>
  <path d="M32 3 L50 15 L32 21 L14 15 Z" fill="#f0e0ff"/>
  <path d="M14 15 L32 21 L13 36 Z" fill="#b184f0"/>
  <path d="M50 15 L32 21 L51 36 Z" fill="#7a46d0"/>
  <path d="M13 36 L32 21 L51 36 L32 52 Z" fill="#4a2296"/>
  <path d="M13 36 L32 52 L32 21 Z" fill="#5c30b0"/>
  <path d="M32 3 L32 21 M14 15 L32 21 L50 15 M13 36 L32 21 L51 36 M32 21 L32 52 M22 10 L22 28 M42 10 L42 28" fill="none" stroke="#1c0a46" stroke-width="1" opacity=".45"/>
  <path d="M18 16 L31 6.6 M16 19 L16 33" stroke="#ffffff" stroke-width="2.2" opacity=".9"/>
  <path d="M46 20 L48.6 22 M44 31 L46 34 M20 40 L23 44" stroke="#e8d4ff" stroke-width="1.2" opacity=".8"/>
  <path d="${AWAKEN_CRYSTAL}" fill="#000" filter="url(#taDark)" opacity=".4"/>
  <path d="${AWAKEN_CRYSTAL}" fill="#fff" filter="url(#taPale)" opacity=".5"/>
  <circle cx="32" cy="27" r="15" fill="url(#taGlow)"/>
  <path d="${starPath(32, 27, 13, 3.6, 4)}" fill="none" stroke="#2c1260" stroke-width="3.6" stroke-linejoin="round"/>
  <path d="${starPath(32, 27, 13, 3.6, 4)}" fill="#fff6b8" stroke="#7a3a00" stroke-width="1.1" stroke-linejoin="round"/>
  <path d="${starPath(32, 27, 6.4, 2.1, 4)}" fill="#fff" transform="rotate(45 32 27)"/>
  <path d="${starPath(19, 24, 2.6, .8, 4)}" fill="#fff6b8" stroke="#7a3a00" stroke-width=".5"/><path d="${starPath(45, 24, 2.2, .7, 4)}" fill="#fff6b8" stroke="#7a3a00" stroke-width=".5"/>
</g></svg>
<path d="${starPath(4, 5, 2.6, .7, 4)}" fill="#fff6b8" stroke="#7a3a00" stroke-width=".35" stroke-linejoin="round"/>
<path d="${starPath(28.6, 3.2, 1.8, .5, 4)}" fill="#fff" stroke="#8a58d0" stroke-width=".3" stroke-linejoin="round"/>
<path d="${starPath(28, 18, 1.6, .5, 4)}" fill="#fff6b8" stroke="#7a3a00" stroke-width=".3" stroke-linejoin="round"/>`,
};

/**
 * custom (owner 2026-12-29): the Combine Stone's icon (items/newScrolls.ts, item 20787), one of the family of the Transfer Stones:
 * the same rock base and stone texture, in bronze, with two crystals (a blue one and a rose one, the two blessings) grown into
 * each other and a gold star where they join. Drawn on a 64 x 64 grid and shown at 32 x 32.
 */
const COMBINE_LEFT = 'M22 5 L35 14 L34 34 L21 45 L9 33 L10 15 Z';
const COMBINE_RIGHT = 'M42 5 L54 15 L55 33 L43 45 L30 34 L29 14 Z';

const COMBINE_STONE_ART: Readonly<Record<string, string>> = {
  itm_syssysscrcombinebless: `<defs><radialGradient id="csAura" cx="16" cy="15" r="15" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff2b0" stop-opacity="0"/><stop offset=".62" stop-color="#ffc864" stop-opacity=".42"/><stop offset="1" stop-color="#ff9a3c" stop-opacity="0"/></radialGradient></defs><circle cx="16" cy="15" r="15" fill="url(#csAura)"/>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="32" height="32"><defs>
  ${stoneFilters('cs', 37, 0.6)}
  <radialGradient id="csGlow" cx="32" cy="25" r="14" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffffff" stop-opacity=".98"/><stop offset=".45" stop-color="#ffe98a" stop-opacity=".75"/><stop offset="1" stop-color="#ffb050" stop-opacity="0"/></radialGradient>
  <linearGradient id="csBase" x1="0" y1="40" x2="0" y2="62" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#b08a5a"/><stop offset=".5" stop-color="#7a5630"/><stop offset="1" stop-color="#3a2410"/></linearGradient>
</defs><g stroke-linejoin="round" stroke-linecap="round">
  <path d="${AWAKEN_BASE}" fill="url(#csBase)" stroke="#1e1206" stroke-width="2"/>
  <path d="M6 47 L14 41 L24 44 L32 40 L42 44 L51 40 L58 48 L50 50 L32 47 L14 50 Z" fill="#fff" opacity=".22"/>
  <path d="M14 50 L12 58 M32 47 L33 56 M50 50 L52 57 M24 44 L22 52" fill="none" stroke="#1e1206" stroke-width="1.2" opacity=".6"/>
  ${stoneTexture('cs', AWAKEN_BASE)}
  <path d="M11 45 L17 42.6 M44 43 L50 41.6" stroke="#ffe8c0" stroke-width="1.6" opacity=".8"/>
  <path d="M13 54 q3 -1 5 1 M40 57 q3 -1.4 6 0" fill="none" stroke="#ffc878" stroke-width="1" opacity=".7"/>
  <path d="${COMBINE_LEFT}" fill="#2a78d8" stroke="#06204a" stroke-width="2"/>
  <path d="M22 5 L35 14 L22 19 L10 15 Z" fill="#d8f0ff"/>
  <path d="M10 15 L22 19 L9 33 Z" fill="#7ab8f8"/>
  <path d="M9 33 L22 19 L21 45 Z" fill="#3a88e0"/>
  <path d="M22 19 L35 14 L34 34 L21 45 Z" fill="#1c5cb8"/>
  <path d="M22 5 L22 19 M10 15 L22 19 L35 14 M9 33 L22 19 L21 45" fill="none" stroke="#06204a" stroke-width="1" opacity=".45"/>
  <path d="${COMBINE_RIGHT}" fill="#e04a78" stroke="#4a0a22" stroke-width="2"/>
  <path d="M42 5 L54 15 L42 19 L29 14 Z" fill="#ffe0ea"/>
  <path d="M54 15 L42 19 L55 33 Z" fill="#c8346a"/>
  <path d="M55 33 L42 19 L43 45 Z" fill="#a8245a"/>
  <path d="M42 19 L29 14 L30 34 L43 45 Z" fill="#f06a94"/>
  <path d="M42 5 L42 19 M29 14 L42 19 L54 15 M55 33 L42 19 L43 45" fill="none" stroke="#4a0a22" stroke-width="1" opacity=".45"/>
  <path d="M13 16 L21 8.4 M12 19 L11.4 30" stroke="#ffffff" stroke-width="2.2" opacity=".9"/>
  <path d="M46 9 L51.6 14.6" stroke="#ffffff" stroke-width="1.8" opacity=".8"/>
  <path d="${COMBINE_LEFT}" fill="#000" filter="url(#csDark)" opacity=".35"/>
  <path d="${COMBINE_RIGHT}" fill="#fff" filter="url(#csPale)" opacity=".4"/>
  <path d="M30 34 L32 40 L34 34 L32 14 Z" fill="#fff6b8" opacity=".85"/>
  <circle cx="32" cy="25" r="14" fill="url(#csGlow)"/>
  <path d="${starPath(32, 25, 12, 3.2, 4)}" fill="none" stroke="#5a2a00" stroke-width="3.4" stroke-linejoin="round"/>
  <path d="${starPath(32, 25, 12, 3.2, 4)}" fill="#fff6b8" stroke="#7a3a00" stroke-width="1.1" stroke-linejoin="round"/>
  <path d="${starPath(32, 25, 5.6, 1.9, 4)}" fill="#fff" transform="rotate(45 32 25)"/>
</g></svg>
<path d="${starPath(4, 4.6, 2.4, .7, 4)}" fill="#fff6b8" stroke="#7a3a00" stroke-width=".35" stroke-linejoin="round"/>
<path d="${starPath(28.4, 3.4, 1.8, .5, 4)}" fill="#fff" stroke="#c06a20" stroke-width=".3" stroke-linejoin="round"/>
<path d="${starPath(27.6, 19, 1.5, .5, 4)}" fill="#fff6b8" stroke="#7a3a00" stroke-width=".3" stroke-linejoin="round"/>`,
};

/** An SVG filter `#tint` that turns a picture into `tint` times each pixel's brightness (Rec. 709 weights). */
function tintFilter([r, g, b]: readonly [number, number, number]): string {
  const row = (k: number): string => `${0.2126 * k} ${0.7152 * k} ${0.0722 * k} 0 0`;
  return `<defs><filter id="tint" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${row(r)} ${row(g)} ${row(b)} 0 0 0 1 0"/></filter></defs>`;
}

/** A converted Client/Item picture in dist/assets/ui/item (`<name>.<hash>.png`, the newest when there are several). */
async function convertedItemIcon(name: string): Promise<Buffer> {
  // FLYFFWEB_DIST: another checkout's dist folder (custom 2026-12-21: a worktree has none of its own); read only here
  const folder = path.resolve(process.env.FLYFFWEB_DIST ?? path.resolve(icons, '../../../../dist'), 'assets/ui/item');
  const files = (await readdir(folder)).filter((file) => file.startsWith(`${name}.`) && file.endsWith('.png'));
  if (files.length === 0) throw new Error(`${name}.png is not converted in ${folder}: run the converter (ui) first`);
  const dated = await Promise.all(files.map(async (file) => ({ file, at: (await stat(path.join(folder, file))).mtimeMs })));
  dated.sort((a, b) => b.at - a.at);
  return readFile(path.join(folder, dated[0]!.file));
}

/**
 * custom (owner 2026-12-20, "make the buttons more on icons than text like equip, taskbar, lock"): the phone item card's
 * buttons (hud/cardButtons.ts), each a frameless orb and picture as the Start menu's, drawn at ACTION_SIZE for a phone's
 * pixel ratio, to src/icons/actions/. Equip and Unequip: a chest plate with a green plus or a red minus; Use: a red potion;
 * Task bar: an item going into a slot bar; Move out: an item out of a box; Lock and Unlock: a padlock shut and open; Drop:
 * a crate falling; To Trade: two arrows; To Bank: a chest; To Extra Bag and To Inventory: a bag with a plus or an arrow.
 */
const ACTION_SIZE = 96;
const ACT_PLATE = `
<defs><linearGradient id="acPlate" x1="8" y1="0" x2="24" y2="0" gradientUnits="userSpaceOnUse">
  <stop offset="0" stop-color="#e4ecf8"/><stop offset=".45" stop-color="#9fb2d2"/><stop offset="1" stop-color="#55688e"/>
</linearGradient></defs>
<path d="M10.4 8.6 L13.4 7.2 Q16 9.2 18.6 7.2 L21.6 8.6 L24.6 12.4 L22 14.4 L21.2 13.2 V23.6 Q16 25.6 10.8 23.6 V13.2 L10 14.4 L7.4 12.4 Z"
  fill="url(#acPlate)" stroke="#26344e" stroke-width="1" stroke-linejoin="round"/>
<path d="M16 10.4 V24.4" stroke="#55688e" stroke-width=".8"/>
<path d="M12.2 14 Q12 18 12.6 22" fill="none" stroke="#f4f8ff" stroke-width=".8" stroke-linecap="round" opacity=".9"/>`;
const actBadge = (fill: string, edge: string, sign: string): string => `
<circle cx="22.6" cy="22.2" r="5" fill="${fill}" stroke="${edge}" stroke-width="1"/>
<path d="${sign}" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`;
const ACT_BAG = `
<defs><linearGradient id="acBag" x1="7" y1="0" x2="22" y2="0" gradientUnits="userSpaceOnUse">
  <stop offset="0" stop-color="#e8b67a"/><stop offset=".45" stop-color="#b8743a"/><stop offset="1" stop-color="#6e3c16"/>
</linearGradient></defs>
<path d="M11 12.2 C7.4 14.6 6 19 7.4 22.8 C8.8 26 12.2 26.6 14.6 26.6 C17 26.6 20.4 26 21.8 22.8 C23.2 19 21.8 14.6 18.2 12.2 Z"
  fill="url(#acBag)" stroke="#4a2408" stroke-width="1" stroke-linejoin="round"/>
<path d="M11.2 7.2 L12.4 12.2 H16.8 L18 7.2 Q16.2 8.6 14.6 7.4 Q13 8.6 11.2 7.2 Z" fill="#d49a5a" stroke="#4a2408" stroke-width=".9" stroke-linejoin="round"/>
<rect x="11.4" y="11.3" width="6.4" height="1.8" rx=".8" fill="#c8302a" stroke="#5a0c08" stroke-width=".6"/>`;
const ACT_PADLOCK = `
<defs><linearGradient id="acLock" x1="0" y1="14" x2="0" y2="26" gradientUnits="userSpaceOnUse">
  <stop offset="0" stop-color="#fff2a0"/><stop offset=".45" stop-color="#ffcc33"/><stop offset="1" stop-color="#c07a0a"/>
</linearGradient></defs>`;
const ACT_LOCK_BODY = `
<rect x="9" y="14.4" width="14" height="11.2" rx="2" fill="url(#acLock)" stroke="#6a4006" stroke-width="1"/>
<circle cx="16" cy="18.8" r="1.7" fill="#4a2a06"/><rect x="15.25" y="19" width="1.5" height="3.8" rx=".6" fill="#4a2a06"/>
<path d="M10.6 16.2 H21.4" stroke="#fff8c8" stroke-width=".8" stroke-linecap="round" opacity=".9"/>`;
const ACTION_PICTURES: Record<string, string> = {
  equip: ACT_PLATE + actBadge('#3faa3a', '#15541a', 'M22.6 19.6 V24.8 M20 22.2 H25.2'),
  unequip: ACT_PLATE + actBadge('#d8402e', '#6a1208', 'M20 22.2 H25.2'),
  use: `
<defs><linearGradient id="acPotion" x1="0" y1="16" x2="0" y2="25" gradientUnits="userSpaceOnUse">
  <stop offset="0" stop-color="#ff7a6a"/><stop offset=".5" stop-color="#e0281e"/><stop offset="1" stop-color="#8a0c08"/>
</linearGradient></defs>
<path d="M13.4 8.6 H18.6 V11.6 Q24.2 13.6 24.2 19.2 Q24.2 25.8 16 25.8 Q7.8 25.8 7.8 19.2 Q7.8 13.6 13.4 11.6 Z" fill="#eef6ff" stroke="#3a2a2a" stroke-width="1" stroke-linejoin="round"/>
<path d="M8.9 18.2 Q12.5 16.6 16 18.2 Q19.5 19.8 23.1 18.2 Q23.6 24.8 16 24.8 Q8.4 24.8 8.9 18.2 Z" fill="url(#acPotion)"/>
<rect x="12.8" y="5.8" width="6.4" height="3.2" rx="1" fill="#a8703a" stroke="#4a2408" stroke-width=".8"/>
<path d="M11 15.6 Q10 17.6 10.4 19.6" fill="none" stroke="#fff" stroke-width="1" stroke-linecap="round" opacity=".9"/>
<path d="M23.2 6.4 L23.9 8.1 L25.6 8.8 L23.9 9.5 L23.2 11.2 L22.5 9.5 L20.8 8.8 L22.5 8.1 Z" fill="#fffbd0" stroke="#d89a10" stroke-width=".4"/>`,
  taskbar: `
<rect x="5" y="17.6" width="22" height="8.4" rx="2" fill="#7a5236" stroke="#2e1c10" stroke-width="1"/>
<rect x="6.6" y="19.2" width="5.6" height="5.2" rx=".8" fill="#f3e2c8" stroke="#8a6a4a" stroke-width=".6"/>
<rect x="13.2" y="19.2" width="5.6" height="5.2" rx=".8" fill="#ffe27a" stroke="#c08a10" stroke-width=".8"/>
<rect x="19.8" y="19.2" width="5.6" height="5.2" rx=".8" fill="#f3e2c8" stroke="#8a6a4a" stroke-width=".6"/>
<path d="M14 5.6 H18 V10.8 H21 L16 16 L11 10.8 H14 Z" fill="#46b83e" stroke="#15541a" stroke-width="1" stroke-linejoin="round"/>`,
  moveout: `
<path d="M7.6 15.4 H20.4 V25.4 H7.6 Z" fill="#c88a4a" stroke="#4a2408" stroke-width="1" stroke-linejoin="round"/>
<path d="M7.6 15.4 L10 12.6 H18 L20.4 15.4" fill="#e6b47a" stroke="#4a2408" stroke-width="1" stroke-linejoin="round"/>
<path d="M12.6 21.4 L19.4 14.6 L17.6 12.8 H25 V20.2 L23.2 18.4 L16.4 25.2 Z" fill="#46b83e" stroke="#15541a" stroke-width="1" stroke-linejoin="round"/>`,
  lock: ACT_PADLOCK + `
<path d="M11.6 15 V11.4 Q11.6 6.8 16 6.8 Q20.4 6.8 20.4 11.4 V15" fill="none" stroke="#4a4a56" stroke-width="3"/>
<path d="M11.6 15 V11.4 Q11.6 6.8 16 6.8 Q20.4 6.8 20.4 11.4 V15" fill="none" stroke="#c8ccd8" stroke-width="1.2"/>` + ACT_LOCK_BODY,
  unlock: ACT_PADLOCK + `
<path d="M20.4 15 V9.6 Q20.4 5.2 16 5.2 Q11.6 5.2 11.6 9.6 V11.2" fill="none" stroke="#4a4a56" stroke-width="3"/>
<path d="M20.4 15 V9.6 Q20.4 5.2 16 5.2 Q11.6 5.2 11.6 9.6 V11.2" fill="none" stroke="#c8ccd8" stroke-width="1.2"/>` + ACT_LOCK_BODY,
  drop: `
<ellipse cx="16" cy="26.6" rx="8" ry="1.6" fill="#5a2a10" opacity=".35"/>
<rect x="10" y="6.4" width="12" height="10.4" rx="1" fill="#c88a4a" stroke="#4a2408" stroke-width="1"/>
<path d="M10.6 11.6 H21.4 M16 6.8 V16.4" stroke="#7a4a1e" stroke-width=".9"/>
<path d="M14.4 17.6 H17.6 V20.4 H20.2 L16 25.2 L11.8 20.4 H14.4 Z" fill="#e0402e" stroke="#6a1208" stroke-width="1" stroke-linejoin="round"/>`,
  trade: `
<path d="M6.6 10 H18.6 V6.8 L25 11.6 L18.6 16.4 V13.2 H6.6 Z" fill="#46b83e" stroke="#15541a" stroke-width="1" stroke-linejoin="round"/>
<path d="M25.4 19.6 H13.4 V16.4 L7 21.2 L13.4 26 V22.8 H25.4 Z" fill="#ffb830" stroke="#7a4a06" stroke-width="1" stroke-linejoin="round"/>`,
  bank: `
<path d="M7.4 14.6 V11.8 Q16 6 24.6 11.8 V14.6 Z" fill="#a8642a" stroke="#4a2408" stroke-width="1" stroke-linejoin="round"/>
<rect x="7.4" y="14.6" width="17.2" height="10.6" fill="#c8823e" stroke="#4a2408" stroke-width="1"/>
<rect x="7.4" y="14" width="17.2" height="1.8" fill="#ffcc33" stroke="#7a4a06" stroke-width=".6"/>
<rect x="14.4" y="13.2" width="3.2" height="4.6" rx=".6" fill="#ffdd55" stroke="#7a4a06" stroke-width=".7"/>
<path d="M10.4 9.6 V25 M21.6 9.6 V25" stroke="#7a4a06" stroke-width="1.2" opacity=".7"/>`,
  pocket: ACT_BAG + actBadge('#3faa3a', '#15541a', 'M22.6 19.6 V24.8 M20 22.2 H25.2'),
  inventory: ACT_BAG + `
<circle cx="22.6" cy="21.8" r="5" fill="#3faa3a" stroke="#15541a" stroke-width="1"/>
<path d="M22.6 18.8 V24.2 M20.4 22 L22.6 24.4 L24.8 22" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
};


const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 400, height: 100 }, deviceScaleFactor: 1 });
  await mkdir(path.join(icons, 'bare'), { recursive: true });
  for (const [name, picture] of Object.entries(PICTURES)) {
    if (ONLY && !ONLY.has(name)) continue;
    for (const framed of [true, false]) {
      await page.setContent(`<html><body style="margin:0;background:transparent">${svg(picture, framed)}</body></html>`);
      const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: 32, height: 32 } });
      const file = path.join(icons, framed ? '' : 'bare', `${name}.png`);
      await writeFile(file, png);
      console.log(path.relative(process.cwd(), file));
    }
  }
  // 2026-11-20 (owner, "move Autoplay button icon to the place of Auto icon"): Auto Play's frameless icon at three times
  // its size, for the AUTO button (hud/autoPlay/autoButton.ts), which shows it at up to 48 CSS px on a phone's screen
  // custom (owner 2026-12-08): Advance Assist 3: and Advance Assist's, for its HUD button (hud/advanceAssist/assistButton.ts)
  await mkdir(path.join(icons, 'big'), { recursive: true });
  for (const name of BIG_PICTURES) {
    if (ONLY && !ONLY.has(name)) continue;
    const big = svg(PICTURES[name]!, false).replace('width="32" height="32"', `width="${BIG_SIZE}" height="${BIG_SIZE}"`);
    await page.setContent(`<html><body style="margin:0;background:transparent">${big}</body></html>`);
    const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: BIG_SIZE, height: BIG_SIZE } });
    const file = path.join(icons, 'big', `${name}.png`);
    await writeFile(file, png);
    console.log(path.relative(process.cwd(), file));
  }
  // custom (owner 2026-12-20): the phone item card's action icons (ACTION_PICTURES), with --only too
  await mkdir(path.join(icons, 'actions'), { recursive: true });
  for (const [name, picture] of Object.entries(ACTION_PICTURES)) {
    if (ONLY && !ONLY.has(name)) continue;
    const big = svg(picture, false).replace('width="32" height="32"', `width="${ACTION_SIZE}" height="${ACTION_SIZE}"`);
    await page.setContent(`<html><body style="margin:0;background:transparent">${big}</body></html>`);
    const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: ACTION_SIZE, height: ACTION_SIZE } });
    const file = path.join(icons, 'actions', `${name}.png`);
    await writeFile(file, png);
    console.log(path.relative(process.cwd(), file));
  }
  // custom (owner 2026-12-08): Advance Assist 3: the rest only without --only
  const item = async (name: string, inner: string): Promise<void> => {
    await page.setContent(`<html><body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${inner}</svg></body></html>`);
    const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: 32, height: 32 } });
    const file = path.join(icons, 'items', `${name}.png`);
    await writeFile(file, png);
    console.log(path.relative(process.cwd(), file));
  };
  await mkdir(path.join(icons, 'items'), { recursive: true });
  // custom (owner 2026-12-15): the golden wing cards, with --only too
  for (const [name, look] of Object.entries(GOLDEN_CARD_SIGNS)) if (!ONLY || ONLY.has(name)) await item(name, goldenCard(look));
  // custom (owner 2026-12-22): the S weapon cards: the A card's picture, and a small gold S, with --only too
  for (const [name, parent] of [['scard_fire', 'candle'], ['scard_water', 'rainatk'], ['scard_wind', 'breezeatk'], ['scard_electric', 'sparkatk'], ['scard_land', 'sandatk']] as const) {
    if (ONLY && !ONLY.has(name)) continue;
    const picture = `data:image/png;base64,${(await convertedItemIcon(`itm_genmatele${parent}`)).toString('base64')}`;
    await item(name, `<image href="${picture}" x="0" y="0" width="32" height="32" style="image-rendering:pixelated"/>${S_MARK}`);
  }
  // custom (owner 2026-12-29): the job cards (JOB_CARD_ICONS), with --only too: the page paints each from an original card
  const jobCardPixels = await readFile(path.resolve(icons, '../../scripts/jobCardPixels.js'), 'utf8');
  for (const [name, template, lookOf, sGrade] of JOB_CARD_ICONS) {
    if (ONLY && !ONLY.has(name)) continue;
    const look = JOB_CARD_LOOKS[lookOf];
    const [turn, across, along] = template === SUIT_CARD ? look.suit : look.weapon;
    const options = {
      template: `data:image/png;base64,${(await convertedItemIcon(template)).toString('base64')}`,
      frame: look.frame, ground: look.ground, edge: look.edge, parts: look.parts, turn, scale: [across, along],
    };
    await page.setContent('<html><body></body></html>');
    await page.addScriptTag({ content: jobCardPixels });
    const picture = await page.evaluate(`drawJobCard(${JSON.stringify(options)})`) as string;
    await item(name, `<image href="${picture}" x="0" y="0" width="32" height="32" style="image-rendering:pixelated"/>${sGrade ? S_MARK : ''}`);
  }
  // custom (owner 2026-12-21): the transfer scrolls' icons (TRANSFER_STONE_ART), with --only too
  for (const [name, inner] of Object.entries(TRANSFER_STONE_ART)) if (!ONLY || ONLY.has(name)) await item(name, inner);
  // custom (owner 2026-12-29): the Combine Stone's icon (COMBINE_STONE_ART), with --only too
  for (const [name, inner] of Object.entries(COMBINE_STONE_ART)) if (!ONLY || ONLY.has(name)) await item(name, inner);
  if (!ONLY) {
    for (const tier of [1, 2, 3, 4]) {
      const n = MEDAL_SIZE;
      await page.setContent(`<html><body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 ${n} ${n}">${medal(tier)}</svg></body></html>`);
      const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: n, height: n } });
      const file = path.join(icons, `vipstar${tier}.png`);
      await writeFile(file, png);
      console.log(path.relative(process.cwd(), file));
    }
    for (const [name, spec] of Object.entries(BANNERS)) {
      await page.setContent(`<html><body style="margin:0;background:transparent">${banner(spec)}</body></html>`);
      const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: BANNER_WIDTH * BANNER_SCALE, height: BANNER_HEIGHT * BANNER_SCALE } });
      const file = path.join(icons, `${name}.png`);
      await writeFile(file, png);
      console.log(path.relative(process.cwd(), file));
    }
    // 2026-11-29: the wing cards' and the wing capes' item icons (above)
    for (const [name, colours] of Object.entries(WING_CARD_COLOURS)) await item(name, wingCard(colours));
    for (const name of WING_CAPE_ICONS) {
      const wing = `data:image/png;base64,${(await convertedItemIcon(name)).toString('base64')}`;
      await item(`cape_${name}`, `<image href="${wing}" x="0" y="0" width="32" height="32" style="image-rendering:pixelated"/>${CAPE_BADGE}`);
    }
    // custom (owner 2026-12-07): the new scrolls' item icons, with the other item icons (not with --only)
    for (const [name, parent, tint] of NEW_SCROLL_ICONS) {
      const picture = `data:image/png;base64,${(await convertedItemIcon(parent)).toString('base64')}`;
      await item(name, `${tintFilter(tint)}<image href="${picture}" x="0" y="0" width="32" height="32" style="image-rendering:pixelated" filter="url(#tint)"/>`);
    }
  }
} finally {
  await browser.close();
}
