import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { PERIN_ID, RED_CHIP_ID, countItem } from '../src/admin/insights';

const sql = readFileSync(fileURLToPath(new URL('../sql/admin-login.sql', import.meta.url)), 'utf8');
// the text the server runs: comments taken out, so a word in a comment cannot pass or fail a check
const code = sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');

const PROCEDURES = [
  'usp_AdminLogBegin', 'usp_AdminLogEnd', 'usp_AdminLogRead', 'usp_AdminRecentLogins', 'usp_AdminAccountSearch',
  'usp_AdminAccountGet', 'usp_AdminSetPassword', 'usp_AdminSetEmail', 'usp_AdminSetLoginAuthority', 'usp_AdminSetBlockTime',
  'usp_AdminSetCharacterAuthority', 'usp_AdminCharacterSearch', 'usp_AdminCharacterGet', 'usp_AdminOnlineList',
  'usp_AdminCharacterRename', 'usp_AdminCharacterSetGold', 'usp_AdminCharacterMove', 'usp_AdminCharacterDelete',
  'usp_AdminCharacterUndelete', 'usp_AdminItemSend', 'usp_AdminItemSendList', 'usp_AdminItemSendCancel',
  // 2026-11-17: the paged lists and one character's authority letter
  'usp_AdminAccountPage', 'usp_AdminCharacterPage', 'usp_AdminCharacterAuthority',
  // 2026-12-10: an account that stops being an Event GM is emptied
  'usp_AdminWipeAccountItems',
  // 2026-12-10: the Event GM tab
  'usp_AdminEventGmCharacters', 'usp_AdminEventGmLog',
];

/** A procedure's text in admin-login.sql, comments taken out. */
function procedure(name: string): string {
  const at = code.search(new RegExp(`CREATE\\s+PROCEDURE\\s+dbo\\.${name}\\b`, 'i'));
  expect(at).toBeGreaterThanOrEqual(0);
  return code.slice(at, code.indexOf('\nGO', at));
}

it('takes the panel\'s letters, not the VIP ones (2026-11-19: they come from the VIP list), compared as bytes (a lower-case one would be past P)', () => {
  for (const name of ['usp_AdminSetLoginAuthority', 'usp_AdminSetCharacterAuthority', 'usp_AdminCharacterAuthority']) {
    const text = procedure(name);
    expect(text).toContain('CAST(@authority AS binary(1)) NOT IN (0x46, 0x4A, 0x4B, 0x4C, 0x4D, 0x4E, 0x4F, 0x50)');
    expect(text).not.toMatch(/0x41|0x42|0x43|0x45/);
    expect(text).toContain('SELECT -1 AS changed');
  }
  expect(procedure('usp_AdminCharacterAuthority')).toMatch(/WHERE m_idPlayer = @idPlayer AND serverindex = '01'/);
});

/** The parts BB_EventGm.ps1 runs on a server whose panel is already installed (2026-12-10). */
function eventGmBlocks(): string[] {
  return [...sql.matchAll(/^-- EventGM begin\r?\n([\s\S]*?)^-- EventGM end/gm)].map((m) => m[1]!);
}

it('2026-12-10: each Event GM procedure is inside EventGM markers with its grant; each block names its database', () => {
  const blocks = eventGmBlocks();
  expect(sql.match(/^-- EventGM begin/gm)).toHaveLength(blocks.length);
  for (const block of blocks) expect(block).toMatch(/^USE \[\w+\]\r?\nGO\r?\n/);
  const all = blocks.join('\n');
  for (const name of ['usp_AdminSetLoginAuthority', 'usp_AdminSetCharacterAuthority', 'usp_AdminCharacterAuthority', 'usp_AdminWipeAccountItems', 'usp_AdminEventGmCharacters', 'usp_AdminEventGmLog']) {
    expect(all).toContain(`CREATE PROCEDURE dbo.${name}`);
    expect(all).toContain(`GRANT EXECUTE ON OBJECT::dbo.${name} TO [flyffweb_admin]`);
    // dropping a procedure drops its grant: each is given once, in its own block
    expect(code.split(`OBJECT::dbo.${name} TO`)).toHaveLength(2);
  }
});

