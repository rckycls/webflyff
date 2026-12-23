-- VIP Drops (custom, owner 2026-12-23; docs/superpowers/specs/2026-12-23-vip-drops-design.md). The server repo's
-- deploy\BB_VipDrops.ps1 runs it in the VM or on the VPS with your Windows login; it can be run again (the tables and
-- their rows stay, the procedures are made again). It needs vip.sql first (WEB_VIP, the logins' users, usp_WebCodeCharacter).
--
-- It makes, in ACCOUNT_DBF:
--   dbo.WEB_VIPDROP_SET   one row: how many random drops a VIP gets a day (0: none);
--   dbo.WEB_VIPDROP_POOL  the random list: an item, its count and its rarity (1 common, 2 uncommon, 3 rare);
--   dbo.WEB_VIPDROP_NEXT  each VIP account's next random drop: every VIP has their own times;
--   dbo.WEB_VIPDROP_SEND  what a GM sent, to whom, by which account;
--   dbo.WEB_VIPDROP       each account's drops (random or sent), until when they can be claimed, the claim and its mail;
-- and in CHARACTER_01_DBF, dbo.WEB_VIPDROP_SENT (each drop whose mail was written, so none goes twice).
-- Nothing here reads or writes a player's items: a claimed drop goes by the game's own mail (MAIL_STR 'A1' into server index
-- 51), bound to the character (byFlag 2 = CItemElem::binds), as the vote rewards do.
--
-- The site's login flyffweb_site gets EXECUTE on usp_WebVipDrop*; the panel's login flyffweb_admin on usp_AdminVipDrop*. No
-- table rights: the procedures reach their tables through ownership chaining. Every procedure takes typed parameters and
-- builds no SQL from text. Times are UTC, on the database's clock.

USE [ACCOUNT_DBF]
GO
IF OBJECT_ID(N'dbo.WEB_VIPDROP_SET', N'U') IS NULL
	CREATE TABLE dbo.WEB_VIPDROP_SET (
		one tinyint NOT NULL CONSTRAINT PK_WEB_VIPDROP_SET PRIMARY KEY,
		perDay int NOT NULL,
		CONSTRAINT CK_WEB_VIPDROP_SET_one CHECK (one = 1),
		CONSTRAINT CK_WEB_VIPDROP_SET_perDay CHECK (perDay BETWEEN 0 AND 24)
	)
GO
-- the default, only when there is no row yet: a run again keeps the owner's number
INSERT dbo.WEB_VIPDROP_SET (one, perDay)
SELECT 1, 3 WHERE NOT EXISTS (SELECT 1 FROM dbo.WEB_VIPDROP_SET)
GO
IF OBJECT_ID(N'dbo.WEB_VIPDROP_POOL', N'U') IS NULL
	CREATE TABLE dbo.WEB_VIPDROP_POOL (
		itemId int NOT NULL CONSTRAINT PK_WEB_VIPDROP_POOL PRIMARY KEY,
		itemCount int NOT NULL,
		rarity tinyint NOT NULL,
		addedBy varchar(32) NOT NULL,
		addedAt datetime2(0) NOT NULL CONSTRAINT DF_WEB_VIPDROP_POOL_addedAt DEFAULT SYSUTCDATETIME(),
		CONSTRAINT CK_WEB_VIPDROP_POOL_item CHECK (itemId > 0),
		CONSTRAINT CK_WEB_VIPDROP_POOL_count CHECK (itemCount BETWEEN 1 AND 9999),
		CONSTRAINT CK_WEB_VIPDROP_POOL_rarity CHECK (rarity BETWEEN 1 AND 3)
	)
GO
-- `turn` counts the row's changes: a give names the turn it read, so two jobs at once give one drop
IF OBJECT_ID(N'dbo.WEB_VIPDROP_NEXT', N'U') IS NULL
	CREATE TABLE dbo.WEB_VIPDROP_NEXT (
		account varchar(32) NOT NULL CONSTRAINT PK_WEB_VIPDROP_NEXT PRIMARY KEY,
		nextAt datetime2(0) NOT NULL,
		turn int NOT NULL
	)
GO
IF OBJECT_ID(N'dbo.WEB_VIPDROP_SEND', N'U') IS NULL
	CREATE TABLE dbo.WEB_VIPDROP_SEND (
		id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_WEB_VIPDROP_SEND PRIMARY KEY,
		requestId varchar(64) NOT NULL CONSTRAINT UQ_WEB_VIPDROP_SEND_requestId UNIQUE,
		byAccount varchar(32) NOT NULL,
		-- 0 every VIP, 1-4 that VIP level, 9 one player
		target tinyint NOT NULL,
		targetAccount varchar(32) NULL,
		targetName varchar(32) NULL,
		itemId int NOT NULL,
		itemCount int NOT NULL,
		sentTo int NOT NULL,
		createdAt datetime2(0) NOT NULL CONSTRAINT DF_WEB_VIPDROP_SEND_createdAt DEFAULT SYSUTCDATETIME()
	)
GO
IF OBJECT_ID(N'dbo.WEB_VIPDROP', N'U') IS NULL
	CREATE TABLE dbo.WEB_VIPDROP (
		id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_WEB_VIPDROP PRIMARY KEY,
		account varchar(32) NOT NULL,
		itemId int NOT NULL,
		itemCount int NOT NULL,
		-- a random drop's rarity; 0 for one a GM sent
		rarity tinyint NOT NULL,
		sendId int NULL,
		createdAt datetime2(0) NOT NULL,
		expiresAt datetime2(0) NOT NULL,
		claimedAt datetime2(0) NULL,
		requestId varchar(64) NULL,
		idPlayer char(7) NULL,
		characterName varchar(32) NULL,
		claimAddress varchar(45) NULL,
		deliveredAt datetime2(0) NULL,
		deliveredName varchar(32) NULL
	)
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WEB_VIPDROP_account' AND object_id = OBJECT_ID(N'dbo.WEB_VIPDROP'))
	CREATE INDEX IX_WEB_VIPDROP_account ON dbo.WEB_VIPDROP (account, id)
GO

-- The VIP Drops window: the live VIP level (0: none), the seconds to the next random drop (NULL: no time yet), the account's drops (the ones still open, soonest to close first,
-- then the ones claimed in the last 24 hours), and the random list, the rarest first (shown locked to an account without VIP).
IF OBJECT_ID(N'dbo.usp_WebVipDropState', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebVipDropState
GO
CREATE PROCEDURE dbo.usp_WebVipDropState
	@account varchar(32)
AS
SET NOCOUNT ON
DECLARE @now datetime2(0)
SET @now = SYSUTCDATETIME()
SELECT ISNULL((SELECT level FROM dbo.WEB_VIP WHERE account = @account AND endsAt > @now), 0) AS vip,
	(SELECT perDay FROM dbo.WEB_VIPDROP_SET WHERE one = 1) AS perDay,
	(SELECT CASE WHEN nextAt > @now THEN DATEDIFF(second, @now, nextAt) ELSE 0 END FROM dbo.WEB_VIPDROP_NEXT WHERE account = @account) AS nextSec
SELECT TOP 60 id, itemId, itemCount, rarity, CASE WHEN claimedAt IS NULL THEN 0 ELSE 1 END AS claimed,
	CASE WHEN expiresAt > @now THEN DATEDIFF(second, @now, expiresAt) ELSE 0 END AS leftSec
FROM dbo.WEB_VIPDROP
WHERE account = @account AND ((claimedAt IS NULL AND expiresAt > @now) OR claimedAt > DATEADD(hour, -24, @now))
ORDER BY CASE WHEN claimedAt IS NULL THEN 0 ELSE 1 END, CASE WHEN claimedAt IS NULL THEN expiresAt END, id DESC
SELECT TOP 24 itemId, itemCount, rarity FROM dbo.WEB_VIPDROP_POOL ORDER BY rarity DESC, addedAt DESC, itemId
GO

-- Claims one drop for @idPlayer (checked by the site to be the account's), under the drop's lock, so two presses or two
-- tabs at once give one item. 1 claimed now, 3 this request id claimed it before (an answer lost on the way), -1 no such
-- open drop (claimed before, or its time is over), -2 the account has no live VIP. The mail is written after it by the
-- panel's login (usp_AdminVipDropMailSend), so a failed mail never loses the drop.
IF OBJECT_ID(N'dbo.usp_WebVipDropClaim', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebVipDropClaim
GO
CREATE PROCEDURE dbo.usp_WebVipDropClaim
	@account varchar(32), @dropId int, @requestId varchar(64), @idPlayer char(7), @characterName varchar(32), @address varchar(45)
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @now datetime2(0), @found bit, @claimed datetime2(0), @expires datetime2(0), @request varchar(64), @result int
SET @now = SYSUTCDATETIME()
BEGIN TRANSACTION
SELECT @found = 1, @claimed = claimedAt, @expires = expiresAt, @request = requestId
FROM dbo.WEB_VIPDROP WITH (UPDLOCK, HOLDLOCK) WHERE id = @dropId AND account = @account
SET @result = CASE
	WHEN @found IS NULL THEN -1
	WHEN @claimed IS NOT NULL AND @request = @requestId THEN 3
	WHEN @claimed IS NOT NULL OR @expires <= @now THEN -1
	WHEN NOT EXISTS (SELECT 1 FROM dbo.WEB_VIP WHERE account = @account AND endsAt > @now) THEN -2
	ELSE 1 END
IF @result = 1
	UPDATE dbo.WEB_VIPDROP SET claimedAt = @now, requestId = @requestId, idPlayer = @idPlayer, characterName = @characterName,
		claimAddress = @address
	WHERE id = @dropId
COMMIT
SELECT @result AS result
GO

-- The account's own letter (m_chLoginAuthority), for the GM Panel's routes.
IF OBJECT_ID(N'dbo.usp_AdminVipDropLetter', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVipDropLetter
GO
CREATE PROCEDURE dbo.usp_AdminVipDropLetter
	@account varchar(32)
AS
SET NOCOUNT ON
SELECT m_chLoginAuthority AS letter FROM dbo.ACCOUNT_TBL_DETAIL WHERE account = @account
GO

-- The GM Panel's tab: drops a day, the live VIPs by level, the random list, the last 20 sends.
IF OBJECT_ID(N'dbo.usp_AdminVipDropList', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVipDropList
GO
CREATE PROCEDURE dbo.usp_AdminVipDropList
AS
SET NOCOUNT ON
SELECT perDay FROM dbo.WEB_VIPDROP_SET WHERE one = 1
SELECT level, COUNT(*) AS accounts FROM dbo.WEB_VIP WHERE endsAt > SYSUTCDATETIME() AND level BETWEEN 1 AND 4 GROUP BY level
SELECT itemId, itemCount, rarity FROM dbo.WEB_VIPDROP_POOL ORDER BY rarity DESC, addedAt DESC, itemId
SELECT TOP 20 s.target, s.targetName, s.itemId, s.itemCount, s.sentTo, CONVERT(varchar(19), s.createdAt, 126) + 'Z' AS createdAt,
	(SELECT COUNT(*) FROM dbo.WEB_VIPDROP d WHERE d.sendId = s.id AND d.claimedAt IS NOT NULL) AS claimed
FROM dbo.WEB_VIPDROP_SEND s ORDER BY s.id DESC
GO

IF OBJECT_ID(N'dbo.usp_AdminVipDropPerDay', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVipDropPerDay
GO
CREATE PROCEDURE dbo.usp_AdminVipDropPerDay
	@perDay int
AS
SET NOCOUNT ON
UPDATE dbo.WEB_VIPDROP_SET SET perDay = @perDay WHERE one = 1
GO

-- An item on the random list: added, or its count and rarity changed. 1 done, -1 the list has @max items already.
IF OBJECT_ID(N'dbo.usp_AdminVipDropPoolSave', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVipDropPoolSave
GO
CREATE PROCEDURE dbo.usp_AdminVipDropPoolSave
	@itemId int, @itemCount int, @rarity tinyint, @by varchar(32), @max int
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @result int
SET @result = 1
BEGIN TRANSACTION
UPDATE dbo.WEB_VIPDROP_POOL WITH (UPDLOCK, HOLDLOCK) SET itemCount = @itemCount, rarity = @rarity, addedBy = @by WHERE itemId = @itemId
IF @@ROWCOUNT = 0
BEGIN
	IF (SELECT COUNT(*) FROM dbo.WEB_VIPDROP_POOL WITH (UPDLOCK, HOLDLOCK)) >= @max SET @result = -1
	ELSE INSERT dbo.WEB_VIPDROP_POOL (itemId, itemCount, rarity, addedBy) VALUES (@itemId, @itemCount, @rarity, @by)
END
COMMIT
SELECT @result AS result
GO

IF OBJECT_ID(N'dbo.usp_AdminVipDropPoolRemove', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVipDropPoolRemove
GO
CREATE PROCEDURE dbo.usp_AdminVipDropPoolRemove
	@itemId int
AS
SET NOCOUNT ON
DELETE dbo.WEB_VIPDROP_POOL WHERE itemId = @itemId
GO

-- A GM's send: one drop for each live VIP it is for (@target 0 every VIP, 1-4 that level, 9 @account), open @keepHours.
-- One transaction with its request id, so a press asked again sends once. `sentTo` 0: nobody it is for has VIP, and
-- nothing is kept.
IF OBJECT_ID(N'dbo.usp_AdminVipDropSend', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVipDropSend
GO
CREATE PROCEDURE dbo.usp_AdminVipDropSend
	@requestId varchar(64), @by varchar(32), @target tinyint, @account varchar(32) = NULL, @name varchar(32) = NULL,
	@itemId int, @itemCount int, @keepHours int
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @now datetime2(0), @id int, @sent int
SET @now = SYSUTCDATETIME()
BEGIN TRANSACTION
SELECT @id = id, @sent = sentTo FROM dbo.WEB_VIPDROP_SEND WITH (UPDLOCK, HOLDLOCK) WHERE requestId = @requestId
IF @id IS NOT NULL
BEGIN
	COMMIT
	SELECT @sent AS sentTo, CAST(1 AS bit) AS repeated
	RETURN
END
INSERT dbo.WEB_VIPDROP_SEND (requestId, byAccount, target, targetAccount, targetName, itemId, itemCount, sentTo)
VALUES (@requestId, @by, @target, @account, @name, @itemId, @itemCount, 0)
SET @id = SCOPE_IDENTITY()
INSERT dbo.WEB_VIPDROP (account, itemId, itemCount, rarity, sendId, createdAt, expiresAt)
SELECT account, @itemId, @itemCount, 0, @id, @now, DATEADD(hour, @keepHours, @now)
FROM dbo.WEB_VIP
WHERE endsAt > @now AND (@target = 0 OR (@target BETWEEN 1 AND 4 AND level = @target) OR (@target = 9 AND account = @account))
SET @sent = @@ROWCOUNT
IF @sent = 0
BEGIN
	ROLLBACK
	SELECT 0 AS sentTo, CAST(0 AS bit) AS repeated
	RETURN
END
UPDATE dbo.WEB_VIPDROP_SEND SET sentTo = @sent WHERE id = @id
COMMIT
SELECT @sent AS sentTo, CAST(0 AS bit) AS repeated
GO

-- What the job needs: drops a day, the random list, and the live VIPs whose next drop is due (`turn`), or who have no
-- next drop yet (turn -1). With no drops a day or an empty list, every next drop is forgotten and none is due: once the
-- list is filled again, each VIP starts with a new time, not all at once.
IF OBJECT_ID(N'dbo.usp_AdminVipDropDue', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVipDropDue
GO
CREATE PROCEDURE dbo.usp_AdminVipDropDue
	@max int
AS
SET NOCOUNT ON
DECLARE @now datetime2(0), @perDay int
SET @now = SYSUTCDATETIME()
SELECT @perDay = perDay FROM dbo.WEB_VIPDROP_SET WHERE one = 1
IF ISNULL(@perDay, 0) = 0 OR NOT EXISTS (SELECT 1 FROM dbo.WEB_VIPDROP_POOL)
BEGIN
	DELETE dbo.WEB_VIPDROP_NEXT
	SET @max = 0
END
SELECT ISNULL(@perDay, 0) AS perDay
SELECT itemId, itemCount, rarity FROM dbo.WEB_VIPDROP_POOL ORDER BY itemId
SELECT TOP (@max) v.account, ISNULL(n.turn, -1) AS turn
FROM dbo.WEB_VIP v LEFT JOIN dbo.WEB_VIPDROP_NEXT n ON n.account = v.account
WHERE v.endsAt > @now AND (n.account IS NULL OR n.nextAt <= @now)
ORDER BY v.account
GO

-- A VIP's next drop set @nextSec from now, and with @itemId, the drop due now given, open @keepHours. Only when the row is
-- still at @turn (-1: no row): 1 done, 0 another job was first (nothing given).
IF OBJECT_ID(N'dbo.usp_AdminVipDropGive', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVipDropGive
GO
CREATE PROCEDURE dbo.usp_AdminVipDropGive
	@account varchar(32), @turn int, @nextSec int, @itemId int = NULL, @itemCount int = NULL, @rarity tinyint = NULL, @keepHours int = 24
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @now datetime2(0), @is int, @done bit
SET @now = SYSUTCDATETIME()
SET @done = 0
BEGIN TRANSACTION
SELECT @is = turn FROM dbo.WEB_VIPDROP_NEXT WITH (UPDLOCK, HOLDLOCK) WHERE account = @account
IF ISNULL(@is, -1) = @turn
BEGIN
	IF @is IS NULL
		INSERT dbo.WEB_VIPDROP_NEXT (account, nextAt, turn) VALUES (@account, DATEADD(second, @nextSec, @now), 0)
	ELSE
		UPDATE dbo.WEB_VIPDROP_NEXT SET nextAt = DATEADD(second, @nextSec, @now), turn = turn + 1 WHERE account = @account
	IF @itemId IS NOT NULL
		INSERT dbo.WEB_VIPDROP (account, itemId, itemCount, rarity, sendId, createdAt, expiresAt)
		VALUES (@account, @itemId, @itemCount, @rarity, NULL, @now, DATEADD(hour, @keepHours, @now))
	SET @done = 1
END
COMMIT
SELECT @done AS done
GO

-- The claimed drops whose mail is not written yet, oldest first, after @afterId; with @dropId, only that one.
IF OBJECT_ID(N'dbo.usp_AdminVipDropPending', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVipDropPending
GO
CREATE PROCEDURE dbo.usp_AdminVipDropPending
	@max int, @afterId int = 0, @dropId int = NULL
AS
SET NOCOUNT ON
SELECT TOP (@max) id, account, idPlayer, itemId, itemCount FROM dbo.WEB_VIPDROP
WHERE claimedAt IS NOT NULL AND deliveredAt IS NULL AND id > @afterId AND (@dropId IS NULL OR id = @dropId)
ORDER BY id
GO
IF OBJECT_ID(N'dbo.usp_AdminVipDropMarkDelivered', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVipDropMarkDelivered
GO
CREATE PROCEDURE dbo.usp_AdminVipDropMarkDelivered
	@dropId int, @idPlayer char(7), @characterName varchar(32) = NULL
AS
SET NOCOUNT ON
UPDATE dbo.WEB_VIPDROP SET deliveredAt = SYSUTCDATETIME(), idPlayer = @idPlayer, deliveredName = @characterName
WHERE id = @dropId AND claimedAt IS NOT NULL AND deliveredAt IS NULL
GO

IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_site')
BEGIN
	GRANT EXECUTE ON OBJECT::dbo.usp_WebVipDropState TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebVipDropClaim TO [flyffweb_site]
END
GO
IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_admin')
BEGIN
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVipDropLetter TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVipDropList TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVipDropPerDay TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVipDropPoolSave TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVipDropPoolRemove TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVipDropSend TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVipDropDue TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVipDropGive TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVipDropPending TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVipDropMarkDelivered TO [flyffweb_admin]
END
GO

USE [CHARACTER_01_DBF]
GO
-- Each drop whose mail was written, with the character it went to.
IF OBJECT_ID(N'dbo.WEB_VIPDROP_SENT', N'U') IS NULL
	CREATE TABLE dbo.WEB_VIPDROP_SENT (
		dropId int NOT NULL CONSTRAINT PK_WEB_VIPDROP_SENT PRIMARY KEY,
		idPlayer char(7) NOT NULL,
		characterName varchar(32) NULL,
		sentAt datetime2(0) NOT NULL CONSTRAINT DF_WEB_VIPDROP_SENT_sentAt DEFAULT SYSUTCDATETIME()
	)
GO

-- A character by its name, or by its id: its account, name and own letter (m_chAuthority). For a GM's send to one player,
-- and for the letter of the GM's own playing character.
IF OBJECT_ID(N'dbo.usp_AdminVipDropCharacter', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVipDropCharacter
GO
CREATE PROCEDURE dbo.usp_AdminVipDropCharacter
	@name varchar(32) = NULL, @idPlayer char(7) = NULL
AS
SET NOCOUNT ON
SELECT TOP 1 account, m_szName AS characterName, m_chAuthority AS letter FROM dbo.CHARACTER_TBL
WHERE serverindex = '01' AND (isblock IS NULL OR isblock <> 'D')
	AND ((@idPlayer IS NOT NULL AND m_idPlayer = @idPlayer) OR (@idPlayer IS NULL AND m_szName = @name))
GO

-- Writes a drop's mail, once: 1 sent (to idPlayer), 2 sent before (to idPlayer), 0 the account has no character. The
-- character: @idPlayer when it is still the account's and not deleted, else the one in the game now, else the one with the
-- most play time. From the game (sender 0), into server index 51 where the Database server hands it to the player's
-- mailbox; byFlag 2 (CItemElem::binds). The mail and the sent mark are one transaction.
IF OBJECT_ID(N'dbo.usp_AdminVipDropMailSend', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVipDropMailSend
GO
CREATE PROCEDURE dbo.usp_AdminVipDropMailSend
	@dropId int, @account varchar(32), @idPlayer char(7), @title varchar(128), @text varchar(255), @itemId int, @itemCount int
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @to char(7), @name varchar(32), @tmCreate int, @nMail int
BEGIN TRANSACTION
IF EXISTS (SELECT 1 FROM dbo.WEB_VIPDROP_SENT WITH (UPDLOCK, HOLDLOCK) WHERE dropId = @dropId)
BEGIN
	SELECT @to = idPlayer, @name = characterName FROM dbo.WEB_VIPDROP_SENT WHERE dropId = @dropId
	COMMIT
	SELECT 2 AS result, @to AS idPlayer, @name AS characterName
	RETURN
END
SELECT @to = m_idPlayer, @name = m_szName FROM dbo.CHARACTER_TBL
WHERE m_idPlayer = @idPlayer AND account = @account AND serverindex = '01' AND (isblock IS NULL OR isblock <> 'D')
IF @to IS NULL
	SELECT TOP 1 @to = m_idPlayer, @name = m_szName FROM dbo.CHARACTER_TBL
	WHERE account = @account AND serverindex = '01' AND (isblock IS NULL OR isblock <> 'D')
	ORDER BY CASE WHEN MultiServer > 0 THEN 0 ELSE 1 END, TotalPlayTime DESC, m_idPlayer
IF @to IS NULL
BEGIN
	COMMIT
	SELECT 0 AS result, CAST(NULL AS char(7)) AS idPlayer, CAST(NULL AS varchar(32)) AS characterName
	RETURN
END
SET @tmCreate = DATEDIFF(second, '1970-01-01', SYSUTCDATETIME())
SELECT @nMail = ISNULL(MAX(nMail), 0) + 1 FROM dbo.MAIL_TBL WITH (UPDLOCK, HOLDLOCK) WHERE serverindex = '51'
EXEC dbo.MAIL_STR @iGu = 'A1', @nMail = @nMail, @serverindex = '51', @idReceiver = @to, @idSender = '0000000',
	@nGold = 0, @tmCreate = @tmCreate, @byRead = 0, @szTitle = @title, @szText = @text, @dwItemId = @itemId, @nItemNum = @itemCount,
	@byFlag = 2
INSERT dbo.WEB_VIPDROP_SENT (dropId, idPlayer, characterName) VALUES (@dropId, @to, @name)
COMMIT
SELECT 1 AS result, @to AS idPlayer, @name AS characterName
GO

IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_admin')
BEGIN
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVipDropCharacter TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVipDropMailSend TO [flyffweb_admin]
END
GO
