// Invite Friends (2026-12-25): the panel's Invites tab: the top inviters, each with the friends who joined by their link,
// how many of those signed up from the inviter's own connection or browser (same origin: they never pay), how many
// reached the level, and the friend rewards paid. It only reads (usp_AdminInviteTop).

import type { ActionHandler } from '../adminServer';
import { reply } from './fields';

export const INVITES_SHOWN = 50;
const OFF = reply(503, { error: 'invites-off', message: 'the Invites tab is off: Invite Friends needs the Support / VIP section in web.config.json' });

const top: ActionHandler = async (_body, _ctx, deps) => {
  if (deps.invites === undefined) return OFF;
  return reply(200, { rows: await deps.invites.top(INVITES_SHOWN) });
};

export const INVITE_ACTIONS: Record<'invites.top', ActionHandler> = { 'invites.top': top };
