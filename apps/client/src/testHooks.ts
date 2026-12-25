// `window.__client`: what the Playwright tests (and a tester's console) use to look into the game client, as
// `window.__viewer` is for the viewer (apps/viewer/src/testHooks.ts). It is a registry: the hooks are there from the
// start, and the world screen registers what they answer from while it is open. Outside a world screen they throw
// (`ready` rejects) with "no world screen". `main.ts` installs them on the dev server and in a build made with
// `VITE_TEST_HOOKS=1` only, so a public build has no `window.__client`.

import type { Vec3 } from '@flyffweb/protocol';
import type { OverlaySnapshot, RendererCounts } from '@flyffweb/scene';
import type { SessionStats } from './world/WorldSession';

/** The session's counts of what its bundles held, and the overlay's errors. */
export interface ClientStats extends SessionStats {
  /** The latest errors the overlay lists, oldest first. */
  errors: string[];
}

/**
 * The Stats panel's numbers (Piece 6 M5), three.js' own counts of what it holds (`renderer.info`) and the map tiles the
 * stage has loaded: what the soak test compares from lap to lap.
 */
export interface ClientPerf extends OverlaySnapshot {
  renderer: RendererCounts;
  loadedTiles: string[];
  /**
   * When the world was first drawn, the character on screen (`ready()`): `performance.timeOrigin + performance.now()`
   * right after that frame, in ms since 1970, as Playwright's `request.timing().startTime`; null before. The first-load
   * budget counts what was asked for before it.
   */
  onScreenAt: number | null;
  /** 2026-11-28 (graphics-presets): the shader programs three.js holds now, by their cache keys. */
  shaders: string[];
}

/**
 * A mover in view: its object ID, its name, its position in the client's (D3D) coordinates, as the rules have it, its
 * HP (`m_nHitPoint`), and the rules' motion and state (`m_dwMotion`, the `MTI_*` set last without the weapon's set, and
 * `m_dwState`, the `OBJSTA_*` bits).
 */
export interface ClientMover {
  objectId: number;
  name: string;
  pos: Vec3;
  hp: number;
  motion: number;
  state: number;
  /** Piece 7 M5: the angle and pitch in degrees, and the state flag (`OBJSTAF_FLY` 8, `ACC` 16, `TURBO` 128). */
  angle: number;
  angleX: number;
  stateFlag: number;
  /** Piece 7 M5: the ride drawn (its item id), or null. */
  rideItemId: number | null;
}

/**
 * What the screen played of the fight since it opened, in order. A test reads these rather than the drawing: the damage
 * numbers are a layer over the canvas, which a readback of it never shows, and under a software renderer a frame can be
 * so slow that a number lives only two or three of them. Each has `step`, the rules steps the screen had run when it
 * was played, which orders the kinds against one another: a hit frame's spark is played in its step, a DAMAGE's number
 * in a frame after its message.
 */
export interface ClientPlayed {
  /** The damage numbers added (`CDamageNumMng::AddNumber`): the value, and whether the own player was hurt (its colours). */
  numbers: Array<{ value: number; ownHurt: boolean; step: number }>;
  /** The effects played (`CreateSfx`), by `XI_*` id. */
  effects: Array<{ xi: number; step: number }>;
  /** The swings other movers' MELEE_ATTACKs started (`OnMeleeAttack`): the attacker, and the motion it swings with. */
  swings: Array<{ attackerId: number; motion: number; step: number }>;
  /** The effects the page's audio was asked to play (`PLAYSND`), by sound id, and the tracks it started, by key (Piece 6 M2). */
  sounds: number[];
  music: string[];
}

/** The own character's numbers (`OwnState`): its HP, level, and the task bar's action point (null before the TASKBAR). */
export interface ClientOwn {
  hp: number;
  level: number;
  actionPoint: number | null;
}

