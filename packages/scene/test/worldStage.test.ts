import { MAP_SIZE } from '@flyffweb/formats';
import type { Vec3, WorldManifest } from '@flyffweb/formats';
import {
  AmbientLight, BoxGeometry, Color, DataTexture, DirectionalLight, Fog, Group, Mesh, MeshBasicMaterial, SRGBColorSpace,
  ShaderMaterial, Texture, Vector2, Vector3,
} from 'three';
import type { Object3D, PerspectiveCamera, Scene } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { SceneServices } from '../src/boot';
import { FIREWORK_SHELLS } from '../src/world/fireworks';
import { hourLight } from '../src/world/lighting';
import { SKY_KEYS } from '../src/world/sky';
import { WorldStage, uploadTextures } from '../src/world/WorldStage';

describe('uploadTextures (Piece 6 M5, part B: a ring tile, never drawn, still lets go of its CPU copies)', () => {
  it('puts every texture under the object on the GPU: the materials’ maps and the shader uniforms, each once', () => {
    const map = new Texture();
    const light = new DataTexture(new Uint8Array(4), 1, 1);
    const layer = new Texture();
    const root = new Group();
    root.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map })));
    root.add(new Mesh(new BoxGeometry(), [new MeshBasicMaterial({ map }), new MeshBasicMaterial()]));
    root.add(new Mesh(new BoxGeometry(), new ShaderMaterial({ uniforms: { layer: { value: layer }, light: { value: light }, alpha: { value: 1 } } })));
    const renderer = { initTexture: vi.fn((_texture: Texture) => {}) };

    uploadTextures(renderer, root);

    expect(new Set(renderer.initTexture.mock.calls.map(([t]) => t))).toEqual(new Set([map, light, layer]));
    expect(renderer.initTexture).toHaveBeenCalledTimes(3);
  });
});

/** Madrigal's meters per unit: a tile is 512 m across. */
const MPU = 4;
const TILE_METERS = MAP_SIZE * MPU;

function makeManifest(fog = { start: 70, end: 400, density: 0 }): WorldManifest {
  return {
    name: 'WdTest',
    size: [30, 30],
    mpu: MPU,
    mapSize: 128,
    ambient: 0,
    bgColor: 0xff336699,
    fog,
    camera: { position: [0, 0, 0], angle: 0, angleX: 0 },
    terrainTextures: [],
    models: [],
    tiles: {},
  };
}

/** The middle of tile (x, y), in web coordinates. */
function middleOf(x: number, y: number): Vec3 {
  return [(x + 0.5) * TILE_METERS, 0, -(y + 0.5) * TILE_METERS];
}

/** Services that can be had without a GPU: a renderer that only knows its size, a store with a world and no tiles. */
/** `known`: the keys the package has (2026-12-30, day and night: the sky's pictures); none by default. */
function fakeServices(manifest: () => Promise<WorldManifest>, known: readonly string[] = []) {
  const canvas = { x: 1280, y: 720 };
  const drawn: { aspect: number; scene: Scene; camera: PerspectiveCamera }[] = [];
  const renderer = {
    getSize: (target: Vector2) => target.set(canvas.x, canvas.y),
    render: (scene: Scene, camera: PerspectiveCamera) => drawn.push({ aspect: camera.aspect, scene, camera }),
  };
  const overlay = { error: vi.fn(), addGpuBytes: vi.fn() };
  const store = {
    manifest: vi.fn(manifest),
    tile: vi.fn(async () => null),
    bytes: vi.fn(),
    url: (key: string): string | null => (known.includes(key) ? `/assets/${key}` : null),
  };
  const textures = { acquire: vi.fn(async () => new Texture()), release: vi.fn() };
  const loaders = { gltf: { parseAsync: vi.fn() }, ktx2: {} };
  const services = { renderer, store, loaders, textures, overlay } as unknown as SceneServices;
  return { services, canvas, drawn, overlay, store, textures };
}

async function openStage(manifest = makeManifest(), radius = 1, known: readonly string[] = []) {
  const fake = fakeServices(async () => manifest, known);
  const stage = await WorldStage.open('wdtest', fake.services, radius);
  return { stage, ...fake };
}

