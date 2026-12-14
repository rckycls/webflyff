// The login kept across a page reload (2026-12-12, lag and reconnect batch 1): the browser reloads a phone's tab to save
// memory, or the player taps Reload, and the game comes back into the world by itself instead of at the login form.
//
// What is kept is the account, the password hash, the channel and the character: the hash is as good as the password for
// this game, so it is kept as little as it can be. Only in this tab's sessionStorage (gone with the tab); only while in
// the world or behind its drop box; for `KEPT_LOGIN_MS` from the last refresh; read back only when the page was reloaded
// (never on a fresh visit or a duplicated tab); removed at Log out, at Back to login and when the server refuses it.

import type { FlowClock } from './LoginFlow';
import { KEPT_LOGIN_MS } from './reconnect';
import type { KeptLogin } from './reconnect';

export const STORED_LOGIN_KEY = 'flyffweb.resume';
/** How often the time of the kept login is set again while the player is in the world. */
export const REFRESH_MS = 30_000;

export interface LoginKeeper {
  /** The player is in the world: keeps the login, refreshed until `pause` or `forget`. */
  hold(login: KeptLogin): void;
  /** The world dropped: the login stays as it is, and its time runs out. */
  pause(): void;
  /** Log out, Back to login or a refusal: nothing is kept. */
  forget(): void;
  /** The login to resume with, if this page is a reload that has one; anything else kept is removed. */
  resume(): KeptLogin | undefined;
}

export const NO_KEEPER: LoginKeeper = { hold: () => {}, pause: () => {}, forget: () => {}, resume: () => undefined };

/** What was stored, if it has the shape and is not older than `KEPT_LOGIN_MS`. */
function parse(text: string | null, now: number): KeptLogin | undefined {
  if (text === null) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null) return undefined;
  const { account, passwordHash, serverId, channelId, playerId, savedAt } = value as Record<string, unknown>;
  if (typeof account !== 'string' || account === '' || typeof passwordHash !== 'string' || !/^[0-9a-f]{32}$/.test(passwordHash)) return undefined;
  if (!Number.isInteger(serverId) || !Number.isInteger(channelId) || !Number.isInteger(playerId)) return undefined;
  if (typeof savedAt !== 'number' || !(now - savedAt >= 0 && now - savedAt <= KEPT_LOGIN_MS)) return undefined;
  return { account, passwordHash, serverId: serverId as number, channelId: channelId as number, playerId: playerId as number };
}

/**
 * The page's keeper. `reloaded`: this page is a reload (or the browser's own reload of a discarded tab). `view`, for
 * `pagehide`: the time is set once more as the page goes. `now` is the wall clock: the page's own (`systemClock.now`)
 * starts again at 0 with each page, so a time it gave says nothing to the reloaded one.
 */
export function loginKeeper(
  storage: Storage | null, clock: FlowClock, reloaded: boolean, view: Pick<Window, 'addEventListener'> | null = null,
  now: () => number = () => Date.now(),
): LoginKeeper {
  if (storage === null) return NO_KEEPER;
  let held: KeptLogin | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const write = (): void => {
    if (held === undefined) return;
    try {
      storage.setItem(STORED_LOGIN_KEY, JSON.stringify({ ...held, savedAt: now() }));
    } catch {
      // storage full or blocked: a reload goes to the login form
    }
  };
  const stop = (): void => {
    held = undefined;
    if (timer !== undefined) clock.clearTimeout(timer);
    timer = undefined;
  };
  const refresh = (): void => {
    timer = clock.setTimeout(() => {
      write();
      refresh();
    }, REFRESH_MS);
  };
  const forget = (): void => {
    stop();
    try {
      storage.removeItem(STORED_LOGIN_KEY);
    } catch {
      // blocked: nothing could have been stored either
    }
  };
  view?.addEventListener('pagehide', write);
  return {
    hold(login) {
      stop();
      held = { ...login };
      write();
      refresh();
    },
    pause() {
      write();
      stop();
    },
    forget,
    resume() {
      let login: KeptLogin | undefined;
      try {
        login = reloaded ? parse(storage.getItem(STORED_LOGIN_KEY), now()) : undefined;
      } catch {
        login = undefined;
      }
      if (login === undefined) forget();
      return login;
    },
  };
}

/** Whether this page is a reload, the player's or the browser's (a discarded tab): not a fresh visit, not a new tab. */
export function pageWasReloaded(view: Window, doc: Document): boolean {
  if ((doc as Document & { wasDiscarded?: boolean }).wasDiscarded === true) return true;
  const entry = view.performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  return entry?.type === 'reload';
}
