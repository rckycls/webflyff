// The map of a world on screen: the scene with its light, sky and fog, the camera, and the terrain tiles and the objects
// they place, streamed in around a point (tileStreamer.ts, objects.ts). The viewer's world view and the game client's
// world screen both stand a character on it; where that character is, how it moves and where the camera looks from
// are theirs (`focus` and `setCamera`), and so is anything else they add to `scene`. The game client's movement rules
// also read the world from it (`ground`: the land of the tiles that are in and their objects' collision shapes,
// ground.ts and collision.ts), which the viewer never asks for.
//
// The light is the client's at noon (lighting.ts), or (2026-11-15 post-merge) an indoor world's own when asked for
// (`stageLight`: the housing rooms). The terrain is lit by its own shader in D3D's numbers (`TerrainLighting`); three.js
// lights do the models, in colour as D3D stores it (0 to 1, more for an overbright light; three.js' working colour space).
// Intensity pi undoes three's 1 / pi Lambert factor, so a light of level 1 gives the texture as it is, as in D3D.
// custom (owner 2026-12-08): `lightScale` dims that light and the sky and fog colour together (`dimLight`), for a world
// the game draws darker than its map (Dark Ivillis).
// custom (owner 2026-12-30): `setDayNight` changes the light, the sky and the fog colour of an open stage to a time of
// day (`hourLight`, `hourTint`), and back to what the stage opened with, and puts Neuz's sky behind the world while it
// has a time (sky.ts; a package without the sky's pictures keeps the flat colour). The stage does not pick the worlds
// that get it; the game client does.
//
// The sky and the fog are the manifest's `bgColor`, a D3DCOLOR (0xAARRGGBB), and the fog is linear from `fog.start` to
// `fog.end`; nothing past the fog's end can be seen, so the camera's far plane is there.
//
// 2026-11-19: the tiles' water and cloud sea (water.ts) come from the water catalog (`data/terrainWater.json`); a dist
// converted before it has none, and the world then shows no water. `render` steps their animation.

import { TERRAIN_WATER_KEY } from '@flyffweb/formats';
import type { Vec3, WebTerrainWater, WorldManifest } from '@flyffweb/formats';
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Texture,
  Vector2,
} from 'three';
import type { Material, Object3D, WebGLRenderer } from 'three';
import type { SceneServices } from '../boot';
import { TerrainLighting } from './TerrainTile';
import { CollisionShapes } from './collision';
import { tileLand } from './ground';
import type { Ground } from './ground';
import type { DayTime } from './dayNight';
import { d3dColor, dimLight, hourLight, hourTint, lightFactor, stageLight } from './lighting';
import type { WorldLightRgb } from './lighting';
import { ObjectPool } from './objects';
import { TileStreamer } from './tileStreamer';
import { WaterSurfaces } from './water';
import { ObjectModels } from './objectModels';
import { createDecorations } from './decorations';
import type { Decoration } from './decorations';
import { createFireworks } from './fireworks';
import type { Fireworks } from './fireworks';
import { createSky } from './sky';
import type { Sky } from './sky';
import { createSnowfall } from './snowfall';
import { winterTexture } from './winter';
import type { StageExtra } from './winter';

/** The client's field of view, pi / 4 at zoom level 0 (CWorld::Projection, World3D.cpp:64), and near plane (:51). */
const FOV_DEGREES = 45;
const NEAR = 0.5;
/** The far plane of a world whose fog does not end beyond the near plane (the fog's end is the far plane otherwise). */
const FAR = 1000;

const drawingSize = new Vector2();

function aspectOf(renderer: WebGLRenderer): number {
  const size = renderer.getSize(drawingSize);
  return size.y > 0 ? size.x / size.y : 1;
}

/**
 * The water catalog, or null when the dist has none or it cannot be read (the world then shows no water). Never
 * rejects: a world opens with or without its water.
 */
