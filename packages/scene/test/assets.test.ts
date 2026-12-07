import {
  BoxGeometry,
  CompressedTexture,
  DataTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  RGBAFormat,
  RGBA_BPTC_Format,
  Texture,
  UnsignedByteType,
} from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encodeTileBin } from '@flyffweb/formats';
import type { AssetIndex, WebTile, WorldManifest } from '@flyffweb/formats';
import type { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { AssetStore } from '../src/assets/AssetStore';
import { AssetLoadError, fetchRead, fetchWithRetry } from '../src/assets/fetchWithRetry';
import { TextureCache, applyTextures, loadGltf, loadKtx2, renewingKtx2Load } from '../src/assets/loaders';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { checkerPlaceholder, checkerTexture, fillTexture, isCheckerTexture, showChecker } from '../src/assets/placeholder';
import { PC_BUDGETS, TOUCH_BUDGETS, cacheBudgets } from '../src/assets/cacheBudgets';

const noSleep = async (): Promise<void> => {};

describe('fetchWithRetry', () => {
  it('gives up after 3 retries', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('network down'));
    const sleep = vi.fn(async (_ms: number) => {});

    const failure = await fetchWithRetry('/assets/a.glb', { fetchFn, sleep }).catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(AssetLoadError);
    expect((failure as AssetLoadError).attempts).toBe(4);
    expect((failure as AssetLoadError).url).toBe('/assets/a.glb');
    expect((failure as AssetLoadError).message).toContain('network down');
    expect(fetchFn).toHaveBeenCalledTimes(4);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([500, 1000, 2000]);
  });

  it('succeeds on the third attempt and returns that response', async () => {
    const good = new Response('ok');
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('flaky'))
      .mockRejectedValueOnce(new TypeError('flaky'))
      .mockResolvedValueOnce(good);
    const sleep = vi.fn(async (_ms: number) => {});

    const response = await fetchWithRetry('/assets/a.glb', { fetchFn, sleep });

    expect(response).toBe(good);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([500, 1000]);
  });

  it('counts an HTTP error status as a failed attempt', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503, statusText: 'Service Unavailable' }))
      .mockResolvedValueOnce(new Response('fine'));

    const response = await fetchWithRetry('/x', { fetchFn, sleep: noSleep });
    expect(await response.text()).toBe('fine');

    const alwaysMissing = vi.fn<typeof fetch>().mockImplementation(async () => new Response('', { status: 404 }));
    const failure = await fetchWithRetry('/y', { fetchFn: alwaysMissing, sleep: noSleep }).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(AssetLoadError);
    expect((failure as AssetLoadError).message).toContain('404');
  });

  it('does not sleep when the first attempt works', async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    await fetchWithRetry('/x', { fetchFn: async () => new Response('ok'), sleep });
    expect(sleep).not.toHaveBeenCalled();
  });

  it('honours retries and baseDelayMs, and passes init to fetch', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(new Error('down'));
    const sleep = vi.fn(async (_ms: number) => {});
    const failure = await fetchWithRetry('/x', {
      retries: 1,
      baseDelayMs: 10,
      fetchFn,
      sleep,
      init: { cache: 'no-cache' },
    }).catch((e: unknown) => e);

    expect((failure as AssetLoadError).attempts).toBe(2);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([10]);
    expect(fetchFn).toHaveBeenCalledWith('/x', expect.objectContaining({ cache: 'no-cache' }));
  });
});

/**
 * Timeout signals the test fires by hand: `timeoutSignal` hands out one per attempt and records the time it was asked
 * for; `fire(i)` makes the attempt that got the i-th signal time out.
 */
function manualTimeouts() {
  const controllers: AbortController[] = [];
  const asked: number[] = [];
  return {
    asked,
    timeoutSignal: (ms: number): AbortSignal => {
      asked.push(ms);
      const controller = new AbortController();
      controllers.push(controller);
      return controller.signal;
    },
    fire: (i: number): void => controllers[i]!.abort(new DOMException('signal timed out', 'TimeoutError')),
    /** Every attempt so far times out (one that has already finished does not notice). */
    fireAll: (): void => {
      for (const controller of controllers) controller.abort(new DOMException('signal timed out', 'TimeoutError'));
    },
  };
}

/** A fetch that never answers on its own: it rejects only when the signal it was given aborts, as a stalled request does. */
const stalledFetch = () =>
  vi.fn<typeof fetch>(
    (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
      }),
  );

describe('fetchRead: a download that hangs', () => {
  it('gives every attempt its own 20 s timeout, and fetch the signal it fires', async () => {
    const timeouts = manualTimeouts();
    const fetchFn = stalledFetch();

    const pending = fetchRead('/x', (r) => r.text(), {
      fetchFn,
      sleep: noSleep,
      retries: 0,
      timeoutSignal: timeouts.timeoutSignal,
    }).catch((e: unknown) => e);
    await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));

    expect(timeouts.asked).toEqual([20_000]);
    const signal = fetchFn.mock.calls[0]![1]!.signal!;
    expect(signal.aborted).toBe(false);
    timeouts.fire(0);
    // the request itself is aborted, not only given up on
    expect(signal.aborted).toBe(true);
    expect(await pending).toBeInstanceOf(AssetLoadError);
  });

  it('counts a timed-out attempt as failed and retries it; AssetLoadError after 4 attempts', async () => {
    const timeouts = manualTimeouts();
    const fetchFn = stalledFetch();
    const sleep = vi.fn(async (_ms: number) => {});
    // each attempt times out as soon as it has started
    const timeoutSignal = (ms: number): AbortSignal => {
      const signal = timeouts.timeoutSignal(ms);
      queueMicrotask(() => timeouts.fire(timeouts.asked.length - 1));
      return signal;
    };

    const failure = await fetchRead('/assets/t.ktx2', (r) => r.arrayBuffer(), { fetchFn, sleep, timeoutSignal }).catch(
      (e: unknown) => e,
    );

    expect(failure).toBeInstanceOf(AssetLoadError);
    expect((failure as AssetLoadError).attempts).toBe(4);
    expect((failure as AssetLoadError).message).toMatch(/no answer within 20 s/);
    expect(fetchFn).toHaveBeenCalledTimes(4);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([500, 1000, 2000]);
  });

  it('times out a body read that stalls, and the retry that answers wins', async () => {
    const timeouts = manualTimeouts();
    const fetchFn = vi.fn<typeof fetch>(async () => new Response('whole file'));
    let reads = 0;
    // the first read never finishes; the second does
    const read = (response: Response): Promise<string> =>
      ++reads === 1 ? new Promise<string>(() => {}) : response.text();
    const sleep = vi.fn(async (_ms: number) => {});

    const pending = fetchRead('/x', read, { fetchFn, sleep, timeoutSignal: timeouts.timeoutSignal });
    await vi.waitFor(() => expect(reads).toBe(1));
    timeouts.fire(0);

    expect(await pending).toBe('whole file');
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([500]);
  });

  it('honours timeoutMs, and stops at once without retrying when the caller aborts', async () => {
    const timeouts = manualTimeouts();
    const fetchFn = stalledFetch();
    const caller = new AbortController();
    const sleep = vi.fn(async (_ms: number) => {});

    const pending = fetchRead('/x', (r) => r.text(), {
      fetchFn,
      sleep,
      timeoutMs: 5_000,
      timeoutSignal: timeouts.timeoutSignal,
      init: { signal: caller.signal },
    }).catch((e: unknown) => e);
    await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));
    caller.abort(new Error('the view went away'));

    const failure = await pending;
    expect(failure).not.toBeInstanceOf(AssetLoadError);
    expect((failure as Error).message).toBe('the view went away');
    expect(timeouts.asked).toEqual([5_000]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});

