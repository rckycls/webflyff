// The page's reporter (2026-12-25, diagnostics): `ClientDiag` with the browser's own parts: where a report goes, the
// run mark's events, the errors nothing else catches, and the device for the first report. Browser code.

import { isTouchScreen, loadGameOptions, FRAME_RATE_CAPS } from '../world/options/gameOptions';
import { pageHardware } from '../world/options/hardware';
import { ClientDiag, DIAG_PATH } from './clientDiag';
import type { DiagValue } from './clientDiag';
import { RunMark } from './runMark';

/** How often the run mark says the page is alive. */
export const BEAT_MS = 15_000;
/** The first report waits this long, so that it costs the page's loading nothing. */
export const START_DELAY_MS = 2_000;

let current: ClientDiag | undefined;

/** The page's reporter, once `installDiagnostics` made it. */
export function pageDiag(): ClientDiag | undefined {
  return current;
}

interface HighEntropy { model?: string; platformVersion?: string }
type Nav = Navigator & {
  deviceMemory?: number;
  connection?: { effectiveType?: string };
  userAgentData?: { getHighEntropyValues?(hints: string[]): Promise<HighEntropy> };
};

/** The phone's model and system version, where the browser tells (Chrome on Android); else nothing. */
async function modelOf(nav: Nav): Promise<HighEntropy> {
  try {
    return (await nav.userAgentData?.getHighEntropyValues?.(['model', 'platformVersion'])) ?? {};
  } catch {
    return {};
  }
}

/** Makes the page's reporter and starts it; `page` is the gateway connections' page id. Once a page. */
export function installDiagnostics(view: Window, doc: Document, page: string): ClientDiag {
  if (current !== undefined) return current;
  const nav = view.navigator as Nav;
  const storage = (() => { try { return view.localStorage; } catch { return null; } })();
  const touch = isTouchScreen(view);
  const hidden = (): boolean => doc.visibilityState === 'hidden';
  const video = (): { step: number | undefined; cap: number } => {
    const options = loadGameOptions(storage, touch, pageHardware(doc));
    return { step: options.graphics === 'custom' ? undefined : options.graphics, cap: FRAME_RATE_CAPS[options.frameRate] ?? 0 };
  };
  const diag = new ClientDiag({
    send(body) {
      // a beacon goes even as the page is left; where there is none, a request that outlives the page
      if (typeof nav.sendBeacon === 'function' && nav.sendBeacon(DIAG_PATH, body)) return;
      void view.fetch(DIAG_PATH, { method: 'POST', body, keepalive: true }).catch(() => {});
    },
    now: () => view.performance.now(),
    hidden,
    online: () => nav.onLine !== false,
    video,
  }, page.slice(0, 8));
  current = diag;

  const mark = new RunMark(storage, () => Date.now());
  const last = mark.begin(hidden());
  diag.onWorld = () => mark.enteredWorld();
  doc.addEventListener('visibilitychange', () => {
    mark.setHidden(hidden());
    diag.visibilityChanged();
  });
  view.addEventListener('pagehide', () => mark.end());
  view.addEventListener('pageshow', (event) => { if (event.persisted) mark.resume(); });
  view.setInterval(() => mark.beat(), BEAT_MS);
  // the lobby's errors too: the world page's own handlers come only with the first world (page3d.ts)
  view.addEventListener('error', (event) => diag.error(event.message || 'error'));
  view.addEventListener('unhandledrejection', (event) => {
    const reason: unknown = event.reason;
    diag.error(`unhandled rejection: ${reason instanceof Error ? reason.message : String(reason)}`);
  });

  view.setTimeout(() => {
    void modelOf(nav).then((more) => {
      const hardware = pageHardware(doc);
      const device: Record<string, DiagValue> = {
        gpu: hardware.gpu || undefined, weak: hardware.weak, cores: nav.hardwareConcurrency, mem: nav.deviceMemory,
        w: view.screen.width, h: view.screen.height, dpr: view.devicePixelRatio, touch,
        model: more.model || undefined, osv: more.platformVersion || undefined, net: nav.connection?.effectiveType,
        ...video(),
        ...last,
        discarded: (doc as Document & { wasDiscarded?: boolean }).wasDiscarded === true ? true : undefined,
      };
      diag.start(device);
    });
  }, START_DELAY_MS);
  return diag;
}