it('2026-12-10: the Event GM wipe empties each place items and penya are kept, for that account\'s characters only, all or nothing', () => {
  const text = procedure('usp_AdminWipeAccountItems').replace(/\s+/g, ' ').trim();
  expect(text).toContain("FROM dbo.CHARACTER_TBL WHERE account = @account AND serverindex = '01'");
  expect(text).toMatch(/SET XACT_ABORT ON .*BEGIN TRANSACTION .*COMMIT TRANSACTION/);
  const set = (table: string) => new RegExp(`UPDATE t SET ((?:(?!UPDATE t).)*?) FROM dbo\\.${table} t JOIN @ids i ON i\\.m_idPlayer = t\\.(m_idPlayer|idPlayer) WHERE t\\.serverindex = '01'`).exec(text)?.[1];
  // an empty list is '$', as a new character's row has (Database.sql)
  expect(set('INVENTORY_TBL')).toBe("m_Inventory = '$', m_apIndex = '$', m_adwEquipment = '$', m_dwObjIndex = '$'");
  expect(set('INVENTORY_EXT_TBL')).toBe("m_extInventory = '$', m_InventoryPiercing = '$', szInventoryPet = '$'");
  expect(set('tblPocket')).toBe("szItem = '$', szIndex = '$', szObjIndex = '$'");
  expect(set('tblPocketExt')).toBe("szExt = '$', szPiercing = '$', szPet = '$'");
  expect(set('BANK_TBL')).toBe("m_Bank = '$', m_apIndex_Bank = '$', m_dwObjIndex_Bank = '$', m_dwGoldBank = 0");
  expect(set('BANK_EXT_TBL')).toBe("m_extBank = '$', m_BankPiercing = '$', szBankPet = '$'");
  expect(set('CHARACTER_TBL')).toBe('m_dwGold = 0, m_dwPetId = -1, m_dwRideItemIdx = 0');
  expect(text).toContain("DELETE t FROM dbo.MAIL_TBL t JOIN @ids i ON i.m_idPlayer = t.idReceiver WHERE t.serverindex IN ('01', '51')");
  expect(text).toContain("DELETE t FROM dbo.ITEM_SEND_TBL t JOIN @ids i ON i.m_idPlayer = t.m_idPlayer WHERE t.serverindex = '01' AND t.ItemFlag = 0");
  expect(text).toMatch(/SELECT COUNT\(\*\) AS changed FROM @ids$/);
});

it('2026-12-10: the Event GM log reads the tagged lines, and the items the Event GM GAVE (tblTradeItemLog names the giver); never an IP address', () => {
  const text = procedure('usp_AdminEventGmLog').replace(/\s+/g, ' ');
  expect(text).not.toContain('PlayerIP');
  expect(text).toContain("m_szWords LIKE '[[]EventGM] %'");
  expect(text).toContain('i.idPlayer = @idPlayer'); // the giver of an item row
  expect(text).toContain('o.idPlayer <> @idPlayer'); // the other side: its TradeGold is the penya it received
  expect(text).toContain('o.TradeGold AS penya');
  expect([...text.matchAll(/TOP \((\d+)\)/g)].map((m) => m[1])).toEqual(['500', '500']);
  // its part of the file makes the login's user in the log database
  const block = eventGmBlocks().find((b) => b.includes('usp_AdminEventGmLog'))!;
  expect(block).toMatch(/^USE \[LOGGING_01_DBF\]/);
  expect(block).toContain('CREATE USER [flyffweb_admin] FOR LOGIN [flyffweb_admin]');
});

