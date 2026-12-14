// The Event GM tab (2026-12-10, custom, the owner's request): the Event GM characters (letter K), and what one of them
// did between two times: the commands the World logged and the items they gave by trade. Reading only.

import type { ActionHandler } from '../adminServer';
import { EVENT_GM_MAX } from '../eventGmLog';
import { idPlayerField, invalid, reply } from './fields';

const MAX_DAYS = 100;

/** An ISO time (the page sends its own midnights, so the days are the reader's), or `undefined`. */
function timeField(body: Record<string, unknown>, key: string): Date | undefined {
  const value = body[key];
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value)) return undefined;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? undefined : at;
}

const list: ActionHandler = async (_body, _ctx, deps) => reply(200, { characters: await deps.store.eventGmCharacters() });

const log: ActionHandler = async (body, _ctx, deps) => {
  const idPlayer = idPlayerField(body);
  if (idPlayer === undefined) return invalid('idPlayer', 'Pick an Event GM.');
  const from = timeField(body, 'from');
  if (from === undefined) return invalid('from', 'Pick the first day.');
  const to = timeField(body, 'to');
  if (to === undefined) return invalid('to', 'Pick the last day.');
  if (to <= from) return invalid('to', 'The last day is before the first.');
  if (to.getTime() - from.getTime() > MAX_DAYS * 86_400_000) return invalid('from', `Pick at most ${MAX_DAYS} days.`);
  const names = new Map(deps.catalog.map((item) => [item.id, item.name]));
  const rows = await deps.store.eventGmLog(idPlayer, from, to);
  const count = (kind: string) => rows.filter((r) => r.kind === kind).length;
  return reply(200, {
    rows: rows.map((r) => (r.kind === 'trade' ? { ...r, items: r.items.map((i) => ({ ...i, name: names.get(i.itemId) ?? `item ${i.itemId}` })) } : r)),
    full: count('command') >= EVENT_GM_MAX || count('trade') >= EVENT_GM_MAX,
  });
};

export const EVENT_GM_ACTIONS: Record<'eventgm.list' | 'eventgm.log', ActionHandler> = { 'eventgm.list': list, 'eventgm.log': log };
