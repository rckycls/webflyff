// custom (owner 2026-12-30): the day and night's sky (world/sky.ts).
import { describe, expect, it } from 'vitest';
import { Scene, Texture } from 'three';
import type { BufferAttribute, Mesh, Object3D, ShaderMaterial } from 'three';
import { checkerTexture } from '../src/assets/placeholder';
import { SKY_KEYS, createSky } from '../src/world/sky';

const NAMES = ['sky side', 'sky top', 'sky sun', 'sky moon'];

/** A texture cache that gives a new Texture for each key and writes down what it was asked. */
function fakeCache(options: { pending?: boolean; reject?: string; checker?: string } = {}) {
  const acquired: string[] = [];
  const released: string[] = [];
  const waiting: (() => void)[] = [];
  return {
    acquired,
    released,
    /** Lets the pictures of a `pending` cache arrive. */
    arrive: () => waiting.splice(0).forEach((resolve) => resolve()),
    acquire(key: string | null): Promise<Texture> {
      acquired.push(key!);
      if (key === options.reject) return Promise.reject(new Error('no such picture'));
      const texture = key === options.checker ? checkerTexture() : new Texture();
      if (options.pending !== true) return Promise.resolve(texture);
      return new Promise((resolve) => waiting.push(() => resolve(texture)));
    },
    release(key: string | null): void {
      released.push(key!);
    },
  };
}

/** Lets the promises of the cache run. */
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const all = (): boolean => true;
const part = (scene: Scene, name: string): Mesh => scene.getObjectByName(name) as Mesh;
const uniform = (scene: Scene, name: string, key: string): unknown => (part(scene, name).material as ShaderMaterial).uniforms[key]!.value;
/** The middle height of a part's corners. */
function height(scene: Scene, name: string): number {
  const position = part(scene, name).geometry.getAttribute('position') as BufferAttribute;
  let sum = 0;
  for (let i = 0; i < position.count; i++) sum += position.getY(i);
  return sum / position.count;
}

