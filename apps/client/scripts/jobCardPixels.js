// Browser code, no imports: scripts/drawWindowIcons.ts loads it into its page and calls drawJobCard().
//
// custom (owner 2026-12-29, "make the icons as close as the original weapon cards and do it as well for the suit cards"): a job
// card's icon is an original card's own picture, pixel for pixel, with two things changed. The frame's gold becomes the
// job's colour (each pixel keeps its own shade), and the picture inside the frame becomes the job's sign as pixel art (whole
// pixels, each part in three shades, a dark edge around it) on a dark ground with a glow. Nothing is smoothed, as nothing is in
// the originals.
//
//   drawJobCard({ template, frame: [hue, saturation, value], ground: [dark, middle, glow], edge,
//                 parts: [{ d, ink: [light, middle, dark] }], turn, scale: [x, y] }) -> a PNG data URL, 32 x 32
//   template: the original card, a data URL: the Electric Card (a weapon card) or the Lightning Card (a suit card), both gold
//   frame: the job's hue (degrees), and what the gold's saturation and brightness are multiplied by
//   parts: the sign's parts, each an SVG path in a box of 16 (-8 to 8) and its three shades; a later part covers an earlier one
//   turn: degrees the sign is turned by, so it lies along the leaning card as the original candle and spark do
//   scale: pixels for each of the sign's units, across and along

/* eslint-disable */
function drawJobCard(o) {
  return new Promise(function (resolve, reject) {
    var img = new Image();
    img.onload = function () { try { resolve(paintJobCard(img, o)); } catch (e) { reject(e); } };
    img.onerror = function () { reject(new Error('the template did not load')); };
    img.src = o.template;
  });
}

