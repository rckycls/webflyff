// The Send tab (admin panel spec §5.5): items and penya go into ITEM_SEND_TBL, the game's own delivery table, and
// arrive when the character next enters the game. Sends work while the servers run. The panel's rows carry
// ItemBillingNo 'ADMIN<audit id>'; only those can be cancelled, and not while the character is in the game.

import type { HttpAnswer } from '../../signUpHandler';
import type { ActionHandler, AdminDeps } from '../adminServer';
import { runAudited } from '../audit';
import { searchItems } from '../itemCatalog';
import { characterEditsOpen } from '../serverState';
import { MAX_PANEL_GOLD } from './characters';
import { idPlayerField, intField, invalid, okReply, reply } from './fields';
import { namedPendingSends } from './pending';

const MAX_UPGRADE = 10;
const notFound = (): HttpAnswer => reply(404, { error: 'not_found' });

const itemsSearch: ActionHandler = async (body, _ctx, deps) => {
  const query = typeof body.query === 'string' ? body.query.slice(0, 64) : '';
  return reply(200, { rows: searchItems(deps.catalog, query) });
};

const list: ActionHandler = async (body, _ctx, deps) => {
  const idPlayer = idPlayerField(body);
  if (idPlayer === undefined) return invalid('idPlayer');
  return reply(200, { rows: await namedPendingSends(deps, idPlayer) });
};

const item: ActionHandler = async (body, ctx, deps) => {
  const idPlayer = idPlayerField(body);
  if (idPlayer === undefined) return invalid('idPlayer');
  const itemId = intField(body, 'itemId', 1, 2_147_483_647);
  const found = itemId === undefined ? undefined : deps.catalog.find((i) => i.id === itemId);
  if (found === undefined) return invalid('itemId', 'Pick an item from the list.');
  const count = intField(body, 'count', 1, found.packMax);
  if (count === undefined) return invalid('count', `The count must be 1 to ${found.packMax} for ${found.name}.`);
  const upgrade = intField(body, 'upgrade', 0, found.upgradable ? MAX_UPGRADE : 0);
  if (upgrade === undefined) return invalid('upgrade', found.upgradable ? `The upgrade must be +0 to +${MAX_UPGRADE}.` : `${found.name} cannot be upgraded.`);
  const character = await deps.store.getCharacter(idPlayer);
  if (character === undefined) return notFound();
  return runAudited(deps, ctx, {
    action: 'sends.item', account: character.account, characterName: character.name,
    before: { itemId: found.id, item: found.name, count, upgrade },
  }, async (auditId) => {
    const no = await deps.store.sendItem(idPlayer, String(found.id), count, upgrade, `ADMIN${auditId}`);
    return { answer: okReply({ no }), result: 'ok', after: { no } };
  });
};

const penya: ActionHandler = async (body, ctx, deps) => {
  const idPlayer = idPlayerField(body);
  if (idPlayer === undefined) return invalid('idPlayer');
  const amount = intField(body, 'amount', 1, MAX_PANEL_GOLD);
  if (amount === undefined) return invalid('amount', `Send 1 to ${MAX_PANEL_GOLD.toLocaleString('en-US')} penya.`);
  const character = await deps.store.getCharacter(idPlayer);
  if (character === undefined) return notFound();
  const pending = (await deps.store.pendingSends(idPlayer)).filter((s) => s.item.toLowerCase() === 'penya').reduce((sum, s) => sum + s.count, 0);
  const room = MAX_PANEL_GOLD - character.gold - pending;
  if (amount > room) {
    return invalid('amount', `That would pass ${MAX_PANEL_GOLD.toLocaleString('en-US')} penya: at most ${Math.max(0, room).toLocaleString('en-US')} more fits.`);
  }
  return runAudited(deps, ctx, {
    action: 'sends.penya', account: character.account, characterName: character.name,
    before: { gold: character.gold, pending, amount },
  }, async (auditId) => {
    const no = await deps.store.sendItem(idPlayer, 'penya', amount, 0, `ADMIN${auditId}`);
    return { answer: okReply({ no }), result: 'ok', after: { no } };
  });
};

