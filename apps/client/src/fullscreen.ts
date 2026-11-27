// custom (owner 2026-11-27: "can we do a full screen button?"): the game's page in the browser's full screen, by the
// player's own press only. Neuz has nothing of it (its full screen is a start-up setting); the owner's earlier rule
// stands: no log-in or Enter tap asks for it (landscape.ts).
//
// - The whole page goes full screen (`<html>`): the turned frame of an upright phone (turn/turnedFrame.ts), the tooltips
//   and the floating keyboard, all under `<body>`, come with it.
// - A PC holds the Esc key while in full screen (Keyboard Lock, Chrome and Edge): Esc is the game's key (it clears the
//   target, closes a window, opens the Start menu: hud/escape.ts), and a plain press would leave full screen first. The
//   browser then says "Press and hold Esc to exit full screen". A browser without Keyboard Lock leaves at the first Esc.
// - A phone in full screen asks for the landscape lock, which Android grants only there: the screen turns for real.
// - iPhone Safari has no full screen for a page (only for a video): `canFullscreen` says no. There the button tells how
//   to add the game to the Home Screen (`needsHomeScreen`), whose app opens without Safari's bars (play/app/). iPad
//   Safari has the `webkit` names. In the Home Screen app (`isHomeScreenApp`), any phone's, the button is not shown.

/** The full screen API with Safari's older `webkit` names, which TypeScript's DOM types leave out. */
interface WebkitDocument {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}
interface WebkitElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}
/** `navigator.keyboard` where the browser has Keyboard Lock (Chrome, Edge). */
interface KeyboardLockNavigator {
  keyboard?: { lock?: (keys?: string[]) => Promise<void>; unlock?: () => void };
}
/** `screen.orientation` as the browsers that have `lock` give it (as landscape.ts). */
interface LockableOrientation {
  lock?: (orientation: 'landscape') => Promise<void>;
}

/** Whether this browser can put the page in full screen (not iPhone Safari, not a frame that is not allowed it). */
export function canFullscreen(doc: Document): boolean {
  const webkit = doc as Document & WebkitDocument;
  const element = doc.documentElement as HTMLElement & WebkitElement;
  if (typeof element.requestFullscreen === 'function' && doc.fullscreenEnabled === true) return true;
  return typeof element.webkitRequestFullscreen === 'function' && webkit.webkitFullscreenEnabled === true;
}

/**
 * Whether the page runs as an app opened from the Home Screen (play/app/manifest.webmanifest), which has no browser bars
 * already: iOS's `navigator.standalone`, or the manifest's display mode (Android: full screen).
 */
export function isHomeScreenApp(view: Window): boolean {
  if ((view.navigator as Navigator & { standalone?: boolean }).standalone === true) return true;
  return view.matchMedia?.('(display-mode: fullscreen), (display-mode: standalone)').matches === true;
}

/**
 * Whether only the Home Screen gives this browser a page without bars: an iPhone (every browser there is Safari's engine,
 * with no full screen for a page). iOS gives `navigator.standalone`; an iPad has the full screen (`canFullscreen`).
 */
export function needsHomeScreen(doc: Document): boolean {
  const view = doc.defaultView;
  if (view === null || canFullscreen(doc) || isHomeScreenApp(view)) return false;
  return 'standalone' in view.navigator || /iPhone|iPod/.test(view.navigator.userAgent);
}

/** Whether the page is in full screen now (the API's; a browser's own F11 full screen is not seen). */
export function isFullscreen(doc: Document): boolean {
  const webkit = doc as Document & WebkitDocument;
  return (doc.fullscreenElement ?? webkit.webkitFullscreenElement ?? null) !== null;
}

/**
 * Puts the page in full screen, or takes it out. On a PC (`touch` false) Esc is then held (above); on a touch screen the
 * landscape lock is asked for. A refusal of any of them (no user gesture, not allowed, not supported) is ignored: the
 * page stays as it was. Must run from the player's press, as browsers grant full screen to one only.
 */
export async function toggleFullscreen(doc: Document, touch: boolean): Promise<void> {
  const view = doc.defaultView;
  const webkit = doc as Document & WebkitDocument;
  if (isFullscreen(doc)) {
    try {
      await (doc.exitFullscreen?.() ?? webkit.webkitExitFullscreen?.());
    } catch {
      // already left (the browser's own Esc, or a lost focus): nothing to do
    }
    return;
  }
  const element = doc.documentElement as HTMLElement & WebkitElement;
  try {
    if (typeof element.requestFullscreen === 'function') await element.requestFullscreen({ navigationUI: 'hide' });
    else await element.webkitRequestFullscreen?.();
  } catch {
    return; // refused: the page stays as it was
  }
  if (!touch) {
    try {
      await (view?.navigator as (Navigator & KeyboardLockNavigator) | undefined)?.keyboard?.lock?.(['Escape']);
    } catch {
      // no Keyboard Lock: the first Esc leaves full screen, as in any page
    }
    return;
  }
  try {
    await (view?.screen.orientation as LockableOrientation | undefined)?.lock?.('landscape');
  } catch {
    // refused (an iPad, a desktop browser with touch): the turned frame and the cover still apply
  }
}

/** Calls `listener` whenever the page goes in or out of full screen (the button's look); the result stops it. */
export function watchFullscreen(doc: Document, listener: () => void): () => void {
  doc.addEventListener('fullscreenchange', listener);
  doc.addEventListener('webkitfullscreenchange', listener);
  return () => {
    doc.removeEventListener('fullscreenchange', listener);
    doc.removeEventListener('webkitfullscreenchange', listener);
  };
}
