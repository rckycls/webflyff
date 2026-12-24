// 2026-12-25: the Trail tab (a character's trades and item log; an item's way from hand to hand) and the Watch tab
// (watch.ts: what the panel found by itself, and its rules).

import type { ActionHandler, AdminDeps } from '../adminServer';
import { runAudited } from '../audit';
import { parseRules } from '../watch';
import { idPlayerField, intField, invalid, okReply, reply } from './fields';

/** Character names by id, each looked up once. */
function namer(deps: AdminDeps): (idPlayer: string | null) => Promise<string | null> {
  const names = new Map<string, string | null>();
  return async (idPlayer) => {
    if (idPlayer === null) return null;
    if (!names.has(idPlayer)) names.set(idPlayer, (await deps.store.getCharacter(idPlayer).catch(() => undefined))?.name ?? null);
    return names.get(idPlayer) ?? null;
  };
}

/** The item log is the slow read (the game's biggest table): when it fails the trades still show. */
function warnLog(deps: AdminDeps, error: unknown): void {
  deps.log.warn(`admin: trail: the item log could not be read: ${String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ')}`);
}

const itemNamer = (deps: AdminDeps) => (id: number) => deps.catalog.find((i) => i.id === id)?.name ?? null;

const character: ActionHandler = async (body, _ctx, deps) => {
  const idPlayer = idPlayerField(body);
  if (idPlayer === undefined) return invalid('idPlayer');
  const found = await deps.store.getCharacter(idPlayer);
  if (found === undefined) return reply(404, { error: 'not_found' });
  let logFailed = false;
  const noLog = (error: unknown) => { logFailed = true; warnLog(deps, error); return []; };
  const [trades, log] = await Promise.all([deps.store.characterTrades(idPlayer), deps.store.itemLog({ name: found.name }).catch(noLog)]);
  const nameOf = namer(deps), itemName = itemNamer(deps);
  const named = [];
  for (const t of trades) {
    named.push({
      ...t, otherName: await nameOf(t.otherId),
      gave: t.gave.map((i) => ({ ...i, name: itemName(i.itemId) })), got: t.got.map((i) => ({ ...i, name: itemName(i.itemId) })),
    });
  }
  return reply(200, {
    idPlayer, name: found.name, account: found.account, trades: named,
    log: log.map((l) => ({ ...l, itemName: /^\d+$/.test(l.item) ? itemName(Number(l.item)) : null })),
    ...(logFailed ? { logFailed: true } : {}),
  });
};

const item: ActionHandler = async (body, _ctx, deps) => {
  const itemId = intField(body, 'itemId', 1, 2_147_483_647);
  if (itemId === undefined) return invalid('itemId', 'Pick an item from the list.');
  let logFailed = false;
  const noLog = (error: unknown) => { logFailed = true; warnLog(deps, error); return []; };
  const [trades, log] = await Promise.all([deps.store.itemTrades(itemId), deps.store.itemLog({ itemId }).catch(noLog)]);
  const nameOf = namer(deps);
  const named = [];
  for (const t of trades) named.push({ ...t, giverName: await nameOf(t.giverId), otherName: await nameOf(t.otherId) });
  return reply(200, { itemId, name: itemNamer(deps)(itemId), trades: named, log, ...(logFailed ? { logFailed: true } : {}) });
};

const off = () => reply(409, { error: 'refused', message: 'The watch is off.' });

const watchRead: ActionHandler = async (_body, _ctx, deps) => {
  if (deps.watch === undefined) return reply(200, { on: false, rules: null, findings: [] });
  const itemName = itemNamer(deps);
  const rules = deps.watch.rules();
  return reply(200, { on: true, rules: { ...rules, items: rules.items.map((i) => ({ ...i, name: itemName(i.id) })) }, findings: deps.watch.findings() });
};

const watchSave: ActionHandler = async (body, ctx, deps) => {
  const watch = deps.watch;
  if (watch === undefined) return off();
  const rules = parseRules(body.rules);
  if (rules === undefined) return invalid('rules', 'Each limit must be a whole number, 0 or more; an item needs a jump of 1 or more; 20 items at most.');
  if (rules.items.some((i) => !deps.catalog.some((c) => c.id === i.id))) return invalid('rules', 'An item is not in the game\'s item list.');
  return runAudited(deps, ctx, { action: 'watch.save', before: watch.rules() }, async () => {
    watch.saveRules(rules);
    return { answer: okReply(), result: 'ok', after: rules };
  });
};

const watchSeen: ActionHandler = async (body, _ctx, deps) => {
  if (deps.watch === undefined) return off();
  const key = typeof body.key === 'string' && body.key !== '' ? body.key.slice(0, 200) : undefined;
  return okReply({ changed: deps.watch.markSeen(key) });
};

/** Looks now, instead of waiting for the next 10 minutes. */
const watchNow: ActionHandler = async (_body, _ctx, deps) => {
  if (deps.watch === undefined) return off();
  return okReply({ found: (await deps.watch.check()).length });
};

export const TRAIL_ACTIONS: Record<'trail.character' | 'trail.item' | 'watch.read' | 'watch.save' | 'watch.seen' | 'watch.now', ActionHandler> = {
  'trail.character': character, 'trail.item': item,
  'watch.read': watchRead, 'watch.save': watchSave, 'watch.seen': watchSeen, 'watch.now': watchNow,
};
