// Custom (owner 2026-12-18): the owner's reference picture of a skin (the weapon on a white ground) sets its colours. The
// texture's brightness is matched to the picture's weapon pixels (same share of pixels at each brightness), and its colour
// strength to the picture's, so that the skin looks like the picture and not like the grey file. Owner 2026-12-18: less
// gloss than the picture: everything brighter than KNEE is brought down to GLOSS of its height above it. A skin may ask
// for a lower knee and less gloss (the Black Yo-Yo, owner 2026-12-18: darker still). `dark` above 1 (a power on the
// brightness, which keeps the picture's shading, the dark parts going darkest) and less colour make it nearer jet black.
const KNEE = 60, GLOSS = 0.4;
'use strict';
const { execFileSync } = require('child_process');

const luma = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;

/** Brightness at each share (0..1000) of the pixels, and the mean colour strength. */
function spread(rgb, keep) {
  const hist = new Float64Array(256);
  let chroma = 0, n = 0;
  for (let i = 0; i < rgb.length; i += 3) {
    const [r, g, b] = [rgb[i], rgb[i + 1], rgb[i + 2]];
    if (!keep(r, g, b)) continue;
    const l = luma(r, g, b);
    hist[Math.min(255, Math.round(l))]++;
    chroma += Math.max(r, g, b) - Math.min(r, g, b);
    n++;
  }
  const cdf = new Float64Array(256);
  let s = 0;
  for (let v = 0; v < 256; v++) { s += hist[v]; cdf[v] = s / n; }
  return { cdf, chroma: chroma / n };
}

/** The reference picture's weapon: every pixel that is not the white ground. */
function reference(png) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', png, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1e8 });
  return spread(raw, (r, g, b) => Math.min(r, g, b) < 232);
}

/** Paints `rgb` (texture, Float32Array of r g b) in place to the picture's brightness and colour strength. */
function matchLook(rgb, png, { knee = KNEE, gloss = GLOSS, dark = 1 } = {}) {
  const want = reference(png);
  const have = spread(rgb, () => true);
  const map = new Float64Array(256);
  let k = 0;
  for (let v = 0; v < 256; v++) {
    while (k < 255 && want.cdf[k] < have.cdf[v]) k++;
    const glossed = k > knee ? knee + (k - knee) * gloss : k;
    map[v] = 255 * (glossed / 255) ** dark;
  }
  const strength = (have.chroma > 0 ? Math.min(2, want.chroma / have.chroma) : 0) / dark;
  for (let i = 0; i < rgb.length; i += 3) {
    const l = luma(rgb[i], rgb[i + 1], rgb[i + 2]);
    const to = map[Math.min(255, Math.round(l))];
    for (let c = 0; c < 3; c++) rgb[i + c] = Math.min(255, Math.max(0, to + (rgb[i + c] - l) * strength));
  }
  return { strength, from: have, to: want };
}

module.exports = { matchLook };