const cancel: ActionHandler = async (body, ctx, deps) => {
  const idPlayer = idPlayerField(body);
  if (idPlayer === undefined) return invalid('idPlayer');
  const no = intField(body, 'no', 1, 2_147_483_647);
  if (no === undefined) return invalid('no');
  const character = await deps.store.getCharacter(idPlayer);
  if (character === undefined) return notFound();
  const send = (await deps.store.pendingSends(idPlayer)).find((s) => s.no === no);
  if (send === undefined) return notFound();
  if (!send.byPanel) return reply(409, { error: 'refused', message: 'The game made this send (a guild or event gift): it cannot be cancelled here.' });
  return runAudited(deps, ctx, {
    action: 'sends.cancel', account: character.account, characterName: character.name, before: { ...send },
  }, async () => {
    if (character.online && !(await characterEditsOpen(deps)).open) {
      return { answer: reply(409, { error: 'refused', message: 'The character is in the game: the send may be delivered right now.' }), result: 'refused', after: { online: true } };
    }
    return (await deps.store.cancelSend(idPlayer, no))
      ? { answer: okReply(), result: 'ok', after: { cancelled: no } }
      : { answer: reply(409, { error: 'refused', message: 'It was delivered or cancelled already.' }), result: 'refused', after: { gone: no } };
  });
};

// 2026-12-25: one item or penya to many characters at once (an event prize, an apology) ---------------------------
export const MANY_MAX = 500;
const VIP_LETTERS = ['A', 'B', 'C', 'E'];
interface Recipient { idPlayer: string; name: string; account: string }
type Body = Record<string, unknown>;

/**
 * Who a send to many goes to. `names`: the characters named (one a line or comma); `online`: every player in the game
 * now (no bots); `vip`: the highest-level character of each VIP account (`vipLevel` 1-4, or 0 for every VIP).
 */
async function recipients(deps: AdminDeps, body: Body): Promise<{ rows: Recipient[]; missing: string[] } | { problem: string }> {
  const pick = (c: { idPlayer: string; name: string; account: string }): Recipient => ({ idPlayer: c.idPlayer, name: c.name, account: c.account });
  if (body.target === 'online') {
    const online = await deps.store.onlineCharacters();
    return { rows: online.filter((c) => c.counted !== false && !c.deleted).map(pick), missing: [] };
  }
  if (body.target === 'vip') {
    if (deps.vip === undefined) return { problem: 'Support / VIP is off.' };
    const level = intField(body, 'vipLevel', 0, VIP_LETTERS.length);
    if (level === undefined) return { problem: 'Pick a VIP tier.' };
    const accounts = (await deps.vip.store.letterAccounts()).filter((a) => level === 0 || VIP_LETTERS.indexOf(a.letter) + 1 === level);
    if (accounts.length > MANY_MAX) return { problem: `That is ${accounts.length} accounts: ${MANY_MAX} at most in one send.` };
    const rows: Recipient[] = [], missing: string[] = [];
    for (const a of accounts) {
      const best = (await deps.store.searchCharacters({ account: a.account })).filter((c) => !c.deleted).sort((x, y) => y.level - x.level)[0];
      if (best === undefined) missing.push(a.account);
      else rows.push(pick(best));
    }
    return { rows, missing };
  }
  if (body.target === 'names') {
    const names = [...new Set((typeof body.names === 'string' ? body.names : '').split(/[\r\n,;]+/).map((n) => n.trim()).filter((n) => n !== ''))];
    if (names.length === 0) return { problem: 'Enter at least one character name.' };
    if (names.length > MANY_MAX || names.some((n) => n.length > 32)) return { problem: `Enter ${MANY_MAX} names at most.` };
    const rows: Recipient[] = [], missing: string[] = [];
    for (const name of names) {
      const found = (await deps.store.searchCharacters({ name })).find((c) => !c.deleted && c.name.toLowerCase() === name.toLowerCase());
      if (found === undefined) missing.push(name);
      else if (!rows.some((r) => r.idPlayer === found.idPlayer)) rows.push(pick(found));
    }
    return { rows, missing };
  }
  return { problem: 'Pick who it goes to.' };
}