async function loadWaterCatalog(store: SceneServices['store']): Promise<WebTerrainWater | null> {
  try {
    if (store.url(TERRAIN_WATER_KEY) === null) return null;
    const catalog = await store.json<WebTerrainWater>(TERRAIN_WATER_KEY);
    return catalog !== null && typeof catalog === 'object' && Array.isArray(catalog.water) ? catalog : null;
  } catch {
    return null;
  }
}

/**
 * Puts `texture` on the GPU (`initTexture`). 2026-12-07 (render-fixes): one whose data is being loaded again after a lost
 * WebGL context throws there (three.js reads its first level); it is left to be uploaded at its first draw, once the data
 * is back (nothing is drawn before).
 */
export function uploadTexture(renderer: Pick<WebGLRenderer, 'initTexture'>, texture: Texture): void {
  try {
    renderer.initTexture(texture);
  } catch {
    // uploaded at its first draw
  }
}

/**
 * Puts every texture under `root` on the GPU (`initTexture`): the materials' own and their shader uniforms'. A ring tile
 * is not drawn (Piece 6 M5, part B), and its light maps and the mip levels of textures only it uses are let go of by
 * `onUpdate` once uploaded (TerrainTile, loaders): without this they stayed in the heap, tens of MB a lap in the soak.
 */
export function uploadTextures(renderer: Pick<WebGLRenderer, 'initTexture'>, root: Object3D): void {
  const seen = new Set<Texture>();
  const upload = (value: unknown): void => {
    if (!(value instanceof Texture) || seen.has(value)) return;
    seen.add(value);
    uploadTexture(renderer, value);
  };
  root.traverse((object) => {
    const { material } = object as Object3D & { material?: Material | Material[] };
    if (material === undefined) return;
    for (const m of Array.isArray(material) ? material : [material]) {
      for (const value of Object.values(m)) upload(value);
      const { uniforms } = m as Material & { uniforms?: Record<string, { value: unknown }> };
      if (uniforms !== undefined) for (const uniform of Object.values(uniforms)) upload(uniform.value);
    }
  });
}

export class WorldStage {
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  private readonly renderer: WebGLRenderer;
  /** The terrain's light, shared by every tile of the stage. */
  readonly lighting = new TerrainLighting();
  private readonly ambient: AmbientLight;
  private readonly sun: DirectionalLight;
  /** Custom (owner 2026-12-30): the light and the sky colour (red, green, blue as D3D stores them) the stage opened with. */
  private readonly openLight: WorldLightRgb;
  private readonly openSky: readonly [number, number, number];
  private readonly pool: ObjectPool;
  private readonly shapes: CollisionShapes;
  private readonly streamer: TileStreamer;
  private readonly water: WaterSurfaces;
  /** Custom (owner 2026-12-14): a winter stage's snowfall and decorations (`winter.ts`). */
  private readonly extras: StageExtra[] = [];
  /** A winter stage's own models (their textures snowy), else null. */
  private readonly winterModels: ObjectModels | null;
  private decorated = false;
  private snowfall: StageExtra | null = null;
  private flakes = 0;
  /** Custom (owner 2026-12-30): the day and night's sky while the stage has a time of day, and how to make it. */
  private sky: Sky | null = null;
  private readonly makeSky: () => Sky | null;
  /** Custom (owner 2026-12-30): the New Year's fireworks while they go up (fireworks.ts), and whether the stage is closed. */
  private fireworks: Fireworks | null = null;
  private closed = false;
  /** What `ground` gives, once asked for. */
  private world: Ground | undefined;

