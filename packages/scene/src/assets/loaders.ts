// Loading models and textures. Models are glb files without images: each material names its texture's logical key in
// `extras.texture`, which GLTFLoader copies to `material.userData.texture`. `applyTextures` resolves those keys through
// one ref-counted `TextureCache`, so models that share a texture share one download and one GPU copy (global
// constraints). Everything downloaded goes through `fetchRead`, which retries the body read too, except the Basis
// transcoder, which KTX2Loader downloads itself; `readyTranscoder` gives that the same retries.
//
// Memory: once a texture is on the GPU, its CPU copy goes (`onUpdate` empties `mipmaps`, where three keeps the
// transcoded levels after upload). Only a lost WebGL context asks for an upload again: 2026-12-07 (render-fixes), after
// one the cache loads its textures again into the same Texture objects (`TextureCache.restore`).
//
// 2026-12-07 (render-fixes): a texture that fails to load is tried again later while it is still wanted, and arrives in
// the checkerboard's place (`retryDelaysMs`, `checkerPlaceholder`); a texture the Basis workers could not transcode
// renews the transcoder (`renewingKtx2Load`).

import type { Material, Mesh, Object3D, Texture, WebGLRenderer } from 'three';
import { RepeatWrapping } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import type { Overlay } from '../overlay/Overlay';
import { textureGpuBytes } from '../overlay/gpuMemory';
import type { AssetStore } from './AssetStore';
import { AssetLoadError, fetchRead, withRetries } from './fetchWithRetry';
import type { FetchRetryOptions } from './fetchWithRetry';
import { checkerPlaceholder, checkerTexture, fillTexture, isCheckerTexture, showChecker } from './placeholder';

/** A KTX2Loader ready to transcode for `renderer`'s GPU. */
export function createKtx2Loader(renderer: WebGLRenderer): KTX2Loader {
  return new KTX2Loader().detectSupport(renderer);
}

/**
 * The loaders every view shares. `ktx2` is ready to transcode for this renderer's GPU (ASTC, BC, ETC or plain rgba8),
 * which needs the renderer, hence it is made here and not per view. Its Basis transcoder is the one three.js ships
 * (`three/examples/jsm/libs/basis`): KTX2Loader finds it next to itself (`new URL(..., import.meta.url)`), and Vite
 * serves it in development and copies it, hashed, into the build.
 */
export function createLoaders(renderer: WebGLRenderer): { gltf: GLTFLoader; ktx2: KTX2Loader } {
  return { gltf: new GLTFLoader(), ktx2: createKtx2Loader(renderer) };
}

/** 2026-12-07 (render-fixes): the least time between two renewals of the transcoder (`renewingKtx2Load`). */
export const KTX2_RENEW_INTERVAL_MS = 60_000;

/**
 * 2026-12-07 (render-fixes): `loadKtx2` with `loaders.ktx2`, which is replaced by a new loader (`make`) when a texture
 * downloaded fine but could not be transcoded (any failure but an `AssetLoadError`), at most once a `minIntervalMs`. A
 * Basis worker that ran out of memory (a phone) stays broken (its WebAssembly module aborted) and fails, at once, every
 * texture given to it after; KTX2Loader never replaces it. The old loader is let go of (`dispose`, which ends its workers)
 * once the textures it is transcoding are done, never before: they would never arrive. `make` gives null when no loader
 * can be made now (a lost WebGL context: the new one would not see the GPU's formats); the old one stays.
 */
