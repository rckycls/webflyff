import { MAP_SIZE, NUM_PATCHES_PER_SIDE } from '@flyffweb/formats';
import type { WebTile, WorldManifest } from '@flyffweb/formats';
import { DataTexture, Group, Mesh, Scene, Texture } from 'three';
import type { Object3D, ShaderMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { TerrainTile } from '../src/world/TerrainTile';
import { TileStreamer, tileOf, tilesInRange } from '../src/world/tileStreamer';
import type { TileData } from '../src/world/tileStreamer';
import type { WaterSurfaces } from '../src/world/water';

const SIDE = MAP_SIZE + 1;
const PATCHES = NUM_PATCHES_PER_SIDE * NUM_PATCHES_PER_SIDE;
/** Madrigal's meters per unit: a tile is 512 m across. */
const MPU = 4;
const TILE_METERS = MAP_SIZE * MPU;

/** A tile with one layer of texture 0 over every patch, its heights `height(col, row)`. */
function makeTile(x: number, y: number, height: (col: number, row: number) => number = () => 0): WebTile {
  const heights = new Float32Array(SIDE * SIDE);
  for (let row = 0; row < SIDE; row++) for (let col = 0; col < SIDE; col++) heights[row * SIDE + col] = height(col, row);
  return {
    x,
    y,
    heights,
    water: new Uint8Array(PATCHES * 2),
    landAttr: new Uint8Array(PATCHES),
    layers: [{ texture: 0, patchEnable: new Uint8Array(PATCHES).fill(1), light: new Uint8Array(128 * 128 * 4) }],
    objects: [],
  };
}

function makeManifest(size: [number, number] = [30, 30]): WorldManifest {
  return {
    name: 'WdTest',
    size,
    mpu: MPU,
    mapSize: 128,
    ambient: 0,
    bgColor: 0,
    fog: { start: 70, end: 400, density: 0 },
    camera: { position: [0, 0, 0], angle: 0, angleX: 0 },
    terrainTextures: ['textures/ground.ktx2'],
    models: [],
    tiles: {},
  };
}

/** The middle of tile (x, y), in web coordinates. */
function middleOf(x: number, y: number): [number, number, number] {
  return [(x + 0.5) * TILE_METERS, 0, -(y + 0.5) * TILE_METERS];
}

/** Lets every settled promise run its callbacks. */
async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

/** Textures that arrive only when `arrive()` is called (or at once, with `instant`). */
function fakeTextures(instant = true) {
  const texture = new Texture();
  let arrive: () => void = () => {};
  const arrived = instant ? Promise.resolve() : new Promise<void>((resolve) => (arrive = resolve));
  return {
    arrive: () => arrive(),
    acquire: vi.fn(async (_key: string | null) => {
      await arrived;
      return texture;
    }),
    release: vi.fn((_key: string | null) => {}),
  };
}

interface Setup {
  /** Tiles the store does not have (it answers null); every other tile is flat ground. */
  missing?: string[];
  /** Tiles whose download fails. */
  failing?: string[];
  /** Tiles whose download waits until `release(key)` is called. */
  held?: string[];
  instantTextures?: boolean;
  tile?: (x: number, y: number) => WebTile;
  /** `startPreloading` is called before the first update (the default), as the world calls it once it is on screen. */
  preload?: boolean;
  water?: Pick<WaterSurfaces, 'tile'>;
  /** 2026-12-02 (asset-cache): tiles kept out of range (StreamerDeps.parked). */
  parked?: number;
}

function setup({ missing = [], failing = [], held = [], instantTextures = true, tile = makeTile, preload = true, water, parked }: Setup = {}) {
  const heldDownloads = new Map<string, () => void>();
  const store = {
    tile: vi.fn(async (_world: string, x: number, y: number): Promise<WebTile | null> => {
      const key = `${x}_${y}`;
      if (held.includes(key)) await new Promise<void>((resolve) => heldDownloads.set(key, resolve));
      if (failing.includes(key)) throw new Error(`could not load ${key}.bin after 4 attempts: HTTP 503`);
      return missing.includes(key) ? null : tile(x, y);
    }),
  };
  const groups = new Map<string, Group>();
  const objects = {
    place: vi.fn(async (t: WebTile) => {
      const group = new Group();
      group.name = `objects ${t.x}_${t.y}`;
      groups.set(`${t.x}_${t.y}`, group);
      return group;
    }),
    releaseTile: vi.fn((_key: string) => {}),
  };
  const shapes = { place: vi.fn(async (_t: TileData) => {}), releaseTile: vi.fn((_key: string) => {}) };
  const overlay = { error: vi.fn((_message: string) => {}), addGpuBytes: vi.fn((_n: number) => {}) };
  const textures = fakeTextures(instantTextures);
  const scene = new Scene();
  const prepare = vi.fn((_object: Object3D) => {});
  const streamer = new TileStreamer('wdtest', makeManifest(), store, scene, { textures, objects, shapes, overlay, prepare, water, parked });
  if (preload) streamer.startPreloading();
  const gpuBytes = () => overlay.addGpuBytes.mock.calls.reduce((sum, [n]) => sum + n, 0);
  const release = (key: string) => heldDownloads.get(key)?.();
  return { store, objects, shapes, groups, overlay, textures, scene, streamer, gpuBytes, release, prepare };
}

const requested = (store: { tile: { mock: { calls: [string, number, number][] } } }): string[] =>
  store.tile.mock.calls.map(([, x, y]) => `${x}_${y}`);

describe('tileOf', () => {
  it('gives the tile under a web position: x from +x, y from -z, 128 cells of mpu meters each', () => {
    expect(tileOf([1024, 0, -1536], 4)).toEqual({ x: 2, y: 3 });
  });

  it('floors, so a point just inside a tile belongs to it', () => {
    expect(tileOf([1023.9, 50, -1536.1], 4)).toEqual({ x: 1, y: 3 });
    expect(tileOf([0, 0, 0], 4)).toEqual({ x: 0, y: 0 });
  });
});

describe('tilesInRange', () => {
  it('has the 3 x 3 visible tiles and the 16 of the ring around them, for radius 1', () => {
    const { visible, preload } = tilesInRange({ x: 10, y: 10 }, 1, [30, 30]);
    expect(visible).toHaveLength(9);
    expect(preload).toHaveLength(16);
    expect(new Set(visible)).toEqual(new Set(['9_9', '10_9', '11_9', '9_10', '10_10', '11_10', '9_11', '10_11', '11_11']));
    expect(preload).toContain('8_8');
    expect(preload).toContain('12_12');
    expect(preload).toContain('10_8');
    expect(preload).not.toContain('10_10');
  });

  it('leaves out tiles outside the world', () => {
    const { visible, preload } = tilesInRange({ x: 0, y: 0 }, 1, [30, 30]);
    expect(new Set(visible)).toEqual(new Set(['0_0', '1_0', '0_1', '1_1']));
    expect(new Set(preload)).toEqual(new Set(['2_0', '2_1', '2_2', '0_2', '1_2']));

    const corner = tilesInRange({ x: 29, y: 29 }, 1, [30, 30]);
    expect(corner.visible).toHaveLength(4);
    expect(corner.preload).toHaveLength(5);
  });

  it('is the centre alone for radius 0, with its 8 neighbours to preload', () => {
    const { visible, preload } = tilesInRange({ x: 5, y: 5 }, 0, [30, 30]);
    expect(visible).toEqual(['5_5']);
    expect(preload).toHaveLength(8);
  });
});

describe('TileStreamer', () => {
  it('asks for the visible tiles first, then the preload ring, each once', async () => {
    const { store, streamer } = setup();
    streamer.update(middleOf(10, 10));
    streamer.update(middleOf(10, 10));
    await flush();

    const asked = requested(store);
    expect(asked).toHaveLength(25);
    expect(new Set(asked.slice(0, 9))).toEqual(new Set(tilesInRange({ x: 10, y: 10 }, 1, [30, 30]).visible));
    expect(store.tile.mock.calls[0]![0]).toBe('wdtest');
  });

  it('puts each visible tile’s ground and objects in the scene', async () => {
    const { scene, streamer, groups } = setup();
    streamer.update(middleOf(10, 10));
    await flush();

    const visible = tilesInRange({ x: 10, y: 10 }, 1, [30, 30]).visible;
    const terrainMeshes = scene.children.flatMap((child) => child.children).filter((c) => c instanceof Mesh);
    expect(terrainMeshes.length).toBeGreaterThanOrEqual(9);
    expect(groups.size).toBe(25);
    for (const key of visible) expect(groups.get(key)!.parent).toBe(scene);
    expect(scene.children).toHaveLength(9 * 2);
  });

  it('asks only for the visible tiles until startPreloading, then for the ring once they have settled', async () => {
    const { store, streamer, textures } = setup({ preload: false, instantTextures: false });
    streamer.update(middleOf(10, 10));
    await flush();
    const range = tilesInRange({ x: 10, y: 10 }, 1, [30, 30]);
    expect(new Set(requested(store))).toEqual(new Set(range.visible));

    streamer.startPreloading();
    await flush();
    expect(requested(store)).toHaveLength(9); // the visible tiles' ground is not in yet

    textures.arrive();
    await flush();
    const asked = requested(store);
    expect(asked).toHaveLength(25);
    expect(new Set(asked.slice(9))).toEqual(new Set(range.preload));
  });

  it('keeps a ring tile out of the scene until it is visible, and takes it out when it goes back to the ring', async () => {
    const { store, streamer, scene, groups } = setup();
    streamer.update(middleOf(10, 10));
    await flush();
    // 12_10 is two tiles east: the ring
    expect(groups.get('12_10')!.parent).toBeNull();
    expect(streamer.loaded()).toContain('12_10');

    streamer.update(middleOf(11, 10));
    await flush();
    expect(groups.get('12_10')!.parent).toBe(scene);
    expect(scene.children).toHaveLength(9 * 2);

    streamer.update(middleOf(10, 10));
    await flush();
    expect(groups.get('12_10')!.parent).toBeNull();
    expect(streamer.loaded()).toContain('12_10');
    expect(scene.children).toHaveLength(9 * 2);
    expect(requested(store).filter((key) => key === '12_10')).toHaveLength(1);
  });

  it("readies a ring tile's ground and objects for the GPU once they are in, though it is not drawn, and no visible one", async () => {
    const { streamer, groups, prepare, textures } = setup({ instantTextures: false });
    streamer.update(middleOf(10, 10));
    textures.arrive();
    await flush();
    const ring = tilesInRange({ x: 10, y: 10 }, 1, [30, 30]).preload;
    const prepared = prepare.mock.calls.map(([object]) => object);
    // the objects group of each ring tile, and its ground (a group of its own)
    for (const key of ring) expect(prepared).toContain(groups.get(key));
    expect(prepared).toHaveLength(ring.length * 2);
    expect(prepared).not.toContain(groups.get('10_10'));
  });

  it('loads the new visible tiles, then their ring, when the player crosses into another tile', async () => {
    const { store, streamer, scene, groups, textures } = setup({ instantTextures: false });
    streamer.update(middleOf(10, 10));
    await flush();
    // the player crosses east before the first ring was asked for: column 12 comes into view
    streamer.update(middleOf(11, 10));
    await flush();
    const asked = requested(store);
    expect(asked).toHaveLength(9 + 3);
    expect(new Set(asked.slice(9))).toEqual(new Set(['12_9', '12_10', '12_11']));

    textures.arrive();
    await flush();
    for (const key of ['12_9', '12_10', '12_11']) expect(groups.get(key)!.parent).toBe(scene);
    const now = tilesInRange({ x: 11, y: 10 }, 1, [30, 30]);
    expect(new Set(requested(store).slice(12))).toEqual(new Set(now.preload.filter((key) => !asked.includes(key))));
    expect(requested(store).some((key) => key.startsWith('8_'))).toBe(false); // the old ring's far column, never asked for
  });

  it('counts a tile as loaded only once its ground textures have arrived', async () => {
    const { streamer, textures } = setup({ instantTextures: false });
    streamer.update(middleOf(10, 10));
    await flush();
    expect(streamer.loaded()).toEqual([]);

    textures.arrive();
    await flush();
    expect(new Set(streamer.loaded())).toEqual(
      new Set([...tilesInRange({ x: 10, y: 10 }, 1, [30, 30]).visible, ...tilesInRange({ x: 10, y: 10 }, 1, [30, 30]).preload]),
    );
  });

  it('resolves ready() once the visible tiles are on screen with their objects', async () => {
    const { streamer, textures } = setup({ instantTextures: false });
    streamer.update(middleOf(10, 10));
    let ready = false;
    void streamer.ready().then(() => (ready = true));
    await flush();
    expect(ready).toBe(false);

    textures.arrive();
    await flush();
    expect(ready).toBe(true);
  });

  it('draws flat ground at height 0 for a tile the world does not have, and says so on the overlay', async () => {
    const { streamer, overlay, scene } = setup({ missing: ['10_10'] });
    streamer.update(middleOf(10, 10));
    await flush();

    expect(streamer.loaded()).toContain('10_10');
    expect(streamer.heightAt(middleOf(10, 10))).toBe(0);
    expect(overlay.error).toHaveBeenCalledTimes(1);
    expect(overlay.error.mock.calls[0]![0]).toMatch(/10_10/);
    const placeholder = scene.getObjectByName('placeholder 10_10');
    expect(placeholder).toBeInstanceOf(Mesh);
    expect(placeholder!.position.y).toBe(0);
  });

  it('draws flat ground for a tile whose download failed, with the reason on the overlay', async () => {
    const { streamer, overlay, scene } = setup({ failing: ['11_10'] });
    streamer.update(middleOf(10, 10));
    await flush();

    expect(streamer.loaded()).toContain('11_10');
    expect(scene.getObjectByName('placeholder 11_10')).toBeDefined();
    expect(overlay.error).toHaveBeenCalledTimes(1);
    expect(overlay.error.mock.calls[0]![0]).toMatch(/11_10.*HTTP 503/);
  });

  it('has no tile data off the world, even beside a loaded tile at the far edge', async () => {
    const { streamer } = setup();
    streamer.update(middleOf(28, 9));
    await flush();
    expect(streamer.tileData(29, 9)).not.toBeNull();
    // one tile west of column 0, a row up: as many tiles along as (29, 9)
    expect(streamer.tileData(-1, 10)).toBeNull();
    expect(streamer.tileData(30, 9)).toBeNull();
  });

  it('gives the ground height under a position, from the tile it is on, in tile-local D3D coordinates', async () => {
    // tile 3_4: height = col + 2 * row (raw, no flags)
    const { streamer } = setup({ tile: (x, y) => makeTile(x, y, (col, row) => (x === 3 && y === 4 ? col + 2 * row : 0)) });
    streamer.update(middleOf(3, 4));
    await flush();

    // web x = 3 * 512 + 10 * 4 (col 10), web z = -(4 * 512 + 6 * 4) (row 6)
    expect(streamer.heightAt([3 * TILE_METERS + 40, 0, -(4 * TILE_METERS + 24)])).toBeCloseTo(10 + 12);
    // a tile not loaded (far away) has no height yet
    expect(streamer.heightAt(middleOf(20, 20))).toBeNull();
  });

  it("keeps each tile's heights and objects (tileData), and gives its objects to the shapes as it comes and goes", async () => {
    const tile = (x: number, y: number): WebTile => ({ ...makeTile(x, y, () => 7), objects: [{ model: 0, matrix: new Float32Array(16) }] });
    const { streamer, shapes } = setup({ missing: ['11_10'], tile });
    streamer.update(middleOf(10, 10));
    expect(streamer.tileData(10, 10)).toBeNull(); // not here yet
    await flush();

    const data = streamer.tileData(10, 10)!;
    expect([data.x, data.y, data.heights[0], data.objects.length]).toEqual([10, 10, 7, 1]);
    expect(data).not.toHaveProperty('layers'); // the light maps are let go of
    // flat ground: height 0 and no objects, which the shapes are not given
    const flat = streamer.tileData(11, 10)!;
    expect([flat.x, flat.y, Math.max(...flat.heights), flat.objects.length]).toEqual([11, 10, 0, 0]);
    expect(shapes.place).toHaveBeenCalledTimes(24);
    expect(shapes.place.mock.calls.find(([t]) => t.x === 10 && t.y === 10)![0]).toBe(data);

    streamer.update(middleOf(13, 10));
    await flush();

    expect(streamer.tileData(8, 10)).toBeNull();
    expect(new Set(shapes.releaseTile.mock.calls.map(([key]) => key))).toEqual(
      new Set([8, 9, 10].flatMap((x) => [8, 9, 10, 11, 12].map((y) => `${x}_${y}`))),
    );
  });

  it("puts a tile's water in once its ground is on screen, and takes it out and disposes it with the tile", async () => {
    const tiles = new Map<string, { group: Group; ready: Promise<void>; gpuBytes: () => number; dispose: () => void }>();
    const water = {
      tile: vi.fn((t: WebTile) => {
        const fake = { group: new Group(), ready: Promise.resolve(), gpuBytes: () => 100, dispose: vi.fn() };
        tiles.set(`${t.x}_${t.y}`, fake);
        return fake as never;
      }),
    };
    const { scene, streamer, textures, gpuBytes } = setup({ instantTextures: false, water });
    streamer.update(middleOf(10, 10));
    await flush();
    const middle = tiles.get('10_10')!;
    expect(middle.group.parent).toBeNull(); // the ground's textures are not in yet

    textures.arrive();
    await flush();
    expect(middle.group.parent).toBe(scene);
    expect(tiles.get('8_8')!.group.parent).toBeNull(); // a ring tile's water is not drawn

    streamer.update(middleOf(20, 20));
    await flush();
    expect(middle.group.parent).toBeNull();
    expect(middle.dispose).toHaveBeenCalledTimes(1);
    streamer.dispose();
    expect(gpuBytes()).toBe(0);
  });

  it('unloads what goes out of range: ground disposed, textures and objects given back, nothing asked twice', async () => {
    const { store, streamer, scene, objects, groups, textures } = setup();
    streamer.update(middleOf(10, 10));
    await flush();
    const disposed = vi.spyOn(TerrainTile.prototype, 'dispose');

    streamer.update(middleOf(12, 10));
    await flush();

    const now = tilesInRange({ x: 12, y: 10 }, 1, [30, 30]);
    const kept = new Set([...now.visible, ...now.preload]);
    const before = tilesInRange({ x: 10, y: 10 }, 1, [30, 30]);
    const dropped = [...before.visible, ...before.preload].filter((key) => !kept.has(key));
    expect(dropped).toHaveLength(10); // columns 8 and 9

    expect(disposed).toHaveBeenCalledTimes(10);
    expect(new Set(objects.releaseTile.mock.calls.map(([key]) => key))).toEqual(new Set(dropped));
    for (const key of dropped) expect(groups.get(key)!.parent).toBeNull();
    expect(textures.release).toHaveBeenCalledTimes(10);
    expect(new Set(streamer.loaded())).toEqual(kept);

    const asked = requested(store);
    expect(asked).toHaveLength(25 + 10);
    expect(new Set(asked).size).toBe(35);
    expect(scene.children.length).toBe(9 * 2); // the ring is loaded, not drawn
    disposed.mockRestore();
  });

  it('drops a tile that went out of range before its download finished, once it arrives', async () => {
    const { streamer, scene, objects, release, textures } = setup({ held: ['8_10'] });
    streamer.update(middleOf(10, 10));
    await flush();
    streamer.update(middleOf(13, 10));
    await flush();
    const before = scene.children.length;

    release('8_10');
    await flush();

    expect(scene.children.length).toBe(before);
    expect(streamer.loaded()).not.toContain('8_10');
    expect(objects.place.mock.calls.some(([t]) => t.x === 8 && t.y === 10)).toBe(false);
    // the 14 tiles dropped that had arrived released their texture; 8_10 never acquired one
    expect(textures.acquire.mock.calls.length - textures.release.mock.calls.length).toBe(25);
  });

  it('gives back every tile, texture and GPU byte on dispose', async () => {
    const { streamer, scene, objects, textures, gpuBytes } = setup({ missing: ['10_10'] });
    streamer.update(middleOf(10, 10));
    await flush();
    expect(gpuBytes()).toBeGreaterThan(0);

    streamer.dispose();

    expect(scene.children).toHaveLength(0);
    expect(streamer.loaded()).toEqual([]);
    expect(objects.releaseTile).toHaveBeenCalledTimes(24);
    expect(textures.release).toHaveBeenCalledTimes(textures.acquire.mock.calls.length);
    expect(gpuBytes()).toBe(0);
  });
});

/** The keys of the 5 x 5 round tile (x, y). */
function windowOf(x: number, y: number): string[] {
  const { visible, preload } = tilesInRange({ x, y }, 1, [30, 30]);
  return [...visible, ...preload];
}

describe('TileStreamer: parked tiles (2026-12-02, asset-cache)', () => {
  it('parks a tile that leaves range and puts it back without loading it again', async () => {
    const { store, streamer, scene, groups, objects } = setup({ parked: 25 });
    streamer.update(middleOf(5, 5));
    await flush();
    streamer.update(middleOf(9, 5));
    await flush();
    expect(streamer.parkedCount()).toBe(20); // columns 3 to 6
    expect(objects.releaseTile).not.toHaveBeenCalled();
    expect(groups.get('5_5')!.parent).toBeNull();

    streamer.update(middleOf(5, 5));
    await flush();

    const asked = requested(store);
    expect(new Set(asked).size).toBe(asked.length);
    expect(asked).toHaveLength(25 + 20);
    for (const key of tilesInRange({ x: 5, y: 5 }, 1, [30, 30]).visible) expect(groups.get(key)!.parent).toBe(scene);
    expect(scene.children).toHaveLength(9 * 2);
    expect(new Set(streamer.loaded())).toEqual(new Set(windowOf(5, 5)));
    expect(streamer.count()).toBe(25);
    expect(streamer.parkedCount()).toBe(20); // columns 8 to 11
  });

  it('keeps the old 3 x 3 after a teleport: the parked tiles farthest from where the player was go first', async () => {
    const { streamer, objects } = setup({ parked: 9 });
    streamer.update(middleOf(5, 5));
    await flush();

    streamer.update(middleOf(20, 5));
    await flush();

    const old3x3 = tilesInRange({ x: 5, y: 5 }, 1, [30, 30]).visible;
    const oldRing = tilesInRange({ x: 5, y: 5 }, 1, [30, 30]).preload;
    expect(new Set(objects.releaseTile.mock.calls.map(([key]) => key))).toEqual(new Set(oldRing));
    expect(streamer.parkedCount()).toBe(9);
    for (const key of old3x3) {
      const [x, y] = key.split('_').map(Number) as [number, number];
      expect(streamer.tileData(x, y)).not.toBeNull();
    }
    expect(new Set(streamer.loaded())).toEqual(new Set(windowOf(20, 5)));
  });

  it('unloads the tiles walked away from longest ago first', async () => {
    const { streamer, objects } = setup({ parked: 9 });
    for (const x of [5, 6, 7, 8]) {
      streamer.update(middleOf(x, 5));
      await flush();
    }
    // columns 3, 4 and 5 left range one after the other: column 3 and one tile of column 4 go
    const released = objects.releaseTile.mock.calls.map(([key]) => key);
    expect(released).toHaveLength(6);
    for (const y of [3, 4, 5, 6, 7]) expect(released).toContain(`3_${y}`);
    expect(released.filter((key) => key.startsWith('4_'))).toHaveLength(1);
    expect(streamer.parkedCount()).toBe(9);
  });

  it('shows a tile parked while downloading once it arrives and is wanted again', async () => {
    const { store, streamer, scene, groups, release } = setup({ parked: 25, held: ['5_5'] });
    streamer.update(middleOf(5, 5));
    await flush();
    streamer.update(middleOf(9, 5));
    await flush();
    streamer.update(middleOf(5, 5));
    await flush();

    release('5_5');
    await flush();

    expect(requested(store).filter((key) => key === '5_5')).toHaveLength(1);
    expect(groups.get('5_5')!.parent).toBe(scene);
    expect(streamer.loaded()).toContain('5_5');
    await expect(streamer.ready()).resolves.toBeUndefined();
  });

  it('parks nothing with the default deps', async () => {
    const { streamer, objects } = setup();
    streamer.update(middleOf(5, 5));
    await flush();
    streamer.update(middleOf(9, 5));
    await flush();
    expect(streamer.parkedCount()).toBe(0);
    expect(objects.releaseTile).toHaveBeenCalledTimes(20);
  });

  it('gives back the parked tiles too on dispose', async () => {
    const { streamer, scene, objects, textures, gpuBytes } = setup({ parked: 25 });
    streamer.update(middleOf(5, 5));
    await flush();
    streamer.update(middleOf(9, 5));
    await flush();

    streamer.dispose();

    expect(scene.children).toHaveLength(0);
    expect(streamer.parkedCount()).toBe(0);
    expect(objects.releaseTile).toHaveBeenCalledTimes(45);
    expect(textures.release).toHaveBeenCalledTimes(textures.acquire.mock.calls.length);
    expect(gpuBytes()).toBe(0);
  });
});

/** The light maps of the ground in `scene` (the drawn tiles'). */
function lightMaps(scene: Scene): DataTexture[] {
  const found = new Set<DataTexture>();
  scene.traverse((object) => {
    const material = (object as Mesh).material as ShaderMaterial | undefined;
    const value: unknown = material?.uniforms?.uLight?.value;
    if (value instanceof DataTexture) found.add(value);
  });
  return [...found];
}

describe('TileStreamer.restore: after a lost WebGL context (2026-12-07, render-fixes)', () => {
  it('downloads again the tiles whose light maps were uploaded, and lets the parked ones go', async () => {
    const { store, streamer, scene, overlay } = setup({ parked: 25 });
    streamer.update(middleOf(5, 5));
    await flush();
    streamer.update(middleOf(9, 5));
    await flush();
    expect(streamer.parkedCount()).toBe(20);
    // what three.js did when it drew them: uploaded, their pixels let go of
    const lights = lightMaps(scene);
    expect(lights).toHaveLength(9);
    for (const light of lights) light.onUpdate!(light);
    const before = store.tile.mock.calls.length;

    await streamer.restore();

    expect(streamer.parkedCount()).toBe(0);
    const again = requested(store).slice(before);
    expect(new Set(again)).toEqual(new Set(tilesInRange({ x: 9, y: 5 }, 1, [30, 30]).visible));
    for (const light of lights) expect(light.image.data).not.toBeNull();
    expect(lightMaps(scene)).toEqual(expect.arrayContaining(lights));
    expect(overlay.error).not.toHaveBeenCalled();
  });

  it('loads a tile anew when its file has other layers now, and says a download that fails; never rejects', async () => {
    let downloads55 = 0;
    const tile = (x: number, y: number): WebTile => {
      const made = makeTile(x, y);
      if (x === 5 && y === 5 && ++downloads55 === 2) made.layers = [];
      return made;
    };
    const failing: string[] = [];
    const { streamer, scene, overlay } = setup({ tile, failing });
    streamer.update(middleOf(5, 5));
    await flush();
    for (const light of lightMaps(scene)) light.onUpdate!(light);
    failing.push('4_4');

    await expect(streamer.restore()).resolves.toBeUndefined();
    await flush();

    expect(downloads55).toBe(3);
    expect(streamer.loaded()).toContain('5_5');
    expect(overlay.error.mock.calls.map(([m]) => m)).toEqual(expect.arrayContaining([
      expect.stringMatching(/^tile 4_4: not downloaded again after the lost WebGL context/),
    ]));
    // every drawn tile has its light maps, the one loaded anew too, except the one that could not be had (flat ground)
    for (const light of lightMaps(scene)) expect(light.image.data).not.toBeNull();
  });
});