  /**
   * The stage of the world with the web name `world`, showing the tiles within `radius` of the focus (1: 3 x 3; the
   * ring outside them is loaded too). Rejects when the world's manifest cannot be had. `services` are borrowed, not
   * owned: `dispose` leaves them alone. 2026-11-15 (post-merge): `indoorLight` lights an indoor world with its own light
   * (`stageLight`), when its manifest carries it; else every world has the noon light.
   */
  static async open(world: string, services: SceneServices, radius: number, options: { indoorLight?: boolean; lightScale?: number; winter?: boolean } = {}): Promise<WorldStage> {
    // fetched beside the manifest, so it adds no wait; it never rejects
    const waterCatalog = loadWaterCatalog(services.store);
    const manifest = await services.store.manifest(world);
    if (manifest === null || typeof manifest !== 'object' || typeof manifest.name !== 'string' ||
      !Array.isArray(manifest.size) || manifest.size.length !== 2 || !manifest.size.every(n => Number.isInteger(n) && n > 0) ||
      !Number.isFinite(manifest.mpu) || manifest.mpu <= 0 || manifest.mapSize !== 128 ||
      !manifest.fog || ![manifest.fog.start, manifest.fog.end, manifest.fog.density, manifest.bgColor, manifest.ambient].every(Number.isFinite) ||
      !Array.isArray(manifest.terrainTextures) || !Array.isArray(manifest.models) ||
      !manifest.tiles || typeof manifest.tiles !== 'object' || Array.isArray(manifest.tiles)) {
      throw new Error(`Invalid world manifest: ${world}`);
    }
    return new WorldStage(world, manifest, services, radius, options.indoorLight === true, await waterCatalog, lightFactor(options.lightScale),
      options.winter === true);
  }

  private constructor(
    world: string,
    readonly manifest: WorldManifest,
    services: SceneServices,
    radius: number,
    indoorLight: boolean,
    waterCatalog: WebTerrainWater | null,
    lightScale = 1, // custom (owner 2026-12-08): the light, sky and fog dimmed (1: as they are)
    winter = false, // custom (owner 2026-12-14): snowy trees and ground (`winter.ts`)
  ) {
    const { renderer, store, loaders, textures, overlay } = services;
    this.renderer = renderer;
    this.makeSky = () => createSky(this.scene, textures, (key) => store.url(key) !== null, this.camera.far);
    this.camera = new PerspectiveCamera(FOV_DEGREES, aspectOf(renderer), NEAR, FAR);
    if (manifest.fog.end > NEAR) this.camera.far = manifest.fog.end;
    this.camera.updateProjectionMatrix();

    const [skyRed, skyGreen, skyBlue] = d3dColor(manifest.bgColor);
    this.openSky = [skyRed * lightScale, skyGreen * lightScale, skyBlue * lightScale];
    const sky = new Color().setRGB(...this.openSky, SRGBColorSpace);
    this.scene.background = sky;
    this.scene.fog = new Fog(sky, manifest.fog.start, manifest.fog.end);

    const light = dimLight(stageLight(manifest, indoorLight), lightScale);
    this.openLight = light;
    const lighting = this.lighting;
    lighting.ambient.set(...light.ambient);
    lighting.sunColor.set(...light.sunColor);
    lighting.sunDirection.set(...light.sunDirection);
    lighting.snow.value = winter ? 1 : 0;
    this.ambient = new AmbientLight(new Color().setRGB(...light.ambient, SRGBColorSpace), Math.PI);
    this.sun = new DirectionalLight(new Color().setRGB(...light.sunColor, SRGBColorSpace), Math.PI);
    this.sun.position.set(...light.sunDirection);
    this.scene.add(this.ambient, this.sun);

    // 2026-12-02 (asset-cache): the page's object models when it has them, kept over world changes
    // custom (owner 2026-12-14): a winter stage loads its own, so the page's kept models stay without snow
    this.winterModels = winter
      ? new ObjectModels(store, loaders, textures, overlay, 0, winterTexture((key) => store.url(key) !== null))
      : null;
    this.pool = new ObjectPool(store, loaders, textures, overlay, this.winterModels ?? services.objectModels);
    this.shapes = new CollisionShapes(store, manifest, overlay);
    this.water = new WaterSurfaces(waterCatalog, textures, (texture) => uploadTexture(this.renderer, texture));
    this.streamer = new TileStreamer(world, manifest, store, this.scene, {
      textures,
      objects: this.pool,
      shapes: this.shapes,
      overlay,
      lighting,
      water: this.water,
      radius,
      prepare: (object) => uploadTextures(this.renderer, object),
      // 2026-12-02 (asset-cache): tiles that leave range are kept, up to the page's cap
      parked: services.budgets?.tiles ?? 0,
    });
  }