function paintJobCard(img, o) {
  var N = 32;
  if (img.width !== N || img.height !== N) throw new Error('the template is not 32 x 32');
  var canvas = document.createElement('canvas');
  canvas.width = N; canvas.height = N;
  var g = canvas.getContext('2d');
  g.drawImage(img, 0, 0);
  var image = g.getImageData(0, 0, N, N), p = image.data;

  function toHsv(r, gr, b) {
    var mx = Math.max(r, gr, b), mn = Math.min(r, gr, b), h = 0;
    if (mx !== mn) {
      h = mx === r ? ((gr - b) / (mx - mn)) % 6 : mx === gr ? (b - r) / (mx - mn) + 2 : (r - gr) / (mx - mn) + 4;
      h = (h * 60 + 360) % 360;
    }
    return [h, mx === 0 ? 0 : (mx - mn) / mx, mx / 255];
  }
  function toRgb(h, s, v) {
    var c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c, k = Math.floor(h / 60) % 6;
    var rgb = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][k];
    return [Math.round((rgb[0] + m) * 255), Math.round((rgb[1] + m) * 255), Math.round((rgb[2] + m) * 255)];
  }
  function hex(s) { return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)]; }
  function put(i, rgb) { p[4 * i] = rgb[0]; p[4 * i + 1] = rgb[1]; p[4 * i + 2] = rgb[2]; p[4 * i + 3] = 255; }

  // the frame's gold (and its red-brown corners): warm and strong; everything else that is drawn is picture, notch or text line
  var opaque = [], warm = [], hsv = [];
  for (var i = 0; i < N * N; i++) {
    var a = p[4 * i + 3] >= 128;
    hsv[i] = toHsv(p[4 * i], p[4 * i + 1], p[4 * i + 2]);
    opaque[i] = a;
    warm[i] = a && hsv[i][1] >= 0.3 && (hsv[i][0] <= 65 || hsv[i][0] >= 345);
    if (!a) p[4 * i + 3] = 0;
  }

  // the picture: the largest patch of pixels that are not frame, and whatever of the frame's colour lies inside it (the
  // Electric Card's spark has gold rays): a pixel between the patch's ends on its row and on its column
  var patch = new Int32Array(N * N), sizes = [0];
  for (var s0 = 0; s0 < N * N; s0++) {
    if (!opaque[s0] || warm[s0] || patch[s0]) continue;
    var id = sizes.length, stack = [s0], size = 0;
    patch[s0] = id;
    while (stack.length) {
      var at = stack.pop(), x = at % N, y = (at - x) / N;
      size++;
      var next = [x > 0 ? at - 1 : -1, x < N - 1 ? at + 1 : -1, y > 0 ? at - N : -1, y < N - 1 ? at + N : -1];
      for (var n = 0; n < 4; n++) {
        var to = next[n];
        if (to >= 0 && opaque[to] && !warm[to] && !patch[to]) { patch[to] = id; stack.push(to); }
      }
    }
    sizes.push(size);
  }
  var biggest = sizes.indexOf(Math.max.apply(null, sizes));
  var rowMin = [], rowMax = [], colMin = [], colMax = [];
  for (var k = 0; k < N; k++) { rowMin[k] = colMin[k] = N; rowMax[k] = colMax[k] = -1; }
  for (var j = 0; j < N * N; j++) {
    if (patch[j] !== biggest) continue;
    var px = j % N, py = (j - px) / N;
    rowMin[py] = Math.min(rowMin[py], px); rowMax[py] = Math.max(rowMax[py], px);
    colMin[px] = Math.min(colMin[px], py); colMax[px] = Math.max(colMax[px], py);
  }
  var inside = [], count = 0, sumX = 0, sumY = 0;
  for (var q = 0; q < N * N; q++) {
    var qx = q % N, qy = (q - qx) / N;
    inside[q] = opaque[q] && qx >= rowMin[qy] && qx <= rowMax[qy] && qy >= colMin[qx] && qy <= colMax[qx];
    if (inside[q]) { count++; sumX += qx; sumY += qy; }
  }
  if (count < 100) throw new Error('no picture found in the template');
  // the sign's middle: the picture's, to half a pixel
  var cx = Math.round((sumX / count + 0.5) * 2) / 2, cy = Math.round((sumY / count + 0.5) * 2) / 2;
  var turn = o.turn * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn);

  // the frame: gold to the job's colour, each pixel keeping its own shade; the notches at the corners take the ground's dark;
  // the white text line and star of a suit card stay; the converter's stray magenta pixel goes
  var ground = o.ground.map(hex), edge = hex(o.edge);
  for (var f = 0; f < N * N; f++) {
    if (!opaque[f] || inside[f]) continue;
    var h = hsv[f][0], sat = hsv[f][1], val = hsv[f][2];
    if (p[4 * f] > 200 && p[4 * f + 1] < 80 && p[4 * f + 2] > 200) { p[4 * f + 3] = 0; continue; }
    if (warm[f]) {
      var off = (h >= 345 ? h - 360 : h) - 45;
      put(f, toRgb((o.frame[0] + off * 0.4 + 360) % 360, Math.min(1, sat * o.frame[1]), Math.min(1, val * o.frame[2])));
    } else if (sat >= 0.18) put(f, ground[0]);
  }

  // the ground: dark, lighter in two steps towards the sign, in the sign's own oval
  for (var b = 0; b < N * N; b++) {
    if (!inside[b]) continue;
    var dx = (b % N) + 0.5 - cx, dy = Math.floor(b / N) + 0.5 - cy;
    var ux = (dx * cos + dy * sin) / (8 * o.scale[0]), uy = (dy * cos - dx * sin) / (8 * o.scale[1]), far = Math.sqrt(ux * ux + uy * uy);
    put(b, far <= 0.6 ? ground[2] : far <= 1.02 ? ground[1] : ground[0]);
  }

  // the sign: each part drawn large, then each pixel is in or out (two fifths covered or more); a later part covers an earlier one
  var Z = 8, big = document.createElement('canvas');
  big.width = N * Z; big.height = N * Z;
  var bg = big.getContext('2d'), part = new Int32Array(N * N), tops = [], bottoms = [];
  for (var n2 = 0; n2 < o.parts.length; n2++) {
    bg.setTransform(1, 0, 0, 1, 0, 0);
    bg.clearRect(0, 0, N * Z, N * Z);
    bg.translate(cx * Z, cy * Z);
    bg.rotate(turn);
    bg.scale(o.scale[0] * Z, o.scale[1] * Z);
    bg.fill(new Path2D(o.parts[n2].d), 'evenodd');
    var cover = bg.getImageData(0, 0, N * Z, N * Z).data;
    for (var m = 0; m < N * N; m++) {
      var mx = m % N, my = (m - mx) / N, total = 0;
      for (var v = 0; v < Z; v++) for (var u = 0; u < Z; u++) total += cover[4 * ((my * Z + v) * N * Z + mx * Z + u) + 3];
      if (inside[m] && total >= 0.4 * 255 * Z * Z) part[m] = n2 + 1;
    }
  }
  for (var n3 = 1; n3 <= o.parts.length; n3++) { tops[n3] = N; bottoms[n3] = -1; }
  for (var m2 = 0; m2 < N * N; m2++) {
    if (!part[m2]) continue;
    var row = Math.floor(m2 / N);
    tops[part[m2]] = Math.min(tops[part[m2]], row); bottoms[part[m2]] = Math.max(bottoms[part[m2]], row);
  }
  function partAt(x, y) { return x >= 0 && y >= 0 && x < N && y < N ? part[y * N + x] : 0; }
  for (var w = 0; w < N * N; w++) {
    var wx = w % N, wy = (w - wx) / N, mine = part[w];
    if (mine) {
      // light at the part's top, dark at its bottom; an edge facing up and left is a shade lighter, one facing down and right darker
      var ink = o.parts[mine - 1].ink.map(hex), top = tops[mine], bottom = bottoms[mine];
      var t = bottom === top ? 0.5 : (wy - top) / (bottom - top), shade = t < 0.34 ? 0 : t < 0.72 ? 1 : 2;
      if (partAt(wx - 1, wy) !== mine && partAt(wx, wy - 1) !== mine) shade = Math.max(0, shade - 1);
      if (partAt(wx + 1, wy) !== mine && partAt(wx, wy + 1) !== mine) shade = Math.min(2, shade + 1);
      put(w, ink[shade]);
    } else if (inside[w] && (partAt(wx - 1, wy) || partAt(wx + 1, wy) || partAt(wx, wy - 1) || partAt(wx, wy + 1))) put(w, edge);
  }

  g.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}
