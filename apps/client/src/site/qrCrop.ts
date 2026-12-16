// The payment QRs, cropped to the code (owner 2026-12-16, "add auto crop or zoom and download qr"). An admin uploads a
// whole phone screenshot, where the code is a small square: the page finds it by its three corner squares (the QR finder
// patterns, dark:light:dark:light:dark in 1:1:3:1:1) and draws only it, on white. A picture where it is not found is
// shown whole, as before.

/** The code's square in the picture's pixels (its modules only, no quiet zone), and one module's size. */
export interface QrBox { x: number; y: number; size: number; module: number }

interface Finder { x: number; y: number; module: number; hits: number }

/** Whether five runs read 1:1:3:1:1; the module's size, or 0. */
function finderModule(runs: number[]): number {
  const module = runs.reduce((a, b) => a + b, 0) / 7;
  if (module < 1) return 0;
  const near = (run: number, times: number) => Math.abs(run - times * module) <= times * module * 0.5;
  return runs.every((run, i) => near(run, i === 2 ? 3 : 1)) ? module : 0;
}

/**
 * Through a dark pixel along one line (`at(i)`: is pixel i dark), the five runs around it: the middle of the centre run
 * and the module's size when they are a finder's, else null.
 */
function crossCheck(at: (i: number) => boolean, length: number, start: number): { center: number; module: number } | null {
  if (!at(start)) return null;
  const runs = [0, 0, 0, 0, 0];
  let low = start;
  let high = start + 1;
  while (low >= 0 && at(low)) { runs[2]!++; low--; }
  const first = low + 1;
  while (high < length && at(high)) { runs[2]!++; high++; }
  const last = high;
  for (let i = 1; i >= 0; i--) while (low >= 0 && at(low) === (i === 0)) { runs[i]!++; low--; }
  for (let i = 3; i <= 4; i++) while (high < length && at(high) === (i === 4)) { runs[i]!++; high++; }
  const module = runs.every((run) => run > 0) ? finderModule(runs) : 0;
  return module === 0 ? null : { center: (first + last) / 2, module };
}

function findFinders(dark: Uint8Array, width: number, height: number): Finder[] {
  const found: Finder[] = [];
  for (let y = 0; y < height; y++) {
    // the row as runs: where each starts
    const starts = [0];
    for (let x = 1; x < width; x++) if (dark[y * width + x] !== dark[y * width + x - 1]) starts.push(x);
    starts.push(width);
    for (let i = 0; i + 5 < starts.length; i++) {
      if (dark[y * width + starts[i]!] !== 1) continue;
      const runs = [0, 1, 2, 3, 4].map((k) => starts[i + k + 1]! - starts[i + k]!);
      const module = finderModule(runs);
      if (module === 0) continue;
      const middle = Math.floor((starts[i + 2]! + starts[i + 3]!) / 2);
      const down = crossCheck((v) => dark[v * width + middle] === 1, height, y);
      if (down === null || Math.abs(down.module - module) > module * 0.5) continue;
      const cy = Math.min(height - 1, Math.floor(down.center));
      const across = crossCheck((h) => dark[cy * width + h] === 1, width, middle);
      if (across === null) continue;
      const size = (across.module + down.module) / 2;
      const same = found.find((f) => Math.abs(f.x - across.center) <= size * 2 && Math.abs(f.y - down.center) <= size * 2);
      if (same === undefined) found.push({ x: across.center, y: down.center, module: size, hits: 1 });
      else {
        const n = same.hits++;
        same.x = (same.x * n + across.center) / same.hits;
        same.y = (same.y * n + down.center) / same.hits;
        same.module = (same.module * n + size) / same.hits;
      }
    }
  }
  return found.filter((f) => f.hits >= 2).sort((a, b) => b.hits - a.hits).slice(0, 12);
}

/**
 * Three finders that stand as a QR's corners (a right angle, equal sides, the same module): the code they span. A chance
 * pattern among the data can pass for one, so the three seen in the most rows and standing the squarest win.
 */
function codeFrom(finders: Finder[]): QrBox | null {
  let best: QrBox | null = null;
  let bestScore = 0;
  for (const corner of finders) {
    for (const p of finders) {
      for (const q of finders) {
        if (p === corner || q === corner || p === q) continue;
        const ax = p.x - corner.x, ay = p.y - corner.y, bx = q.x - corner.x, by = q.y - corner.y;
        const a = Math.hypot(ax, ay), b = Math.hypot(bx, by);
        const module = (corner.module + p.module + q.module) / 3;
        const modules = [corner.module, p.module, q.module];
        const uneven = Math.abs(a - b) / Math.max(a, b), skew = Math.abs(ax * bx + ay * by) / (a * b);
        if (!(uneven <= 0.15 && skew <= 0.15)) continue;
        if (Math.max(...modules) > Math.min(...modules) * 1.4) continue;
        if (a < module * 11) continue; // the smallest QR has its finders' middles 14 modules apart
        const xs = [corner.x, p.x, q.x, p.x + q.x - corner.x], ys = [corner.y, p.y, q.y, p.y + q.y - corner.y];
        // from a finder's middle to the code's edge is 3.5 modules, more across a tilted picture's corner
        const lean = (Math.abs(ax) + Math.abs(ay)) / a;
        const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) + 7 * module * lean;
        const score = (corner.hits + p.hits + q.hits) / (1 + 20 * (uneven + skew));
        if (score > bestScore) {
          bestScore = score;
          best = { x: (Math.min(...xs) + Math.max(...xs) - size) / 2, y: (Math.min(...ys) + Math.max(...ys) - size) / 2, size, module };
        }
      }
    }
  }
  return best;
}

