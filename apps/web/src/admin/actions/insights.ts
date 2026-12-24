// 2026-12-25 (owner: "Web and SQL group"): the Economy tab (the penya in the game, the richest, who gained the most,
// who has an item), an account's history, and the Reports tab's numbers. All of them only read.

import type { ActionHandler } from '../adminServer';
import { holdersCutShort, itemHolders } from '../insights';
import { intField, invalid, reply, textField } from './fields';

const REPORT_DAYS = 30;

const economy: ActionHandler = async (_body, _ctx, deps) => {
  // today's rows, once a day: the first look of the day writes them (the service also asks every hour)
  await deps.store.goldSnapshot().catch(() => 0);
  return reply(200, { ...(await deps.store.economy()), readAt: new Date(deps.now()).toISOString() });
};

const holders: ActionHandler = async (body, _ctx, deps) => {
  const itemId = intField(body, 'itemId', 1, 2_147_483_647);
  if (itemId === undefined) return invalid('itemId', 'Pick an item from the list.');
  const raw = await deps.store.itemHolders(itemId);
  const rows = itemHolders(raw, itemId);
  return reply(200, {
    itemId, name: deps.catalog.find((i) => i.id === itemId)?.name ?? null,
    total: rows.reduce((sum, r) => sum + r.count, 0), rows: rows.slice(0, 300), cutShort: holdersCutShort(raw),
  });
};

const history: ActionHandler = async (body, _ctx, deps) => {
  const name = textField(body, 'account', 32);
  if (name === undefined) return invalid('account');
  const account = await deps.store.getAccount(name);
  if (account === undefined) return reply(404, { error: 'not_found' });
  const [logins, panel] = await Promise.all([
    deps.store.loginHistory(account.account),
    deps.store.logRead({ account: account.account }),
  ]);
  return reply(200, { account: account.account, ...logins, panel: panel.slice(0, 30) });
};

/** A month's approved Support / VIP requests, by what the players were asked to pay. */
interface IncomeMonth { month: string; requests: number; usdCents: number; phpCents: number }

const reports: ActionHandler = async (_body, _ctx, deps) => {
  const [stats, made, approved] = await Promise.all([
    deps.store.loginStats(REPORT_DAYS).catch(() => null),
    deps.store.newAccountsByDay(REPORT_DAYS).catch(() => null),
    deps.vip === undefined ? Promise.resolve(null) : deps.vip.store.requests('A').catch(() => null),
  ]);
  let income: IncomeMonth[] | null = null;
  if (approved !== null) {
    const months = new Map<string, IncomeMonth>();
    for (const r of approved) {
      const month = (r.decidedAt ?? r.createdAt).slice(0, 7);
      const row = months.get(month) ?? { month, requests: 0, usdCents: 0, phpCents: 0 };
      row.requests += 1;
      if (r.currency === 'USD') row.usdCents += r.priceCents;
      else row.phpCents += r.priceCents;
      months.set(month, row);
    }
    income = [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).slice(-12);
  }
  return reply(200, {
    peaks: deps.peaks?.summary(REPORT_DAYS).days ?? null,
    activeByDay: stats?.days ?? null, sessionsByHour: stats?.hours ?? null, newAccounts: made, income,
  });
};

export const INSIGHT_ACTIONS: Record<'economy.read' | 'economy.holders' | 'accounts.history' | 'reports.read', ActionHandler> = {
  'economy.read': economy, 'economy.holders': holders, 'accounts.history': history, 'reports.read': reports,
};
