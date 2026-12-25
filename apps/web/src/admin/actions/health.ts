// 2026-12-25 (diagnostics): the Health tab: the game clients' reports of the last hours, added up (diag/health.ts).
// Only reads.

import type { ActionHandler } from '../adminServer';
import { healthOf } from '../../diag/health';
import { intField, invalid, reply } from './fields';

const HOUR_MS = 3_600_000;
export const HEALTH_MAX_HOURS = 24 * 7;

const read: ActionHandler = async (body, _ctx, deps) => {
  const hours = body.hours === undefined ? 24 : intField(body, 'hours', 1, HEALTH_MAX_HOURS);
  if (hours === undefined) return invalid('hours');
  if (deps.clientReports === undefined) return reply(200, { off: true });
  return reply(200, { ...healthOf(deps.clientReports(deps.now() - hours * HOUR_MS), hours), readAt: new Date(deps.now()).toISOString() });
};

export const HEALTH_ACTIONS: Record<'health.read', ActionHandler> = { 'health.read': read };
