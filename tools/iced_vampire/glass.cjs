// The Midnight galaxy look for the Iced Vampire weapons (make.cjs): a weapon's painted art turned into faceted dark glass.
// Big Voronoi facets with a soft brightness spread and a thin bright seam, over a deep blue-black ramp; violet / blue /
// teal nebula clouds from smooth noise; tiny stars. Warm (red-orange) pixels of the original become cold white-cyan.
'use strict';
const hash = (x, y, s) => {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const sm = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** A colour on a ramp of [position, [r, g, b]] stops. */
const ramp = (t, stops) => {
  t = clamp01(t);
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [a, A] = stops[i - 1];
      const [b, B] = stops[i];
      const k = (t - a) / (b - a);
      return A.map((v, j) => v + (B[j] - v) * k);
    }
  }
  return [255, 255, 255];
};
const hsv = (r, g, b) => {
  const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m;
  let h = 0;
  if (d) { h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  return [h, M ? d / M : 0, M / 255];
};
/** Smooth value noise, and three octaves of it. */
const vn = (x, y, sd) => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi, sd), b = hash(xi + 1, yi, sd), c = hash(xi, yi + 1, sd), d = hash(xi + 1, yi + 1, sd);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const fbm = (x, y, sd) => vn(x, y, sd) * 0.68 + vn(x * 2.1, y * 2.1, sd + 5) * 0.26 + vn(x * 4.3, y * 4.3, sd + 9) * 0.06;
/** Three colours blended smoothly by h in 0..1. */
const mix3 = (A, B, C, h) => {
  const k = sm(0, 1, h);
  return k < 0.5 ? A.map((v, j) => v + (B[j] - v) * sm(0, 1, k * 2)) : B.map((v, j) => v + (C[j] - v) * sm(0, 1, (k - 0.5) * 2));
};
const GAL = [[0, [1, 2, 12]], [0.25, [8, 12, 52]], [0.5, [34, 40, 120]], [0.72, [70, 130, 215]], [0.9, [170, 230, 255]], [1, [255, 255, 255]]];

/**
 * `img` is { w, h, px: RGBA }. Returns the new RGBA bytes. `scale` is the cloud size in pixels, `a`, `b`, `c` the cloud
 * colours, `stars` the share of pixels that are a star. `alpha` skips transparent pixels, `key` the magenta colour key.
 */
function midnightGalaxy(img, { cell, seed = 5, scale, a = [90, 60, 200], b = [40, 120, 220], c = [30, 170, 190], stars = 0.012,
  fa = 0.05, ea = 0.1, ga = 0.05, ew = 0.035, eglow = 0.3, alpha = false, key = false }) {
  const { w, h, px } = img;
  const out = Buffer.from(px);
  const L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = (0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2]) / 255;
  const at = (x, y) => L[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))];
  const pt = (cx, cy) => [(cx + hash(cx, cy, seed)) * cell, (cy + hash(cx, cy, seed + 7)) * cell];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (alpha && px[i + 3] < 128) continue;
      if (key && px[i] > 200 && px[i + 1] < 60 && px[i + 2] > 200) continue;
      const [hh, s, v] = hsv(px[i], px[i + 1], px[i + 2]);
      const l = L[y * w + x];
      // the two nearest facet centres
      const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
      let d1 = 1e9, d2 = 1e9, bc = [0, 0], bx = 0, by = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const p = pt(gx + ox, gy + oy), d = Math.hypot(x - p[0], y - p[1]);
          if (d < d1) { d2 = d1; d1 = d; bc = [gx + ox, gy + oy]; bx = p[0]; by = p[1]; } else if (d < d2) d2 = d;
        }
      }
      const f = hash(bc[0], bc[1], seed + 3) * 2 - 1, ang = hash(bc[0], bc[1], seed + 11) * 6.283;
      const grad = ((x - bx) * Math.cos(ang) + (y - by) * Math.sin(ang)) / cell;
      const edge = Math.max(0, 1 - (d2 - d1) / (cell * ew));
      const sob = Math.min(1, (Math.abs(at(x + 1, y) - at(x - 1, y)) + Math.abs(at(x, y + 1) - at(x, y - 1))) * 2.2);
      const warm = (hh < 80 || hh > 330) && s > 0.3 && v > 0.55;
      const t = (l - 0.05) * 1.2 + 0.04 + fa * f + ga * grad + ea * edge + 0.3 * sob;
      let col;
      if (warm) col = [200, 245, 255];
      else {
        const nb = fbm(x / scale, y / scale, seed + 31), nb2 = fbm(x / scale + 40, y / scale + 9, seed + 37);
        let g = ramp(t * 0.9, GAL);
        // nebula clouds, strongest in the mids
        const m = sm(0.2, 0.8, nb) * (1 - 0.6 * Math.abs(t - 0.45));
        const cl = mix3(a, b, c, sm(0.1, 0.9, nb2));
        g = g.map((q, j) => q * (1 - m * 0.75) + cl[j] * m * 0.75 * (0.55 + 0.6 * Math.min(1, t + 0.2)));
        // a cyan-white glow on the facet seams
        const eg = Math.min(1, edge * 1.1 + sob * 0.4);
        g = g.map((q, j) => q + ([150, 230, 255][j] - q) * eg * eglow);
        // stars: many tiny glints, a few bright ones
        const sr = hash(x, y, seed + 41);
        if (sr < stars && l > 0.15) { const k = sr < stars * 0.12 ? 1 : 0.6; g = g.map((q) => q + (255 - q) * k); }
        col = g;
      }
      for (let j = 0; j < 3; j++) out[i + j] = Math.max(0, Math.min(255, col[j]));
    }
  }
  return out;
}
module.exports = { midnightGalaxy };
