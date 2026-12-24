// The Status tab (admin panel spec §5.5): the 7 servers, the gateway, SQL Server, who is online, and the lock line.
// While the World server is not up the online flags are stale (they are cleared only when it starts), so no list.
// 2026-12-03: and the online peak (onlinePeak.ts): the players count seen here is noted, then the record, today and the
// last 7 days come back, for the players (bots left out) and for the home page's number.

import type { ActionHandler } from '../adminServer';
import type { CharacterRow } from '../adminStore';
import { lockFrom, readServers } from '../serverState';
import { reply } from './fields';

const status: ActionHandler = async (_body, _ctx, deps) => {
  const [servers, gateway, sql] = await Promise.all([
    readServers(deps),
    deps.probe(deps.config.admin.gateway.host, deps.config.admin.gateway.port),
    deps.store.sqlAlive().catch(() => false),
  ]);
  const lock = lockFrom(servers);
  const stale = servers.find((s) => s.name === 'World')?.up !== 'up';
  let online: CharacterRow[] | null = null;
  if (sql && !stale) online = await deps.store.onlineCharacters().catch(() => null);
  // the accounts in WEB_NOT_COUNTED are not players here (the website's count, usp_WebOnlineCount, has everyone)
  const players = online === null ? null : online.filter((c) => c.counted !== false).length;
  if (players !== null) deps.peaks?.note('players', players);
  // 2026-12-25: the sends not yet delivered, of everyone (null: no answer, or a database without the newer admin-login.sql)
  const pendingSends = sql ? await deps.store.pendingSendCount().catch(() => null) : null;
  return reply(200, {
    servers, gateway: gateway === 'open', sql, stale, online, pendingSends, watchNew: deps.watch?.unseen() ?? 0,
    players,
    bots: online === null ? null : online.filter((c) => c.counted === false).length,
    charactersOpen: lock.open, lockSeen: lock.seen,
    peak: deps.peaks?.summary() ?? null,
  });
};

export const STATUS_ACTIONS: Record<'status', ActionHandler> = { status };