export function renewingKtx2Load(
  loaders: { ktx2: KTX2Loader },
  make: () => KTX2Loader | null,
  opts: { minIntervalMs?: number; now?: () => number; load?: typeof loadKtx2 } = {},
): (url: string) => Promise<Texture> {
  const { minIntervalMs = KTX2_RENEW_INTERVAL_MS, now = () => performance.now(), load = loadKtx2 } = opts;
  const busy = new Map<KTX2Loader, number>();
  const retiring = new Set<KTX2Loader>();
  let renewedAt = -Infinity;
  return async (url) => {
    const loader = loaders.ktx2;
    busy.set(loader, (busy.get(loader) ?? 0) + 1);
    try {
      return await load(loader, url);
    } catch (error) {
      if (!(error instanceof AssetLoadError) && loader === loaders.ktx2 && now() - renewedAt >= minIntervalMs) {
        const fresh = make();
        if (fresh !== null && fresh !== loader) {
          renewedAt = now();
          loaders.ktx2 = fresh;
          retiring.add(loader);
        }
      }
      throw error;
    } finally {
      const left = busy.get(loader)! - 1;
      if (left > 0) busy.set(loader, left);
      else {
        busy.delete(loader);
        if (retiring.delete(loader)) loader.dispose();
      }
    }
  };
}

const transcoders = new WeakMap<KTX2Loader, Promise<void>>();

/**
 * Resolves once `ktx2`'s Basis transcoder is downloaded, retried like every other download. KTX2Loader downloads it
 * itself (`init`), with no time limit, and keeps a failed download for good (`transcoderPending`), after which every
 * texture would fail for the rest of the session; so each attempt starts over from `transcoderPending = null`.
 * KTX2Loader counts each fresh start as one more active loader and warns of "multiple active KTX2 loaders" when one
 * already is (`init`, `KTX2Loader.js:345-358`), so an attempt after an earlier one (a failed or timed-out download: a
 * `transcoderPending` is there) first lets that one go, its workers and its count (`dispose`, :512-517). Only
 * `loadKtx2` parses, and only after this has resolved, so no other download can be under way. One download per loader
 * is shared by every texture; one that failed every attempt is forgotten, so the next texture tries again.
 */
export function readyTranscoder(ktx2: KTX2Loader, retry: FetchRetryOptions = {}): Promise<void> {
  let ready = transcoders.get(ktx2);
  if (ready === undefined) {
    ready = withRetries(
      'the Basis transcoder',
      () => {
        // a download started before (KTX2Loader's own test of it, `if ( ! this.transcoderPending )`, :285)
        if (ktx2.transcoderPending) ktx2.dispose();
        ktx2.transcoderPending = null;
        return ktx2.init();
      },
      retry,
    );
    const settled = ready;
    transcoders.set(ktx2, settled);
    settled.catch(() => {
      if (transcoders.get(ktx2) === settled) transcoders.delete(ktx2);
    });
  }
  return ready;
}

/**
 * Downloads a glb (with retries) and parses it; its images, if it had any, would resolve against nothing.
 *
 * Every material is drawn in one pass (`forceSinglePass`, Piece 6 M5 part B): D3D draws a mesh with culling off
 * (`XE_2SIDE`, the converter's doubleSided, tools/convert/src/models/modelGlb.ts:83-96) in a single draw, where three.js
 * draws a see-through two-sided material twice, back faces then front, re-checking its shader program before each.
 */
export async function loadGltf(
  store: Pick<AssetStore, 'bytes'>,
  gltf: Pick<GLTFLoader, 'parseAsync'>,
  key: string,
): Promise<GLTF> {
  const bytes = await store.bytes(key);
  const whole = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength;
  const parsed = await gltf.parseAsync((whole ? bytes : bytes.slice()).buffer as ArrayBuffer, '');
  parsed.scene.traverse((object) => {
    const { material } = object as Object3D & { material?: Material | Material[] };
    if (material === undefined) return;
    for (const m of Array.isArray(material) ? material : [material]) m.forceSinglePass = true;
  });
  return parsed;
}

/**
 * Downloads a `.ktx2` (with retries) and transcodes it for this GPU. This is the `load` a `TextureCache` wants. The
 * file and the transcoder (the first time) download side by side.
 */
