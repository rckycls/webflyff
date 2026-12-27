-- The admin panel's SQL Server login (admin panel spec section 5.4). Install-AdminLogin.ps1 runs it and fills in the
-- password variable; it can be run again (it then sets the password anew and makes the procedures again).
--
-- It makes:
--   ACCOUNT_DBF.dbo.WEB_ADMIN_LOG: the audit log, one row per panel change and per login;
--   the usp_Admin* procedures, each in the database whose tables it touches (no cross-database chaining);
--   the SQL login flyffweb_admin (password policy on), with a user in ACCOUNT_DBF and in CHARACTER_01_DBF that may
--   EXECUTE those procedures and usp_CreateNewAccount, and nothing else: no table rights, no other database, not sa.
--   The procedures belong to dbo, so they reach their tables through ownership chaining.
--
-- Every procedure takes typed parameters and builds no SQL from text. Prefix searches escape [ % _ first. The
-- server index is always '01'. Procedures are dropped and made again (this works on every SQL Server version), so
-- their grants are given again at the end of each database's part.
--
-- 2026-12-10 (custom, the owner's request): the parts between "EventGM begin" and "EventGM end" lines are what the
-- Event GM letter adds or changes. deploy\BB_EventGm.ps1 runs only those on a server that has the panel, so the
-- login's password stays as it is; each names its own database.

USE [ACCOUNT_DBF]
GO
IF OBJECT_ID(N'dbo.WEB_ADMIN_LOG', N'U') IS NULL
	CREATE TABLE dbo.WEB_ADMIN_LOG (
		id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_WEB_ADMIN_LOG PRIMARY KEY,
		at datetime2(0) NOT NULL CONSTRAINT DF_WEB_ADMIN_LOG_at DEFAULT SYSUTCDATETIME(),
		admin varchar(32) NOT NULL,
		address varchar(45) NOT NULL,
		action varchar(32) NOT NULL,
		account varchar(32) NULL,
		characterName varchar(32) NULL,
		result varchar(8) NOT NULL CONSTRAINT DF_WEB_ADMIN_LOG_result DEFAULT 'started',
		before nvarchar(2000) NOT NULL CONSTRAINT DF_WEB_ADMIN_LOG_before DEFAULT N'',
		after nvarchar(2000) NOT NULL CONSTRAINT DF_WEB_ADMIN_LOG_after DEFAULT N'',
		endedAt datetime2(0) NULL
	)
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WEB_ADMIN_LOG_account' AND object_id = OBJECT_ID(N'dbo.WEB_ADMIN_LOG'))
	CREATE INDEX IX_WEB_ADMIN_LOG_account ON dbo.WEB_ADMIN_LOG (account, id)
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WEB_ADMIN_LOG_character' AND object_id = OBJECT_ID(N'dbo.WEB_ADMIN_LOG'))
	CREATE INDEX IX_WEB_ADMIN_LOG_character ON dbo.WEB_ADMIN_LOG (characterName, id)
GO

-- ---------------------------------------------------------------------------------------------------------------
-- The audit log
-- ---------------------------------------------------------------------------------------------------------------
IF OBJECT_ID(N'dbo.usp_AdminLogBegin', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminLogBegin
GO
CREATE PROCEDURE dbo.usp_AdminLogBegin
	@admin varchar(32), @address varchar(45), @action varchar(32), @account varchar(32) = NULL,
	@characterName varchar(32) = NULL, @before nvarchar(2000)
AS
SET NOCOUNT ON
INSERT dbo.WEB_ADMIN_LOG (admin, address, action, account, characterName, before)
VALUES (@admin, @address, @action, @account, @characterName, @before)
SELECT CAST(SCOPE_IDENTITY() AS int) AS id
GO

-- Ends a row once: a row that is no longer 'started' never changes again.
IF OBJECT_ID(N'dbo.usp_AdminLogEnd', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminLogEnd
GO
CREATE PROCEDURE dbo.usp_AdminLogEnd
	@id int, @result varchar(8), @after nvarchar(2000)
AS
SET NOCOUNT ON
IF @result NOT IN ('ok', 'failed', 'refused') RETURN
UPDATE dbo.WEB_ADMIN_LOG SET result = @result, after = @after, endedAt = SYSUTCDATETIME()
WHERE id = @id AND result = 'started'
GO

IF OBJECT_ID(N'dbo.usp_AdminLogRead', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminLogRead
GO
-- 2026-12-25: @from / @to (UTC), the rows from @from until just before @to
CREATE PROCEDURE dbo.usp_AdminLogRead
	@beforeId int = NULL, @account varchar(32) = NULL, @characterName varchar(32) = NULL, @action varchar(32) = NULL,
	@from datetime2 = NULL, @to datetime2 = NULL
AS
SET NOCOUNT ON
SELECT TOP 50 id, at, admin, address, action, account, characterName, result, before, after
FROM dbo.WEB_ADMIN_LOG
WHERE (@beforeId IS NULL OR id < @beforeId)
	AND (@account IS NULL OR account = @account)
	AND (@characterName IS NULL OR characterName = @characterName)
	AND (@action IS NULL OR action = @action)
	AND (@from IS NULL OR at >= @from)
	AND (@to IS NULL OR at < @to)
ORDER BY id DESC
GO

IF OBJECT_ID(N'dbo.usp_AdminRecentLogins', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminRecentLogins
GO
CREATE PROCEDURE dbo.usp_AdminRecentLogins
AS
SET NOCOUNT ON
SELECT TOP 10 id, at, admin, address, action, account, characterName, result, before, after
FROM dbo.WEB_ADMIN_LOG
WHERE action IN ('login', 'login_failed')
ORDER BY id DESC
GO

-- ---------------------------------------------------------------------------------------------------------------
-- Accounts
-- ---------------------------------------------------------------------------------------------------------------
IF OBJECT_ID(N'dbo.usp_AdminAccountSearch', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminAccountSearch
GO
CREATE PROCEDURE dbo.usp_AdminAccountSearch
	@account varchar(32) = NULL, @email varchar(100) = NULL
AS
SET NOCOUNT ON
DECLARE @pattern varchar(130)
SET @pattern = REPLACE(REPLACE(REPLACE(ISNULL(@account, ''), '[', '[[]'), '%', '[%]'), '_', '[_]') + '%'
SELECT TOP 50 a.account, d.email, d.m_chLoginAuthority AS authority, d.BlockTime AS blockTime, d.regdate AS created
FROM dbo.ACCOUNT_TBL a INNER JOIN dbo.ACCOUNT_TBL_DETAIL d ON d.account = a.account
WHERE (@account IS NULL OR a.account LIKE @pattern)
	AND (@email IS NULL OR d.email = @email)
ORDER BY a.account
GO

-- One page of the account list (2026-11-17): every account, or those of a name prefix or an exact email, by name;
-- @count rows (1 to 50) from row @offset, and @total, how many match in all.
IF OBJECT_ID(N'dbo.usp_AdminAccountPage', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminAccountPage
GO
-- 2026-12-25: @show, a quick filter: 'banned' (a ban that still runs), 'staff' (any letter but a player's or a VIP's),
-- 'vip' (a VIP letter). Anything else: no filter.
CREATE PROCEDURE dbo.usp_AdminAccountPage
	@offset int, @count int, @account varchar(32) = NULL, @email varchar(100) = NULL, @total int OUTPUT, @show varchar(8) = NULL
AS
SET NOCOUNT ON
IF @offset IS NULL OR @offset < 0 SET @offset = 0
IF @count IS NULL OR @count < 1 OR @count > 50 SET @count = 10
DECLARE @pattern varchar(130)
SET @pattern = REPLACE(REPLACE(REPLACE(ISNULL(@account, ''), '[', '[[]'), '%', '[%]'), '_', '[_]') + '%'
SELECT @total = COUNT(*)
FROM dbo.ACCOUNT_TBL a INNER JOIN dbo.ACCOUNT_TBL_DETAIL d ON d.account = a.account
WHERE (@account IS NULL OR a.account LIKE @pattern)
	AND (@email IS NULL OR d.email = @email)
	AND (@show IS NULL OR @show NOT IN ('banned', 'staff', 'vip')
		OR (@show = 'banned' AND d.BlockTime >= CONVERT(char(8), GETDATE(), 112))
		OR (@show = 'staff' AND d.m_chLoginAuthority NOT IN ('F', 'A', 'B', 'C', 'E'))
		OR (@show = 'vip' AND d.m_chLoginAuthority IN ('A', 'B', 'C', 'E')))
SELECT a.account, d.email, d.m_chLoginAuthority AS authority, d.BlockTime AS blockTime, d.regdate AS created
FROM dbo.ACCOUNT_TBL a INNER JOIN dbo.ACCOUNT_TBL_DETAIL d ON d.account = a.account
WHERE (@account IS NULL OR a.account LIKE @pattern)
	AND (@email IS NULL OR d.email = @email)
	AND (@show IS NULL OR @show NOT IN ('banned', 'staff', 'vip')
		OR (@show = 'banned' AND d.BlockTime >= CONVERT(char(8), GETDATE(), 112))
		OR (@show = 'staff' AND d.m_chLoginAuthority NOT IN ('F', 'A', 'B', 'C', 'E'))
		OR (@show = 'vip' AND d.m_chLoginAuthority IN ('A', 'B', 'C', 'E')))
ORDER BY a.account
OFFSET @offset ROWS FETCH NEXT @count ROWS ONLY
GO

IF OBJECT_ID(N'dbo.usp_AdminAccountGet', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminAccountGet
GO
CREATE PROCEDURE dbo.usp_AdminAccountGet
	@account varchar(32)
AS
SET NOCOUNT ON
SELECT a.account, d.email, d.m_chLoginAuthority AS authority, d.BlockTime AS blockTime, d.regdate AS created
FROM dbo.ACCOUNT_TBL a INNER JOIN dbo.ACCOUNT_TBL_DETAIL d ON d.account = a.account
WHERE a.account = @account
GO

IF OBJECT_ID(N'dbo.usp_AdminSetPassword', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminSetPassword
GO
CREATE PROCEDURE dbo.usp_AdminSetPassword
	@account varchar(32), @pw varchar(32)
AS
SET NOCOUNT ON
UPDATE dbo.ACCOUNT_TBL SET password = @pw WHERE account = @account
SELECT @@ROWCOUNT AS changed
GO

IF OBJECT_ID(N'dbo.usp_AdminSetEmail', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminSetEmail
GO
CREATE PROCEDURE dbo.usp_AdminSetEmail
	@account varchar(32), @email varchar(100)
AS
SET NOCOUNT ON
UPDATE dbo.ACCOUNT_TBL_DETAIL SET email = @email WHERE account = @account
SELECT @@ROWCOUNT AS changed
GO

-- EventGM begin
USE [ACCOUNT_DBF]
GO
-- F player, J helper, K Event GM (2026-12-10, custom), L/M/N GM 1-3, (2026-11-19: no VIP 1-4 letters A/B/C/E here: the website gives and takes them from
-- the VIP list, vip.sql) O operator, P administrator (Source/_Common/authorization.h). The letters are compared as written (BINARY), so a
-- lower-case one is refused.
IF OBJECT_ID(N'dbo.usp_AdminSetLoginAuthority', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminSetLoginAuthority
GO
CREATE PROCEDURE dbo.usp_AdminSetLoginAuthority
	@account varchar(32), @authority char(1)
AS
SET NOCOUNT ON
IF @authority IS NULL OR CAST(@authority AS binary(1)) NOT IN (0x46, 0x4A, 0x4B, 0x4C, 0x4D, 0x4E, 0x4F, 0x50)
BEGIN
	SELECT -1 AS changed
	RETURN
END
UPDATE dbo.ACCOUNT_TBL_DETAIL SET m_chLoginAuthority = @authority WHERE account = @account
SELECT @@ROWCOUNT AS changed
GO
-- EventGM end

-- A ban: LOGIN_STR refuses a login while BlockTime >= today. NULL means unban: yesterday, as a new account has.
-- A date must be today or later, or 99991231 (forever); anything else is refused with -1.
IF OBJECT_ID(N'dbo.usp_AdminSetBlockTime', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminSetBlockTime
GO
CREATE PROCEDURE dbo.usp_AdminSetBlockTime
	@account varchar(32), @blockTime char(8) = NULL
AS
SET NOCOUNT ON
DECLARE @today char(8)
SET @today = CONVERT(char(8), GETDATE(), 112)
IF @blockTime IS NULL
	SET @blockTime = CONVERT(char(8), GETDATE() - 1, 112)
ELSE IF @blockTime <> '99991231' AND (PATINDEX('%[^0-9]%', @blockTime) > 0 OR ISDATE(@blockTime) = 0 OR @blockTime < @today)
BEGIN
	SELECT -1 AS changed
	RETURN
END
UPDATE dbo.ACCOUNT_TBL_DETAIL SET BlockTime = @blockTime WHERE account = @account
SELECT @@ROWCOUNT AS changed
GO

-- 2026-12-25 (Reports tab): the accounts made on each of the last @days days
IF OBJECT_ID(N'dbo.usp_AdminNewAccountsByDay', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminNewAccountsByDay
GO
CREATE PROCEDURE dbo.usp_AdminNewAccountsByDay
	@days int = 30
AS
SET NOCOUNT ON
IF @days IS NULL OR @days < 1 OR @days > 90 SET @days = 30
SELECT CONVERT(char(8), regdate, 112) AS day, COUNT(*) AS made
FROM dbo.ACCOUNT_TBL_DETAIL
WHERE regdate >= DATEADD(day, 1 - @days, CONVERT(date, GETDATE()))
GROUP BY CONVERT(char(8), regdate, 112)
ORDER BY day
GO

-- ---------------------------------------------------------------------------------------------------------------
-- The login, and its rights in ACCOUNT_DBF
-- ---------------------------------------------------------------------------------------------------------------
USE [master]
GO
IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'flyffweb_admin')
	CREATE LOGIN [flyffweb_admin] WITH PASSWORD = N'$(Password)', CHECK_POLICY = ON, CHECK_EXPIRATION = OFF,
		DEFAULT_DATABASE = [ACCOUNT_DBF]
ELSE
	ALTER LOGIN [flyffweb_admin] WITH PASSWORD = N'$(Password)', CHECK_POLICY = ON
GO

USE [ACCOUNT_DBF]
GO
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_admin')
	CREATE USER [flyffweb_admin] FOR LOGIN [flyffweb_admin]
GO
GRANT EXECUTE ON OBJECT::dbo.usp_AdminLogBegin TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminLogEnd TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminLogRead TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminRecentLogins TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminAccountSearch TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminAccountPage TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminAccountGet TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminSetPassword TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminSetEmail TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminSetBlockTime TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminNewAccountsByDay TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_CreateNewAccount TO [flyffweb_admin]
GO
-- EventGM begin
USE [ACCOUNT_DBF]
GO
GRANT EXECUTE ON OBJECT::dbo.usp_AdminSetLoginAuthority TO [flyffweb_admin]
GO
-- EventGM end

-- ---------------------------------------------------------------------------------------------------------------
-- Characters (CHARACTER_01_DBF)
-- ---------------------------------------------------------------------------------------------------------------
USE [CHARACTER_01_DBF]
GO
-- EventGM begin
USE [CHARACTER_01_DBF]
GO
IF OBJECT_ID(N'dbo.usp_AdminSetCharacterAuthority', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminSetCharacterAuthority
GO
CREATE PROCEDURE dbo.usp_AdminSetCharacterAuthority
	@account varchar(32), @authority char(1)
AS
SET NOCOUNT ON
IF @authority IS NULL OR CAST(@authority AS binary(1)) NOT IN (0x46, 0x4A, 0x4B, 0x4C, 0x4D, 0x4E, 0x4F, 0x50)
BEGIN
	SELECT -1 AS changed
	RETURN
END
UPDATE dbo.CHARACTER_TBL SET m_chAuthority = @authority WHERE account = @account AND serverindex = '01'
SELECT @@ROWCOUNT AS changed
GO

-- One character's own letter (2026-11-17), the same letters. The Database server reads it fresh each time the
-- character enters the game (DbManagerJoin.cpp:237; CMover::Copy copies it even from its memory), so it needs no stop.
IF OBJECT_ID(N'dbo.usp_AdminCharacterAuthority', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminCharacterAuthority
GO
CREATE PROCEDURE dbo.usp_AdminCharacterAuthority
	@idPlayer char(7), @authority char(1)
AS
SET NOCOUNT ON
IF @authority IS NULL OR CAST(@authority AS binary(1)) NOT IN (0x46, 0x4A, 0x4B, 0x4C, 0x4D, 0x4E, 0x4F, 0x50)
BEGIN
	SELECT -1 AS changed
	RETURN
END
UPDATE dbo.CHARACTER_TBL SET m_chAuthority = @authority WHERE m_idPlayer = @idPlayer AND serverindex = '01'
SELECT @@ROWCOUNT AS changed
GO

-- 2026-12-10 (custom, the owner's request): empties every character of an account that stops being an Event GM (deleted
-- ones too): bags, worn items, pocket bags, banks, mails, items on their way and penya, all or nothing. '$' is an
-- empty list, as a new character's row has it (the server then uses an empty bag's own order). Items already delivered
-- (ItemFlag 1) are only history and stay. The panel runs it only while the Database and World servers are stopped:
-- they keep characters and mails in memory.
IF OBJECT_ID(N'dbo.usp_AdminWipeAccountItems', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminWipeAccountItems
GO
CREATE PROCEDURE dbo.usp_AdminWipeAccountItems
	@account varchar(32)
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @ids TABLE (m_idPlayer char(7) NOT NULL PRIMARY KEY)
BEGIN TRANSACTION
INSERT @ids SELECT DISTINCT m_idPlayer FROM dbo.CHARACTER_TBL WHERE account = @account AND serverindex = '01' AND m_idPlayer IS NOT NULL
UPDATE t SET m_Inventory = '$', m_apIndex = '$', m_adwEquipment = '$', m_dwObjIndex = '$'
	FROM dbo.INVENTORY_TBL t JOIN @ids i ON i.m_idPlayer = t.m_idPlayer WHERE t.serverindex = '01'
UPDATE t SET m_extInventory = '$', m_InventoryPiercing = '$', szInventoryPet = '$'
	FROM dbo.INVENTORY_EXT_TBL t JOIN @ids i ON i.m_idPlayer = t.m_idPlayer WHERE t.serverindex = '01'
UPDATE t SET szItem = '$', szIndex = '$', szObjIndex = '$'
	FROM dbo.tblPocket t JOIN @ids i ON i.m_idPlayer = t.idPlayer WHERE t.serverindex = '01'
UPDATE t SET szExt = '$', szPiercing = '$', szPet = '$'
	FROM dbo.tblPocketExt t JOIN @ids i ON i.m_idPlayer = t.idPlayer WHERE t.serverindex = '01'
UPDATE t SET m_Bank = '$', m_apIndex_Bank = '$', m_dwObjIndex_Bank = '$', m_dwGoldBank = 0
	FROM dbo.BANK_TBL t JOIN @ids i ON i.m_idPlayer = t.m_idPlayer WHERE t.serverindex = '01'
UPDATE t SET m_extBank = '$', m_BankPiercing = '$', szBankPet = '$'
	FROM dbo.BANK_EXT_TBL t JOIN @ids i ON i.m_idPlayer = t.m_idPlayer WHERE t.serverindex = '01'
-- no pet out and no board ridden: their items are gone
UPDATE t SET m_dwGold = 0, m_dwPetId = -1, m_dwRideItemIdx = 0
	FROM dbo.CHARACTER_TBL t JOIN @ids i ON i.m_idPlayer = t.m_idPlayer WHERE t.serverindex = '01'
-- '51': mails a tool has put in and the Database server has not taken up yet
DELETE t FROM dbo.MAIL_TBL t JOIN @ids i ON i.m_idPlayer = t.idReceiver WHERE t.serverindex IN ('01', '51')
DELETE t FROM dbo.ITEM_SEND_TBL t JOIN @ids i ON i.m_idPlayer = t.m_idPlayer WHERE t.serverindex = '01' AND t.ItemFlag = 0
COMMIT TRANSACTION
SELECT COUNT(*) AS changed FROM @ids
GO
-- EventGM end

IF OBJECT_ID(N'dbo.usp_AdminCharacterSearch', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminCharacterSearch
GO
CREATE PROCEDURE dbo.usp_AdminCharacterSearch
	@name varchar(32) = NULL, @account varchar(32) = NULL
AS
SET NOCOUNT ON
DECLARE @pattern varchar(130)
SET @pattern = REPLACE(REPLACE(REPLACE(ISNULL(@name, ''), '[', '[[]'), '%', '[%]'), '_', '[_]') + '%'
SELECT TOP 50 m_idPlayer AS idPlayer, m_szName AS name, account, m_nLevel AS level, m_nJob AS job, playerslot AS slot,
	CAST(CASE WHEN isblock = 'D' THEN 1 ELSE 0 END AS bit) AS deleted,
	CAST(CASE WHEN MultiServer > 0 THEN 1 ELSE 0 END AS bit) AS online, dwWorldID AS worldId, m_chAuthority AS authority
FROM dbo.CHARACTER_TBL
WHERE serverindex = '01'
	AND (@name IS NULL OR m_szName LIKE @pattern)
	AND (@account IS NULL OR account = @account)
ORDER BY m_szName
GO

-- One page of the character list (2026-11-17): every character (deleted ones too), or those of a name prefix or an exact
-- account, by name; @count rows (1 to 50) from row @offset, and @total, how many match in all.
IF OBJECT_ID(N'dbo.usp_AdminCharacterPage', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminCharacterPage
GO
-- 2026-12-25: @show, a quick filter: 'online', 'staff' (the character's own letter is not a player's or a VIP's),
-- 'deleted'. Anything else: no filter.
CREATE PROCEDURE dbo.usp_AdminCharacterPage
	@offset int, @count int, @name varchar(32) = NULL, @account varchar(32) = NULL, @total int OUTPUT, @show varchar(8) = NULL
AS
SET NOCOUNT ON
IF @offset IS NULL OR @offset < 0 SET @offset = 0
IF @count IS NULL OR @count < 1 OR @count > 50 SET @count = 10
DECLARE @pattern varchar(130)
SET @pattern = REPLACE(REPLACE(REPLACE(ISNULL(@name, ''), '[', '[[]'), '%', '[%]'), '_', '[_]') + '%'
SELECT @total = COUNT(*)
FROM dbo.CHARACTER_TBL
WHERE serverindex = '01'
	AND (@name IS NULL OR m_szName LIKE @pattern)
	AND (@account IS NULL OR account = @account)
	AND (@show IS NULL OR @show NOT IN ('online', 'staff', 'deleted')
		OR (@show = 'online' AND MultiServer > 0)
		OR (@show = 'staff' AND m_chAuthority NOT IN ('F', 'A', 'B', 'C', 'E'))
		OR (@show = 'deleted' AND isblock = 'D'))
SELECT m_idPlayer AS idPlayer, m_szName AS name, account, m_nLevel AS level, m_nJob AS job, playerslot AS slot,
	CAST(CASE WHEN isblock = 'D' THEN 1 ELSE 0 END AS bit) AS deleted,
	CAST(CASE WHEN MultiServer > 0 THEN 1 ELSE 0 END AS bit) AS online, dwWorldID AS worldId, m_chAuthority AS authority
FROM dbo.CHARACTER_TBL
WHERE serverindex = '01'
	AND (@name IS NULL OR m_szName LIKE @pattern)
	AND (@account IS NULL OR account = @account)
	AND (@show IS NULL OR @show NOT IN ('online', 'staff', 'deleted')
		OR (@show = 'online' AND MultiServer > 0)
		OR (@show = 'staff' AND m_chAuthority NOT IN ('F', 'A', 'B', 'C', 'E'))
		OR (@show = 'deleted' AND isblock = 'D'))
ORDER BY m_szName, m_idPlayer
OFFSET @offset ROWS FETCH NEXT @count ROWS ONLY
GO

IF OBJECT_ID(N'dbo.usp_AdminCharacterGet', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminCharacterGet
GO
CREATE PROCEDURE dbo.usp_AdminCharacterGet
	@idPlayer char(7)
AS
SET NOCOUNT ON
SELECT c.m_idPlayer AS idPlayer, c.m_szName AS name, c.account, c.m_nLevel AS level, c.m_nJob AS job, c.playerslot AS slot,
	CAST(CASE WHEN c.isblock = 'D' THEN 1 ELSE 0 END AS bit) AS deleted,
	CAST(CASE WHEN c.MultiServer > 0 THEN 1 ELSE 0 END AS bit) AS online, c.dwWorldID AS worldId, c.m_chAuthority AS authority,
	c.m_dwGold AS gold, c.m_vPos_x AS x, c.m_vPos_y AS y, c.m_vPos_z AS z, c.CreateTime AS created,
	c.TotalPlayTime AS playTimeSeconds, CASE WHEN c.isblock = 'D' THEN c.End_Time END AS deletedAt,
	CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.GUILD_MEMBER_TBL g WHERE g.m_idPlayer = c.m_idPlayer AND g.serverindex = c.serverindex)
		THEN 1 ELSE 0 END AS bit) AS inGuild
FROM dbo.CHARACTER_TBL c
WHERE c.m_idPlayer = @idPlayer AND c.serverindex = '01'
GO

-- The accounts never counted as players (web-login.sql makes it too; whichever runs first makes it).
IF OBJECT_ID(N'dbo.WEB_NOT_COUNTED', N'U') IS NULL
	CREATE TABLE dbo.WEB_NOT_COUNTED (account varchar(32) NOT NULL CONSTRAINT PK_WEB_NOT_COUNTED PRIMARY KEY)
GO

IF OBJECT_ID(N'dbo.usp_AdminOnlineList', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminOnlineList
GO
CREATE PROCEDURE dbo.usp_AdminOnlineList
AS
SET NOCOUNT ON
SELECT c.m_idPlayer AS idPlayer, c.m_szName AS name, c.account, c.m_nLevel AS level, c.m_nJob AS job, c.playerslot AS slot,
	CAST(CASE WHEN c.isblock = 'D' THEN 1 ELSE 0 END AS bit) AS deleted, CAST(1 AS bit) AS online, c.dwWorldID AS worldId,
	c.m_chAuthority AS authority,
	CAST(CASE WHEN n.account IS NULL THEN 1 ELSE 0 END AS bit) AS counted
FROM dbo.CHARACTER_TBL c
LEFT JOIN dbo.WEB_NOT_COUNTED n ON n.account = c.account
WHERE c.serverindex = '01' AND c.MultiServer > 0
ORDER BY CAST(CASE WHEN n.account IS NULL THEN 0 ELSE 1 END AS int), c.m_szName
GO

-- The panel calls the character edits below only while the Database and World servers are stopped (spec 4.3).
IF OBJECT_ID(N'dbo.usp_AdminCharacterRename', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminCharacterRename
GO
CREATE PROCEDURE dbo.usp_AdminCharacterRename
	@idPlayer char(7), @name varchar(32)
AS
SET NOCOUNT ON
SET XACT_ABORT ON
BEGIN TRANSACTION
IF NOT EXISTS (SELECT 1 FROM dbo.CHARACTER_TBL WITH (UPDLOCK, HOLDLOCK) WHERE m_idPlayer = @idPlayer AND serverindex = '01')
BEGIN
	COMMIT TRANSACTION
	SELECT 'missing' AS result
	RETURN
END
IF EXISTS (SELECT 1 FROM dbo.CHARACTER_TBL WITH (UPDLOCK, HOLDLOCK) WHERE m_szName = @name AND m_idPlayer <> @idPlayer)
BEGIN
	COMMIT TRANSACTION
	SELECT 'taken' AS result
	RETURN
END
UPDATE dbo.CHARACTER_TBL SET m_szName = @name WHERE m_idPlayer = @idPlayer AND serverindex = '01'
COMMIT TRANSACTION
SELECT 'ok' AS result
GO

IF OBJECT_ID(N'dbo.usp_AdminCharacterSetGold', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminCharacterSetGold
GO
CREATE PROCEDURE dbo.usp_AdminCharacterSetGold
	@idPlayer char(7), @gold int
AS
SET NOCOUNT ON
IF @gold IS NULL OR @gold < 0 OR @gold > 2000000000
BEGIN
	SELECT -1 AS changed
	RETURN
END
UPDATE dbo.CHARACTER_TBL SET m_dwGold = @gold WHERE m_idPlayer = @idPlayer AND serverindex = '01'
SELECT @@ROWCOUNT AS changed
GO

IF OBJECT_ID(N'dbo.usp_AdminCharacterMove', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminCharacterMove
GO
CREATE PROCEDURE dbo.usp_AdminCharacterMove
	@idPlayer char(7), @worldId int, @x real, @y real, @z real
AS
SET NOCOUNT ON
UPDATE dbo.CHARACTER_TBL SET dwWorldID = @worldId, m_vPos_x = @x, m_vPos_y = @y, m_vPos_z = @z
WHERE m_idPlayer = @idPlayer AND serverindex = '01'
SELECT @@ROWCOUNT AS changed
GO

-- The game's own delete (CHARACTER_STR 'D1'): a guild member is refused (the Core server takes them out of the guild,
-- and it is stopped); otherwise isblock 'D', End_Time yyyymmddhhmi, BlockTime yyyymmdd, and friends marked 'D' both
-- ways. CHARACTER_DELETE_STR removes 'D' rows after 7 days.
IF OBJECT_ID(N'dbo.usp_AdminCharacterDelete', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminCharacterDelete
GO
CREATE PROCEDURE dbo.usp_AdminCharacterDelete
	@idPlayer char(7)
AS
SET NOCOUNT ON
SET XACT_ABORT ON
IF NOT EXISTS (SELECT 1 FROM dbo.CHARACTER_TBL WHERE m_idPlayer = @idPlayer AND serverindex = '01' AND isblock <> 'D')
BEGIN
	SELECT 'missing' AS result
	RETURN
END
IF EXISTS (SELECT 1 FROM dbo.GUILD_MEMBER_TBL WHERE m_idPlayer = @idPlayer AND serverindex = '01')
BEGIN
	SELECT 'guild' AS result
	RETURN
END
DECLARE @now datetime, @currDate char(12)
SET @now = GETDATE()
SET @currDate = CONVERT(char(8), @now, 112) + RIGHT('00' + CONVERT(varchar(2), DATEPART(hh, @now)), 2)
	+ RIGHT('00' + CONVERT(varchar(2), DATEPART(mi, @now)), 2)
BEGIN TRANSACTION
UPDATE dbo.CHARACTER_TBL SET isblock = 'D', End_Time = @currDate, BlockTime = LEFT(@currDate, 8)
WHERE m_idPlayer = @idPlayer AND serverindex = '01'
UPDATE dbo.MESSENGER_TBL SET State = 'D' WHERE m_idPlayer = @idPlayer AND serverindex = '01'
UPDATE dbo.MESSENGER_TBL SET State = 'D' WHERE f_idPlayer = @idPlayer AND serverindex = '01'
COMMIT TRANSACTION
SELECT 'ok' AS result
GO

-- Undo a delete within 7 days, while no live character of the account holds the slot and no live character has taken
-- the name (the game's create checks names among live characters only, so a new one can take a deleted one's name).
-- Friends stay deleted.
IF OBJECT_ID(N'dbo.usp_AdminCharacterUndelete', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminCharacterUndelete
GO
CREATE PROCEDURE dbo.usp_AdminCharacterUndelete
	@idPlayer char(7)
AS
SET NOCOUNT ON
DECLARE @account varchar(32), @slot int, @end char(12), @name varchar(32)
SELECT @account = account, @slot = playerslot, @end = End_Time, @name = m_szName
FROM dbo.CHARACTER_TBL WHERE m_idPlayer = @idPlayer AND serverindex = '01' AND isblock = 'D'
IF @account IS NULL
BEGIN
	SELECT 'missing' AS result
	RETURN
END
IF @end IS NULL OR LEFT(@end, 8) <= CONVERT(char(8), DATEADD(d, -7, GETDATE()), 112)
BEGIN
	SELECT 'too_old' AS result
	RETURN
END
IF EXISTS (SELECT 1 FROM dbo.CHARACTER_TBL WHERE account = @account AND serverindex = '01' AND playerslot = @slot
	AND isblock = 'F' AND m_idPlayer <> @idPlayer)
BEGIN
	SELECT 'slot_taken' AS result
	RETURN
END
IF EXISTS (SELECT 1 FROM dbo.CHARACTER_TBL WHERE m_szName = @name AND serverindex = '01' AND isblock = 'F'
	AND m_idPlayer <> @idPlayer)
BEGIN
	SELECT 'name_taken' AS result
	RETURN
END
UPDATE dbo.CHARACTER_TBL SET isblock = 'F', End_Time = NULL, BlockTime = CONVERT(char(8), GETDATE() - 1, 112)
WHERE m_idPlayer = @idPlayer AND serverindex = '01'
SELECT 'ok' AS result
GO

-- ---------------------------------------------------------------------------------------------------------------
-- Item and penya sends (ITEM_SEND_TBL): handed over by the Database server when the character enters the world.
-- The panel's rows carry ItemBillingNo 'ADMIN<audit id>'; only those can be cancelled, and only before delivery.
-- m_bCharged 1 = an ordinary item: the Database server reads 0 (the column's default) as PREMIUM (no guild bank, mail
-- or drop; CDbManager::GetSendItem, DbManager.cpp:1501). 2026-12-02 (owner: make the Send tab's items normal).
-- ---------------------------------------------------------------------------------------------------------------
IF OBJECT_ID(N'dbo.usp_AdminItemSend', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminItemSend
GO
CREATE PROCEDURE dbo.usp_AdminItemSend
	@idPlayer char(7), @itemName varchar(32), @count int, @upgrade int, @billingNo char(21)
AS
SET NOCOUNT ON
IF NOT EXISTS (SELECT 1 FROM dbo.CHARACTER_TBL WHERE m_idPlayer = @idPlayer AND serverindex = '01')
	OR @count IS NULL OR @count < 1 OR @upgrade IS NULL OR @upgrade < 0 OR @upgrade > 10
BEGIN
	SELECT -1 AS no
	RETURN
END
INSERT dbo.ITEM_SEND_TBL (m_idPlayer, serverindex, Item_Name, Item_count, m_nAbilityOption, End_Time, m_bItemResist,
	m_nResistAbilityOption, m_bCharged, idSender, nPiercedSize, adwItemId0, adwItemId1, adwItemId2, adwItemId3,
	m_dwKeepTime, ItemFlag, ReceiveDt, nRandomOptItemId, ItemBillingNo, adwItemId4, adwItemId5, adwItemId6, adwItemId7,
	adwItemId8, adwItemId9, nUMPiercedSize, adwUMItemId0, adwUMItemId1, adwUMItemId2, adwUMItemId3, adwUMItemId4)
VALUES (@idPlayer, '01', @itemName, @count, @upgrade, NULL, 0,
	0, 1, '0000000', 0, 0, 0, 0, 0,
	0, 0, GETDATE(), 0, @billingNo, 0, 0, 0, 0,
	0, 0, 0, 0, 0, 0, 0, 0)
SELECT CAST(SCOPE_IDENTITY() AS int) AS no
GO

IF OBJECT_ID(N'dbo.usp_AdminItemSendList', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminItemSendList
GO
CREATE PROCEDURE dbo.usp_AdminItemSendList
	@idPlayer char(7)
AS
SET NOCOUNT ON
SELECT m_nNo AS no, Item_Name AS item, Item_count AS count, m_nAbilityOption AS upgrade, ReceiveDt AS received,
	CAST(CASE WHEN ItemBillingNo LIKE 'ADMIN%' THEN 1 ELSE 0 END AS bit) AS byPanel
FROM dbo.ITEM_SEND_TBL
WHERE m_idPlayer = @idPlayer AND serverindex = '01' AND ItemFlag = 0
ORDER BY m_nNo
GO

-- 2026-12-25: how many sends are not yet delivered, of every character (the Status tab's "Needs you" card)
IF OBJECT_ID(N'dbo.usp_AdminItemSendCount', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminItemSendCount
GO
CREATE PROCEDURE dbo.usp_AdminItemSendCount
AS
SET NOCOUNT ON
SELECT COUNT(*) AS waiting FROM dbo.ITEM_SEND_TBL WHERE serverindex = '01' AND ItemFlag = 0
GO

IF OBJECT_ID(N'dbo.usp_AdminItemSendCancel', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminItemSendCancel
GO
CREATE PROCEDURE dbo.usp_AdminItemSendCancel
	@idPlayer char(7), @no int
AS
SET NOCOUNT ON
DELETE dbo.ITEM_SEND_TBL
WHERE m_nNo = @no AND m_idPlayer = @idPlayer AND serverindex = '01' AND ItemFlag = 0 AND ItemBillingNo LIKE 'ADMIN%'
SELECT @@ROWCOUNT AS changed
GO

-- 2026-12-25 (Economy tab) ------------------------------------------------------------------------------------------
-- One row per day and character with 1,000,000 penya or more (bag + bank), kept 30 days: the Economy tab compares
-- today with the day before to show who gained the most.
IF OBJECT_ID(N'dbo.ADMIN_GOLD_DAY_TBL', N'U') IS NULL
	CREATE TABLE dbo.ADMIN_GOLD_DAY_TBL (
		day char(8) NOT NULL, m_idPlayer char(7) NOT NULL, gold bigint NOT NULL, perin bigint NULL, chip bigint NULL,
		CONSTRAINT PK_ADMIN_GOLD_DAY_TBL PRIMARY KEY CLUSTERED (day, m_idPlayer)
	)
GO
-- 2026-12-28 (owner: "include the Perins and Redchip in Watch log and Economy"): a day's rows also keep the
-- character's Perins and Red Chips. NULL: a row written before this (that day's rows compare penya only). Today's
-- rows are written again, with the counts, so tomorrow's gains already count them.
IF COL_LENGTH(N'dbo.ADMIN_GOLD_DAY_TBL', N'perin') IS NULL
BEGIN
	ALTER TABLE dbo.ADMIN_GOLD_DAY_TBL ADD perin bigint NULL, chip bigint NULL
	DELETE dbo.ADMIN_GOLD_DAY_TBL WHERE day = CONVERT(char(8), GETDATE(), 112)
END
GO
IF OBJECT_ID(N'dbo.fn_AdminCurrencies', N'TF') IS NOT NULL DROP FUNCTION dbo.fn_AdminCurrencies
GO
IF OBJECT_ID(N'dbo.fn_AdminItemCount', N'FN') IS NOT NULL DROP FUNCTION dbo.fn_AdminItemCount
GO
-- How many of an item one saved item text holds, read as the panel reads it (insights.ts countItem): records end
-- with '/', the text with '$'; a record's comma fields are 0 its place, 1 the item id, 5 how many. The id is looked
-- for as ',id,' and counted only where it is field 1 (no comma between the record's start and it) of a record with
-- a whole number above 0 as field 5.
CREATE FUNCTION dbo.fn_AdminItemCount (@items varchar(max), @itemId int)
RETURNS bigint
AS
BEGIN
	DECLARE @total bigint, @needle varchar(16), @at int, @head varchar(16), @slash int, @next int, @recordEnd int, @c int, @fieldEnd int, @num varchar(32)
	SET @total = 0
	IF @items IS NULL RETURN 0
	SET @needle = ',' + CAST(@itemId AS varchar(12)) + ','
	SET @at = CHARINDEX(@needle, @items)
	WHILE @at > 0
	BEGIN
		-- field 0 of this record: from after the last '/' before @at (or the text's start) up to @at. It is a place
		-- number, so the 16 characters before @at are enough to see it whole.
		SET @head = CASE WHEN @at > 16 THEN SUBSTRING(@items, @at - 16, 16) ELSE LEFT(@items, @at - 1) END
		SET @slash = CHARINDEX('/', REVERSE(@head))
		IF @slash > 0 SET @head = RIGHT(@head, @slash - 1)
		IF CHARINDEX(',', @head) = 0
		BEGIN
			SET @next = @at + LEN(@needle)                       -- where field 2 starts
			SET @recordEnd = CHARINDEX('/', @items, @next)
			IF @recordEnd = 0 SET @recordEnd = LEN(@items) + 1
			SET @c = CHARINDEX(',', @items, @next)               -- the comma after field 2
			IF @c > 0 SET @c = CHARINDEX(',', @items, @c + 1)    -- after field 3
			IF @c > 0 SET @c = CHARINDEX(',', @items, @c + 1)    -- after field 4: field 5 starts at @c + 1
			IF @c > 0 AND @c < @recordEnd
			BEGIN
				SET @fieldEnd = CHARINDEX(',', @items, @c + 1)
				IF @fieldEnd = 0 OR @fieldEnd > @recordEnd SET @fieldEnd = @recordEnd
				SET @num = LTRIM(RTRIM(REPLACE(SUBSTRING(@items, @c + 1, @fieldEnd - @c - 1), '$', '')))
				IF LEN(@num) BETWEEN 1 AND 9 AND PATINDEX('%[^0-9]%', @num) = 0 SET @total = @total + CAST(@num AS int)
			END
		END
		SET @at = CHARINDEX(@needle, @items, @at + 1)
	END
	RETURN @total
END
GO
-- The function is checked where it is installed: a wrong count stops the script here, before anything reads it.
-- 8 = 5 + 3: the 26456 that is another item's count (field 5 of the Wooden Sword) and the record cut short count nothing.
IF dbo.fn_AdminItemCount('0,26456,0,0,,5,0,0,0/1,21,0,0,,26456,0,0,0/7,26456,0,0,,3,0,0,0/9,26456,0/$', 26456) <> 8
	OR dbo.fn_AdminItemCount('3,26460,0,0,,120,0,0,0/$', 26460) <> 120
	OR dbo.fn_AdminItemCount('3,26460,0,0,,120,0,0,0/$', 26456) <> 0
	OR dbo.fn_AdminItemCount('$', 26456) <> 0
	RAISERROR('fn_AdminItemCount counts wrong: the Economy and Watch tabs would show wrong Perins and Red Chips. Stop and report this.', 16, 1)
GO
-- Each character's Perins (26456) and Red Chips (26460): bag (worn items too), bank and pocket bags together. Only
-- characters that have one; deleted characters are left out.
CREATE FUNCTION dbo.fn_AdminCurrencies ()
RETURNS @own TABLE (m_idPlayer char(7) NOT NULL, perin bigint NOT NULL, chip bigint NOT NULL)
AS
BEGIN
	DECLARE @perinLike varchar(16), @chipLike varchar(16)
	SET @perinLike = '%,26456,%'
	SET @chipLike = '%,26460,%'
	DECLARE @found TABLE (m_idPlayer char(7) NOT NULL, perin bigint NOT NULL, chip bigint NOT NULL)
	INSERT @found (m_idPlayer, perin, chip)
	SELECT i.m_idPlayer, dbo.fn_AdminItemCount(CAST(i.m_Inventory AS varchar(max)), 26456), dbo.fn_AdminItemCount(CAST(i.m_Inventory AS varchar(max)), 26460)
	FROM dbo.INVENTORY_TBL i
	JOIN dbo.CHARACTER_TBL c ON c.m_idPlayer = i.m_idPlayer AND c.serverindex = i.serverindex
	WHERE i.serverindex = '01' AND c.isblock <> 'D' AND (i.m_Inventory LIKE @perinLike OR i.m_Inventory LIKE @chipLike)
	INSERT @found (m_idPlayer, perin, chip)
	SELECT b.m_idPlayer, dbo.fn_AdminItemCount(CAST(b.m_Bank AS varchar(max)), 26456), dbo.fn_AdminItemCount(CAST(b.m_Bank AS varchar(max)), 26460)
	FROM dbo.BANK_TBL b
	JOIN dbo.CHARACTER_TBL c ON c.m_idPlayer = b.m_idPlayer AND c.serverindex = b.serverindex
	WHERE b.serverindex = '01' AND c.isblock <> 'D' AND (b.m_Bank LIKE @perinLike OR b.m_Bank LIKE @chipLike)
	INSERT @found (m_idPlayer, perin, chip)
	SELECT p.idPlayer, dbo.fn_AdminItemCount(CAST(p.szItem AS varchar(max)), 26456), dbo.fn_AdminItemCount(CAST(p.szItem AS varchar(max)), 26460)
	FROM dbo.tblPocket p
	JOIN dbo.CHARACTER_TBL c ON c.m_idPlayer = p.idPlayer AND c.serverindex = p.serverindex
	WHERE p.serverindex = '01' AND c.isblock <> 'D' AND (p.szItem LIKE @perinLike OR p.szItem LIKE @chipLike)
	INSERT @own (m_idPlayer, perin, chip)
	SELECT m_idPlayer, SUM(perin), SUM(chip) FROM @found GROUP BY m_idPlayer HAVING SUM(perin) > 0 OR SUM(chip) > 0
	RETURN
END
GO
IF OBJECT_ID(N'dbo.usp_AdminGoldSnapshot', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminGoldSnapshot
GO
-- Writes today's rows once (the first call of the day), and drops rows older than 30 days. Returns the rows written.
-- A row: a character with 1,000,000 penya or more (bag + bank), or with a Perin or a Red Chip.
CREATE PROCEDURE dbo.usp_AdminGoldSnapshot
AS
SET NOCOUNT ON
DECLARE @day char(8), @written int
DECLARE @cur TABLE (m_idPlayer char(7) NOT NULL, perin bigint NOT NULL, chip bigint NOT NULL)
SET @day = CONVERT(char(8), GETDATE(), 112)
SET @written = 0
IF NOT EXISTS (SELECT 1 FROM dbo.ADMIN_GOLD_DAY_TBL WHERE day = @day)
BEGIN
	INSERT @cur (m_idPlayer, perin, chip) SELECT m_idPlayer, perin, chip FROM dbo.fn_AdminCurrencies()
	INSERT dbo.ADMIN_GOLD_DAY_TBL (day, m_idPlayer, gold, perin, chip)
	SELECT @day, c.m_idPlayer, CAST(c.m_dwGold AS bigint) + ISNULL(b.m_dwGoldBank, 0), ISNULL(k.perin, 0), ISNULL(k.chip, 0)
	FROM dbo.CHARACTER_TBL c
	LEFT JOIN dbo.BANK_TBL b ON b.m_idPlayer = c.m_idPlayer AND b.serverindex = c.serverindex
	LEFT JOIN @cur k ON k.m_idPlayer = c.m_idPlayer COLLATE DATABASE_DEFAULT
	WHERE c.serverindex = '01' AND c.isblock <> 'D'
		AND (CAST(c.m_dwGold AS bigint) + ISNULL(b.m_dwGoldBank, 0) >= 1000000 OR k.m_idPlayer IS NOT NULL)
	SET @written = @@ROWCOUNT
	DELETE dbo.ADMIN_GOLD_DAY_TBL WHERE day < CONVERT(char(8), DATEADD(day, -30, GETDATE()), 112)
END
SELECT @written AS written
GO

IF OBJECT_ID(N'dbo.usp_AdminEconomy', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminEconomy
GO
-- Five results: the totals; the 20 richest characters; the 20 who gained the most since the compared day (the
-- newest day before today, else today's own rows); the 20 with the most Red Chips; the 20 who gained the most Red
-- Chips. 2026-12-28: a Perin counts as 100,000,000 penya in "richest" and in the gains. While the compared day's
-- rows were written before Perins were counted (currenciesCompared 0) the gains compare penya only, and nobody
-- gained a Red Chip. The Perin and Red Chip totals also count guild banks and the mail (not taken, not deleted).
CREATE PROCEDURE dbo.usp_AdminEconomy
AS
SET NOCOUNT ON
DECLARE @today char(8), @base char(8), @counted bit, @perinLike varchar(16), @chipLike varchar(16)
DECLARE @guildPerin bigint, @guildChip bigint, @mailPerin bigint, @mailChip bigint
SET @today = CONVERT(char(8), GETDATE(), 112)
SET @perinLike = '%,26456,%'
SET @chipLike = '%,26460,%'
SELECT @base = MAX(day) FROM dbo.ADMIN_GOLD_DAY_TBL WHERE day < @today
IF @base IS NULL SELECT @base = MAX(day) FROM dbo.ADMIN_GOLD_DAY_TBL
SET @counted = 0
IF EXISTS (SELECT 1 FROM dbo.ADMIN_GOLD_DAY_TBL WHERE day = @base AND perin IS NOT NULL) SET @counted = 1

DECLARE @cur TABLE (m_idPlayer char(7) NOT NULL, perin bigint NOT NULL, chip bigint NOT NULL)
INSERT @cur (m_idPlayer, perin, chip) SELECT m_idPlayer, perin, chip FROM dbo.fn_AdminCurrencies()

-- every character that is not deleted: what he has now, and what the compared day's row says
DECLARE @w TABLE (m_idPlayer char(7) NOT NULL, gold bigint NOT NULL, bank bigint NOT NULL, perin bigint NOT NULL, chip bigint NOT NULL,
	worth bigint NOT NULL, worthBefore bigint NOT NULL, perinBefore bigint NOT NULL, chipBefore bigint NOT NULL)
INSERT @w (m_idPlayer, gold, bank, perin, chip, worth, worthBefore, perinBefore, chipBefore)
SELECT c.m_idPlayer, CAST(c.m_dwGold AS bigint), CAST(ISNULL(b.m_dwGoldBank, 0) AS bigint), ISNULL(k.perin, 0), ISNULL(k.chip, 0),
	CAST(c.m_dwGold AS bigint) + ISNULL(b.m_dwGoldBank, 0) + CASE WHEN @counted = 1 THEN ISNULL(k.perin, 0) * 100000000 ELSE 0 END,
	ISNULL(d.gold, 0) + ISNULL(d.perin, 0) * 100000000, ISNULL(d.perin, 0), ISNULL(d.chip, 0)
FROM dbo.CHARACTER_TBL c
LEFT JOIN dbo.BANK_TBL b ON b.m_idPlayer = c.m_idPlayer AND b.serverindex = c.serverindex
LEFT JOIN @cur k ON k.m_idPlayer = c.m_idPlayer COLLATE DATABASE_DEFAULT
LEFT JOIN dbo.ADMIN_GOLD_DAY_TBL d ON d.day = @base AND d.m_idPlayer = c.m_idPlayer
WHERE c.serverindex = '01' AND c.isblock <> 'D'

SELECT @guildPerin = ISNULL(SUM(dbo.fn_AdminItemCount(CAST(g.m_GuildBank AS varchar(max)), 26456)), 0),
	@guildChip = ISNULL(SUM(dbo.fn_AdminItemCount(CAST(g.m_GuildBank AS varchar(max)), 26460)), 0)
FROM dbo.GUILD_BANK_TBL g
WHERE g.serverindex = '01' AND (g.m_GuildBank LIKE @perinLike OR g.m_GuildBank LIKE @chipLike)
SELECT @mailPerin = ISNULL(SUM(CASE WHEN m.dwItemId = 26456 THEN CAST(m.nItemNum AS bigint) ELSE 0 END), 0),
	@mailChip = ISNULL(SUM(CASE WHEN m.dwItemId = 26460 THEN CAST(m.nItemNum AS bigint) ELSE 0 END), 0)
FROM dbo.MAIL_TBL m
WHERE m.serverindex = '01' AND m.dwItemId IN (26456, 26460) AND m.nItemNum > 0 AND m.ItemFlag = 0 AND ISNULL(m.byRead, 0) <> 90

SELECT
	(SELECT ISNULL(SUM(gold), 0) FROM @w) AS bagGold,
	(SELECT ISNULL(SUM(bank), 0) FROM @w) AS bankGold,
	(SELECT ISNULL(SUM(CAST(m_nGuildGold AS bigint)), 0) FROM dbo.GUILD_TBL WHERE serverindex = '01') AS guildGold,
	(SELECT COUNT(*) FROM @w) AS characters,
	(SELECT ISNULL(SUM(perin), 0) FROM @w) + @guildPerin + @mailPerin AS perins,
	(SELECT ISNULL(SUM(chip), 0) FROM @w) + @guildChip + @mailChip AS chips,
	@base AS comparedDay, @counted AS currenciesCompared

SELECT TOP (20) c.m_idPlayer AS idPlayer, c.m_szName AS name, c.account, c.m_nLevel AS level, c.m_chAuthority AS authority,
	w.gold, w.bank, w.perin AS perins, w.chip AS chips
FROM @w w
JOIN dbo.CHARACTER_TBL c ON c.m_idPlayer = w.m_idPlayer COLLATE DATABASE_DEFAULT AND c.serverindex = '01'
ORDER BY w.gold + w.bank + w.perin * 100000000 DESC, w.m_idPlayer

SELECT TOP (20) c.m_idPlayer AS idPlayer, c.m_szName AS name, c.account, c.m_nLevel AS level, c.m_chAuthority AS authority,
	w.worth AS now, w.worthBefore AS before,
	CASE WHEN @counted = 1 THEN w.perin ELSE 0 END AS perins, w.perinBefore AS perinsBefore
FROM @w w
JOIN dbo.CHARACTER_TBL c ON c.m_idPlayer = w.m_idPlayer COLLATE DATABASE_DEFAULT AND c.serverindex = '01'
WHERE @base IS NOT NULL AND w.worth >= 1000000 AND w.worth > w.worthBefore
ORDER BY w.worth - w.worthBefore DESC, w.m_idPlayer

SELECT TOP (20) c.m_idPlayer AS idPlayer, c.m_szName AS name, c.account, c.m_nLevel AS level, c.m_chAuthority AS authority,
	w.chip AS now, CASE WHEN @counted = 1 THEN w.chipBefore END AS before
FROM @w w
JOIN dbo.CHARACTER_TBL c ON c.m_idPlayer = w.m_idPlayer COLLATE DATABASE_DEFAULT AND c.serverindex = '01'
WHERE w.chip > 0
ORDER BY w.chip DESC, w.m_idPlayer

SELECT TOP (20) c.m_idPlayer AS idPlayer, c.m_szName AS name, c.account, c.m_nLevel AS level, c.m_chAuthority AS authority,
	w.chip AS now, w.chipBefore AS before
FROM @w w
JOIN dbo.CHARACTER_TBL c ON c.m_idPlayer = w.m_idPlayer COLLATE DATABASE_DEFAULT AND c.serverindex = '01'
WHERE @counted = 1 AND w.chip > w.chipBefore
ORDER BY w.chip - w.chipBefore DESC, w.m_idPlayer
GO

IF OBJECT_ID(N'dbo.usp_AdminItemHolders', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminItemHolders
GO
-- Who has an item: every bag (worn items too), bank, pocket bag and guild bank whose saved text names the item id as
-- a field, with that text (the panel reads the records and counts), and the mails that still carry it (not taken, not deleted). 300 rows at most a
-- place: a place that gives all 300 is cut short, and the panel says so. Reads only. While the servers run a bag is as it was last saved.
CREATE PROCEDURE dbo.usp_AdminItemHolders
	@itemId int
AS
SET NOCOUNT ON
DECLARE @itemLike varchar(32)
SET @itemLike = '%,' + CAST(@itemId AS varchar(12)) + ',%'
SELECT TOP (300) 'bag' AS place, i.m_idPlayer AS owner, c.m_szName AS name, c.account, CAST(i.m_Inventory AS varchar(max)) AS items, 0 AS num
FROM dbo.INVENTORY_TBL i
JOIN dbo.CHARACTER_TBL c ON c.m_idPlayer = i.m_idPlayer AND c.serverindex = i.serverindex
WHERE i.serverindex = '01' AND c.isblock <> 'D' AND i.m_Inventory LIKE @itemLike
UNION ALL
SELECT TOP (300) 'bank', b.m_idPlayer, c.m_szName, c.account, CAST(b.m_Bank AS varchar(max)), 0
FROM dbo.BANK_TBL b
JOIN dbo.CHARACTER_TBL c ON c.m_idPlayer = b.m_idPlayer AND c.serverindex = b.serverindex
WHERE b.serverindex = '01' AND c.isblock <> 'D' AND b.m_Bank LIKE @itemLike
UNION ALL
SELECT TOP (300) 'pocket', p.idPlayer, c.m_szName, c.account, CAST(p.szItem AS varchar(max)), 0
FROM dbo.tblPocket p
JOIN dbo.CHARACTER_TBL c ON c.m_idPlayer = p.idPlayer AND c.serverindex = p.serverindex
WHERE p.serverindex = '01' AND c.isblock <> 'D' AND p.szItem LIKE @itemLike
UNION ALL
SELECT TOP (300) 'guild bank', CAST(g.m_idGuild AS char(7)), t.m_szGuild, NULL, CAST(g.m_GuildBank AS varchar(max)), 0
FROM dbo.GUILD_BANK_TBL g
JOIN dbo.GUILD_TBL t ON t.m_idGuild = g.m_idGuild AND t.serverindex = g.serverindex
WHERE g.serverindex = '01' AND g.m_GuildBank LIKE @itemLike
UNION ALL
SELECT TOP (300) 'mail', m.idReceiver, c.m_szName, c.account, NULL, m.nItemNum
FROM dbo.MAIL_TBL m
JOIN dbo.CHARACTER_TBL c ON c.m_idPlayer = m.idReceiver AND c.serverindex = m.serverindex
WHERE m.serverindex = '01' AND m.dwItemId = @itemId AND m.nItemNum > 0 AND m.ItemFlag = 0 AND ISNULL(m.byRead, 0) <> 90
GO

-- ---------------------------------------------------------------------------------------------------------------
-- The login's rights in CHARACTER_01_DBF
-- ---------------------------------------------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_admin')
	CREATE USER [flyffweb_admin] FOR LOGIN [flyffweb_admin]
GO
GRANT EXECUTE ON OBJECT::dbo.usp_AdminCharacterSearch TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminCharacterPage TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminCharacterGet TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminOnlineList TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminItemSendCount TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminGoldSnapshot TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminEconomy TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminItemHolders TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminCharacterRename TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminCharacterSetGold TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminCharacterMove TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminCharacterDelete TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminCharacterUndelete TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminItemSend TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminItemSendList TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminItemSendCancel TO [flyffweb_admin]
GO
-- EventGM begin
USE [CHARACTER_01_DBF]
GO
GRANT EXECUTE ON OBJECT::dbo.usp_AdminSetCharacterAuthority TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminCharacterAuthority TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminWipeAccountItems TO [flyffweb_admin]
GO
-- EventGM end

-- EventGM begin
USE [CHARACTER_01_DBF]
GO
-- 2026-12-10 (custom): the Event GM tab's picker: every Event GM character (letter K), deleted ones too
IF OBJECT_ID(N'dbo.usp_AdminEventGmCharacters', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminEventGmCharacters
GO
CREATE PROCEDURE dbo.usp_AdminEventGmCharacters
AS
SET NOCOUNT ON
SELECT m_idPlayer AS idPlayer, m_szName AS name, account
FROM dbo.CHARACTER_TBL
WHERE serverindex = '01' AND m_chAuthority = 'K'
ORDER BY m_szName, m_idPlayer
GO
GRANT EXECUTE ON OBJECT::dbo.usp_AdminEventGmCharacters TO [flyffweb_admin]
GO
-- EventGM end

-- ===============================================================================================================
-- LOGGING_01_DBF (2026-12-10): the Event GM log
-- ===============================================================================================================
-- EventGM begin
USE [LOGGING_01_DBF]
GO
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_admin')
	CREATE USER [flyffweb_admin] FOR LOGIN [flyffweb_admin]
GO
-- What one Event GM did from @from to @to (UTC, @to not included; the tables hold this machine's time), two lists:
-- 1. the lines the World logged with the tag [EventGM] (their other lines are plain GM chat);
-- 2. their trades, a row for each item they gave (one row with a null itemId when they gave none).
-- Who gave what (World MoverItem.cpp TradeLastConfirm, Database DbManagerLog.cpp LogItem): tblTradeItemLog.idPlayer is
-- the one who GAVE the item, but tblTradeDetailLog.TradeGold is the penya that character RECEIVED. So the penya the
-- Event GM gave is in the other side's row.
-- The website's Discord posts (#gm-trades) ask for the trades alone, every minute (@tradesOnly = 1: only list 2). Stock has no
-- index to find a minute by in either table, so each question would read all of it: the two indexes below.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_LOG_GAMEMASTER_TBL_player_date' AND object_id = OBJECT_ID(N'dbo.LOG_GAMEMASTER_TBL'))
	CREATE INDEX IX_LOG_GAMEMASTER_TBL_player_date ON dbo.LOG_GAMEMASTER_TBL (m_idPlayer, s_date)
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_tblTradeLog_TradeDt' AND object_id = OBJECT_ID(N'dbo.tblTradeLog'))
	CREATE INDEX IX_tblTradeLog_TradeDt ON dbo.tblTradeLog (TradeDt)
GO
IF OBJECT_ID(N'dbo.usp_AdminEventGmLog', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminEventGmLog
GO
CREATE PROCEDURE dbo.usp_AdminEventGmLog
	@idPlayer char(7), @from datetime, @to datetime, @tradesOnly bit = 0
AS
SET NOCOUNT ON
DECLARE @shift int, @localFrom datetime, @localTo datetime
SET @shift = DATEDIFF(minute, GETUTCDATE(), GETDATE())
SET @localFrom = DATEADD(minute, @shift, @from)
SET @localTo = DATEADD(minute, @shift, @to)

IF @tradesOnly = 0
SELECT TOP (500)
	DATEADD(minute, -@shift, CONVERT(datetime, LEFT(s_date, 8) + ' ' + SUBSTRING(s_date, 9, 2) + ':' + SUBSTRING(s_date, 11, 2) + ':' + SUBSTRING(s_date, 13, 2))) AS at,
	RTRIM(m_szWords) AS words
FROM dbo.LOG_GAMEMASTER_TBL
WHERE m_idPlayer = @idPlayer AND serverindex = '01' AND m_szWords LIKE '[[]EventGM] %'
	AND s_date >= CONVERT(char(8), @localFrom, 112) + REPLACE(CONVERT(char(8), @localFrom, 108), ':', '')
	AND s_date < CONVERT(char(8), @localTo, 112) + REPLACE(CONVERT(char(8), @localTo, 108), ':', '')
ORDER BY s_date DESC, SEQ DESC

SELECT t.TradeID AS tradeId, DATEADD(minute, -@shift, t.TradeDt) AS at, o.idPlayer AS toId, o.TradeGold AS penya,
	i.ItemIndex AS itemId, i.ItemCnt AS count, i.AbilityOpt AS upgrade, i.ItemResist AS element,
	i.ResistAbilityOpt AS elementLevel, CONVERT(varchar(20), i.RandomOpt) AS randomOpt
FROM (
	SELECT TOP (500) l.TradeID, l.serverindex, l.TradeDt
	FROM dbo.tblTradeLog l
	JOIN dbo.tblTradeDetailLog d ON d.TradeID = l.TradeID AND d.serverindex = l.serverindex AND d.idPlayer = @idPlayer
	WHERE l.serverindex = '01' AND l.TradeDt >= @localFrom AND l.TradeDt < @localTo
	ORDER BY l.TradeDt DESC, l.TradeID DESC
) t
JOIN dbo.tblTradeDetailLog o ON o.TradeID = t.TradeID AND o.serverindex = t.serverindex AND o.idPlayer <> @idPlayer
LEFT JOIN dbo.tblTradeItemLog i ON i.TradeID = t.TradeID AND i.serverindex = t.serverindex AND i.idPlayer = @idPlayer
ORDER BY t.TradeDt DESC, t.TradeID DESC, i.ItemIndex, i.ItemSerialNum
GO
GRANT EXECUTE ON OBJECT::dbo.usp_AdminEventGmLog TO [flyffweb_admin]
GO
-- EventGM end
-- 2026-12-25 (an account's history; the Reports tab) ---------------------------------------------------------------
IF OBJECT_ID(N'dbo.usp_AdminLoginHistory', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminLoginHistory
GO
-- Three results from the game's own login log: the account's last 30 game sessions; the addresses it played from;
-- the other accounts seen on those addresses (30 at most). Times are the server's own clock, yyyymmddhhmmss.
CREATE PROCEDURE dbo.usp_AdminLoginHistory
	@account varchar(32)
AS
SET NOCOUNT ON
SELECT TOP (30) Start_Time AS startTime, End_Time AS endTime, RTRIM(ISNULL(remoteIP, '')) AS ip, m_idPlayer AS idPlayer,
	ISNULL(CharLevel, 0) AS level, ISNULL(TotalPlayTime, 0) AS seconds
FROM dbo.LOG_LOGIN_TBL
WHERE account = @account AND serverindex = '01'
ORDER BY SEQ DESC

SELECT TOP (30) RTRIM(remoteIP) AS ip, COUNT(*) AS times, MAX(Start_Time) AS last
FROM dbo.LOG_LOGIN_TBL
WHERE account = @account AND serverindex = '01' AND remoteIP IS NOT NULL AND remoteIP <> ''
GROUP BY RTRIM(remoteIP)
ORDER BY MAX(Start_Time) DESC

SELECT TOP (30) o.account, RTRIM(o.remoteIP) AS ip, COUNT(*) AS times, MAX(o.Start_Time) AS last
FROM dbo.LOG_LOGIN_TBL o
WHERE o.serverindex = '01' AND o.account <> @account AND o.account IS NOT NULL
	AND o.remoteIP IN (SELECT DISTINCT remoteIP FROM dbo.LOG_LOGIN_TBL
		WHERE account = @account AND serverindex = '01' AND remoteIP IS NOT NULL AND remoteIP <> '')
GROUP BY o.account, RTRIM(o.remoteIP)
ORDER BY MAX(o.Start_Time) DESC
GO
IF OBJECT_ID(N'dbo.usp_AdminLoginStats', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminLoginStats
GO
-- Two results: the accounts that played on each of the last @days days; the game sessions started in each hour of the
-- day over the last 7 days. The server's own clock.
CREATE PROCEDURE dbo.usp_AdminLoginStats
	@days int = 30
AS
SET NOCOUNT ON
IF @days IS NULL OR @days < 1 OR @days > 90 SET @days = 30
SELECT LEFT(Start_Time, 8) AS day, COUNT(DISTINCT account) AS accounts
FROM dbo.LOG_LOGIN_TBL
WHERE serverindex = '01' AND Start_Time >= CONVERT(char(8), DATEADD(day, 1 - @days, GETDATE()), 112)
GROUP BY LEFT(Start_Time, 8)
ORDER BY day

SELECT CAST(SUBSTRING(Start_Time, 9, 2) AS int) AS hour, COUNT(*) AS sessions
FROM dbo.LOG_LOGIN_TBL
WHERE serverindex = '01' AND Start_Time >= CONVERT(char(8), DATEADD(day, -6, GETDATE()), 112) AND LEN(RTRIM(Start_Time)) = 14
GROUP BY CAST(SUBSTRING(Start_Time, 9, 2) AS int)
ORDER BY hour
GO
-- 2026-12-25 (Trail tab, Watch tab) -----------------------------------------------------------------------------------
-- The game writes every finished trade to tblTradeLog (one row), tblTradeDetailLog (a row per player: the penya that
-- player RECEIVED, his address; World MoverItem.cpp TradeLastConfirm) and tblTradeItemLog (a row per item, under the player who gave it), and every item move
-- to LOG_ITEM_TBL (_Database/DbManagerLog.cpp). These only read them. Times are turned into UTC.
IF OBJECT_ID(N'dbo.usp_AdminCharacterTrades', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminCharacterTrades
GO
-- Two results: a character's last 100 trades (his penya, the other player and his penya), and those trades' items.
CREATE PROCEDURE dbo.usp_AdminCharacterTrades
	@idPlayer char(7)
AS
SET NOCOUNT ON
DECLARE @shift int
SET @shift = DATEDIFF(minute, GETUTCDATE(), GETDATE())
DECLARE @trades TABLE (TradeID int PRIMARY KEY, TradeDt datetime)
INSERT @trades (TradeID, TradeDt)
SELECT TOP (100) l.TradeID, l.TradeDt
FROM dbo.tblTradeLog l
JOIN dbo.tblTradeDetailLog d ON d.TradeID = l.TradeID AND d.serverindex = l.serverindex AND d.idPlayer = @idPlayer
WHERE l.serverindex = '01'
ORDER BY l.TradeDt DESC, l.TradeID DESC

SELECT t.TradeID AS tradeId, DATEADD(minute, -@shift, t.TradeDt) AS at, ISNULL(o.TradeGold, 0) AS gavePenya, RTRIM(ISNULL(me.PlayerIP, '')) AS ip,
	o.idPlayer AS otherId, me.TradeGold AS gotPenya, RTRIM(ISNULL(o.PlayerIP, '')) AS otherIp
FROM @trades t
JOIN dbo.tblTradeDetailLog me ON me.TradeID = t.TradeID AND me.serverindex = '01' AND me.idPlayer = @idPlayer
LEFT JOIN dbo.tblTradeDetailLog o ON o.TradeID = t.TradeID AND o.serverindex = '01' AND o.idPlayer <> @idPlayer
ORDER BY t.TradeDt DESC, t.TradeID DESC

SELECT i.TradeID AS tradeId, i.idPlayer AS giverId, i.ItemIndex AS itemId, i.ItemCnt AS count, i.AbilityOpt AS upgrade
FROM @trades t
JOIN dbo.tblTradeItemLog i ON i.TradeID = t.TradeID AND i.serverindex = '01'
ORDER BY i.TradeID DESC, i.ItemIndex
GO
IF OBJECT_ID(N'dbo.usp_AdminItemTrades', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminItemTrades
GO
-- The last 100 trades that moved an item: who gave it, to whom.
CREATE PROCEDURE dbo.usp_AdminItemTrades
	@itemId int
AS
SET NOCOUNT ON
DECLARE @shift int
SET @shift = DATEDIFF(minute, GETUTCDATE(), GETDATE())
SELECT TOP (100) i.TradeID AS tradeId, DATEADD(minute, -@shift, l.TradeDt) AS at, i.idPlayer AS giverId, o.idPlayer AS otherId,
	i.ItemCnt AS count, i.AbilityOpt AS upgrade, ISNULL(g.TradeGold, 0) AS gotPenya
FROM dbo.tblTradeItemLog i
JOIN dbo.tblTradeLog l ON l.TradeID = i.TradeID AND l.serverindex = i.serverindex
LEFT JOIN dbo.tblTradeDetailLog o ON o.TradeID = i.TradeID AND o.serverindex = i.serverindex AND o.idPlayer <> i.idPlayer
LEFT JOIN dbo.tblTradeDetailLog g ON g.TradeID = i.TradeID AND g.serverindex = i.serverindex AND g.idPlayer = i.idPlayer
WHERE i.serverindex = '01' AND i.ItemIndex = @itemId
ORDER BY l.TradeDt DESC, i.TradeID DESC
GO
-- Stock has no index on the item log (a heap): one by its date, so the last 30 days are found without reading all of it.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_LOG_ITEM_TBL_date' AND object_id = OBJECT_ID(N'dbo.LOG_ITEM_TBL'))
	CREATE INDEX IX_LOG_ITEM_TBL_date ON dbo.LOG_ITEM_TBL (s_date)
GO
IF OBJECT_ID(N'dbo.usp_AdminItemLog', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminItemLog
GO
-- The game's item log of the last 30 days, newest first, 200 rows: a character's lines (by the name he had then), or an item's lines
-- (Item_Name holds the item id as text). State is the game's own one-letter code of what happened.
CREATE PROCEDURE dbo.usp_AdminItemLog
	@name varchar(32) = NULL, @itemId int = NULL
AS
SET NOCOUNT ON
DECLARE @from char(14), @since datetime
SET @since = DATEADD(day, -30, GETDATE())
SET @from = CONVERT(char(8), @since, 112) + REPLACE(CONVERT(char(8), @since, 108), ':', '')
IF @name IS NOT NULL
	SELECT TOP (200) s_date AS at, State AS state, RTRIM(m_szName) AS name, RTRIM(m_GetszName) AS other, RTRIM(Item_Name) AS item,
		Item_count AS count, m_nAbilityOption AS upgrade, m_dwGold AS gold, m_nRemainGold AS goldAfter
	FROM dbo.LOG_ITEM_TBL
	WHERE serverindex = '01' AND s_date >= @from AND (m_szName = @name OR m_GetszName = @name)
	ORDER BY s_date DESC, SEQ DESC
ELSE
	SELECT TOP (200) s_date AS at, State AS state, RTRIM(m_szName) AS name, RTRIM(m_GetszName) AS other, RTRIM(Item_Name) AS item,
		Item_count AS count, m_nAbilityOption AS upgrade, m_dwGold AS gold, m_nRemainGold AS goldAfter
	FROM dbo.LOG_ITEM_TBL
	WHERE serverindex = '01' AND s_date >= @from AND Item_Name = CAST(@itemId AS varchar(12))
	ORDER BY s_date DESC, SEQ DESC
GO
IF OBJECT_ID(N'dbo.usp_AdminWatchAddresses', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminWatchAddresses
GO
-- The addresses that @min or more different accounts played from in the last @hours hours, with those accounts.
CREATE PROCEDURE dbo.usp_AdminWatchAddresses
	@hours int, @min int
AS
SET NOCOUNT ON
DECLARE @from char(14), @at datetime
SET @at = DATEADD(hour, -@hours, GETDATE())
SET @from = CONVERT(char(8), @at, 112) + REPLACE(CONVERT(char(8), @at, 108), ':', '')
SELECT TOP (300) RTRIM(g.remoteIP) AS ip, g.account
FROM (
	SELECT DISTINCT remoteIP, account
	FROM dbo.LOG_LOGIN_TBL
	WHERE serverindex = '01' AND Start_Time >= @from AND remoteIP IS NOT NULL AND remoteIP <> '' AND account IS NOT NULL
) g
WHERE g.remoteIP IN (
	SELECT remoteIP FROM dbo.LOG_LOGIN_TBL
	WHERE serverindex = '01' AND Start_Time >= @from AND remoteIP IS NOT NULL AND remoteIP <> '' AND account IS NOT NULL
	GROUP BY remoteIP HAVING COUNT(DISTINCT account) >= @min
)
ORDER BY g.remoteIP, g.account
GO
IF OBJECT_ID(N'dbo.usp_AdminWatchTrades', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminWatchTrades
GO
-- The trades of the last @hours hours in which one player gave @minGold penya or more, or @minChips Red Chips or
-- more (a limit of 0 is off): who, to whom, and what came back. d is the row of the player who RECEIVED the penya
-- (TradeGold), so the giver is the other row, o. 2026-12-28: a Perin (item 26456) the giver put in counts as
-- 100,000,000 penya; Perins and Red Chips (26460) are given as their own numbers, each way, and itemsBack counts
-- the other item rows.
CREATE PROCEDURE dbo.usp_AdminWatchTrades
	@hours int, @minGold bigint, @minChips bigint = 0
AS
SET NOCOUNT ON
DECLARE @shift int
SET @shift = DATEDIFF(minute, GETUTCDATE(), GETDATE())
SELECT TOP (50) t.tradeId, DATEADD(minute, -@shift, t.TradeDt) AS at, t.giverId, t.penya, t.otherId, t.penyaBack,
	t.perins, t.chips, t.perinsBack, t.chipsBack, t.itemsBack
FROM (
	SELECT l.TradeID AS tradeId, l.TradeDt, o.idPlayer AS giverId, d.TradeGold AS penya,
		d.idPlayer AS otherId, o.TradeGold AS penyaBack,
		(SELECT ISNULL(SUM(CAST(i.ItemCnt AS bigint)), 0) FROM dbo.tblTradeItemLog i WHERE i.TradeID = l.TradeID AND i.serverindex = l.serverindex AND i.ItemIndex = 26456 AND i.idPlayer = o.idPlayer) AS perins,
		(SELECT ISNULL(SUM(CAST(i.ItemCnt AS bigint)), 0) FROM dbo.tblTradeItemLog i WHERE i.TradeID = l.TradeID AND i.serverindex = l.serverindex AND i.ItemIndex = 26460 AND i.idPlayer = o.idPlayer) AS chips,
		(SELECT ISNULL(SUM(CAST(i.ItemCnt AS bigint)), 0) FROM dbo.tblTradeItemLog i WHERE i.TradeID = l.TradeID AND i.serverindex = l.serverindex AND i.ItemIndex = 26456 AND i.idPlayer = d.idPlayer) AS perinsBack,
		(SELECT ISNULL(SUM(CAST(i.ItemCnt AS bigint)), 0) FROM dbo.tblTradeItemLog i WHERE i.TradeID = l.TradeID AND i.serverindex = l.serverindex AND i.ItemIndex = 26460 AND i.idPlayer = d.idPlayer) AS chipsBack,
		(SELECT COUNT(*) FROM dbo.tblTradeItemLog i WHERE i.TradeID = l.TradeID AND i.serverindex = l.serverindex AND i.ItemIndex NOT IN (26456, 26460) AND i.idPlayer = d.idPlayer) AS itemsBack
	FROM dbo.tblTradeLog l
	JOIN dbo.tblTradeDetailLog d ON d.TradeID = l.TradeID AND d.serverindex = l.serverindex
	JOIN dbo.tblTradeDetailLog o ON o.TradeID = l.TradeID AND o.serverindex = l.serverindex AND o.idPlayer <> d.idPlayer
	WHERE l.serverindex = '01' AND l.TradeDt >= DATEADD(hour, -@hours, GETDATE())
) t
WHERE (@minGold > 0 AND CAST(t.penya AS bigint) + t.perins * 100000000 >= @minGold) OR (@minChips > 0 AND t.chips >= @minChips)
ORDER BY t.TradeDt DESC, t.tradeId DESC
GO
GRANT EXECUTE ON OBJECT::dbo.usp_AdminCharacterTrades TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminItemTrades TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminItemLog TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminWatchAddresses TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminWatchTrades TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminLoginHistory TO [flyffweb_admin]
GRANT EXECUTE ON OBJECT::dbo.usp_AdminLoginStats TO [flyffweb_admin]
GO
