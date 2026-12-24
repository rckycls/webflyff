// The Status tab's server buttons and error view (2026-12-25; serverControl.ts): start, safe stop, restart, a database
// backup now, maintenance on and off. Each run asks for a new authenticator code, used once (a code that logged in
// cannot start a job), so a stolen session cookie alone cannot stop the game. A wrong code counts as a failed login
// for the address. Each run is in the Log twice: `servers.run` when it starts, `servers.done` with the script's exit
// code and last lines when it ends.

import { usedTotp } from '../adminServer';
import type { ActionHandler, AdminDeps } from '../adminServer';
import { details, runAudited } from '../audit';
import { isControlJob } from '../serverControl';
import type { JobRecord } from '../serverControl';
import { matchTotp } from '../totp';
import { invalid, okReply, reply } from './fields';

const oneLine = (error: unknown) => String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ');

const state: ActionHandler = async (_body, _ctx, deps) => {
  const control = deps.control;
  return reply(200, {
    on: control !== undefined,
    ...(control === undefined ? { running: null, last: null } : control.state()),
    maintenance: deps.maintenance?.() ?? null,
  });
};

const errors: ActionHandler = async (_body, _ctx, deps) => {
  if (deps.errorLogs === undefined) return reply(200, { on: false, logs: [] });
  return reply(200, { on: true, logs: await deps.errorLogs().catch(() => []) });
};

const backups: ActionHandler = async (_body, _ctx, deps) => {
  if (deps.backups === undefined) return reply(200, { on: false, rows: [] });
  return reply(200, { on: true, rows: await deps.backups().catch(() => []) });
};

/** The job's end, in the Log. A database error only warns. */
async function logDone(deps: AdminDeps, address: string, record: JobRecord): Promise<void> {
  if (record.code !== 0) void deps.alerts?.jobFailed(record.job, record.code ?? null);
  try {
    const id = await deps.store.logBegin({ admin: record.by, address, action: 'servers.done', before: details({ job: record.job }) });
    await deps.store.logEnd(id, record.code === 0 ? 'ok' : 'failed', details({ job: record.job, code: record.code ?? null, tail: record.lines.slice(-6) }));
  } catch (error) {
    deps.log.warn(`admin: audit row for servers.done not written: ${oneLine(error)}`);
  }
}

const run: ActionHandler = async (body, ctx, deps) => {
  const control = deps.control;
  if (control === undefined) return reply(409, { error: 'refused', message: 'The server buttons are off: web.config.json has no admin.gameDir.' });
  const job = body.job;
  if (!isControlJob(job)) return invalid('job');
  if (deps.guard.check(ctx.address) !== 'ok') return reply(429, { error: 'too_many' });
  const code = typeof body.code === 'string' ? body.code.trim() : '';
  const used = usedTotp(deps);
  const step = matchTotp(deps.credentials.totpSecret, code, deps.now());
  if (step === undefined || step <= used.lastStep) {
    deps.guard.fail(ctx.address);
    deps.log.warn(`admin: server job ${job} from ${ctx.address} refused: wrong or used code`);
    return runAudited(deps, ctx, { action: 'servers.run', before: { job } }, async () => ({
      answer: reply(400, { error: 'invalid', field: 'code', message: 'That code is wrong or was already used. Wait for the next code in your authenticator app and try again.' }),
      result: 'refused', after: { reason: 'code' },
    }));
  }
  used.lastStep = step;
  const running = control.state().running;
  if (running !== null) return reply(409, { error: 'refused', message: `Another job is still running (${running.job}). Wait for it to end.` });
  return runAudited(deps, ctx, { action: 'servers.run', before: { job } }, async () => {
    const started = control.run(job, ctx.session.user, (record) => { void logDone(deps, ctx.address, record); });
    if (!started) return { answer: reply(409, { error: 'refused', message: 'Another job is still running. Wait for it to end.' }), result: 'refused', after: { reason: 'busy' } };
    return { answer: okReply(control.state()), result: 'ok', after: { started: job } };
  });
};

export const SERVER_ACTIONS: Record<'servers.state' | 'servers.errors' | 'servers.backups' | 'servers.run', ActionHandler> = {
  'servers.state': state, 'servers.errors': errors, 'servers.backups': backups, 'servers.run': run,
};