describe('WorldStage.open', () => {
  it('rejects malformed manifests before creating world resources', async () => {
    for (const bad of [{}, { ...makeManifest(), size: [0, 30] }, { ...makeManifest(), mpu: 0 },
      { ...makeManifest(), mapSize: 0 }, { ...makeManifest(), terrainTextures: null }]) {
      const { services } = fakeServices(async () => bad as WorldManifest);
      await expect(WorldStage.open('wdtest', services, 1)).rejects.toThrow('Invalid world manifest');
    }
  });
  it('asks the store for the world by its web name and keeps its manifest', async () => {
    const manifest = makeManifest();
    const { stage, store } = await openStage(manifest);

    expect(store.manifest).toHaveBeenCalledWith('wdtest');
    expect(stage.manifest).toBe(manifest);
  });

  it('rejects when the manifest cannot be had', async () => {
    const { services } = fakeServices(() => Promise.reject(new Error('worlds/wdtest/manifest.json: 404')));

    await expect(WorldStage.open('wdtest', services, 1)).rejects.toThrow('worlds/wdtest/manifest.json: 404');
  });

  it('takes the sky and the fog from the manifest, and the far plane from the fog', async () => {
    const { stage } = await openStage(makeManifest({ start: 70, end: 400, density: 0 }));

    const sky = stage.scene.background as Color;
    expect(sky).toBeInstanceOf(Color);
    expect(sky.equals(new Color().setRGB(0x33 / 255, 0x66 / 255, 0x99 / 255, SRGBColorSpace))).toBe(true);
    const fog = stage.scene.fog as Fog;
    expect(fog).toBeInstanceOf(Fog);
    expect([fog.near, fog.far]).toEqual([70, 400]);
    expect(fog.color.equals(sky)).toBe(true);
    expect(stage.camera.far).toBe(400);
  });

  it('keeps the default far plane for a fog that ends before the near plane', async () => {
    const { stage } = await openStage(makeManifest({ start: 0, end: 0.1, density: 0 }));

    expect(stage.camera.far).toBe(1000);
  });

  it('lights the models with an ambient and a sun light of intensity pi', async () => {
    const { stage } = await openStage();

    const lights = stage.scene.children.filter(
      (child: Object3D) => child instanceof AmbientLight || child instanceof DirectionalLight,
    ) as (AmbientLight | DirectionalLight)[];
    expect(lights.map((light) => light.constructor)).toEqual([AmbientLight, DirectionalLight]);
    expect(lights.map((light) => light.intensity)).toEqual([Math.PI, Math.PI]);
  });
});

describe('WorldStage camera', () => {
  it('looks from the position at the target', async () => {
    const { stage } = await openStage();

    stage.setCamera([10, 20, 30], [10, 20, 0]);

    expect(stage.camera.position.toArray()).toEqual([10, 20, 30]);
    const direction = stage.camera.getWorldDirection(new Vector3());
    expect(direction.x).toBeCloseTo(0, 6);
    expect(direction.y).toBeCloseTo(0, 6);
    expect(direction.z).toBeCloseTo(-1, 6);
  });

  it('draws the scene with the camera, at the aspect ratio the canvas has when it draws', async () => {
    const { stage, canvas, drawn } = await openStage();

    stage.render();
    canvas.x = 800;
    canvas.y = 400;
    stage.render();
    canvas.y = 0;
    stage.render();

    expect(drawn.map((frame) => frame.aspect)).toEqual([1280 / 720, 2, 1]);
    expect(drawn.every((frame) => frame.scene === stage.scene && frame.camera === stage.camera)).toBe(true);
  });
});