export async function loadKtx2(ktx2: KTX2Loader, url: string, retry: FetchRetryOptions = {}): Promise<Texture> {
  const [buffer] = await Promise.all([
    fetchRead(url, (response) => response.arrayBuffer(), retry),
    readyTranscoder(ktx2, retry),
  ]);
  return new Promise<Texture>((resolve, reject) => {
    ktx2.parse(buffer, (texture) => resolve(texture), reject);
  });
}

interface CacheEntry {
  refs: number;
  /**
   * Never rejects: a failed load resolves to the shared checkerboard, or (2026-12-07, with retries) to a board of its own
   * that the texture fills once a retry brings it.
   */
  texture: Promise<Texture>;
  /** Set once `texture` has resolved. */
  loaded: Texture | null;
  /** What was added to the overlay's GPU estimate for it. */
  bytes: number;
  /** 2026-12-07 (render-fixes): where it loads from; null for a key the index does not have. */
  url: string | null;
  /** 2026-12-07 (render-fixes): its load failed and `loaded` shows the board, until a retry brings it. */
  failed: boolean;
}

/** 2026-12-07 (render-fixes): the waits before each retry of a texture that failed to load (boot.ts). */
export const TEXTURE_RETRY_DELAYS_MS: readonly number[] = [10_000, 30_000, 60_000, 120_000, 300_000];

/**
 * 2026-12-07 (render-fixes): whether three.js could not upload `texture` again: a compressed texture whose levels were let
 * go of after its upload (`onUpdate`). Only a lost WebGL context asks for that upload.
 */
