// The strict readers of @flyffweb/formats, made as forgiving as the client itself for files of other servers: Neuz
// reads what it needs from a .o3d or .chr and never looks at the rest (Object3D.cpp LoadObject, Bone.cpp LoadBone).

import { FormatError, readAni, readChr, readO3d } from '@flyffweb/formats';
import type { O3dModel } from '@flyffweb/formats';

/** Bytes per vertex: normal, and skinned with its two weights and bone numbers. */
const VERTEX_BYTES = [32, 44];

/** `bytes` without the ones `read` says are left over at the end. */
export function withoutExtraBytes(read: (bytes: Uint8Array, name: string) => unknown, bytes: Uint8Array, name: string): Uint8Array {
  try {
    read(bytes, name);
    return bytes;
  } catch (error) {
    const left = error instanceof FormatError ? /expected end of data but (\d+) bytes? left/.exec(error.message) : null;
    if (left === null) throw error;
    const cut = bytes.subarray(0, bytes.length - Number(left[1]));
    read(cut, name);
    return cut;
  }
}

export const readChrLenient = (bytes: Uint8Array, name: string): ReturnType<typeof readChr> =>
  readChr(withoutExtraBytes(readChr, bytes, name), name);
export const readAniLenient = (bytes: Uint8Array, name: string): ReturnType<typeof readAni> =>
  readAni(withoutExtraBytes(readAni, bytes, name), name);

/**
 * Also takes a model whose vertex-list numbers (which position a vertex was split from) run past the list: nothing is
 * drawn from them. They are set to 0 in a copy. The reader stops right after such a list, so its start is found from
 * the four counts in front of it: positions, vertices, faces, indices.
 */
export function readO3dLenient(bytes: Uint8Array, name: string): O3dModel {
  return readO3d(mendO3d(bytes, name), name);
}

/** The bytes `readO3dLenient` reads: `bytes` itself when nothing had to be mended. */
export function mendO3d(bytes: Uint8Array, name: string): Uint8Array {
  let data = bytes;
  for (let tries = 0; ; tries++) {
    try {
      return withoutExtraBytes(readO3d, data, name);
    } catch (error) {
      const bad = error instanceof FormatError ? /vertex-list index \d+ of vertex (\d+) is not one of the (\d+) entries/.exec(error.message) : null;
      if (bad === null || tries >= 500) throw error;
      const end = (error as FormatError).offset;
      const [vertex, listCount] = [Number(bad[1]), Number(bad[2])];
      const vertexCount = vertexCountBefore(data, end, listCount);
      if (vertexCount === null || vertexCount <= vertex) throw error;
      if (data === bytes) data = bytes.slice();
      const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
      for (let at = end - vertexCount * 2; at < end; at += 2) if (view.getUint16(at, true) >= listCount) view.setUint16(at, 0, true);
    }
  }
}

/** The vertex count of the object whose lists end at `end`, or null when no counts in front of it fit. */
function vertexCountBefore(data: Uint8Array, end: number, listCount: number): number | null {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let at = end - 16 - listCount * 12; at >= 0; at--) {
    if (view.getInt32(at, true) !== listCount) continue;
    const [vertices, faces, indices] = [view.getInt32(at + 4, true), view.getInt32(at + 8, true), view.getInt32(at + 12, true)];
    if (vertices <= 0 || faces <= 0 || indices !== faces * 3) continue;
    if (VERTEX_BYTES.some((size) => at + 16 + listCount * 12 + vertices * (size + 2) + indices * 2 === end)) return vertices;
  }
  return null;
}
