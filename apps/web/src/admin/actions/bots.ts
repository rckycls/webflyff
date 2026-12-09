// 2026-12-09 (bot service): the Bots tab. The status is the bot service's own (its control API, admin/botsApi.ts); a
// command goes through to it, in the audit log first (audit.ts). The service checks the command itself (its 400 reason
// comes back to the panel); this side only says when the service is off, down or refuses the secret.

import type { ActionHandler } from '../adminServer';
import type { BotsReply } from '../botsApi';
import { runAudited } from '../audit';
import type { HttpAnswer } from '../../signUpHandler';
import { okReply, reply } from './fields';

const OFF = reply(503, { error: 'bots-off', message: 'the Bots tab is off: no TOWNBOTS_CONTROL_SECRET in the .env file' });
const DOWN = reply(502, { error: 'bots-down', message: 'the bot service is not answering' });
const WRONG_SECRET = reply(502, {
  error: 'bots-secret',
  message: 'the bot service refused the secret: TOWNBOTS_CONTROL_SECRET in the .env file and the bots\' settings differ',
});

/** The panel's answer for a reply that is not ok. */
function notOk(r: Extract<BotsReply, { ok: false }>): HttpAnswer {
  if (r.status === 503) return OFF;
  if (r.status === 401) return WRONG_SECRET;
  if (r.status === 400) return reply(400, { error: 'invalid', message: r.reason });
  return DOWN;
}

const status: ActionHandler = async (_body, _ctx, deps) => {
  if (deps.bots === undefined) return OFF;
  const r = await deps.bots.status();
  if (!r.ok) return notOk(r);
  return reply(200, (r.body ?? {}) as Record<string, unknown>);
};

const command: ActionHandler = async (body, ctx, deps) => {
  const bots = deps.bots;
  if (bots === undefined) return OFF;
  const { requestId: _requestId, ...sent } = body;
  return runAudited(deps, ctx, { action: 'bots.command', before: sent }, async () => {
    const r = await bots.command(sent);
    if (r.ok) return { answer: okReply(), result: 'ok', after: { ok: true } };
    return { answer: notOk(r), result: r.status === 400 ? 'refused' : 'failed', after: { status: r.status, reason: r.reason } };
  });
};

export const BOT_ACTIONS: Record<'bots.status' | 'bots.command', ActionHandler> = { 'bots.status': status, 'bots.command': command };
