// Starting the 3D side of a page: the renderer, then the services every scene draws with (the asset index, the loaders
// and the texture cache). The viewer and the game client both start this way; what each does next (a router of views,
// a world screen) is theirs. One renderer and canvas serve the whole page.

import { WebGLRenderer } from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { AssetStore } from './assets/AssetStore';
import { cacheBudgets } from './assets/cacheBudgets';
import type { CacheBudgets } from './assets/cacheBudgets';
import {
  TEXTURE_RETRY_DELAYS_MS, TextureCache, createKtx2Loader, createLoaders, loadGltf, renewingKtx2Load,
} from './assets/loaders';
import { ModelCache } from './assets/modelCache';
import { MotionCache } from './assets/motionCache';
import { ObjectModels } from './world/objectModels';
import { installContextLossHandlers, installShaderErrorHandler, markContextReleased } from './overlay/errorHandlers';
import { trackDrawingBuffer } from './overlay/gpuMemory';
import type { Overlay } from './overlay/Overlay';

const CLEAR_COLOR = 0x101418;
const MAX_PIXEL_RATIO = 2;
/**
 * 2026-11-27 (owner: fps drops): a touch screen's most. A phone's GPU drew a town crowd at its 2x with 4x antialiasing;
 * at 1.5x it fills 44% fewer pixels, a little softer.
 */
const MAX_TOUCH_PIXEL_RATIO = 1.5;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The renderer's settings: antialiased unless `options.antialias` is false (2026-11-28, graphics-presets: the Video page's
 * Anti-Aliasing, which a WebGL context cannot change once made), on the high-performance GPU.
 */
export function rendererParameters(options: { antialias?: boolean } = {}): { antialias: boolean; powerPreference: 'high-performance' } {
  return { antialias: options.antialias ?? true, powerPreference: 'high-performance' };
}

/**
 * The page's renderer, its canvas appended to `container`, sized to the window and following it. Whatever goes wrong
 * with it (a shader that does not compile, a lost context) ends up on `overlay`; a browser without WebGL throws.
 * 2026-11-28 (graphics-presets): `options.antialias`, see `rendererParameters`.
 */
export function createRenderer(container: HTMLElement, overlay: Overlay, options: { antialias?: boolean } = {}): WebGLRenderer {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer(rendererParameters(options));
  } catch (error) {
    throw new Error(`WebGL is not available: ${messageOf(error)}`, { cause: error });
  }
  installShaderErrorHandler(renderer, overlay);
  renderer.setPixelRatio(highestPixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(CLEAR_COLOR);
  installContextLossHandlers(renderer.domElement, overlay);
  container.append(renderer.domElement);
  // the canvas's own colour and depth buffers are GPU memory too, and they follow its size
  const countDrawingBuffer = trackDrawingBuffer(renderer.getContext(), overlay);
  countDrawingBuffer();
  drawingBufferCounters.set(renderer, countDrawingBuffer);
  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    countDrawingBuffer();
  });
  return renderer;
}

/** The pixel ratio the renderer draws at, at most: the screen's, at most 2, or 1.5 on a touch screen. */
function highestPixelRatio(): number {
  const touch = window.matchMedia?.('(pointer: coarse)').matches === true;
  return Math.min(window.devicePixelRatio, touch ? MAX_TOUCH_PIXEL_RATIO : MAX_PIXEL_RATIO);
}

/** `createRenderer`'s count of the canvas's buffers, for `setRenderScale`. */
const drawingBufferCounters = new WeakMap<WebGLRenderer, () => void>();

/**
 * 2026-11-27 (display-options, custom): the game's Video page's Resolution: the renderer at `scale` of its highest pixel
 * ratio (1, 0.75 or 0.5), at once and with no reload (antialiasing, which only a new context could change, stays). The
 * canvas keeps its size on the page; its buffers shrink and are stretched over it. The HTML windows are not drawn by it
 * (their 3D portraits, drawn at the renderer's ratio, are). The same ratio again does nothing.
 */