  /** Streams the tiles around `at` (web coordinates): loads what came into range, unloads what left it. Cheap when nothing changed. */
  focus(at: Vec3): void {
    this.streamer.update(at);
  }

  /** From now on, the ring of tiles around the visible ones is downloaded too (`TileStreamer.startPreloading`). */
  startPreloading(): void {
    this.streamer.startPreloading();
  }

  /** The ground height at `at` (web coordinates; see `TileStreamer.heightAt`), or null while its tile has not arrived. */
  heightAt(at: Vec3): number | null {
    return this.streamer.heightAt(at);
  }

  /**
   * The world as the movement rules read it (`Ground`), in D3D x and z: the land of the tiles that are in (flat ground
   * has height 0) and the collision shapes of their objects. A tile's land counts only once its objects' shapes are
   * linked (`CollisionShapes.linked`): a mover on a bridge whose tile has just come in (a SETPOS onto it, or a mover
   * coming into view there) stays where it is, as on land not loaded, instead of falling through the deck (Ruling 45).
   * The first call starts the shapes' downloads: at once for the tiles already in, and with each tile after, which
   * `ready` then waits for too; they go with their tile. The viewer never asks, so it downloads none. The same object at
   * every call; its members are closures.
   */
  ground(): Ground {
    if (this.world === undefined) {
      const { streamer, shapes } = this;
      shapes.activate();
      this.world = {
        ...tileLand(this.manifest, (tx, tz) => (shapes.linked(tx, tz) ? streamer.tileData(tx, tz) : null)),
        objectsNear: (x, z, range) => shapes.objectsNear(x, z, range),
      };
    }
    return this.world;
  }

  /**
   * Resolves once the tiles of the last `focus` are on screen, ground and objects (and, once `ground` was asked for,
   * their collision shapes). Never rejects.
   */
  ready(): Promise<void> {
    return this.streamer.ready();
  }

  /** Looks from `position` at `target` (web coordinates), and picks the objects' level of detail for a camera at `position`. */
  setCamera(position: Vec3, target: Vec3): void {
    this.camera.position.set(...position);
    this.camera.lookAt(...target);
    this.pool.update(position);
  }

  /**
   * 2026-11-27 (display-options): how far the objects are drawn, the Video page's Object Range (`m_nObjectDistant`: 0
   * High, 1 Middle, 2 Low; `ObjectPool.setRange`), from the next `setCamera` on.
   */
  setObjectRange(level: number): void {
    this.pool.setRange(level);
  }

  /** Draws the stage with the page's renderer, at the aspect ratio the renderer's canvas has now. */
  render(): void {
    const aspect = aspectOf(this.renderer);
    if (aspect !== this.camera.aspect) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
    this.water.update(performance.now(), this.camera);
    for (const extra of this.extras) extra.update(this.camera.position, performance.now() / 1000);
    this.renderer.render(this.scene, this.camera);
  }

  /** 2026-11-20 (loading screen): the tiles of the last `focus` that are on screen as `ready` waits for them, of all of them. */
  progress(): { done: number; total: number } {
    return this.streamer.progress();
  }

  /** The tiles whose ground is on screen, and the models the objects use that are loaded. */
  counts(): { tiles: number; models: number } {
    return { tiles: this.streamer.count(), models: this.pool.modelCount() };
  }

  /** The tiles whose ground is on screen, as `"x_y"`. */
  loadedTiles(): string[] {
    return this.streamer.loaded();
  }

  /** 2026-11-19: the water and cloud meshes in the scene, by name (`water 13_6 list 0`, `cloud 13_6`), for the tests. */
  waterMeshes(): string[] {
    const names: string[] = [];
    this.scene.traverse((object) => {
      if (/^(water|cloud) /.test(object.name)) names.push(object.name);
    });
    return names;
  }

