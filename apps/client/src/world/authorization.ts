// A player's authorization (`CMover::m_dwAuthorization`, the letter ADD_OBJ sends) as Neuz reads it: what a game master
// is shown (the hits on its focus, `fx/combatEffects.ts`) and what is hidden from the others (the target bar of a game
// master, `hud/targetBar.ts`).

import { Authority, authorityLevel } from '@flyffweb/protocol';
import type { ChatCommand } from './hud/chatCommands';

/** `AUTH_GAMEMASTER` (`_Common/authorization.h:23`), the letter `'L'`. */
export const AUTH_GAMEMASTER = 0x4c;

/**
 * `IsAuthHigher( AUTH_GAMEMASTER )` (`Mover.h:1061`): `IsAuthorizationHigher` (`authorization.h:93-102`) compares the
 * ranks of `GetAuthorizationRank` (`:58-82`), and the letters for one it has no rank for. The ranks keep the letters'
 * order on each side of `'L'` (every letter it ranks below 50 is before `'L'`, every one from 50 is `'L'` or after), so
 * the authorization is a game master's when its letter is `'L'` or later.
 */
export function isGameMaster(authorization: number): boolean {
  return authorization >= AUTH_GAMEMASTER;
}

/**
 * `GetAuthorizationRank` (`authorization.h:58-82`) as this server's Neuz is built (`VersionCommon.h:208-212`): its VIP
 * letters rank with the players and its staff moderator under the game masters; -1 for a letter it has no rank for.
 * 2026-12-10 (custom, the owner's request): 'K', the staff moderator's letter, is the Event GM.
 */
const RANKS: ReadonlyMap<string, number> = new Map([
  ['D', 0], ['F', 10], ['1', 11], ['2', 12], ['3', 13], ['G', 20], ['H', 30], ['J', 40], ['K', 45], ['L', 50], ['M', 60],
  ['N', 70], ['O', 80], ['P', 90],
]);

/**
 * `IsAuthorizationHigher` (`authorization.h:93-102`): the ranks compared, or the letters when either has none (2026-11-05:
 * the chat's commands, `hud/chatCommands.ts`). A VIP letter counts as a player's 'F' first (`GetAuthLevel`, vip-auth
 * 2026-11-17): VIP1-VIP4 are titles only.
 */
export function isAuthorizationHigher(current: number, required: number): boolean {
  const level = authorityLevel(current);
  const have = RANKS.get(String.fromCharCode(level)) ?? -1;
  const need = RANKS.get(String.fromCharCode(required)) ?? -1;
  if (have < 0 || need < 0) return required <= level;
  return have >= need;
}

/** `AUTH_EVENTGM` (2026-12-10, custom, the owner's request): staff who host events, the letter 'K'. */
const AUTH_EVENTGM = Authority.EventGm.charCodeAt(0);

/** `IsAuthEventGm` (`_Common/authorization.h`). */
export function isEventGm(authorization: number): boolean {
  return authorization === AUTH_EVENTGM;
}

/** `EventGmCommandAllowed` (`WORLDSERVER/EventGmRules.h`): an Event GM's commands, by their long names. */
export const EVENT_GM_COMMANDS: ReadonlySet<string> = new Set([
  'teleport', 'summon', 'invisible', 'noinvisible', 'undying', 'noundying',
  'createitem', 'createitem2', 'SetRandomOption', 'createnpc', 'system',
  'gmstat', // custom (owner 2026-12-23): the GM Panel's /sro, on any bag item
]);

/** Whether an account may use a chat command: `IsAuthHigher` of its letter, or it is one of an Event GM's. */
export function commandAllowed(authorization: number, command: ChatCommand): boolean {
  return isAuthorizationHigher(authorization, command.auth)
    || (isEventGm(authorization) && EVENT_GM_COMMANDS.has(command.names[0]!));
}
