// What the world screens of a page share: one renderer and overlay (one WebGL context a page), made by the first world
// screen and kept for the next ones, and the asset index, the loaders and the game data, loaded once a page. Each world
// screen puts the renderer's holder on screen and takes it off again. A page that is thrown away lets its WebGL context
// go as it goes (`releaseOnPageHide`).

import {
  ContextRecovery, Overlay, createRenderer, installGlobalErrorHandlers, loadSceneServices, releaseRenderer, restoreServices,
} from '@flyffweb/scene';
import type { SceneServices } from '@flyffweb/scene';
import type { WebGLRenderer } from 'three';
import { debugOverlayShownHere } from '../debugOverlay';
import { pageAssets, pageGameData } from '../pageAssets';
import type { GameData } from './gameData';
import { isTouchScreen, loadGameOptions } from './options/gameOptions';
import { pageHardware } from './options/hardware';
import { pageDiag } from '../diag/pageDiag';
import type { Hardware } from './options/hardware';

/** The page's renderer and overlay. */
export interface Page3d {
  /** Holds the canvas and the overlay; each world screen puts it on screen and takes it off again. */
  holder: HTMLElement;
  overlay: Overlay;
  renderer: WebGLRenderer;
  /** 2026-11-28 (graphics-presets): whether the renderer was made antialiased (the Video page's Anti-Aliasing then). */
  antialias: boolean;
  /**
   * The page let the renderer and its WebGL context go (`releaseRenderer`, as the page was thrown away): nothing is
   * drawn after, and nothing that fails for it is a fault to say.
   */
  released: boolean;
  /**
   * 2026-12-07 (render-fixes): brings the picture back after a lost WebGL context: the services load their textures again
   * (`sceneAssets`), the world screen its stage's tiles; draw the world only while it is `ready`.
   */
  recovery: ContextRecovery;
}

/** The browser cannot draw the world: WebGL is off or not supported (`createRenderer` threw). */
export class NoWebGLError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'NoWebGLError';
  }
}

/**
 * custom (owner 2026-12-15): what the player is told then, with what to do about it, a step a line. A PC's browser mostly
 * has it off after its graphics process crashed (until it is restarted) or by its setting; a phone's has no such setting.
 */
export function noWebGLText(touch: boolean): string {
  return [
    "Your browser isn't letting the game draw its 3D world. To fix it:",
    '1. Close the browser completely, then open it again.',
    touch
      ? '2. If you opened the game inside another app, such as Messenger or Facebook, open it in Chrome or Safari instead.'
      : '2. In Chrome or Edge, open Settings > System, turn on "Use graphics acceleration when available", then relaunch.',
    touch
      ? '3. Still not working? Update the browser, then restart your device.'
      : '3. Still not working? Update the browser and your graphics driver, then restart the PC.',
  ].join('\n');
}

let page: Page3d | undefined;
let assets: Promise<{ services: SceneServices; data: GameData }> | undefined;

/**
 * Whether the browser gives a WebGL 2 context, which three.js draws with. Asked of a canvas of its own (its context let
 * go at once) before the renderer is made, so that a browser without it is told so plainly, with no renderer error.
 */
function hasWebGL2(doc: Document): boolean {
  const gl = doc.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return gl !== null;
}

/**
 * 2026-11-28 (graphics-presets): whether the page's renderer is made antialiased: the kept Anti-Aliasing, or on a first
 * visit the device's first step's (a PC's Best Looking: on; a phone's Balanced: off).
 */
export function pageAntialias(
  storage: Pick<Storage, 'getItem'> | null, view: { matchMedia?: Window['matchMedia'] } | undefined, hardware?: Hardware,
): boolean {
  return loadGameOptions(storage, isTouchScreen(view), hardware).antiAliasing;
}

/** The page's local storage, or null where it is blocked. */
function storageOf(doc: Document): Storage | null {
  try { return doc.defaultView?.localStorage ?? null; } catch { return null; }
}

/**
 * Calls `release` once, when the page is thrown away: at a `pagehide` that is not persisted (a page closed, or left for
 * another). A page kept in the back/forward cache (`persisted`) keeps its context, to be shown again as it was.
 */
export function releaseOnPageHide(view: EventTarget, release: () => void): void {
  let done = false;
  view.addEventListener('pagehide', (event) => {
    if ((event as PageTransitionEvent).persisted || done) return;
    done = true;
    release();
  });
}

/**
 * The page's renderer and overlay; throws a `NoWebGLError` (and keeps nothing, to try again next time) without WebGL.
 * Made once a page, which lets the renderer and its WebGL context go as the page is thrown away (`releaseOnPageHide`,
 * `releaseRenderer`), so that the browser need not keep what the context holds until it collects the page.
 */
export function page3d(doc: Document): Page3d {
  if (page === undefined) {
    if (!hasWebGL2(doc)) throw new NoWebGLError('this browser gives no WebGL 2 context');
    const holder = doc.createElement('div');
    holder.className = 'world-view';
    // 2026-11-12: hidden on a build made for the players, unless the address has ?stats (debugOverlay.ts)
    const overlay = new Overlay(holder, { hidden: !debugOverlayShownHere(doc.defaultView?.location.search ?? '') });
    let renderer: WebGLRenderer;
    // 2026-11-28 (graphics-presets): the Video page's Anti-Aliasing, as kept (a reload applies a change)
    const antialias = pageAntialias(storageOf(doc), doc.defaultView ?? undefined, pageHardware(doc));
    try {
      renderer = createRenderer(holder, overlay, { antialias });
    } catch (error) {
      throw new NoWebGLError(error);
    }
    // whatever nothing catches still ends up on the overlay, as in the viewer
    installGlobalErrorHandlers(window, overlay);
    // 2026-12-25 (diagnostics): the errors and the frame times also go to the page's reporter, when it has one
    pageDiag()?.attach(overlay, renderer.domElement);
    const recovery = new ContextRecovery(renderer.domElement, overlay);
    page = { holder, overlay, renderer, antialias, released: false, recovery };
    releaseOnPageHide(window, releasePage3d);
  }
  return page;
}

/**
 * Lets the page's renderer and its WebGL context go (`releaseRenderer`), once: what a page that is thrown away does
 * (`releaseOnPageHide`). Nothing without a renderer, or once it has gone.
 */
function releasePage3d(): void {
  if (page === undefined || page.released) return;
  page.released = true;
  releaseRenderer(page.renderer);
}

/**
 * The asset index, the loaders and the game data, loaded once a page; a failure is forgotten, so the next entry tries
 * again. The index and the game data are the page's (`pageAssets`, `pageGameData`), shared with the lobby. Game files older than the game data reject with `loadGameData`'s `GameDataMissingError`.
 */
export function sceneAssets(p: Page3d): Promise<{ services: SceneServices; data: GameData }> {
  if (assets === undefined) {
    const loading = (async () => {
      const store = await pageAssets();
      const [services, data] = await Promise.all([loadSceneServices(p.renderer, p.overlay, undefined, store), pageGameData()]);
      // 2026-12-07 (render-fixes): the textures come again after a lost WebGL context (the page's, for good)
      p.recovery.add(() => restoreServices(services));
      return { services, data };
    })();
    assets = loading;
    loading.catch(() => {
      if (assets === loading) assets = undefined;
    });
  }
  return assets;
}