export interface ClientHooks {
  /** Resolves once the world screen shows the world (its map around the player and the models in view); rejects if it ends first. */
  ready(): Promise<void>;
  movers(): ClientMover[];
  /** The own character's numbers, made as the JOIN enters the world; null before, or with no own mover in it. */
  own(): ClientOwn | null;
  stats(): ClientStats;
  /** The Stats panel's numbers, three.js' counts and the loaded tiles (`ClientPerf`). */
  perf(): ClientPerf;
  /** Where the chase camera looks from, in the client's (D3D) coordinates, as last drawn ([0, 0, 0] before). */
  camera(): Vec3;
  /** Stops the rules and holds every model at the first frame of its motion, for pictures. Drawing goes on. */
  pause(): void;
  /**
   * After `pause`: the next frame runs `steps` rules steps (the movers, their models, the effects and the damage numbers
   * with them), and this resolves once that frame is drawn. For a picture of a number or an effect at a known tick.
   * Rejects when the rules are not paused, the screen ends first, or `steps` is not a whole number from 0.
   */
  step(steps: number): Promise<void>;
  /** What the screen played of the fight so far (`ClientPlayed`). */
  played(): ClientPlayed;
  /**
   * Where the middle of the box of the mover `objectId` is on the drawing, as shares of its width and height from the top
   * left (where a tap lands on it); null if the mover is not drawn.
   */
  screenOf(objectId: number): [number, number] | null;
  /**
   * custom (owner 2026-12-15): Frozen Kebaras. How high the model of the mover `objectId` is as it is drawn now, in metres;
   * null when its model is not drawn.
   */
  drawnHeight?(objectId: number): number | null;
  /**
   * 2026-11-10: the name tags over the movers' heads, by object ID: the text drawn, and how opaque its mover's body is
   * (`bodyAlpha`: 1 whole, 0 not drawn, else an invisible player's blend).
   */
  tags(): Array<{ objectId: number; text: string | null; alpha: number; guild?: string | null }>;
  /**
   * 2026-11-10 (Summon Angel): the angels following their players: the player's object ID, the angel buff's item, its place
   * (D3D) and whether its model is drawn.
   */
  angels?(): Array<{ ownerId: number; itemId: number; pos: Vec3; drawn: boolean }>;
  /** 2026-11-15 (beauty shop): each player's hair style, hair colour (as held) and face, 0-based. */
  looks?(): Array<{ objectId: number; hairMesh: number; hairColor: number; headMesh: number }>;
  /** 2026-11-17 (shout bubble): the balloons over the heads: the speaker, the look asked for and whether the picture drew it. */
  bubbles?(): Array<{ objectId: number; kind: 'say' | 'shout'; picture: boolean }>;
  /**
   * 2026-11-17 (wing capes): the wing capes hung on the movers' backs: the mover, the cape's item, whether it is drawn (not
   * while flying), and the motion its wings play. 2026-11-26 (wing cape cards): its cards and their kind, its wisps and
   * the points they draw.
   */
  wingCapes?(): Array<{
    objectId: number; itemId: number; drawn: boolean; playing: 'idle' | 'flap' | 'stand' | 'walk' | null;
    glow: { count: number; mix: readonly number[] }; wisps: number; points: number;
  }>;
  /** 2026-12-21 (Bear Doll charm): each mover with one: its cards and kinds, the motes floating and the points they draw. */
  dollGlows?(): Array<{ objectId: number; glow: { count: number; mix: readonly number[] }; motes: number; points: number }>;
  /**
   * 2026-11-18 (ground mount): each player with the mount's buff: whether its wolf is drawn under it, and its run a step
   * (the rules' `body.speed`).
   */
  mounts?(): Array<{ objectId: number; drawn: boolean; speed: number }>;
  /**
   * custom (owner 2026-12-25, Photo Mode): whether it is open, whether a Capture is being made or saved, its switches, and
   * the camera's pose (`BackCamera`: the web heading in radians, `m_fRoty`, `m_fZoom`).
   */
  photo?(): {
    on: boolean; busy: boolean; options: { players: boolean; names: boolean; watermark: boolean };
    heading: number | null; rotY: number; zoom: number;
  };
  /** 2026-11-19 (water): the water and cloud meshes in the scene, by name (`water 13_6 list 0`, `cloud 13_6`). */
  water?(): string[];
  /**
   * 2026-11-27 (display-options): what the Video page sets, as drawn: the renderer's pixel ratio, the most movers a frame
   * draws and how many it left out, the camera's zoom (`m_fZoom`), the weapon glow effects playing.
   */
  display?(): { pixelRatio: number; drawnLimit: number; culled: number; zoom: number; glows: number; setGlows: number } | null;
  /**
   * Custom (owner 2026-12-02, char-anim-mail): the status window's face and the bag's body as animated
   * (render/livePortrait.ts): whether each holds a model now, and how many of its pictures were read back so far.
   */
  livePortraits?(): { face: { shown: boolean; pictures: number }; body: { shown: boolean; pictures: number } };
  /**
   * 2026-12-02 (asset-cache): resolves once the tiles round the last place the stage was told to look at are on screen
   * (`WorldStage.ready`); rejects without a stage. For the load-times test.
   */
  mapReady?(): Promise<void>;
  /** 2026-12-02 (asset-cache): the mover models asked for and how many of them are in (`MoverViews.progress`). */
  models?(): { done: number; total: number };
  /**
   * Custom (owner 2026-12-03, two-accounts-sync): the silent tone that keeps a hidden page's priority
   * (world/backgroundAwake.ts): never made, playing, or stopped; null where there is none (a phone, no Web Audio).
   */
  backgroundAwake?(): 'off' | 'running' | 'suspended' | null;
}