/** The threshold that splits a picture's greys in two best (Otsu's). */
function otsu(gray: Uint8Array): number {
  const histogram = new Array<number>(256).fill(0);
  let sum = 0;
  for (const value of gray) { histogram[value]!++; sum += value; }
  let below = 0, belowSum = 0, best = 128, bestSpread = -1;
  for (let t = 0; t < 256; t++) {
    below += histogram[t]!;
    belowSum += t * histogram[t]!;
    const above = gray.length - below;
    if (below === 0 || above === 0) continue;
    const gap = belowSum / below - (sum - belowSum) / above;
    const spread = below * above * gap * gap;
    if (spread > bestSpread) { bestSpread = spread; best = t + 1; }
  }
  return best;
}

/** The QR code in a grey picture (one byte a pixel), or null. A few thresholds: a coloured background moves the best one. */
export function findQr(gray: Uint8Array, width: number, height: number): QrBox | null {
  const dark = new Uint8Array(gray.length);
  for (const threshold of [otsu(gray), 128, 64]) {
    for (let i = 0; i < gray.length; i++) dark[i] = gray[i]! < threshold ? 1 : 0;
    const box = codeFrom(findFinders(dark, width, height));
    if (box !== null) return box;
  }
  return null;
}

/** The pictures' longer side is looked at no larger than this. */
const LOOK_AT = 1400;
/** White around the code: 2 modules of the picture and 2 more drawn (the QR standard's quiet zone is 4). */
const KEPT = 2, ADDED = 2;

export interface QrPicture { url: string; cropped: boolean }

/** The picture at `src` as a PNG of its own (a blob: URL): the code alone when found, else the whole picture. */
export async function qrPicture(src: string): Promise<QrPicture | null> {
  try {
    const image = new Image();
    image.src = src;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    const shrink = Math.min(1, LOOK_AT / Math.max(width, height));
    const look = document.createElement('canvas');
    look.width = Math.max(1, Math.round(width * shrink));
    look.height = Math.max(1, Math.round(height * shrink));
    const context = look.getContext('2d', { willReadFrequently: true });
    if (context === null) return null;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, look.width, look.height);
    context.drawImage(image, 0, 0, look.width, look.height);
    const rgba = context.getImageData(0, 0, look.width, look.height).data;
    const gray = new Uint8Array(look.width * look.height);
    for (let i = 0; i < gray.length; i++) gray[i] = (rgba[i * 4]! * 77 + rgba[i * 4 + 1]! * 150 + rgba[i * 4 + 2]! * 29) >> 8;
    const box = findQr(gray, look.width, look.height);

    const out = document.createElement('canvas');
    const draw = out.getContext('2d');
    if (draw === null) return null;
    if (box === null) {
      out.width = width;
      out.height = height;
      draw.drawImage(image, 0, 0);
    } else {
      const module = box.module / shrink;
      const from = { x: box.x / shrink - KEPT * module, y: box.y / shrink - KEPT * module, size: box.size / shrink + 2 * KEPT * module };
      const full = from.size + 2 * ADDED * module;
      // small codes are drawn larger, in whole steps and without smoothing, so the modules stay sharp
      const grow = Math.max(1, Math.round(900 / full));
      out.width = out.height = Math.round(full * grow);
      draw.fillStyle = '#fff';
      draw.fillRect(0, 0, out.width, out.height);
      draw.imageSmoothingEnabled = grow === 1;
      // only the part of the square the picture has: the rest stays white
      const x0 = Math.max(0, from.x), y0 = Math.max(0, from.y);
      const x1 = Math.min(width, from.x + from.size), y1 = Math.min(height, from.y + from.size);
      const offset = ADDED * module;
      draw.drawImage(image, x0, y0, x1 - x0, y1 - y0,
        (offset + x0 - from.x) * grow, (offset + y0 - from.y) * grow, (x1 - x0) * grow, (y1 - y0) * grow);
    }
    const blob = await new Promise<Blob | null>((done) => out.toBlob(done, 'image/png'));
    return blob === null ? null : { url: URL.createObjectURL(blob), cropped: box !== null };
  } catch {
    return null; // the picture as it came stays on the page
  }
}