it('2026-12-14: the Discord posts ask for the trades alone, and both log tables have an index to find a minute by', () => {
  const text = procedure('usp_AdminEventGmLog').replace(/\s+/g, ' ');
  expect(text).toContain('@to datetime, @tradesOnly bit = 0');
  // the GM chat is read only for the panel's list
  expect(text).toMatch(/IF @tradesOnly = 0 SELECT TOP \(500\) [^;]*? FROM dbo\.LOG_GAMEMASTER_TBL/);
  const block = eventGmBlocks().find((b) => b.includes('usp_AdminEventGmLog'))!.replace(/\s+/g, ' ');
  for (const [table, name, columns] of [
    ['LOG_GAMEMASTER_TBL', 'IX_LOG_GAMEMASTER_TBL_player_date', 'm_idPlayer, s_date'], ['tblTradeLog', 'IX_tblTradeLog_TradeDt', 'TradeDt'],
  ]) {
    // made once: the file is run again at each update
    expect(block).toContain(`IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'${name}' AND object_id = OBJECT_ID(N'dbo.${table}')) CREATE INDEX ${name} ON dbo.${table} (${columns})`);
  }
});

it('pages with OFFSET / FETCH and gives the total, in both lists', () => {
  for (const name of ['usp_AdminAccountPage', 'usp_AdminCharacterPage']) {
    const text = procedure(name);
    expect(text).toMatch(/@total int OUTPUT/);
    expect(text).toMatch(/SELECT @total = COUNT\(\*\)/);
    expect(text).toMatch(/OFFSET @offset ROWS FETCH NEXT @count ROWS ONLY/);
    expect(text).toMatch(/IF @count IS NULL OR @count < 1 OR @count > 50 SET @count = 10/);
  }
  // the character lists carry each character's own letter
  for (const name of ['usp_AdminCharacterPage', 'usp_AdminCharacterSearch', 'usp_AdminCharacterGet', 'usp_AdminOnlineList']) {
    expect(procedure(name)).toMatch(/m_chAuthority AS authority/);
  }
});