describe('createSky', () => {
  it('the eight pictures are the convert\'s sky keys', () => {
    expect(SKY_KEYS).toEqual([
      'textures/sky/skybox01.dds.ktx2', 'textures/sky/skybox02.dds.ktx2', 'textures/sky/skybox03.dds.ktx2',
      'textures/sky/cloud01.dds.ktx2', 'textures/sky/cloud02.dds.ktx2', 'textures/sky/cloud03.dds.ktx2',
      'textures/sky/moon.dds.ktx2', 'textures/sky/sundisk.bmp.ktx2',
    ]);
  });

  it('a package without one of the pictures has no sky: nothing added, nothing asked for', () => {
    const scene = new Scene(), cache = fakeCache();

    expect(createSky(scene, cache, (key) => key !== 'textures/sky/cloud02.dds.ktx2', 400)).toBeNull();
    expect(scene.children).toEqual([]);
    expect(cache.acquired).toEqual([]);
  });

  it('adds the side, the top, the sun and the moon, and asks for each picture once', async () => {
    const scene = new Scene(), cache = fakeCache();
    const sky = createSky(scene, cache, all, 400)!;
    await settled();
    sky.update({ x: 0, y: 0, z: 0 }, 0);

    for (const name of NAMES) expect(scene.getObjectByName(name), name).toBeDefined();
    expect([...cache.acquired].sort()).toEqual([...SKY_KEYS].sort());
    expect(scene.getObjectByName('sky')!.visible).toBe(true);
  });

  it('is drawn before everything, never hidden by depth, never fogged, never culled', () => {
    const scene = new Scene();
    createSky(scene, fakeCache(), all, 400);

    for (const name of NAMES) {
      const mesh = part(scene, name), material = mesh.material as ShaderMaterial;
      expect(material.depthTest, name).toBe(false);
      expect(material.depthWrite, name).toBe(false);
      expect(material.fog, name).toBe(false);
      // in the opaque pass, which three.js draws first and in `renderOrder`: before the terrain (0) and its blended layers (-1000)
      expect(material.transparent, name).toBe(false);
      expect(mesh.frustumCulled, name).toBe(false);
      expect(mesh.renderOrder, name).toBeLessThan(-1000);
    }
    const order = NAMES.map((name) => part(scene, name).renderOrder);
    expect(order[0]).toBeLessThan(order[1]!); // the side, then the clouds on the top,
    expect(order[1]).toBeLessThan(order[2]!); // then the sun or the moon
  });

  it('shows the sun by day and the moon by night, each high in the sky at its middle', () => {
    const scene = new Scene();
    const sky = createSky(scene, fakeCache(), all, 400)!;

    sky.setTime({ hour: 12, minute: 30 });
    expect([part(scene, 'sky sun').visible, part(scene, 'sky moon').visible]).toEqual([true, false]);
    expect(height(scene, 'sky sun')).toBeGreaterThan(28); // of 30
    sky.setTime({ hour: 0, minute: 30 });
    expect([part(scene, 'sky sun').visible, part(scene, 'sky moon').visible]).toEqual([false, true]);
    expect(height(scene, 'sky moon')).toBeGreaterThan(28);
    sky.setTime({ hour: 18, minute: 30 });
    expect([part(scene, 'sky sun').visible, part(scene, 'sky moon').visible]).toEqual([false, false]);
  });

  it('mixes two pictures by the hour\'s share, the same on the side and on the top', async () => {
    const scene = new Scene(), cache = fakeCache();
    const sky = createSky(scene, cache, all, 400)!;
    await settled();

    sky.setTime({ hour: 18, minute: 0 });
    for (const name of ['sky side', 'sky top']) expect(uniform(scene, name, 'uShare'), name).toBeCloseTo(60 / 119, 6);
    // day into sunset: the first and second of the three pictures
    expect(uniform(scene, 'sky side', 'uFrom')).not.toBe(uniform(scene, 'sky side', 'uTo'));

    sky.setTime({ hour: 3, minute: 0 });
    expect(uniform(scene, 'sky side', 'uShare')).toBe(0);
    expect(uniform(scene, 'sky side', 'uFrom')).toBe(uniform(scene, 'sky side', 'uTo'));
  });

  it('goes with the camera, and its clouds move by the clock', () => {
    const scene = new Scene();
    const sky = createSky(scene, fakeCache(), all, 400)!;

    sky.update({ x: 5, y: 6, z: 7 }, 10);

    expect(scene.getObjectByName('sky')!.position.toArray()).toEqual([5, 6, 7]);
    const offset = uniform(scene, 'sky top', 'uOffset') as { x: number; y: number };
    expect(offset.x).toBeCloseTo(0.12, 6);
    expect(offset.y).toBeCloseTo(0.12, 6);
  });

  it('fits inside the far plane, however near that is', () => {
    const scene = new Scene();
    createSky(scene, fakeCache(), all, 100);
    const root = scene.getObjectByName('sky')!;

    // the source's furthest corner is the side's top: 110 out and 150 up
    expect(root.scale.x * Math.hypot(110, 150)).toBeLessThan(100);
    expect(root.scale.x * 110).toBeLessThan(100);
    expect(root.scale.toArray()).toEqual([root.scale.x, root.scale.x, root.scale.x]);
  });

  it('dispose takes it out of the scene and lets go of each picture once', async () => {
    const scene = new Scene(), cache = fakeCache();
    const sky = createSky(scene, cache, all, 400)!;
    await settled();

    sky.dispose();

    expect(scene.children).toEqual([]);
    expect([...cache.released].sort()).toEqual([...SKY_KEYS].sort());
  });

  it('disposed before its pictures arrive: nothing comes back, and each picture is still let go of', async () => {
    const scene = new Scene(), cache = fakeCache({ pending: true });
    const sky = createSky(scene, cache, all, 400)!;
    const root: Object3D = scene.getObjectByName('sky')!;
    expect(root.visible).toBe(false); // nothing to draw yet

    sky.dispose();
    cache.arrive();
    await settled();
    sky.update({ x: 0, y: 0, z: 0 }, 0);

    expect(scene.children).toEqual([]);
    expect(root.visible).toBe(false);
    expect([...cache.released].sort()).toEqual([...SKY_KEYS].sort());
  });

  it('a picture that cannot be had: no sky on screen, nothing thrown, and dispose still lets go', async () => {
    const scene = new Scene(), cache = fakeCache({ reject: 'textures/sky/moon.dds.ktx2' });
    const sky = createSky(scene, cache, all, 400)!;
    await settled();
    sky.setTime({ hour: 21, minute: 0 });
    sky.update({ x: 0, y: 0, z: 0 }, 0);

    expect(scene.getObjectByName('sky')!.visible).toBe(false);
    sky.dispose();
    expect([...cache.released].sort()).toEqual([...SKY_KEYS].sort());
  });

  it('a picture that shows the checkerboard (its download failed): no sky on screen while it does', async () => {
    const scene = new Scene(), cache = fakeCache({ checker: 'textures/sky/skybox03.dds.ktx2' });
    const sky = createSky(scene, cache, all, 400)!;
    await settled();
    sky.update({ x: 0, y: 0, z: 0 }, 0);

    expect(scene.getObjectByName('sky')!.visible).toBe(false);
  });
});