describe('WorldStage tiles', () => {
  it('streams the tiles around the focus, and stands them on flat ground where the world has none', async () => {
    const { stage, overlay } = await openStage();
    const here = middleOf(5, 7);

    expect(stage.loadedTiles()).toEqual([]);
    expect(stage.progress()).toEqual({ done: 0, total: 0 });
    stage.focus(here);
    // the tile is asked for, not here yet
    expect(stage.heightAt(here)).toBeNull();
    expect(stage.progress()).toEqual({ done: 0, total: 9 }); // 2026-11-20 (loading screen)
    await stage.ready();
    expect(stage.progress()).toEqual({ done: 9, total: 9 });

    const visible = [];
    for (let y = 6; y <= 8; y++) for (let x = 4; x <= 6; x++) visible.push(`${x}_${y}`);
    expect(stage.loadedTiles()).toEqual(expect.arrayContaining(visible));
    expect(stage.counts()).toEqual({ tiles: stage.loadedTiles().length, models: 0 });
    expect(stage.heightAt(here)).toBe(0);
    expect(overlay.error).toHaveBeenCalledWith('tile 5_7: not in the world manifest; showing flat ground');
  });

  it('follows the focus: tiles that left the range go', async () => {
    const { stage } = await openStage(makeManifest(), 0);

    stage.focus(middleOf(5, 7));
    await stage.ready();
    expect(stage.loadedTiles()).toContain('5_7');
    stage.focus(middleOf(20, 20));
    await stage.ready();

    expect(stage.loadedTiles()).toContain('20_20');
    expect(stage.loadedTiles()).not.toContain('5_7');
  });

  it('gives its tiles back on dispose', async () => {
    const { stage } = await openStage();
    stage.focus(middleOf(5, 7));
    await stage.ready();
    expect(stage.scene.children.some((child) => child.name.startsWith('placeholder'))).toBe(true);

    stage.dispose();

    expect(stage.loadedTiles()).toEqual([]);
    expect(stage.scene.children.some((child) => child.name.startsWith('placeholder'))).toBe(false);
  });
});

// custom (owner 2026-12-30): day and night
describe('WorldStage.setDayNight', () => {
  const lightsOf = (stage: WorldStage) => ({
    ambient: stage.scene.children.find((c: Object3D) => c instanceof AmbientLight) as AmbientLight,
    sun: stage.scene.children.find((c: Object3D) => c instanceof DirectionalLight) as DirectionalLight,
  });
  const srgb = (rgb: readonly [number, number, number]) => new Color().setRGB(rgb[0], rgb[1], rgb[2], SRGBColorSpace);

  it('night dims the lights, the terrain, the background and the fog; null puts the opening ones back', async () => {
    const { stage } = await openStage();
    const { ambient, sun } = lightsOf(stage);
    const before = {
      ambient: ambient.color.clone(), sun: sun.color.clone(), sky: (stage.scene.background as Color).clone(),
      terrain: stage.lighting.ambient.clone(), terrainSun: stage.lighting.sunColor.clone(),
    };

    stage.setDayNight({ hour: 3, minute: 0 });
    const night = hourLight({ hour: 3, minute: 0 });
    expect(ambient.color.equals(srgb(night.ambient))).toBe(true);
    expect(sun.color.equals(srgb(night.sunColor))).toBe(true);
    expect(stage.lighting.ambient.toArray()).toEqual(night.ambient);
    expect(stage.lighting.sunColor.toArray()).toEqual(night.sunColor);
    const sky = stage.scene.background as Color;
    expect(sky.equals(srgb([(0x33 / 255) * 0.4, (0x66 / 255) * 0.4, (0x99 / 255) * 0.5]))).toBe(true);
    expect((stage.scene.fog as Fog).color.equals(sky)).toBe(true);

    stage.setDayNight({ hour: 21, minute: 0 }); // a second time: the second state, not a mix
    expect(sun.color.equals(srgb(hourLight({ hour: 21, minute: 0 }).sunColor))).toBe(true);

    stage.setDayNight(null);
    expect(ambient.color.equals(before.ambient)).toBe(true);
    expect(sun.color.equals(before.sun)).toBe(true);
    expect((stage.scene.background as Color).equals(before.sky)).toBe(true);
    expect((stage.scene.fog as Fog).color.equals(before.sky)).toBe(true);
    expect(stage.lighting.ambient.equals(before.terrain)).toBe(true);
    expect(stage.lighting.sunColor.equals(before.terrainSun)).toBe(true);
  });

  it('12:00 changes nothing', async () => {
    const { stage } = await openStage();
    const { ambient, sun } = lightsOf(stage);
    const before = { ambient: ambient.color.clone(), sun: sun.color.clone(), sky: (stage.scene.background as Color).clone() };

    stage.setDayNight({ hour: 12, minute: 0 });

    expect(ambient.color.equals(before.ambient)).toBe(true);
    expect(sun.color.equals(before.sun)).toBe(true);
    expect((stage.scene.background as Color).equals(before.sky)).toBe(true);
  });

  it('with the sky\'s pictures in the package: a time puts the sky in the scene, null takes it out again', async () => {
    const { stage, textures } = await openStage(makeManifest(), 1, SKY_KEYS);
    expect(stage.scene.getObjectByName('sky side')).toBeUndefined();
    expect(textures.acquire).not.toHaveBeenCalled(); // a stage that never gets a time never asks for them

    stage.setDayNight({ hour: 21, minute: 0 });
    stage.setDayNight({ hour: 21, minute: 1 }); // the next minute: the same sky, not a second one
    expect(stage.scene.getObjectByName('sky side')).toBeDefined();
    expect(textures.acquire).toHaveBeenCalledTimes(SKY_KEYS.length);
    // inside the far plane
    const root = stage.scene.getObjectByName('sky')!;
    expect(root.scale.x * Math.hypot(110, 150)).toBeLessThan(stage.camera.far);

    stage.setDayNight(null);
    expect(stage.scene.getObjectByName('sky')).toBeUndefined();
    expect(textures.release).toHaveBeenCalledTimes(SKY_KEYS.length);

    stage.setDayNight({ hour: 22, minute: 0 }); // Madrigal again after a dungeon
    expect(stage.scene.getObjectByName('sky side')).toBeDefined();
    stage.dispose();
    expect(textures.release).toHaveBeenCalledTimes(SKY_KEYS.length * 2);
  });

  it('without them: no sky and no picture asked for, and the light still follows the hour', async () => {
    const { stage, textures } = await openStage();

    stage.setDayNight({ hour: 21, minute: 0 });

    expect(stage.scene.getObjectByName('sky')).toBeUndefined();
    expect(textures.acquire).not.toHaveBeenCalled();
    expect(stage.lighting.sunColor.toArray()).toEqual(hourLight({ hour: 21, minute: 0 }).sunColor);
  });
});