it('checks the new procedures in admin-check.sql, 11 PASS lines', () => {
  const check = readFileSync(fileURLToPath(new URL('../sql/admin-check.sql', import.meta.url)), 'utf8');
  for (const name of ['usp_AdminAccountPage', 'usp_AdminCharacterPage', 'usp_AdminCharacterAuthority', 'usp_AdminSetLoginAuthority', 'usp_AdminSetCharacterAuthority', 'usp_AdminWipeAccountItems', 'usp_AdminEventGmCharacters', 'usp_AdminEventGmLog']) {
    expect(check).toContain(name);
  }
  expect([...check.matchAll(/PRINT 'PASS (\d+):/g)].map((m) => Number(m[1]))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  // 2026-11-19 (VIP perks): check 10 expects the VIP letters refused, a panel letter taken
  const ten = check.slice(check.indexOf('-- 10.'), check.indexOf('DROP TABLE #auth'));
  expect(ten).toContain("@authority = 'J'");
  expect(ten).toContain("@authority = 'L'");
  expect(ten).toContain('PASS 10: the panel\'\'s letters are taken; VIP, lower-case and unknown letters are refused');
});

it('makes only usp_Admin procedures', () => {
  const made = [...code.matchAll(/\b(?:CREATE|ALTER)\s+PROCEDURE\s+dbo\.(\w+)/gi)].map((m) => m[1]!);
  expect(made.length).toBeGreaterThan(0);
  for (const name of made) expect(name).toMatch(/^usp_Admin\w+$/);
  for (const name of PROCEDURES) expect(made).toContain(name);
  // undo-delete refuses while a live character has taken the name
  expect(code).toContain("SELECT 'name_taken' AS result");
});

it('grants EXECUTE on those procedures and usp_CreateNewAccount, and nothing else', () => {
  const grants = [...code.matchAll(/\bGRANT\b[^\n]*/gi)].map((m) => m[0].trim());
  expect(grants.length).toBeGreaterThanOrEqual(PROCEDURES.length + 1);
  for (const grant of grants) {
    expect(grant).toMatch(/^GRANT EXECUTE ON OBJECT::dbo\.(usp_Admin\w+|usp_CreateNewAccount) TO \[flyffweb_admin\]$/);
  }
  for (const name of [...PROCEDURES, 'usp_CreateNewAccount']) {
    expect(grants).toContain(`GRANT EXECUTE ON OBJECT::dbo.${name} TO [flyffweb_admin]`);
  }
  expect(code).not.toMatch(/\bGRANT\s+(SELECT|INSERT|UPDATE|DELETE|ALTER|CONTROL|REFERENCES|TAKE)/i);
  expect(code).not.toMatch(/\bsp_addrolemember\b|\bALTER\s+ROLE\b|\bALTER\s+SERVER\s+ROLE\b/i);
});

it('builds no SQL from text', () => {
  expect(code).not.toMatch(/\bEXEC(UTE)?\s*\(/i);
  expect(code).not.toMatch(/sp_executesql/i);
});

it('escapes LIKE wildcards in every prefix search', () => {
  const likes = [...code.matchAll(/\bLIKE\s+([^\s]+)/gi)].map((m) => m[1]!);
  expect(likes.length).toBeGreaterThan(0);
  for (const pattern of likes) expect(pattern).toMatch(/^@\w*(pattern|Pattern|Like)\b|^'ADMIN%'$|^'\[\[\]EventGM\]$/); // the last: the Event GM log's fixed tag
});

it('2026-12-02 (owner): the Send tab\'s items are ordinary, m_bCharged 1 (the Database server reads 0 as premium)', () => {
  const text = procedure('usp_AdminItemSend').replace(/\s+/g, ' ');
  const columns = /INSERT dbo\.ITEM_SEND_TBL \(([^)]*)\)/.exec(text)![1].split(',').map((c) => c.trim());
  const values = /VALUES \((.*)\) SELECT /.exec(text)![1].split(',').map((v) => v.trim()); // GETDATE() has its own ( )
  expect(values).toHaveLength(columns.length);
  expect(values[columns.indexOf('m_bCharged')]).toBe('1');
});

// review 2026-12-25 ------------------------------------------------------------------------------------------------
it('reads a trade\'s penya the way the game writes it: TradeGold is what that row\'s player RECEIVED', () => {
  const mine = procedure('usp_AdminCharacterTrades').replace(/\s+/g, ' ');
  expect(mine).toContain('ISNULL(o.TradeGold, 0) AS gavePenya');
  expect(mine).toContain('me.TradeGold AS gotPenya');
  const item = procedure('usp_AdminItemTrades').replace(/\s+/g, ' ');
  expect(item).toContain('g.idPlayer = i.idPlayer'); // the giver's own row: the penya he got for the item
  expect(item).toContain('ISNULL(g.TradeGold, 0) AS gotPenya');
  const watch = procedure('usp_AdminWatchTrades').replace(/\s+/g, ' ');
  expect(watch).toContain('o.idPlayer AS giverId'); // d received @minGold or more, so the other side gave it
  expect(watch).toContain('d.idPlayer AS otherId');
  expect(watch).toContain('o.TradeGold AS penyaBack');
  expect(watch).toContain('i.idPlayer = d.idPlayer) AS itemsBack');
  expect(watch).not.toContain('LEFT JOIN');
  // 2026-12-28: the giver's Perins and Red Chips are o's item rows, what came back is d's; a limit of 0 is off
  expect(watch).toContain('i.ItemIndex = 26456 AND i.idPlayer = o.idPlayer) AS perins,');
  expect(watch).toContain('i.ItemIndex = 26460 AND i.idPlayer = o.idPlayer) AS chips,');
  expect(watch).toContain('i.ItemIndex = 26456 AND i.idPlayer = d.idPlayer) AS perinsBack,');
  expect(watch).toContain('i.ItemIndex = 26460 AND i.idPlayer = d.idPlayer) AS chipsBack,');
  expect(watch).toContain('i.ItemIndex NOT IN (26456, 26460) AND i.idPlayer = d.idPlayer) AS itemsBack');
  expect(watch).toContain('@minChips bigint = 0'); // the panel before 2026-12-28 does not send it
  expect(watch).toContain('WHERE (@minGold > 0 AND CAST(t.penya AS bigint) + t.perins * 100000000 >= @minGold) OR (@minChips > 0 AND t.chips >= @minChips)');
});

// 2026-12-28 (owner: "include the Perins and Redchip in Watch log and Economy") ---------------------------------------
it('counts Perins and Red Chips with one function, checked where it is installed, before the procedures that use it are replaced', () => {
  expect(PERIN_ID).toBe(26456);
  expect(RED_CHIP_ID).toBe(26460);
  const at = (text: string) => { const i = code.indexOf(text); expect(i, text).toBeGreaterThanOrEqual(0); return i; };
  const check = at('RAISERROR(\'fn_AdminItemCount counts wrong');
  expect(at('CREATE FUNCTION dbo.fn_AdminItemCount')).toBeLessThan(check);
  for (const name of ['usp_AdminGoldSnapshot', 'usp_AdminEconomy']) expect(check).toBeLessThan(at(`DROP PROCEDURE dbo.${name}`));
  // the check's texts, counted the way the panel counts: the SQL must give the same numbers
  const tried = [...code.matchAll(/dbo\.fn_AdminItemCount\('([^']*)', (\d+)\) <> (\d+)/g)];
  expect(tried).toHaveLength(4);
  for (const [, items, id, want] of tried) expect(countItem(items!, Number(id)).count, items).toBe(Number(want));
  expect(tried.some(([, , , want]) => want === '8')).toBe(true);
});

it('keeps a day\'s Perins and Red Chips beside its penya, and compares penya only with a day written before that', () => {
  expect(code).toContain('ALTER TABLE dbo.ADMIN_GOLD_DAY_TBL ADD perin bigint NULL, chip bigint NULL');
  const snapshot = procedure('usp_AdminGoldSnapshot').replace(/\s+/g, ' ');
  expect(snapshot).toContain('INSERT dbo.ADMIN_GOLD_DAY_TBL (day, m_idPlayer, gold, perin, chip)');
  expect(snapshot).toContain('>= 1000000 OR k.m_idPlayer IS NOT NULL)');
  const economy = procedure('usp_AdminEconomy').replace(/\s+/g, ' ');
  expect(economy).toContain('WHERE day = @base AND perin IS NOT NULL) SET @counted = 1');
  expect(economy).toContain('CASE WHEN @counted = 1 THEN ISNULL(k.perin, 0) * 100000000 ELSE 0 END');
  expect(economy).toContain('ORDER BY w.gold + w.bank + w.perin * 100000000 DESC');
  expect(economy).toContain('WHERE @counted = 1 AND w.chip > w.chipBefore');
  // the totals also count guild banks and the mail still there
  expect(economy).toContain('+ @guildPerin + @mailPerin AS perins');
  expect(economy).toContain('m.dwItemId IN (26456, 26460) AND m.nItemNum > 0 AND m.ItemFlag = 0 AND ISNULL(m.byRead, 0) <> 90');
  // a character's own: bag, bank and pocket bags, deleted characters left out
  const own = code.slice(code.indexOf('CREATE FUNCTION dbo.fn_AdminCurrencies'), code.indexOf('IF OBJECT_ID(N\'dbo.usp_AdminGoldSnapshot\''));
  for (const table of ['dbo.INVENTORY_TBL i', 'dbo.BANK_TBL b', 'dbo.tblPocket p']) expect(own).toContain(`FROM ${table}`);
  expect(own.match(/c\.isblock <> 'D'/g)).toHaveLength(3);
});

it('reads only the last 30 days of the item log, by an index on its date', () => {
  const text = procedure('usp_AdminItemLog').replace(/\s+/g, ' ');
  expect(text.match(/AND s_date >= @from/g)).toHaveLength(2);
  expect(text).toContain('DATEADD(day, -30, GETDATE())');
  expect(sql).toContain('CREATE INDEX IX_LOG_ITEM_TBL_date ON dbo.LOG_ITEM_TBL (s_date)');
});

it('counts an item in the mail only while it is still there', () => {
  expect(procedure('usp_AdminItemHolders').replace(/\s+/g, ' ')).toContain('m.ItemFlag = 0 AND ISNULL(m.byRead, 0) <> 90');
});