export function setRenderScale(renderer: WebGLRenderer, scale: number): void {
  const ratio = highestPixelRatio() * Math.min(1, Math.max(0.25, scale));
  if (ratio === renderer.getPixelRatio()) return;
  renderer.setPixelRatio(ratio);
  drawingBufferCounters.get(renderer)?.();
}

/**
 * Lets the page's renderer go on purpose, for a page that is being thrown away: its loss is first marked as the page's
 * own (`markContextReleased`, which the context-loss handlers then do not say); then the renderer lets go of its GPU
 * objects and its listeners and stops its animation loop (`dispose`, three's `WebGLRenderer.dispose`); then the WebGL
 * context itself goes (`WEBGL_lose_context.loseContext()`), so that the browser frees what it holds now rather than when
 * it collects the page. (WebKit on Windows keeps a closed page's: a run of world pages in one browser loses a later
 * page's context.) The renderer draws nothing after.
 */
export function releaseRenderer(renderer: Pick<WebGLRenderer, 'domElement' | 'dispose' | 'getContext'>): void {
  markContextReleased(renderer.domElement);
  renderer.dispose();
  renderer.getContext().getExtension('WEBGL_lose_context')?.loseContext();
}

/** What every scene draws with. The renderer and the services belong to the page: scenes borrow them. */
export interface SceneServices {
  renderer: WebGLRenderer;
  store: AssetStore;
  loaders: { gltf: GLTFLoader; ktx2: KTX2Loader };
  textures: TextureCache;
  overlay: Overlay;
  /** 2026-12-02 (asset-cache): how much the page's caches keep of what nobody uses (none without it). */
  budgets?: CacheBudgets;
  /** 2026-12-02 (asset-cache): the world objects' models, shared by every stage (each stage its own without it). */
  objectModels?: ObjectModels;
  /** 2026-12-02 (asset-cache): the mover models (`loadModelCopy`), shared by every view (each loads its own without it). */
  models?: ModelCache;
  /** 2026-12-02 (asset-cache): the motions, shared by every mover (each loads its own without it). */
  motions?: MotionCache;
}

/**
 * Fetches the asset index (`<assetBase>index.json`, `/assets/` by default), or takes the page's (`store`), and makes the
 * loaders and the texture cache that go with `renderer`. Rejects when the index cannot be had.
 * 2026-12-02 (asset-cache): the caches keep what nobody uses up to this device's caps (`cacheBudgets`).
 * 2026-12-07 (render-fixes): a texture that fails to load is tried again later (`TEXTURE_RETRY_DELAYS_MS`), and one the
 * Basis workers could not transcode renews them (`renewingKtx2Load`; the phones' pink and black boards).
 */
export async function loadSceneServices(
  renderer: WebGLRenderer,
  overlay: Overlay,
  assetBase?: string,
  existing?: AssetStore,
): Promise<SceneServices> {
  const store = existing ?? await AssetStore.load(assetBase);
  const loaders = createLoaders(renderer);
  const budgets = cacheBudgets();
  const loadTexture = renewingKtx2Load(loaders, () => (renderer.getContext().isContextLost() ? null : createKtx2Loader(renderer)));
  const textures = new TextureCache(store, loadTexture, overlay, budgets.textureBytes, TEXTURE_RETRY_DELAYS_MS);
  const objectModels = new ObjectModels(store, loaders, textures, overlay, budgets.objectModelBytes);
  const loadModel = (key: string) => loadGltf(store, loaders.gltf, key);
  const models = new ModelCache(loadModel, budgets.moverModelBytes, budgets.moverModels);
  const motions = new MotionCache(loadModel, budgets.motions);
  return { renderer, store, loaders, textures, overlay, budgets, objectModels, models, motions };
}

/**
 * 2026-12-07 (render-fixes): the page's part after a lost WebGL context came back (`ContextRecovery`): the idle world
 * models go, then the textures are loaded again (`TextureCache.restore`, which lets the idle ones go too). Geometry keeps
 * its CPU copy, so three.js uploads it again by itself. Draw nothing before it resolves. Never rejects.
 */
export function restoreServices(services: Pick<SceneServices, 'textures' | 'objectModels'>): Promise<void> {
  services.objectModels?.dropIdle();
  return services.textures.restore();
}