/** What a send to many sends: an item of the list with its count and upgrade, or penya. */
function manyGift(deps: AdminDeps, body: Body): { item: string; label: string; count: number; upgrade: number } | { field: string; message: string } {
  if (body.kind === 'penya') {
    const amount = intField(body, 'amount', 1, MAX_PANEL_GOLD);
    if (amount === undefined) return { field: 'amount', message: `Send 1 to ${MAX_PANEL_GOLD.toLocaleString('en-US')} penya.` };
    return { item: 'penya', label: 'penya', count: amount, upgrade: 0 };
  }
  const itemId = intField(body, 'itemId', 1, 2_147_483_647);
  const found = itemId === undefined ? undefined : deps.catalog.find((i) => i.id === itemId);
  if (found === undefined) return { field: 'itemId', message: 'Pick an item from the list.' };
  const count = intField(body, 'count', 1, found.packMax);
  if (count === undefined) return { field: 'count', message: `The count must be 1 to ${found.packMax} for ${found.name}.` };
  const upgrade = intField(body, 'upgrade', 0, found.upgradable ? MAX_UPGRADE : 0);
  if (upgrade === undefined) return { field: 'upgrade', message: found.upgradable ? `The upgrade must be +0 to +${MAX_UPGRADE}.` : `${found.name} cannot be upgraded.` };
  return { item: String(found.id), label: found.name, count, upgrade };
}

/** Who a send to many would reach: nothing is sent. */
const manyPreview: ActionHandler = async (body, _ctx, deps) => {
  const who = await recipients(deps, body);
  if ('problem' in who) return invalid('target', who.problem);
  return reply(200, { count: who.rows.length, rows: who.rows.slice(0, MANY_MAX), missing: who.missing, tooMany: who.rows.length > MANY_MAX });
};

/**
 * Sends it to each of them: one Log row for the whole send, every delivery marked with that row's number (so each can
 * be cancelled from its character's Send list). `expect` is the count the admin saw in the preview: a different count
 * now sends nothing. Penya skips a character it would lift over the panel's ceiling.
 */
const many: ActionHandler = async (body, ctx, deps) => {
  const gift = manyGift(deps, body);
  if ('field' in gift) return invalid(gift.field, gift.message);
  const who = await recipients(deps, body);
  if ('problem' in who) return invalid('target', who.problem);
  if (who.rows.length === 0) return invalid('target', 'Nobody to send to.');
  if (who.rows.length > MANY_MAX) return invalid('target', `That is ${who.rows.length} characters: ${MANY_MAX} at most in one send.`);
  if (intField(body, 'expect', 1, MANY_MAX) !== who.rows.length) {
    return reply(409, { error: 'refused', message: `The list changed: it is ${who.rows.length} characters now. Look at the list again, then send.` });
  }
  return runAudited(deps, ctx, {
    action: 'sends.many',
    before: { target: body.target, ...(body.target === 'vip' ? { vipLevel: body.vipLevel } : {}), item: gift.label, count: gift.count, upgrade: gift.upgrade, characters: who.rows.length },
  }, async (auditId) => {
    let sent = 0;
    const sentTo: string[] = [];
    const skipped: string[] = [];
    try {
      for (const r of who.rows) {
        if (gift.item === 'penya') {
          const character = await deps.store.getCharacter(r.idPlayer);
          const pending = (await deps.store.pendingSends(r.idPlayer)).filter((s) => s.item.toLowerCase() === 'penya').reduce((sum, s) => sum + s.count, 0);
          if (character === undefined || character.gold + pending + gift.count > MAX_PANEL_GOLD) { skipped.push(r.name); continue; }
        }
        await deps.store.sendItem(r.idPlayer, gift.item, gift.count, gift.upgrade, `ADMIN${auditId}`);
        sent += 1;
        sentTo.push(r.name);
      }
    } catch (error) {
      // stopped half way: say how far it got, so the admin does not send the whole list twice
      deps.log.warn(`admin: sends.many stopped after ${sent} of ${who.rows.length}: ${String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ')}`);
      return {
        answer: reply(500, { error: 'server', message: `It stopped after ${sent} of ${who.rows.length}: ${sent} were sent.${sent > 0 ? ` The last one sent to: ${sentTo[sentTo.length - 1]}.` : ''} The Log lists who has it; send only to the others.` }),
        // who has it already, as many names as the Log row holds
        result: 'failed', after: { sent, of: who.rows.length, sentTo: sentTo.slice(0, 120) },
      };
    }
    return { answer: okReply({ sent, skipped }), result: 'ok', after: { sent, skipped: skipped.slice(0, 20), firstNames: who.rows.slice(0, 20).map((r) => r.name) } };
  });
};

export const SEND_ACTIONS = {
  'sends.manyPreview': manyPreview,
  'sends.many': many,
  'items.search': itemsSearch,
  'sends.list': list,
  'sends.item': item,
  'sends.penya': penya,
  'sends.cancel': cancel,
} satisfies Record<string, ActionHandler>;