function lostItsLevels(texture: Texture): boolean {
  const compressed = (texture as Texture & { isCompressedTexture?: boolean }).isCompressedTexture === true;
  return compressed && !Array.isArray(texture.image) && texture.mipmaps.length === 0;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Textures by logical key, ref-counted. `acquire` counts one holder, `release` gives one back, and a texture nobody
 * holds is disposed. A key that is null, unknown to the index, or fails to load gives the shared checkerboard
 * (never disposed, never counted) and, for the last two, an error in the overlay.
 *
 * 2026-12-02 (asset-cache): with `idleBytes` (CacheBudgets.textureBytes), a texture nobody holds is kept instead, idle,
 * up to that many bytes of the overlay's estimate, and `acquire` takes it back without loading; over the cap the least
 * recently used idle ones are disposed (one bigger than the whole cap at once). A failed one is never kept. The cache is
 * the page's, so this holds over world changes.
 *
 * 2026-12-07 (render-fixes): with `retryDelaysMs`, a texture that fails to load gets a board of its own
 * (`checkerPlaceholder`) instead of the shared one, and is loaded again after each of those waits while someone holds
 * it; the first load that works goes into that same texture (`fillTexture`), so the board turns into the texture where
 * it is drawn. After a lost WebGL context, `restore` loads every held texture again into its own Texture object.
 */
export class TextureCache {
  private readonly entries = new Map<string, CacheEntry>();
  /** 2026-12-02 (asset-cache): the loaded entries nobody holds, oldest use first. */
  private readonly idle = new Map<string, CacheEntry>();
  private idleTotal = 0;
  /** The entries someone holds. */
  private held = 0;

  constructor(
    private readonly store: Pick<AssetStore, 'url'>,
    private readonly load: (url: string) => Promise<Texture>,
    private readonly overlay: Pick<Overlay, 'error' | 'addGpuBytes'>,
    private readonly idleBytes = 0,
    private readonly retryDelaysMs: readonly number[] = [],
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  acquire(key: string | null): Promise<Texture> {
    if (key === null) return Promise.resolve(checkerTexture());
    let entry = this.entries.get(key);
    if (entry === undefined) {
      entry = this.start(key);
      this.entries.set(key, entry);
    } else if (this.idle.delete(key)) {
      this.idleTotal -= entry.bytes;
    }
    if (entry.refs++ === 0) this.held++;
    return entry.texture;
  }

  release(key: string | null): void {
    if (key === null) return;
    const entry = this.entries.get(key);
    if (entry === undefined || entry.refs === 0) return;
    if (--entry.refs > 0) return;
    this.held--;
    if (this.idleBytes > 0) {
      // kept: idle now if it is in, else once it arrives (start), unless someone takes it back first
      if (entry.loaded !== null) this.park(key, entry);
      return;
    }
    this.entries.delete(key);
    // Released while still loading: let go of it as soon as it arrives.
    if (entry.loaded !== null) this.dispose(entry, entry.loaded);
    else void entry.texture.then((texture) => this.dispose(entry, texture));
  }

  /** The number of different textures held (a failed one counts too: it holds the checkerboard for its key). */
  size(): number {
    return this.held;
  }

  /** 2026-12-02 (asset-cache): the number of textures kept idle, nobody holding them. */
  idleSize(): number {
    return this.idle.size;
  }

  /**
   * 2026-12-07 (render-fixes): after a lost WebGL context came back. The textures nobody holds go (what is not on screen
   * need not come back, and the GPU that lost the context may have been short of memory); every held one whose levels
   * were let go of is loaded again into its own Texture object, which three.js then uploads at its next use. Until then
   * three.js must not draw it (`uploadTexture` throws on a compressed texture with no levels): the caller draws nothing
   * before this resolves. One that cannot be had again shows the board (`showChecker`), said on the overlay. Never
   * rejects.
   */
  async restore(): Promise<void> {
    for (const [key, entry] of this.idle) {
      this.idle.delete(key);
      this.entries.delete(key);
      this.idleTotal -= entry.bytes;
      this.dispose(entry, entry.loaded!);
    }
    const refills: Promise<void>[] = [];
    for (const [key, entry] of this.entries) {
      const texture = entry.loaded;
      if (texture === null || entry.url === null || !lostItsLevels(texture)) continue;
      refills.push(this.load(entry.url).then(
        (fresh) => fillTexture(texture, fresh, false),
        (error: unknown) => {
          this.overlay.error(`texture ${key}: not loaded again after the lost WebGL context: ${messageOf(error)}`);
          showChecker(texture);
        },
      ).catch((error: unknown) => {
        this.overlay.error(`texture ${key}: ${messageOf(error)}`);
        showChecker(texture);
      }));
    }
    await Promise.all(refills);
  }

  private start(key: string): CacheEntry {
    const entry: CacheEntry = {
      refs: 0,
      loaded: null,
      bytes: 0,
      url: this.store.url(key),
      failed: false,
      texture: Promise.resolve(checkerTexture()),
    };
    entry.texture = this.loadTexture(key, entry).then((texture) => {
      entry.loaded = texture;
      if (!entry.failed && texture !== checkerTexture()) this.count(entry, texture);
      // 2026-12-02 (asset-cache): released while it loaded, and kept: idle from now on
      if (entry.refs === 0 && this.entries.get(key) === entry) this.park(key, entry);
      return texture;
    });
    return entry;
  }

  /** Adds a loaded texture to the overlay's estimate, and lets its CPU copy go once it is uploaded. */
  private count(entry: CacheEntry, texture: Texture): void {
    // counted from the mip levels, which are let go of below
    entry.bytes = textureGpuBytes(texture);
    this.overlay.addGpuBytes(entry.bytes);
    // three calls onUpdate right after the upload; from then on the GPU has the levels and the CPU copy can go
    texture.onUpdate = () => {
      texture.mipmaps = [];
    };
  }

  /**
   * 2026-12-02 (asset-cache): `entry` (loaded, nobody holding it) becomes the most recently used idle texture, and the
   * oldest idle ones go while they are over the cap. A failed one (the checkerboard) and one bigger than the whole cap
   * are let go of at once.
   */
  private park(key: string, entry: CacheEntry): void {
    const texture = entry.loaded!;
    if (entry.failed || texture === checkerTexture() || entry.bytes > this.idleBytes) {
      this.entries.delete(key);
      this.dispose(entry, texture);
      return;
    }
    this.idle.set(key, entry);
    this.idleTotal += entry.bytes;
    for (const [oldKey, old] of this.idle) {
      if (this.idleTotal <= this.idleBytes) break;
      this.idle.delete(oldKey);
      this.entries.delete(oldKey);
      this.idleTotal -= old.bytes;
      this.dispose(old, old.loaded!);
    }
  }

  private async loadTexture(key: string, entry: CacheEntry): Promise<Texture> {
    const url = entry.url;
    if (url === null) {
      this.overlay.error(`texture ${key}: not in the asset index`);
      return checkerTexture();
    }
    try {
      const texture = await this.load(url);
      // D3D's default addressing is wrap (the client never sets another for these), and KTX2 cannot say so itself.
      texture.wrapS = texture.wrapT = RepeatWrapping;
      return texture;
    } catch (error) {
      this.overlay.error(`texture ${key}: ${messageOf(error)}`);
      if (this.retryDelaysMs.length === 0) return checkerTexture();
      // 2026-12-07 (render-fixes): a board of its own, which the texture fills when a retry brings it
      entry.failed = true;
      const placeholder = checkerPlaceholder();
      void this.retry(key, entry, placeholder, url);
      return placeholder;
    }
  }

  /**
   * 2026-12-07 (render-fixes): loads `key` again after each of `retryDelaysMs`, while `entry` is still the cache's (someone
   * holds it), until a load works: then the texture goes into `placeholder` (`fillTexture`, its GPU copy made anew) and
   * is counted like any other. A load that fails again is not said again; the last one is.
   */
  private async retry(key: string, entry: CacheEntry, placeholder: Texture, url: string): Promise<void> {
    // the board is handed out (and `loaded`) first: `entry.texture` is the load's own promise from the next tick on
    await null;
    await entry.texture;
    for (let i = 0; i < this.retryDelaysMs.length; i++) {
      await this.sleep(this.retryDelaysMs[i]!);
      if (this.entries.get(key) !== entry || !entry.failed) return;
      let fresh: Texture;
      try {
        fresh = await this.load(url);
      } catch (error) {
        if (i === this.retryDelaysMs.length - 1) this.overlay.error(`texture ${key}: gave up: ${messageOf(error)}`);
        continue;
      }
      if (this.entries.get(key) !== entry) return;
      try {
        fillTexture(placeholder, fresh, true);
      } catch (error) {
        this.overlay.error(`texture ${key}: ${messageOf(error)}`);
        return;
      }
      placeholder.wrapS = placeholder.wrapT = RepeatWrapping;
      entry.failed = false;
      this.count(entry, placeholder);
      return;
    }
  }

  private dispose(entry: CacheEntry, texture: Texture): void {
    if (texture === checkerTexture()) return;
    this.overlay.addGpuBytes(-entry.bytes);
    texture.dispose();
  }
}

/**
 * Gives every material under `root` the texture its `userData.texture` names, through `cache`. Returns the keys it
 * acquired, one per material (a material shared by several meshes counts once), for the caller to `release` when it
 * drops `root`. A material whose key is null gets the checkerboard; one without a `texture` entry is left alone.
 */
export async function applyTextures(root: Object3D, cache: Pick<TextureCache, 'acquire'>): Promise<string[]> {
  const materials = new Set<Material>();
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
  });

  const acquired: string[] = [];
  await Promise.all(
    [...materials].map(async (material) => {
      if (!('texture' in material.userData)) return;
      const named: unknown = material.userData.texture;
      const key = typeof named === 'string' ? named : null;
      if (key !== null) acquired.push(key);
      const withMap = material as Material & { map: Texture | null };
      withMap.map = await cache.acquire(key);
      material.needsUpdate = true;
    }),
  );
  return acquired;
}
