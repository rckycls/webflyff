// Custom (owner 2026-12-15, "New wing capes icons are different from what they display or their model/texture"): an item
// icon drawn from the cape's own worn model, so the two always look alike (`import_capes.ts`). cFlyFF's own icons show
// other items, and three capes shared one. A plain software picture, no browser: the model from behind, turned a little
// and lit from above, drawn at 16 times the size and averaged down to 32 x 32 with a dark outline, as Client/Item's.

import type { O3dModel, RgbaImage } from '@flyffweb/formats';

const SIZE = 32;
const SUPER = 16;
/** The room left round the picture, in icon pixels, for its outline. */
const EDGE = 1.5;
/** How far the model is turned about the upright, and tipped towards the eye. */
const TURN = 0.2, TIP = 0.12;

/**
 * `model` drawn as an icon; `texture(name)` gives a material's picture by its lower-case file name.
 */
export function capeIcon(model: O3dModel, texture: (name: string) => RgbaImage): RgbaImage {
  const n = SIZE * SUPER;
  const corners: Array<{ x: number; y: number; z: number; u: number; v: number; light: number }> = [];
  const pictures: RgbaImage[] = []; // one a triangle
  const [ct, st, cp, sp] = [Math.cos(TURN), Math.sin(TURN), Math.cos(TIP), Math.sin(TIP)];
  for (const object of model.lods[0] ?? []) {
    const m = object.transform;
    for (const block of object.blocks) {
      const name = object.materials[block.materialId]?.texture.toLowerCase() ?? '';
      if (name === '') continue;
      const picture = texture(name);
      for (let t = 0; t < block.primitiveCount; t++) {
        pictures.push(picture);
        for (let c = 0; c < 3; c++) {
          const i = object.indices[block.startIndex + t * 3 + c]!;
          const turned = (from: Float32Array, w: number): [number, number, number] => {
            // seen from behind: the wearer looks away, the eye is at +z. A rigid part hangs on the wearer's spine, whose
            // own x is up, y to the side and -z out of the back
            let [x, y, z] = [from[i * 3]!, from[i * 3 + 1]!, from[i * 3 + 2]!];
            if (object.skinJoints === null && object.parentType === 2 && model.baseBones === null) {
              const bone = [0, 1, 2].map((k) => x * m[k]! + y * m[4 + k]! + z * m[8 + k]! + w * m[12 + k]!);
              [x, y, z] = [bone[1]!, bone[0]!, -bone[2]!];
            }
            const [tx, tz] = [x * ct + z * st, -x * st + z * ct];
            return [tx, y * cp - tz * sp, y * sp + tz * cp];
          };
          const [x, y, z] = turned(object.positions, 1);
          const [nx, ny, nz] = turned(object.normals, 0);
          const light = 0.85 + 0.4 * Math.abs(-0.35 * nx + 0.55 * ny + 0.75 * nz);
          corners.push({ x, y, z, u: object.uvs[i * 2]!, v: object.uvs[i * 2 + 1]!, light });
        }
      }
    }
  }
  if (corners.length === 0) throw new Error(`${model.file}: nothing to draw`);
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { x, y } of corners) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const scale = (n - 2 * EDGE * SUPER) / Math.max(x1 - x0, y1 - y0);
  const px = (x: number): number => n / 2 + (x - (x0 + x1) / 2) * scale;
  const py = (y: number): number => n / 2 - (y - (y0 + y1) / 2) * scale;

  const depth = new Float32Array(n * n).fill(-Infinity);
  const colour = new Float32Array(n * n * 3);
  pictures.forEach((picture, t) => {
    const [a, b, c] = [corners[t * 3]!, corners[t * 3 + 1]!, corners[t * 3 + 2]!];
    const [ax, ay, bx, by, cx, cy] = [px(a.x), py(a.y), px(b.x), py(b.y), px(c.x), py(c.y)];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-6) return;
    const right = Math.min(n - 1, Math.ceil(Math.max(ax, bx, cx))), bottom = Math.min(n - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= bottom; y++) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= right; x++) {
        const [qx, qy] = [x + 0.5, y + 0.5];
        const wb = ((qx - ax) * (cy - ay) - (qy - ay) * (cx - ax)) / area;
        const wc = ((bx - ax) * (qy - ay) - (by - ay) * (qx - ax)) / area;
        const wa = 1 - wb - wc;
        if (wa < 0 || wb < 0 || wc < 0) continue;
        const z = wa * a.z + wb * b.z + wc * c.z, at = y * n + x;
        if (z <= depth[at]!) continue;
        const u = wa * a.u + wb * b.u + wc * c.u, v = wa * a.v + wb * b.v + wc * c.v;
        const tx = Math.min(picture.width - 1, Math.floor((u - Math.floor(u)) * picture.width));
        const ty = Math.min(picture.height - 1, Math.floor((v - Math.floor(v)) * picture.height));
        const from = (ty * picture.width + tx) * 4;
        if (picture.data[from + 3]! < 128) continue; // the cut-out parts of a wing's texture
        depth[at] = z;
        const light = wa * a.light + wb * b.light + wc * c.light;
        for (let k = 0; k < 3; k++) colour[at * 3 + k] = Math.min(255, picture.data[from + k]! * light);
      }
    }
  });

  // each icon pixel the mean of its drawn points, its cover the alpha
  const out: RgbaImage = { width: SIZE, height: SIZE, data: new Uint8Array(SIZE * SIZE * 4) };
  const cover = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const sum = [0, 0, 0];
      let drawn = 0;
      for (let dy = 0; dy < SUPER; dy++) {
        for (let dx = 0; dx < SUPER; dx++) {
          const at = (y * SUPER + dy) * n + x * SUPER + dx;
          if (depth[at] === -Infinity) continue;
          drawn++;
          for (let k = 0; k < 3; k++) sum[k]! += colour[at * 3 + k]!;
        }
      }
      const to = y * SIZE + x;
      cover[to] = drawn / (SUPER * SUPER);
      for (let k = 0; k < 3; k++) out.data[to * 4 + k] = drawn === 0 ? 0 : Math.round(sum[k]! / drawn);
    }
  }
  // the outline: dark under the half-covered edge, and in the empty pixels beside it
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const at = y * SIZE + x, own = cover[at]!;
      let beside = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (x + dx >= 0 && x + dx < SIZE && y + dy >= 0 && y + dy < SIZE) beside = Math.max(beside, cover[(y + dy) * SIZE + x + dx]!);
      }
      const alpha = Math.max(own, 0.75 * beside);
      for (let k = 0; k < 3; k++) out.data[at * 4 + k] = alpha === 0 ? 0 : Math.round((out.data[at * 4 + k]! * own) / alpha);
      out.data[at * 4 + 3] = Math.round(255 * alpha);
    }
  }
  return out;
}
