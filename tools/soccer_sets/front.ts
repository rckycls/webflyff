// The White Soccer shirt folds one texture patch over both halves of its front, so lettering there comes out mirrored.
// This writes a copy of the shirt's model whose front has texture space of its own: the texture becomes twice as wide,
// everything keeps its place in the left half, and the front is laid flat (seen from the front) in the right half.
// Prints nothing; writes the model, and the mesh (first level of detail) as JSON for make.cjs to paint on.
//
//   tsx front.ts <Client> <original .o3d> <old tag> <new tag> <out.json>

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { readO3d } from '@flyffweb/formats';

const [client, from, oldTag, newTag, outFile] = process.argv.slice(2) as [string, string, string, string, string];
if (oldTag.length !== newTag.length) throw new Error(`${oldTag} and ${newTag} differ in length`);

/** The front's place on the model: metres across and up that the right half shows. */
const BOX = { x0: -0.26, x1: 0.26, y0: 0.75, y1: 1.27 };

const bytes = readFileSync(path.join(client, 'Model', from));
const o3d = readO3d(new Uint8Array(bytes), from);
const out = Buffer.from(bytes);
for (const key of [0, 0xcd]) {
  const find = Buffer.from(oldTag, 'latin1').map((b) => b ^ key);
  const put = Buffer.from(newTag, 'latin1').map((b) => b ^ key);
  for (let at = bytes.indexOf(find); at >= 0; at = bytes.indexOf(find, at + 1)) out.set(put, at);
}

let after = 0;
o3d.lods.forEach((objects, lod) => objects.forEach((o) => {
  const count = o.uvs.length / 2;
  // the object's vertex list is in the file as it was read; its vertex buffer follows it
  const list = Buffer.from(o.vertexList.buffer, o.vertexList.byteOffset, o.vertexList.byteLength);
  const listAt = bytes.indexOf(list, after);
  if (listAt < 0) throw new Error(`${from}: no vertex list`);
  after = listAt + list.length;
  const stride = o.weights === null ? 32 : 44;
  const uvAt = (v: number): number => after + v * stride + (stride - 8);
  for (let v = 0; v < count; v++) {
    if (Math.abs(bytes.readFloatLE(uvAt(v)) - o.uvs[v * 2]!) > 1e-6) throw new Error(`${from}: vertex layout`);
  }

  // islands: vertices joined by triangles
  const parent = Array.from({ length: count }, (_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
  for (let t = 0; t < o.indices.length; t += 3) for (const k of [1, 2]) parent[root(o.indices[t + k]!)] = root(o.indices[t]!);
  const islands = new Map<number, number[]>();
  for (let v = 0; v < count; v++) islands.set(root(v), [...(islands.get(root(v)) ?? []), v]);

  // the file's front is -z
  const front = new Array<boolean>(count).fill(false);
  for (const vertices of islands.values()) {
    const axis = (k: number) => vertices.map((v) => o.positions[v * 3 + k]!);
    const [x, y, z] = [axis(0), axis(1), axis(2)];
    const meanZ = z.reduce((a, b) => a + b, 0) / z.length;
    if (meanZ < 0 && Math.min(...y) > 0.76 && Math.min(...y) < 1.08 && Math.max(...x.map(Math.abs)) < 0.27) {
      for (const v of vertices) front[v] = true;
    }
  }
  if (!front.includes(true)) throw new Error(`${from}: no front found`);

  const uvs: number[] = [];
  for (let v = 0; v < count; v++) {
    const u = front[v] ? 0.5 + 0.5 * ((o.positions[v * 3]! - BOX.x0) / (BOX.x1 - BOX.x0)) : o.uvs[v * 2]! / 2;
    const w = front[v] ? (BOX.y1 - o.positions[v * 3 + 1]!) / (BOX.y1 - BOX.y0) : o.uvs[v * 2 + 1]!;
    out.writeFloatLE(u, uvAt(v));
    out.writeFloatLE(w, uvAt(v) + 4);
    uvs.push(u, w);
  }
  if (lod === 0 && objects.indexOf(o) === 0) {
    const flip = (a: ArrayLike<number>) => Array.from({ length: count }, (_, v) => [a[v * 3]!, a[v * 3 + 1]!, -a[v * 3 + 2]!]);
    writeFileSync(outFile, JSON.stringify({
      P: flip(o.positions), N: flip(o.normals), I: Array.from(o.indices), front,
      U: Array.from({ length: count }, (_, v) => [uvs[v * 2], uvs[v * 2 + 1]]),
      old: Array.from({ length: count }, (_, v) => [o.uvs[v * 2], o.uvs[v * 2 + 1]]),
    }));
  }
}));
writeFileSync(path.join(client, 'Model', from.replace(oldTag, newTag)), out);