  /**
   * 2026-12-07 (render-fixes): after a lost WebGL context came back, the tiles' light maps, downloaded again
   * (`TileStreamer.restore`; the parked tiles go). The textures are the page's (`restoreServices`). Draw nothing before
   * both resolve. Never rejects.
   */
  restore(): Promise<void> {
    return this.streamer.restore();
  }

  /**
   * Custom (owner 2026-12-30): the stage at `time` of day: the light of that hour (`hourLight`) on the terrain and the
   * models, and the sky and fog colour the stage opened with times that hour's share (`hourTint`). `null` puts back what
   * the stage opened with. Each call sets everything from the opening values, so the last one wins whatever came before.
   * The sun's direction never changes. For an outdoor stage in the plain noon light; the caller picks the worlds.
   * With a time the sky is there too, made at the first one (its pictures are asked for then, never before); `null`
   * takes it away.
   */
  setDayNight(time: DayTime | null): void {
    const light = time === null ? this.openLight : hourLight(time);
    const tint = time === null ? [1, 1, 1] as const : hourTint(time);
    this.lighting.ambient.set(...light.ambient);
    this.lighting.sunColor.set(...light.sunColor);
    this.ambient.color.setRGB(...light.ambient, SRGBColorSpace);
    this.sun.color.setRGB(...light.sunColor, SRGBColorSpace);
    const [red, green, blue] = this.openSky;
    const sky = this.scene.background as Color;
    sky.setRGB(red * tint[0], green * tint[1], blue * tint[2], SRGBColorSpace);
    (this.scene.fog as Fog).color.copy(sky);

    if (time === null) {
      if (this.sky === null) return;
      this.extras.splice(this.extras.indexOf(this.sky), 1);
      this.sky.dispose();
      this.sky = null;
      return;
    }
    if (this.sky === null) {
      this.sky = this.makeSky();
      if (this.sky !== null) this.extras.push(this.sky);
    }
    this.sky?.setTime(time);
  }

  /**
   * Custom (owner 2026-12-30): the New Year's fireworks in the sky: `share` of the shells go up (1: all of them); 0
   * takes them away. The caller picks the worlds and the time.
   */
  setFireworks(share: number): void {
    if (!(share > 0)) {
      if (this.fireworks === null) return;
      this.extras.splice(this.extras.indexOf(this.fireworks), 1);
      this.fireworks.dispose();
      this.fireworks = null;
      return;
    }
    if (this.closed) return;
    if (this.fireworks === null) this.extras.push((this.fireworks = createFireworks(this.scene, this.camera.far)));
    this.fireworks.setShare(share);
  }

  /** Custom (owner 2026-12-14): the decorations of a winter stage, once. */
  decorate(list: readonly Decoration[]): void {
    if (this.winterModels === null || this.decorated) return;
    this.decorated = true;
    this.extras.push(createDecorations(this.scene, list, this.winterModels, (at) => this.heightAt(at)));
  }

  /** Custom (owner 2026-12-14): the falling snow of a winter stage, of `flakes` flakes; 0 stops it. */
  setSnowfall(flakes: number): void {
    const count = this.winterModels === null ? 0 : flakes;
    if (count === this.flakes) return;
    this.flakes = count;
    if (this.snowfall !== null) {
      this.extras.splice(this.extras.indexOf(this.snowfall), 1);
      this.snowfall.dispose();
      this.snowfall = null;
    }
    if (count > 0) this.extras.push((this.snowfall = createSnowfall(this.scene, count)));
  }

  /** Gives back the tiles, the objects' models and their textures. Whatever was added to `scene` is the caller's to remove. */
  dispose(): void {
    for (const extra of this.extras.splice(0)) extra.dispose();
    this.sky = null;
    this.fireworks = null;
    this.closed = true;
    this.streamer.dispose();
    this.water.dispose();
    this.shapes.dispose();
    this.pool.dispose();
    this.sun.dispose();
    this.ambient.dispose();
  }
}
