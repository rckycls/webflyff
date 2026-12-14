// Custom (owner 2026-12-13): copying a cFlyFF file into the V15 client folder (`import_mounts.ts`, `import_capes.ts`).

import { promises as fs } from 'node:fs';

/** Copies `source` to `target`; a file already there with other bytes is not overwritten. True when it wrote. */
export async function copy(source: string, target: string): Promise<boolean> {
  const bytes = await fs.readFile(source);
  const there = await fs.readFile(target).catch(() => null);
  if (there !== null) {
    if (!there.equals(bytes)) throw new Error(`${target} exists with other contents: not overwritten`);
    return false;
  }
  await fs.writeFile(target, bytes);
  return true;
}