declare global {
  var __client: ClientHooks | undefined;
}

let world: ClientHooks | null = null;

/** The world screen calls this when it opens. The function it returns takes the hooks back, unless a newer screen registered since. */
export function registerWorld(hooks: ClientHooks): () => void {
  world = hooks;
  return () => {
    if (world === hooks) world = null;
  };
}

function current(): ClientHooks {
  if (world === null) throw new Error('no world screen');
  return world;
}

export function createClientHooks(): ClientHooks {
  return {
    ready: async () => current().ready(),
    movers: () => current().movers(),
    own: () => current().own(),
    stats: () => current().stats(),
    perf: () => current().perf(),
    camera: () => current().camera(),
    pause: () => current().pause(),
    step: async (steps) => current().step(steps),
    played: () => current().played(),
    screenOf: (objectId) => current().screenOf(objectId),
    drawnHeight: (objectId) => current().drawnHeight?.(objectId) ?? null, // custom (owner 2026-12-15): Frozen Kebaras
    tags: () => current().tags(),
    angels: () => current().angels?.() ?? [],
    looks: () => current().looks?.() ?? [], // 2026-11-15
    bubbles: () => current().bubbles?.() ?? [], // 2026-11-17
    wingCapes: () => current().wingCapes?.() ?? [], // 2026-11-17
    dollGlows: () => current().dollGlows?.() ?? [], // 2026-12-21
    mounts: () => current().mounts?.() ?? [], // 2026-11-18
    water: () => current().water?.() ?? [], // 2026-11-19
    // custom (owner 2026-12-25, Photo Mode)
    photo: () => {
      const photo = current().photo?.();
      if (photo === undefined) throw new Error('no stage');
      return photo;
    },
    display: () => current().display?.() ?? null, // 2026-11-27
    // custom (owner 2026-12-02, char-anim-mail)
    livePortraits: () => current().livePortraits?.() ?? { face: { shown: false, pictures: 0 }, body: { shown: false, pictures: 0 } },
    // 2026-12-02 (asset-cache)
    mapReady: async () => {
      const hooks = current();
      if (hooks.mapReady === undefined) throw new Error('no stage');
      return hooks.mapReady();
    },
    models: () => current().models?.() ?? { done: 0, total: 0 },
    backgroundAwake: () => current().backgroundAwake?.() ?? null, // custom (owner 2026-12-03, two-accounts-sync)
  };
}

export function installTestHooks(): ClientHooks {
  const hooks = createClientHooks();
  globalThis.__client = hooks;
  return hooks;
}