/** A 200 response whose body fails while it is being read, as a connection dropped mid-file does. */
function brokenBody(): Response {
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.error(new TypeError('connection reset'));
      },
    }),
  );
}

describe('fetchRead', () => {
  it('retries when the body read fails, and returns what the second read gives', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(brokenBody())
      .mockResolvedValueOnce(new Response('whole file'));
    const sleep = vi.fn(async (_ms: number) => {});

    const text = await fetchRead('/assets/a.glb', (response) => response.text(), { fetchFn, sleep });

    expect(text).toBe('whole file');
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([500]);
  });

  it('gives up with AssetLoadError after 4 attempts when every body read fails', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async () => brokenBody());
    const sleep = vi.fn(async (_ms: number) => {});

    const failure = await fetchRead('/assets/a.glb', (response) => response.arrayBuffer(), { fetchFn, sleep }).catch(
      (e: unknown) => e,
    );

    expect(failure).toBeInstanceOf(AssetLoadError);
    expect((failure as AssetLoadError).attempts).toBe(4);
    expect((failure as AssetLoadError).message).toContain('connection reset');
    expect(fetchFn).toHaveBeenCalledTimes(4);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([500, 1000, 2000]);
  });

  it('retries a read that throws, a bad status first, and calls read once per ok response', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 502 }))
      .mockResolvedValueOnce(new Response('{"broken'))
      .mockResolvedValueOnce(new Response('{"fine":true}'));
    const read = vi.fn((response: Response) => response.json() as Promise<{ fine: boolean }>);

    const json = await fetchRead('/x.json', read, { fetchFn, sleep: noSleep });

    expect(json).toEqual({ fine: true });
    expect(read).toHaveBeenCalledTimes(2);
  });
});

/** A fetch that answers from a table of URL to body and records what it was asked for. */
function fakeFetch(routes: Record<string, string | Uint8Array>) {
  return vi.fn<typeof fetch>(async (input) => {
    const body = routes[String(input)];
    if (body === undefined) return new Response('', { status: 404 });
    return new Response(typeof body === 'string' ? body : new Blob([body as BlobPart]));
  });
}

function blankTile(x: number, y: number): WebTile {
  const heights = new Float32Array(129 * 129);
  heights[0] = 12.5;
  return { x, y, heights, water: new Uint8Array(0), landAttr: new Uint8Array(256), layers: [], objects: [] };
}

const INDEX: AssetIndex = {
  version: 1,
  files: {
    'models/a.glb': 'models/a.1111111111.glb',
    'models/b.glb': 'models/b.2222222222.glb',
    'textures/a.dds.ktx2': 'textures/a.dds.3333333333.ktx2',
    'worlds/wdtest/manifest.json': 'worlds/wdtest/manifest.4444444444.json',
  },
};

const MANIFEST = {
  name: 'WdTest',
  tiles: { '0_0': 'worlds/wdtest/tiles/0_0.5555555555.bin' },
} as unknown as WorldManifest;

function routes(): Record<string, string | Uint8Array> {
  return {
    '/assets/index.json': JSON.stringify(INDEX),
    '/assets/models/a.1111111111.glb': new Uint8Array([1, 2, 3]),
    '/assets/worlds/wdtest/manifest.4444444444.json': JSON.stringify(MANIFEST),
    '/assets/worlds/wdtest/tiles/0_0.5555555555.bin': encodeTileBin(blankTile(0, 0)),
  };
}

