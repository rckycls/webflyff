// A client's folders as the client sees them: the files lying in a folder and the ones packed in its .res files.
//
// Like CResFile::Open (Source/_Common/file.cpp:273) a loose file wins over a packed one of the same name, and like
// CResFile::AddResource (:106, SetAt) the pack added last wins over the ones before it.
//
// Loaded through the running Vite server (see resources.ts): it needs @flyffweb/formats.

import fs from 'node:fs';
import path from 'node:path';
import { decryptByte, readResIndex } from '@flyffweb/formats';

export interface FileEntry {
  /** `<folder>/<name>`, for a packed file too: the folder its pack lies in. */
  rel: string;
  name: string;
  size: number;
  /** Set for a file inside a .res pack. */
  packed?: { pack: string; offset: number; key: number | null };
}

/** `work` over `items`, a few at a time, so the server keeps answering while it scans. */
export async function pooled<T, R>(items: T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: 16 }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await work(items[i]!);
      }
    }),
  );
  return out;
}

const PREAMBLE = 6; // key u8, encrypted u8, header size i32

/** Some packs say they are encrypted and hold plain files (Sakura's dungeonitem.res): a plain picture shows itself. */
const PLAIN = ['DDS ', '\x89PNG', '\xff\xd8\xff'];
const isPlain = (bytes: Buffer): boolean => {
  const start = bytes.toString('latin1', 0, 4);
  return PLAIN.some((magic) => start.startsWith(magic));
};

export class ClientFolder {
  private readonly handles = new Map<string, Promise<fs.promises.FileHandle>>();
  private readonly packs = new Map<string, Promise<FileEntry[]>>();
  private readonly tables = new Map<number, Uint8Array>();

  constructor(readonly root: string) {}

  /** Files of `dir` (loose and packed) whose name matches, one per name. */
  async list(dir: string, match: RegExp): Promise<FileEntry[]> {
    const abs = path.join(this.root, dir);
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(abs, { withFileTypes: true });
    } catch {
      return [];
    }
    const files = entries.filter((d) => d.isFile());
    const loose = await pooled(
      files.filter((d) => match.test(d.name)),
      async (d): Promise<FileEntry> => {
        const { size } = await fs.promises.stat(path.join(abs, d.name));
        return { rel: `${dir}/${d.name}`, name: d.name, size };
      },
    );
    const byName = new Map<string, FileEntry>();
    for (const d of files) {
      if (!/\.res$/i.test(d.name)) continue;
      for (const e of await this.packIndex(dir, d.name)) if (match.test(e.name)) byName.set(e.name.toLowerCase(), e);
    }
    for (const e of loose) byName.set(e.name.toLowerCase(), e);
    return [...byName.values()];
  }

  async read(entry: FileEntry): Promise<Buffer> {
    if (entry.packed === undefined) return fs.promises.readFile(path.join(this.root, entry.rel));
    const { pack, offset, key } = entry.packed;
    const bytes = await this.slice(pack, offset, entry.size);
    if (key !== null && !isPlain(bytes)) {
      const plain = this.table(key);
      for (let i = 0; i < bytes.length; i++) bytes[i] = plain[bytes[i]!]!;
    }
    return bytes;
  }

  private packIndex(dir: string, file: string): Promise<FileEntry[]> {
    const pack = `${dir}/${file}`;
    let index = this.packs.get(pack);
    if (index === undefined) {
      index = (async () => {
        try {
          const headerSize = (await this.slice(pack, 2, 4)).readInt32LE(0);
          const { size } = await fs.promises.stat(path.join(this.root, pack));
          if (headerSize < 0 || PREAMBLE + headerSize > size) throw new Error(`header size ${headerSize}`);
          const res = readResIndex(await this.slice(pack, 0, PREAMBLE + headerSize), file);
          return res.entries
            .filter((e) => e.offset + e.size <= size)
            .map((e): FileEntry => {
              const name = e.name.replace(/^.*[\\/]/, '');
              return { rel: `${dir}/${name}`, name, size: e.size, packed: { pack, offset: e.offset, key: res.encrypted ? res.key : null } };
            });
        } catch (error) {
          console.warn(`[resviewer] cannot read the pack ${pack}: ${error instanceof Error ? error.message : String(error)}`);
          return [];
        }
      })();
      this.packs.set(pack, index);
    }
    return index;
  }

  private async slice(file: string, offset: number, size: number): Promise<Buffer> {
    let handle = this.handles.get(file);
    if (handle === undefined) {
      handle = fs.promises.open(path.join(this.root, file), 'r');
      this.handles.set(file, handle);
    }
    const out = Buffer.alloc(size);
    const { bytesRead } = await (await handle).read(out, 0, size, offset);
    if (bytesRead !== size) throw new Error(`${file}: ${bytesRead} of ${size} bytes at ${offset}`);
    return out;
  }

  private table(key: number): Uint8Array {
    let plain = this.tables.get(key);
    if (plain === undefined) {
      plain = Uint8Array.from({ length: 256 }, (_, b) => decryptByte(key, b));
      this.tables.set(key, plain);
    }
    return plain;
  }
}