// custom (owner 2026-12-30): the New Year's fireworks
describe('WorldStage.setFireworks', () => {
  const shells = (stage: WorldStage): number =>
    ((stage.scene.getObjectByName('fireworks') as Mesh).material as ShaderMaterial).uniforms.uShells!.value as number;

  it('a share puts the fireworks in the scene once, inside the far plane; another share changes how many go up', async () => {
    const { stage } = await openStage();
    expect(stage.scene.getObjectByName('fireworks')).toBeUndefined();

    stage.setFireworks(0.6);
    stage.setFireworks(1);

    expect(stage.scene.children.filter((c: Object3D) => c.name === 'fireworks')).toHaveLength(1);
    expect(shells(stage)).toBe(FIREWORK_SHELLS);
    const material = (stage.scene.getObjectByName('fireworks') as Mesh).material as ShaderMaterial;
    expect((material.uniforms.uRadius!.value as number) * 1.25).toBeLessThan(stage.camera.far);
  });

  it('0 takes them away, and they come back at the next share', async () => {
    const { stage } = await openStage();
    stage.setFireworks(1);

    stage.setFireworks(0);
    expect(stage.scene.getObjectByName('fireworks')).toBeUndefined();
    stage.setFireworks(0); // already gone
    expect(stage.scene.getObjectByName('fireworks')).toBeUndefined();

    stage.setFireworks(0.6);
    expect(shells(stage)).toBe(Math.round(FIREWORK_SHELLS * 0.6));
  });

  it('a closed stage has none, and makes none', async () => {
    const { stage } = await openStage();
    stage.setFireworks(1);

    stage.dispose();
    expect(stage.scene.getObjectByName('fireworks')).toBeUndefined();
    stage.setFireworks(1);
    expect(stage.scene.getObjectByName('fireworks')).toBeUndefined();
  });
});