describe('AssetStore', () => {
  it('maps logical keys to hashed urls under the base', async () => {
    const store = await AssetStore.load('/assets/', { fetchFn: fakeFetch(routes()), sleep: noSleep });

    expect(store.url('models/a.glb')).toBe('/assets/models/a.1111111111.glb');
    expect(store.url('models/missing.glb')).toBeNull();
    expect(store.url('constructor')).toBeNull();
    expect(store.keys('models/')).toEqual(['models/a.glb', 'models/b.glb']);
    expect(store.keys('nothing/')).toEqual([]);
  });

  it('adds the missing slash to the base and asks the server to revalidate the index', async () => {
    const fetchFn = fakeFetch(routes());
    const store = await AssetStore.load('/assets', { fetchFn, sleep: noSleep });

    expect(fetchFn).toHaveBeenCalledWith('/assets/index.json', expect.objectContaining({ cache: 'no-cache' }));
    expect(store.url('models/a.glb')).toBe('/assets/models/a.1111111111.glb');
  });

  it('rejects an index it cannot use, and a download that keeps failing', async () => {
    const wrongVersion = fakeFetch({ '/assets/index.json': JSON.stringify({ version: 2, files: {} }) });
    await expect(AssetStore.load('/assets/', { fetchFn: wrongVersion, sleep: noSleep })).rejects.toThrow(/version/);

    const down = fakeFetch({});
    await expect(AssetStore.load('/assets/', { fetchFn: down, sleep: noSleep })).rejects.toBeInstanceOf(AssetLoadError);
    expect(down).toHaveBeenCalledTimes(4);
  });

  it('reads json and bytes through the index', async () => {
    const store = await AssetStore.load('/assets/', { fetchFn: fakeFetch(routes()), sleep: noSleep });

    expect(await store.json<WorldManifest>('worlds/wdtest/manifest.json')).toMatchObject({ name: 'WdTest' });
    expect(Array.from(await store.bytes('models/a.glb'))).toEqual([1, 2, 3]);
    await expect(store.bytes('models/nope.glb')).rejects.toThrow('models/nope.glb');
  });

  it('streams a tile by world web name, null when the world has no such tile', async () => {
    const fetchFn = fakeFetch(routes());
    const store = await AssetStore.load('/assets/', { fetchFn, sleep: noSleep });

    const tile = await store.tile('wdtest', 0, 0);
    expect(tile).toMatchObject({ x: 0, y: 0 });
    expect(tile!.heights[0]).toBe(12.5);

    expect(await store.tile('wdtest', 7, 7)).toBeNull();
    // the manifest is fetched once, and an absent tile costs no download
    const urls = fetchFn.mock.calls.map(([input]) => String(input));
    expect(urls.filter((u) => u.includes('manifest'))).toHaveLength(1);
    expect(urls.filter((u) => u.includes('/tiles/'))).toHaveLength(1);
  });

  it('retries a manifest that failed instead of remembering the failure', async () => {
    const real = fakeFetch(routes());
    const manifestUrl = '/assets/worlds/wdtest/manifest.4444444444.json';
    let fail = true;
    const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
      if (String(input) === manifestUrl && fail) return new Response('', { status: 500 });
      return real(input, init);
    });
    const store = await AssetStore.load('/assets/', { fetchFn, sleep: noSleep, retries: 0 });

    await expect(store.tile('wdtest', 0, 0)).rejects.toBeInstanceOf(AssetLoadError);
    fail = false;
    expect(await store.tile('wdtest', 0, 0)).not.toBeNull();
  });

  /** `real`, except that the first download of `url` has a body that fails midway. */
  function dropFirstBody(real: ReturnType<typeof fakeFetch>, url: string) {
    let dropped = false;
    return vi.fn<typeof fetch>(async (input, init) => {
      if (String(input) === url && !dropped) {
        dropped = true;
        return brokenBody();
      }
      return real(input, init);
    });
  }

  it('retries the index, bytes, json and tiles when the connection drops while the body is read', async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    const real = fakeFetch(routes());
    const count = (fetchFn: ReturnType<typeof fakeFetch>, url: string): number =>
      fetchFn.mock.calls.filter(([input]) => String(input) === url).length;

    const indexFetch = dropFirstBody(real, '/assets/index.json');
    await AssetStore.load('/assets/', { fetchFn: indexFetch, sleep });
    expect(count(indexFetch, '/assets/index.json')).toBe(2);

    const glb = '/assets/models/a.1111111111.glb';
    const withGlb = await AssetStore.load('/assets/', { fetchFn: dropFirstBody(real, glb), sleep });
    expect(Array.from(await withGlb.bytes('models/a.glb'))).toEqual([1, 2, 3]);

    const manifestUrl = '/assets/worlds/wdtest/manifest.4444444444.json';
    const withManifest = await AssetStore.load('/assets/', { fetchFn: dropFirstBody(real, manifestUrl), sleep });
    expect(await withManifest.json<WorldManifest>('worlds/wdtest/manifest.json')).toMatchObject({ name: 'WdTest' });

    const tileUrl = '/assets/worlds/wdtest/tiles/0_0.5555555555.bin';
    const tileFetch = dropFirstBody(real, tileUrl);
    const withTile = await AssetStore.load('/assets/', { fetchFn: tileFetch, sleep });
    expect((await withTile.tile('wdtest', 0, 0))!.heights[0]).toBe(12.5);
    expect(count(tileFetch, tileUrl)).toBe(2);
  });

  it('rejects with AssetLoadError (4 attempts) when a body never arrives whole', async () => {
    const real = fakeFetch(routes());
    const glb = '/assets/models/a.1111111111.glb';
    const fetchFn = vi.fn<typeof fetch>(async (input, init) =>
      String(input) === glb ? brokenBody() : real(input, init),
    );
    const store = await AssetStore.load('/assets/', { fetchFn, sleep: noSleep });

    const failure = await store.bytes('models/a.glb').catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(AssetLoadError);
    expect((failure as AssetLoadError).attempts).toBe(4);
    expect(fetchFn.mock.calls.filter(([input]) => String(input) === glb)).toHaveLength(4);
  });
});

function overlayStub() {
  return { error: vi.fn<(message: string) => void>(), addGpuBytes: vi.fn<(bytes: number) => void>() };
}

async function storeWithTextures(...keys: string[]): Promise<AssetStore> {
  const files = Object.fromEntries(keys.map((key) => [key, key.replace(/\.ktx2$/, '.abcdef0123.ktx2')]));
  return AssetStore.load('/assets/', {
    fetchFn: fakeFetch({ '/assets/index.json': JSON.stringify({ version: 1, files }) }),
    sleep: noSleep,
  });
}

function rgbaTexture(size = 4): DataTexture {
  return new DataTexture(new Uint8Array(size * size * 4), size, size, RGBAFormat, UnsignedByteType);
}

describe('checkerTexture', () => {
  it('is one shared 64x64 magenta and black board of 8-pixel squares', () => {
    const texture = checkerTexture();
    expect(checkerTexture()).toBe(texture);
    const image = texture.image as { width: number; height: number; data: Uint8Array };
    expect(image.width).toBe(64);
    expect(image.height).toBe(64);

    const data = image.data;
    const pixel = (x: number, y: number): number[] => Array.from(data.subarray((y * 64 + x) * 4, (y * 64 + x) * 4 + 4));
    expect(pixel(0, 0)).toEqual([255, 0, 255, 255]);
    expect(pixel(7, 7)).toEqual([255, 0, 255, 255]);
    expect(pixel(8, 0)).toEqual([0, 0, 0, 255]);
    expect(pixel(0, 8)).toEqual([0, 0, 0, 255]);
    expect(pixel(8, 8)).toEqual([255, 0, 255, 255]);
    expect(pixel(63, 63)).toEqual([255, 0, 255, 255]);
  });
});

describe('TextureCache', () => {
  it('falls back to the checkerboard and tells the overlay once', async () => {
    const store = await storeWithTextures('textures/x.ktx2');
    const overlay = overlayStub();
    const cache = new TextureCache(store, () => Promise.reject(new Error('decode failed')), overlay);

    const texture = await cache.acquire('textures/x.ktx2');
    expect(texture).toBe(checkerTexture());
    expect((texture.image as { width: number }).width).toBe(64);
    expect(overlay.error).toHaveBeenCalledTimes(1);
    expect(overlay.error.mock.calls[0]![0]).toContain('textures/x.ktx2');

    // a null key is the same board and is no error
    expect(await cache.acquire(null)).toBe(texture);
    expect(overlay.error).toHaveBeenCalledTimes(1);
  });

  it('falls back for a key the index does not know, without loading anything', async () => {
    const store = await storeWithTextures();
    const overlay = overlayStub();
    const load = vi.fn(async (_url: string) => rgbaTexture());
    const cache = new TextureCache(store, load, overlay);

    expect(await cache.acquire('textures/ghost.ktx2')).toBe(checkerTexture());
    expect(load).not.toHaveBeenCalled();
    expect(overlay.error).toHaveBeenCalledTimes(1);
    expect(overlay.error.mock.calls[0]![0]).toContain('textures/ghost.ktx2');
  });

  it('ref-counts: one load for two acquires, dispose after the second release', async () => {
    const store = await storeWithTextures('textures/a.ktx2');
    const texture = rgbaTexture();
    const dispose = vi.spyOn(texture, 'dispose');
    const load = vi.fn(async (_url: string) => texture);
    const cache = new TextureCache(store, load, overlayStub());

    const [first, second] = await Promise.all([cache.acquire('textures/a.ktx2'), cache.acquire('textures/a.ktx2')]);
    expect(first).toBe(texture);
    expect(second).toBe(texture);
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith('/assets/textures/a.abcdef0123.ktx2');
    expect(cache.size()).toBe(1);

    cache.release('textures/a.ktx2');
    expect(dispose).not.toHaveBeenCalled();
    expect(cache.size()).toBe(1);

    cache.release('textures/a.ktx2');
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(cache.size()).toBe(0);

    // a texture that was let go is loaded again on the next acquire
    await cache.acquire('textures/a.ktx2');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('counts the uploaded bytes in the overlay and takes them back on dispose', async () => {
    const store = await storeWithTextures('textures/a.ktx2');
    const overlay = overlayStub();
    const texture = rgbaTexture(4); // 4 x 4 rgba8, one level, no mipmaps: 64 bytes
    texture.generateMipmaps = false;
    const cache = new TextureCache(store, async () => texture, overlay);

    await cache.acquire('textures/a.ktx2');
    expect(overlay.addGpuBytes).toHaveBeenLastCalledWith(64);
    cache.release('textures/a.ktx2');
    expect(overlay.addGpuBytes).toHaveBeenLastCalledWith(-64);
  });

  it('lets go of the CPU copy once the texture is on the GPU, and still gives back what it counted', async () => {
    const store = await storeWithTextures('textures/a.ktx2');
    const overlay = overlayStub();
    const levels = [64, 32, 16, 8, 4, 2, 1].map((s) => ({ data: new Uint8Array(s * s), width: s, height: s }));
    const texture = new CompressedTexture(levels, 64, 64, RGBA_BPTC_Format);
    const cache = new TextureCache(store, async () => texture, overlay);

    await cache.acquire('textures/a.ktx2');
    const counted = Math.floor((64 * 64 * 4) / 3); // bc7 with its mip chain
    expect(overlay.addGpuBytes).toHaveBeenLastCalledWith(counted);
    // still there until it is uploaded
    expect(texture.mipmaps).toHaveLength(7);

    // what WebGLTextures does right after the upload
    texture.onUpdate!(texture);
    expect(texture.mipmaps).toEqual([]);

    cache.release('textures/a.ktx2');
    expect(overlay.addGpuBytes).toHaveBeenLastCalledWith(-counted);
    expect(overlay.addGpuBytes.mock.calls.reduce((sum, [n]) => sum + n, 0)).toBe(0);
  });

  it('never disposes the shared board, and ignores releases it does not know', async () => {
    const store = await storeWithTextures('textures/x.ktx2');
    const overlay = overlayStub();
    const cache = new TextureCache(store, () => Promise.reject(new Error('nope')), overlay);
    const dispose = vi.spyOn(checkerTexture(), 'dispose');

    await cache.acquire('textures/x.ktx2');
    cache.release('textures/x.ktx2');
    cache.release(null);
    cache.release('textures/never-acquired.ktx2');

    expect(dispose).not.toHaveBeenCalled();
    expect(overlay.addGpuBytes).not.toHaveBeenCalled();
    expect(cache.size()).toBe(0);
    dispose.mockRestore();
  });

  it('disposes a texture that was released while it was still loading', async () => {
    const store = await storeWithTextures('textures/a.ktx2');
    const overlay = overlayStub();
    const texture = rgbaTexture();
    const dispose = vi.spyOn(texture, 'dispose');
    let arrive!: (t: Texture) => void;
    const cache = new TextureCache(store, () => new Promise<Texture>((resolve) => (arrive = resolve)), overlay);

    const pending = cache.acquire('textures/a.ktx2');
    cache.release('textures/a.ktx2');
    arrive(texture);
    await pending;
    await Promise.resolve();

    expect(dispose).toHaveBeenCalledTimes(1);
  });
});

// 2026-12-02 (asset-cache): textures nobody holds are kept a while, under a cap in bytes, the oldest let go first
describe('TextureCache: idle textures', () => {
  const tex64 = (): DataTexture => {
    const texture = rgbaTexture(4); // 64 bytes, no mipmaps
    texture.generateMipmaps = false;
    return texture;
  };
  const urlOf = (k: string): string => `/assets/textures/${k}.abcdef0123.ktx2`;

  it('keeps a released texture idle under its cap and hands it back without loading', async () => {
    const store = await storeWithTextures('textures/a.ktx2');
    const texture = tex64();
    const dispose = vi.spyOn(texture, 'dispose');
    const load = vi.fn(async (_url: string) => texture);
    const cache = new TextureCache(store, load, overlayStub(), 1000);

    await cache.acquire('textures/a.ktx2');
    cache.release('textures/a.ktx2');
    expect(dispose).not.toHaveBeenCalled();
    expect(cache.size()).toBe(0);
    expect(cache.idleSize()).toBe(1);

    expect(await cache.acquire('textures/a.ktx2')).toBe(texture);
    expect(load).toHaveBeenCalledTimes(1);
    expect(cache.size()).toBe(1);
    expect(cache.idleSize()).toBe(0);
  });

  it('disposes the least recently used idle textures over the cap', async () => {
    const store = await storeWithTextures('textures/a.ktx2', 'textures/b.ktx2', 'textures/c.ktx2');
    const overlay = overlayStub();
    const textures = new Map(['a', 'b', 'c'].map((k) => [k, tex64()]));
    const disposed = new Map([...textures].map(([k, t]) => [k, vi.spyOn(t, 'dispose')]));
    const cache = new TextureCache(store, async (url) => textures.get(['a', 'b', 'c'].find((k) => url === urlOf(k))!)!, overlay, 128);

    for (const k of ['a', 'b', 'c']) await cache.acquire(`textures/${k}.ktx2`);
    for (const k of ['a', 'b', 'c']) cache.release(`textures/${k}.ktx2`);

    expect(disposed.get('a')).toHaveBeenCalledTimes(1);
    expect(disposed.get('b')).not.toHaveBeenCalled();
    expect(disposed.get('c')).not.toHaveBeenCalled();
    expect(cache.idleSize()).toBe(2);
    expect(overlay.addGpuBytes.mock.calls.reduce((sum, [n]) => sum + n, 0)).toBe(128);
  });

  it('counts a texture taken back from idle as the most recently used', async () => {
    const store = await storeWithTextures('textures/a.ktx2', 'textures/b.ktx2', 'textures/c.ktx2');
    const textures = new Map(['a', 'b', 'c'].map((k) => [k, tex64()]));
    const disposed = new Map([...textures].map(([k, t]) => [k, vi.spyOn(t, 'dispose')]));
    const cache = new TextureCache(store, async (url) => textures.get(['a', 'b', 'c'].find((k) => url === urlOf(k))!)!, overlayStub(), 128);

    for (const k of ['a', 'b']) await cache.acquire(`textures/${k}.ktx2`);
    for (const k of ['a', 'b']) cache.release(`textures/${k}.ktx2`);
    await cache.acquire('textures/a.ktx2');
    cache.release('textures/a.ktx2');
    await cache.acquire('textures/c.ktx2');
    cache.release('textures/c.ktx2');

    expect(disposed.get('b')).toHaveBeenCalledTimes(1);
    expect(disposed.get('a')).not.toHaveBeenCalled();
    expect(disposed.get('c')).not.toHaveBeenCalled();
  });

  it('disposes at once a texture bigger than the whole cap, keeping the others', async () => {
    const store = await storeWithTextures('textures/a.ktx2', 'textures/big.ktx2');
    const small = tex64();
    const big = rgbaTexture(8); // 256 bytes
    big.generateMipmaps = false;
    const smallDispose = vi.spyOn(small, 'dispose');
    const bigDispose = vi.spyOn(big, 'dispose');
    const cache = new TextureCache(store, async (url) => (url.includes('big') ? big : small), overlayStub(), 128);

    await cache.acquire('textures/a.ktx2');
    await cache.acquire('textures/big.ktx2');
    cache.release('textures/a.ktx2');
    cache.release('textures/big.ktx2');

    expect(bigDispose).toHaveBeenCalledTimes(1);
    expect(smallDispose).not.toHaveBeenCalled();
    expect(cache.idleSize()).toBe(1);
  });

  it('drops a failed texture instead of keeping it idle', async () => {
    const store = await storeWithTextures('textures/a.ktx2');
    const texture = tex64();
    const load = vi.fn<(url: string) => Promise<Texture>>()
      .mockRejectedValueOnce(new Error('decode failed'))
      .mockResolvedValueOnce(texture);
    const cache = new TextureCache(store, load, overlayStub(), 1000);

    expect(await cache.acquire('textures/a.ktx2')).toBe(checkerTexture());
    cache.release('textures/a.ktx2');
    expect(cache.idleSize()).toBe(0);

    expect(await cache.acquire('textures/a.ktx2')).toBe(texture);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('keeps a texture released while loading idle once it arrives, and hands it back', async () => {
    const store = await storeWithTextures('textures/a.ktx2');
    const texture = tex64();
    const dispose = vi.spyOn(texture, 'dispose');
    let arrive!: (t: Texture) => void;
    const load = vi.fn(() => new Promise<Texture>((resolve) => (arrive = resolve)));
    const cache = new TextureCache(store, load, overlayStub(), 1000);

    const pending = cache.acquire('textures/a.ktx2');
    cache.release('textures/a.ktx2');
    arrive(texture);
    await pending;
    await Promise.resolve();

    expect(dispose).not.toHaveBeenCalled();
    expect(cache.idleSize()).toBe(1);
    expect(await cache.acquire('textures/a.ktx2')).toBe(texture);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('a texture acquired again while it was still loading is held, not idle, once it arrives', async () => {
    const store = await storeWithTextures('textures/a.ktx2');
    const texture = tex64();
    let arrive!: (t: Texture) => void;
    const cache = new TextureCache(store, () => new Promise<Texture>((resolve) => (arrive = resolve)), overlayStub(), 1000);

    const first = cache.acquire('textures/a.ktx2');
    cache.release('textures/a.ktx2');
    const second = cache.acquire('textures/a.ktx2');
    arrive(texture);
    expect(await first).toBe(texture);
    expect(await second).toBe(texture);
    await Promise.resolve();

    expect(cache.size()).toBe(1);
    expect(cache.idleSize()).toBe(0);
  });
});

/** A bc7 texture of 64 x 64 with its mip chain, as KTX2Loader gives one on a PC. */
function bc7Texture(): CompressedTexture {
  const levels = [64, 32, 16, 8, 4, 2, 1].map((s) => ({ data: new Uint8Array(s * s), width: s, height: s }));
  return new CompressedTexture(levels, 64, 64, RGBA_BPTC_Format);
}

/** Waits that end only when the test says (`next()`), the asked times kept. */
function heldSleeps() {
  const waits: (() => void)[] = [];
  const asked: number[] = [];
  return {
    asked,
    sleep: (ms: number) => new Promise<void>((resolve) => {
      asked.push(ms);
      waits.push(resolve);
    }),
    /** Ends the oldest wait once there is one. */
    next: async () => {
      await vi.waitFor(() => expect(waits.length).toBeGreaterThan(0));
      waits.shift()!();
    },
  };
}

// 2026-12-07 (render-fixes): the board of a failed texture turns into the texture when a retry brings it (the phones'
// pink and black hills), and the textures come back after a lost WebGL context (the PC's lavender screen)
describe('checkerPlaceholder, showChecker, fillTexture', () => {
  it('gives a texture of its own showing the board: one rgba8 level three.js can upload', () => {
    const board = checkerPlaceholder();
    expect(board).not.toBe(checkerTexture());
    expect(isCheckerTexture(board)).toBe(true);
    expect(isCheckerTexture(checkerTexture())).toBe(true);
    expect(board.mipmaps).toHaveLength(1);
    const level = board.mipmaps[0] as { data: Uint8Array; width: number; height: number };
    expect([level.width, level.height]).toEqual([64, 64]);
    expect(Array.from(level.data.subarray(0, 4))).toEqual([255, 0, 255, 255]);
    expect(board.format).toBe(RGBAFormat);
    expect(board.generateMipmaps).toBe(false);
  });

  it('fills a texture in place with another one, and lets go of its GPU copy first when asked', () => {
    const board = checkerPlaceholder();
    const onUpdate = vi.fn();
    board.onUpdate = onUpdate;
    const dispose = vi.spyOn(board, 'dispose');
    const real = bc7Texture();
    const version = board.version;

    fillTexture(board, real, true);

    expect(dispose).toHaveBeenCalledTimes(1);
    expect(board.mipmaps).toBe(real.mipmaps);
    expect(board.format).toBe(RGBA_BPTC_Format);
    expect((board.image as { width: number }).width).toBe(64);
    expect(board.version).toBeGreaterThan(version);
    expect(board.onUpdate).toBe(onUpdate);
    expect(isCheckerTexture(board)).toBe(false);

    // after a restored context three.js has no GPU copy: nothing to let go of
    const again = bc7Texture();
    fillTexture(board, again, false);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(board.mipmaps).toBe(again.mipmaps);
  });

  it('refuses a data texture, whose pixels are not in its levels', () => {
    expect(() => fillTexture(rgbaTexture(), bc7Texture(), false)).toThrow(/compressed/);
    expect(() => fillTexture(checkerPlaceholder(), rgbaTexture(), false)).toThrow(/compressed/);
  });

  it('shows the board in a texture whose own data cannot be had, keeping its wrapping', () => {
    const texture = bc7Texture();
    texture.mipmaps = [];
    showChecker(texture);
    expect(isCheckerTexture(texture)).toBe(true);
    expect((texture.mipmaps[0] as { width: number }).width).toBe(64);
    expect(texture.format).toBe(RGBAFormat);
  });
});

describe('TextureCache: retries (2026-12-07, render-fixes)', () => {
  it('shows a board of its own, then the texture in that same object when a retry brings it', async () => {
    const store = await storeWithTextures('textures/a.ktx2');
    const overlay = overlayStub();
    const real = bc7Texture();
    const load = vi.fn<(url: string) => Promise<Texture>>()
      .mockRejectedValueOnce(new Error('transcode failed'))
      .mockRejectedValueOnce(new Error('transcode failed again'))
      .mockResolvedValueOnce(real);
    const sleeps = heldSleeps();
    const cache = new TextureCache(store, load, overlay, 0, [10, 20, 30], sleeps.sleep);

    const shown = await cache.acquire('textures/a.ktx2');
    expect(shown).not.toBe(checkerTexture());
    expect(isCheckerTexture(shown)).toBe(true);
    expect(overlay.error).toHaveBeenCalledTimes(1);
    const dispose = vi.spyOn(shown, 'dispose');

    await sleeps.next();
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    expect(isCheckerTexture(shown)).toBe(true);
    await sleeps.next();
    await vi.waitFor(() => expect(isCheckerTexture(shown)).toBe(false));

    expect(sleeps.asked).toEqual([10, 20]);
    expect(load).toHaveBeenCalledTimes(3);
    expect(shown.mipmaps).toBe(real.mipmaps);
    expect(shown.format).toBe(RGBA_BPTC_Format);
    expect(dispose).toHaveBeenCalledTimes(1); // a GPU copy of the new size and format
    expect(overlay.error).toHaveBeenCalledTimes(1); // the failed retries are not said again
    // counted and let go of after its upload, as any texture
    const counted = Math.floor((64 * 64 * 4) / 3);
    expect(overlay.addGpuBytes).toHaveBeenLastCalledWith(counted);
    shown.onUpdate!(shown);
    expect(shown.mipmaps).toEqual([]);
    expect(await cache.acquire('textures/a.ktx2')).toBe(shown);
  });

  it('stops trying once nobody holds it any more', async () => {
    const store = await storeWithTextures('textures/a.ktx2');
    const load = vi.fn<(url: string) => Promise<Texture>>().mockRejectedValue(new Error('transcode failed'));
    const sleeps = heldSleeps();
    const cache = new TextureCache(store, load, overlayStub(), 1000, [10, 20], sleeps.sleep);

    const shown = await cache.acquire('textures/a.ktx2');
    const dispose = vi.spyOn(shown, 'dispose');
    cache.release('textures/a.ktx2');
    expect(dispose).toHaveBeenCalledTimes(1); // a failed one is never kept idle
    expect(cache.idleSize()).toBe(0);

    await sleeps.next();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('says so when it gives up, and keeps the board', async () => {
    const store = await storeWithTextures('textures/a.ktx2');
    const overlay = overlayStub();
    const load = vi.fn<(url: string) => Promise<Texture>>().mockRejectedValue(new Error('transcode failed'));
    const cache = new TextureCache(store, load, overlay, 0, [1, 2], async () => {});

    const shown = await cache.acquire('textures/a.ktx2');
    await vi.waitFor(() => expect(overlay.error).toHaveBeenCalledTimes(2));
    expect(overlay.error.mock.calls[1]![0]).toMatch(/textures\/a\.ktx2: gave up/);
    expect(load).toHaveBeenCalledTimes(3);
    expect(isCheckerTexture(shown)).toBe(true);
  });
});

describe('TextureCache.restore: after a lost WebGL context (2026-12-07, render-fixes)', () => {
  it('loads the held textures whose levels were let go of again, into the same objects', async () => {
    const store = await storeWithTextures('textures/a.ktx2', 'textures/b.ktx2');
    const fresh = bc7Texture();
    const first = bc7Texture();
    const notUploaded = bc7Texture();
    let loadsOfA = 0;
    const load = vi.fn(async (url: string): Promise<Texture> => (url.includes('/a.') ? (++loadsOfA === 1 ? first : fresh) : notUploaded));
    const cache = new TextureCache(store, load, overlayStub());

    const a = await cache.acquire('textures/a.ktx2');
    const b = await cache.acquire('textures/b.ktx2');
    a.onUpdate!(a); // uploaded: its levels gone
    expect(a.mipmaps).toEqual([]);
    const version = a.version;

    await cache.restore();

    expect(load).toHaveBeenCalledTimes(3); // b still had its levels: nothing to load
    expect(a.mipmaps).toBe(fresh.mipmaps);
    expect(a.version).toBeGreaterThan(version);
    expect(b.mipmaps).toHaveLength(7);
    a.onUpdate!(a); // uploaded again: let go of again
    expect(a.mipmaps).toEqual([]);
  });

  it('lets the idle textures go instead of loading them again', async () => {
    const store = await storeWithTextures('textures/a.ktx2');
    const texture = bc7Texture();
    const dispose = vi.spyOn(texture, 'dispose');
    const load = vi.fn(async (_url: string) => texture);
    const overlay = overlayStub();
    const cache = new TextureCache(store, load, overlay, 1 << 20);

    await cache.acquire('textures/a.ktx2');
    texture.onUpdate!(texture);
    cache.release('textures/a.ktx2');
    expect(cache.idleSize()).toBe(1);

    await cache.restore();

    expect(dispose).toHaveBeenCalledTimes(1);
    expect(cache.idleSize()).toBe(0);
    expect(load).toHaveBeenCalledTimes(1);
    expect(overlay.addGpuBytes.mock.calls.reduce((sum, [n]) => sum + n, 0)).toBe(0);
  });

  it('shows the board in a texture that cannot be had again, and says so; never rejects', async () => {
    const store = await storeWithTextures('textures/a.ktx2');
    const overlay = overlayStub();
    const texture = bc7Texture();
    const load = vi.fn<(url: string) => Promise<Texture>>()
      .mockResolvedValueOnce(texture)
      .mockRejectedValueOnce(new AssetLoadError('textures/a.ktx2', 4, new Error('HTTP 503')));
    const cache = new TextureCache(store, load, overlay);

    const a = await cache.acquire('textures/a.ktx2');
    a.onUpdate!(a);
    await expect(cache.restore()).resolves.toBeUndefined();

    expect(isCheckerTexture(a)).toBe(true);
    expect((a.mipmaps[0] as { width: number }).width).toBe(64);
    expect(overlay.error.mock.calls.at(-1)![0]).toMatch(/textures\/a\.ktx2: not loaded again after the lost WebGL context/);
  });
});

describe('renewingKtx2Load (2026-12-07, render-fixes)', () => {
  const loader = () => ({ dispose: vi.fn() }) as unknown as KTX2Loader & { dispose: ReturnType<typeof vi.fn> };

  it('renews the transcoder after a texture it could not transcode, and lets the old one go once it is idle', async () => {
    const old = loader();
    const renewed = loader();
    const loaders = { ktx2: old as KTX2Loader };
    let finish!: (texture: Texture) => void;
    const texture = rgbaTexture();
    const load = vi.fn<typeof loadKtx2>()
      .mockImplementationOnce(() => new Promise<Texture>((resolve) => (finish = resolve)))
      .mockRejectedValueOnce(new Error('Basis transcode failed'))
      .mockResolvedValueOnce(texture);
    const make = vi.fn(() => renewed as KTX2Loader);
    const loadTexture = renewingKtx2Load(loaders, make, { load, now: () => 0 });

    const slow = loadTexture('/a.ktx2');
    await expect(loadTexture('/b.ktx2')).rejects.toThrow('Basis transcode failed');
    expect(make).toHaveBeenCalledTimes(1);
    expect(loaders.ktx2).toBe(renewed);
    expect(old.dispose).not.toHaveBeenCalled(); // still transcoding /a.ktx2

    finish(texture);
    await expect(slow).resolves.toBe(texture);
    expect(old.dispose).toHaveBeenCalledTimes(1);

    await expect(loadTexture('/c.ktx2')).resolves.toBe(texture);
    expect(load.mock.calls[2]![0]).toBe(renewed);
    expect(renewed.dispose).not.toHaveBeenCalled();
  });

  it('keeps the transcoder for a failed download, renews at most once a minute, and not when none can be made', async () => {
    const first = loader();
    const loaders = { ktx2: first as KTX2Loader };
    let now = 0;
    let made: KTX2Loader | null = loader();
    const load = vi.fn<typeof loadKtx2>().mockRejectedValueOnce(new AssetLoadError('/a.ktx2', 4, new Error('HTTP 503')))
      .mockRejectedValue(new Error('Basis transcode failed'));
    const make = vi.fn(() => made);
    const loadTexture = renewingKtx2Load(loaders, make, { load, now: () => now, minIntervalMs: 60_000 });

    await expect(loadTexture('/a.ktx2')).rejects.toThrow();
    expect(make).not.toHaveBeenCalled();

    await expect(loadTexture('/b.ktx2')).rejects.toThrow();
    const second = loaders.ktx2;
    expect(second).not.toBe(first);

    now = 30_000;
    await expect(loadTexture('/c.ktx2')).rejects.toThrow();
    expect(loaders.ktx2).toBe(second);

    now = 90_000;
    made = null; // a lost WebGL context: the old one stays, and is not let go of
    await expect(loadTexture('/d.ktx2')).rejects.toThrow();
    expect(loaders.ktx2).toBe(second);
    expect((second as unknown as { dispose: ReturnType<typeof vi.fn> }).dispose).not.toHaveBeenCalled();
  });
});

describe('cacheBudgets', () => {
  it('gives the touch caps to a coarse pointer and the PC caps otherwise', () => {
    expect(cacheBudgets(true)).toEqual(TOUCH_BUDGETS);
    expect(cacheBudgets(false)).toEqual(PC_BUDGETS);
    expect(PC_BUDGETS).toEqual({
      textureBytes: 256 * 1024 * 1024, objectModelBytes: 128 * 1024 * 1024, moverModelBytes: 64 * 1024 * 1024,
      moverModels: 300, tiles: 25, motions: 400,
    });
    expect(TOUCH_BUDGETS).toEqual({
      textureBytes: 64 * 1024 * 1024, objectModelBytes: 32 * 1024 * 1024, moverModelBytes: 16 * 1024 * 1024,
      moverModels: 100, tiles: 9, motions: 150,
    });
  });
});

describe('applyTextures', () => {
  afterEach(() => vi.restoreAllMocks());

  function meshWith(...materials: MeshStandardMaterial[]): Mesh {
    return new Mesh(new BoxGeometry(), materials.length === 1 ? materials[0] : materials);
  }
  function material(texture: string | null | undefined): MeshStandardMaterial {
    const m = new MeshStandardMaterial();
    if (texture !== undefined) m.userData.texture = texture;
    return m;
  }

  it('sets map from userData.texture and returns the keys it acquired', async () => {
    const store = await storeWithTextures('textures/a.ktx2', 'textures/b.ktx2');
    const loaded = new Map<string, Texture>();
    const cache = new TextureCache(
      store,
      async (url) => {
        const t = rgbaTexture();
        loaded.set(url, t);
        return t;
      },
      overlayStub(),
    );

    const a = material('textures/a.ktx2');
    const b = material('textures/b.ktx2');
    const unnamed = material(undefined);
    const root = new Group();
    root.add(meshWith(a), meshWith(b, unnamed));
    const nested = new Group();
    nested.add(meshWith(a)); // the same material object again: acquired once
    root.add(nested);

    const keys = await applyTextures(root, cache);

    expect(keys.sort()).toEqual(['textures/a.ktx2', 'textures/b.ktx2']);
    expect(a.map).toBe(loaded.get('/assets/textures/a.abcdef0123.ktx2'));
    expect(b.map).toBe(loaded.get('/assets/textures/b.abcdef0123.ktx2'));
    expect(unnamed.map).toBeNull();
    expect(cache.size()).toBe(2);
  });

  it('gives a material whose texture is null the checkerboard, and a broken key too', async () => {
    const store = await storeWithTextures('textures/broken.ktx2');
    const overlay = overlayStub();
    const cache = new TextureCache(store, () => Promise.reject(new Error('bad')), overlay);
    const none = material(null);
    const broken = material('textures/broken.ktx2');
    const root = new Group();
    root.add(meshWith(none), meshWith(broken));

    const keys = await applyTextures(root, cache);

    expect(none.map).toBe(checkerTexture());
    expect(broken.map).toBe(checkerTexture());
    expect(keys).toEqual(['textures/broken.ktx2']);
    expect(overlay.error).toHaveBeenCalledTimes(1);
  });

  it('releasing the returned keys lets every texture go', async () => {
    const store = await storeWithTextures('textures/a.ktx2');
    const texture = rgbaTexture();
    const dispose = vi.spyOn(texture, 'dispose');
    const cache = new TextureCache(store, async () => texture, overlayStub());
    const root = new Group();
    root.add(meshWith(material('textures/a.ktx2')), meshWith(material('textures/a.ktx2')));

    const keys = await applyTextures(root, cache);
    expect(keys).toEqual(['textures/a.ktx2', 'textures/a.ktx2']);
    for (const key of keys) cache.release(key);

    expect(dispose).toHaveBeenCalledTimes(1);
    expect(cache.size()).toBe(0);
  });
});

/**
 * KTX2Loader's transcoder loading as three r186 does it: `init()` starts the download once and keeps the promise in
 * `transcoderPending`, a failed one too, until someone sets it back to null. The first `failures` downloads fail.
 * Each fresh start counts the loader as active (`_activeLoaders++`, `KTX2Loader.js:345-358`), warning of "multiple
 * active KTX2 loaders" when one already is (counted in `warnings`); `dispose()` counts it off (:512-517).
 */
function fakeTranscoderLoader(failures: number, texture: Texture = rgbaTexture()) {
  let downloads = 0;
  let active = 0;
  let warnings = 0;
  const loader = {
    transcoderPending: null as Promise<void> | null,
    init: vi.fn((): Promise<void> => {
      if (loader.transcoderPending === null) {
        loader.transcoderPending =
          ++downloads <= failures ? Promise.reject(new TypeError('Failed to fetch basis_transcoder.wasm')) : Promise.resolve();
        if (active > 0) warnings++;
        active++;
      }
      return loader.transcoderPending;
    }),
    dispose: vi.fn(() => {
      active--;
    }),
    parse: vi.fn((_buffer: ArrayBuffer, onLoad: (t: Texture) => void) => onLoad(texture)),
    downloads: () => downloads,
    warnings: () => warnings,
  };
  return loader;
}

describe('loadGltf', () => {
  it('marks every material of a parsed glb for one pass (Piece 6 M5, part B: D3D draws culling-off meshes once)', async () => {
    const scene = new Group();
    const one = new MeshStandardMaterial({ transparent: true });
    const two = new MeshStandardMaterial();
    scene.add(new Mesh(new BoxGeometry(), one), new Mesh(new BoxGeometry(), [two, one]));
    const store = { bytes: async () => new Uint8Array(8) };
    const gltf = { parseAsync: vi.fn(async () => ({ scene }) as unknown as GLTF) };

    await loadGltf(store, gltf, 'models/obj_x.glb');

    expect([one.forceSinglePass, two.forceSinglePass]).toEqual([true, true]);
  });
});

describe('loadKtx2: the Basis transcoder', () => {
  const fine = () => vi.fn<typeof fetch>(async () => new Response('x'));

  it('is loaded before the first texture is parsed, and only once', async () => {
    const loader = fakeTranscoderLoader(0);
    const ktx2 = loader as unknown as KTX2Loader;

    await loadKtx2(ktx2, '/a.ktx2', { fetchFn: fine(), sleep: noSleep });
    await loadKtx2(ktx2, '/b.ktx2', { fetchFn: fine(), sleep: noSleep });

    expect(loader.downloads()).toBe(1);
    expect(loader.parse).toHaveBeenCalledTimes(2);
  });

  it('is downloaded again after a failure, with the backoff, instead of failing every texture for the session', async () => {
    const texture = rgbaTexture();
    const loader = fakeTranscoderLoader(2, texture);
    const sleep = vi.fn(async (_ms: number) => {});

    const loaded = await loadKtx2(loader as unknown as KTX2Loader, '/a.ktx2', { fetchFn: fine(), sleep });

    expect(loaded).toBe(texture);
    expect(loader.downloads()).toBe(3);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([500, 1000]);
  });

  it('lets a failed attempt go before the next (dispose), so KTX2Loader warns of no second loader', async () => {
    const loader = fakeTranscoderLoader(2);
    await loadKtx2(loader as unknown as KTX2Loader, '/a.ktx2', { fetchFn: fine(), sleep: noSleep });
    expect(loader.init).toHaveBeenCalledTimes(3);
    expect(loader.dispose).toHaveBeenCalledTimes(2);
    expect(loader.warnings()).toBe(0);

    // the first attempt, and the textures after a success, let nothing go
    const fresh = fakeTranscoderLoader(0);
    await loadKtx2(fresh as unknown as KTX2Loader, '/a.ktx2', { fetchFn: fine(), sleep: noSleep });
    await loadKtx2(fresh as unknown as KTX2Loader, '/b.ktx2', { fetchFn: fine(), sleep: noSleep });
    expect(fresh.dispose).not.toHaveBeenCalled();

    // a texture after a whole failure tries again on the same loader, with no warning either
    const failing = fakeTranscoderLoader(Number.POSITIVE_INFINITY);
    for (const url of ['/a.ktx2', '/b.ktx2']) {
      await loadKtx2(failing as unknown as KTX2Loader, url, { fetchFn: fine(), sleep: noSleep }).catch(() => {});
    }
    expect(failing.downloads()).toBe(8);
    expect(failing.warnings()).toBe(0);
  });

  it('fails the texture with AssetLoadError after 4 attempts, and the next texture tries again', async () => {
    const loader = fakeTranscoderLoader(Number.POSITIVE_INFINITY);
    const ktx2 = loader as unknown as KTX2Loader;

    const failure = await loadKtx2(ktx2, '/a.ktx2', { fetchFn: fine(), sleep: noSleep }).catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(AssetLoadError);
    expect((failure as AssetLoadError).attempts).toBe(4);
    expect((failure as AssetLoadError).message).toMatch(/Basis transcoder.*Failed to fetch basis_transcoder\.wasm/);
    expect(loader.parse).not.toHaveBeenCalled();

    await loadKtx2(ktx2, '/b.ktx2', { fetchFn: fine(), sleep: noSleep }).catch(() => {});
    expect(loader.downloads()).toBe(8);
  });

  it('times out a transcoder download that hangs, and tries again', async () => {
    const timeouts = manualTimeouts();
    let downloads = 0;
    const loader = {
      transcoderPending: null as Promise<void> | null,
      init(): Promise<void> {
        // the first download never ends; the second works
        loader.transcoderPending ??= ++downloads === 1 ? new Promise<void>(() => {}) : Promise.resolve();
        return loader.transcoderPending;
      },
      dispose(): void {},
      parse: (_buffer: ArrayBuffer, onLoad: (t: Texture) => void) => onLoad(rgbaTexture()),
    };

    const pending = loadKtx2(loader as unknown as KTX2Loader, '/a.ktx2', {
      fetchFn: fine(),
      sleep: noSleep,
      timeoutSignal: timeouts.timeoutSignal,
    });
    await vi.waitFor(() => expect(downloads).toBe(1));
    timeouts.fireAll();

    await expect(pending).resolves.toBeInstanceOf(Texture);
    expect(downloads).toBe(2);
  });
});

describe('loadKtx2', () => {
  it('retries a download whose body fails, then hands the whole buffer to the transcoder', async () => {
    const texture = rgbaTexture();
    const parse = vi.fn((_buffer: ArrayBuffer, onLoad: (t: Texture) => void) => onLoad(texture));
    const ktx2 = { parse, init: async () => {} } as unknown as KTX2Loader;
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(brokenBody())
      .mockResolvedValueOnce(new Response(new Blob([new Uint8Array([9, 8, 7])])));

    const loaded = await loadKtx2(ktx2, '/assets/textures/a.abcdef0123.ktx2', { fetchFn, sleep: noSleep });

    expect(loaded).toBe(texture);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(parse).toHaveBeenCalledTimes(1);
    expect(Array.from(new Uint8Array(parse.mock.calls[0]![0]))).toEqual([9, 8, 7]);
  });

  it('rejects with AssetLoadError when the body never arrives, and with what the transcoder rejects', async () => {
    const ktx2 = { parse: vi.fn(), init: async () => {} } as unknown as KTX2Loader;
    const down = vi.fn<typeof fetch>().mockImplementation(async () => brokenBody());
    const failure = await loadKtx2(ktx2, '/x.ktx2', { fetchFn: down, sleep: noSleep }).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(AssetLoadError);
    expect((failure as AssetLoadError).attempts).toBe(4);

    const bad = {
      parse: (_buffer: ArrayBuffer, _ok: unknown, onError: (e: unknown) => void) => onError(new Error('not ktx2')),
      init: async () => {},
    } as unknown as KTX2Loader;
    const fine = vi.fn<typeof fetch>(async () => new Response('x'));
    await expect(loadKtx2(bad, '/y.ktx2', { fetchFn: fine, sleep: noSleep })).rejects.toThrow('not ktx2');
    expect(fine).toHaveBeenCalledTimes(1);
  });
});
