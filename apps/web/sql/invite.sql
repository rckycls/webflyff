-- Invite Friends (2026-12-25, docs/superpowers/specs/2026-12-25-invite-friends-design.md). The server repo's
-- deploy\BB_InviteFriends.ps1 runs it in the VM or on the VPS with your Windows login; it can be run again (the tables and
-- their rows stay, the procedures are made again). It needs vip.sql first (the logins' users, and usp_WebCodeCharacter,
-- which a claim made in the game reuses).
--
-- It makes, in ACCOUNT_DBF:
--   dbo.WEB_INVITE_CODE   one row per account that opened the Invite Friends panel: its invite code (6 characters, the
--                         link's ?ref=), and the address and browser id it was last seen with; the row is also the lock
--                         that keeps one account's claims one at a time;
--   dbo.WEB_INVITE_JOIN   one row per account made through an invite link: its inviter (never changed), whether it came
--                         from the inviter's own address or browser (sameOrigin: such a join never pays anybody), and
--                         when the website first saw one of its characters at the level;
--   dbo.WEB_INVITE_CLAIM  one row per claimed reward: S the weekly share, W the invited friend's welcome gift, F a
--                         friend reached the level; its week (a Monday, the server's local clock, as text), the friend
--                         it is for, the press (request id), the character and its in-game mail;
--   and in CHARACTER_01_DBF, dbo.WEB_INVITE_SENT (each claim whose mail was written, so none goes twice).
-- UQ_WEB_INVITE_CLAIM_slot makes a second reward impossible whatever a procedure does: one share per account and week
-- ('S' + the week), one welcome per account ('W'), one reward per friend ('F' + the friend's account). It is a plain
-- unique constraint, never a filtered index: those need QUOTED_IDENTIFIER ON in every session that writes the table.
-- Nothing here reads or writes a player's items or bank: the reward goes by the game's own mail (MAIL_STR 'A1' into server
-- index 51, as the vote's mails do), bound to the character (byFlag 2 = CItemElem::binds). The only game table read is
-- CHARACTER_TBL (the level, and the character the mail goes to).
--
-- The site's login flyffweb_site gets EXECUTE on usp_WebInvite*; the panel's login flyffweb_admin on usp_AdminInvite* (it
-- writes the mails, as for the vote). No table rights: the procedures reach their tables through ownership chaining.
-- Every procedure takes typed parameters and builds no SQL from text. Times are UTC.

USE [ACCOUNT_DBF]
GO
IF OBJECT_ID(N'dbo.WEB_INVITE_CODE', N'U') IS NULL
	CREATE TABLE dbo.WEB_INVITE_CODE (
		account varchar(32) NOT NULL CONSTRAINT PK_WEB_INVITE_CODE PRIMARY KEY,
		code char(6) NOT NULL CONSTRAINT UQ_WEB_INVITE_CODE_code UNIQUE,
		lastIp varchar(45) NULL,
		lastBrowser varchar(64) NULL,
		createdAt datetime2(0) NOT NULL
	)
GO
IF OBJECT_ID(N'dbo.WEB_INVITE_JOIN', N'U') IS NULL
	CREATE TABLE dbo.WEB_INVITE_JOIN (
		newAccount varchar(32) NOT NULL CONSTRAINT PK_WEB_INVITE_JOIN PRIMARY KEY,
		inviter varchar(32) NOT NULL,
		joinedAt datetime2(0) NOT NULL,
		sameOrigin bit NOT NULL,
		reachedAt datetime2(0) NULL
	)
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WEB_INVITE_JOIN_inviter' AND object_id = OBJECT_ID(N'dbo.WEB_INVITE_JOIN'))
	CREATE INDEX IX_WEB_INVITE_JOIN_inviter ON dbo.WEB_INVITE_JOIN (inviter, joinedAt)
GO
IF OBJECT_ID(N'dbo.WEB_INVITE_CLAIM', N'U') IS NULL
	CREATE TABLE dbo.WEB_INVITE_CLAIM (
		id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_WEB_INVITE_CLAIM PRIMARY KEY,
		account varchar(32) NOT NULL,
		kind char(1) NOT NULL CONSTRAINT CK_WEB_INVITE_CLAIM_kind CHECK (kind IN ('S', 'W', 'F')),
		slot varchar(40) NOT NULL,
		week char(10) NULL,
		friend varchar(32) NULL,
		requestId varchar(64) NOT NULL,
		idPlayer char(7) NULL,
		claimAddress varchar(45) NULL,
		claimedAt datetime2(0) NOT NULL,
		deliveredAt datetime2(0) NULL,
		deliveredName varchar(32) NULL,
		CONSTRAINT UQ_WEB_INVITE_CLAIM_slot UNIQUE (account, slot)
	)
GO

-- The panel's state, made under the account's lock. An account with no row gets @newCode (0 when another account has it:
-- the website tries another); one with a row is seen again from @ip and @browser (an empty @browser keeps the last one).
-- invited and reached leave out the friends who came from the inviter's own address or browser. claimable: the friend
-- rewards that can be claimed now, at most @perWeek a week (never over 5, whatever the caller sends).
IF OBJECT_ID(N'dbo.usp_WebInviteState', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebInviteState
GO
CREATE PROCEDURE dbo.usp_WebInviteState
	@account varchar(32), @newCode char(6), @ip varchar(45), @browser varchar(64), @week char(10), @perWeek int
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @code char(6), @invited int, @reached int, @paid int, @unpaid int, @left int, @welcome varchar(8)
IF @perWeek IS NULL OR @perWeek < 0 OR @perWeek > 5 SET @perWeek = 5
BEGIN TRANSACTION
SELECT @code = code FROM dbo.WEB_INVITE_CODE WITH (UPDLOCK, HOLDLOCK) WHERE account = @account
IF @code IS NULL
BEGIN
	IF EXISTS (SELECT 1 FROM dbo.WEB_INVITE_CODE WITH (UPDLOCK, HOLDLOCK) WHERE code = @newCode)
	BEGIN
		COMMIT
		SELECT 0 AS result
		RETURN
	END
	INSERT dbo.WEB_INVITE_CODE (account, code, lastIp, lastBrowser, createdAt)
	VALUES (@account, @newCode, @ip, NULLIF(@browser, ''), SYSUTCDATETIME())
	SET @code = @newCode
END
ELSE
	UPDATE dbo.WEB_INVITE_CODE SET lastIp = @ip, lastBrowser = CASE WHEN @browser = '' THEN lastBrowser ELSE @browser END
	WHERE account = @account
COMMIT
SELECT @invited = COUNT(*), @reached = ISNULL(SUM(CASE WHEN reachedAt IS NOT NULL THEN 1 ELSE 0 END), 0)
FROM dbo.WEB_INVITE_JOIN WHERE inviter = @account AND sameOrigin = 0
SELECT @paid = COUNT(*) FROM dbo.WEB_INVITE_CLAIM WHERE account = @account AND kind = 'F' AND week = @week
SELECT @unpaid = COUNT(*) FROM dbo.WEB_INVITE_JOIN j
WHERE j.inviter = @account AND j.sameOrigin = 0 AND j.reachedAt IS NOT NULL
	AND NOT EXISTS (SELECT 1 FROM dbo.WEB_INVITE_CLAIM c WHERE c.account = @account AND c.slot = 'F' + j.newAccount)
SET @left = CASE WHEN @perWeek > @paid THEN @perWeek - @paid ELSE 0 END
SET @welcome = CASE
	WHEN NOT EXISTS (SELECT 1 FROM dbo.WEB_INVITE_JOIN WHERE newAccount = @account AND sameOrigin = 0) THEN 'none'
	WHEN EXISTS (SELECT 1 FROM dbo.WEB_INVITE_CLAIM WHERE account = @account AND slot = 'W') THEN 'claimed'
	ELSE 'open' END
SELECT 1 AS result, @code AS code,
	CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.WEB_INVITE_CLAIM WHERE account = @account AND slot = 'S' + @week) THEN 1 ELSE 0 END AS bit) AS shareClaimed,
	@welcome AS welcome, @invited AS invited, @reached AS reached, @paid AS paidThisWeek,
	CASE WHEN @unpaid < @left THEN @unpaid ELSE @left END AS claimable
GO

-- The inviter's friends the website has not seen at the level yet, oldest first (never the same-origin ones), @max of
-- them after the first @skip: the website looks at a page each time, so friends who never level do not hide later ones.
IF OBJECT_ID(N'dbo.usp_WebInviteWaiting', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebInviteWaiting
GO
CREATE PROCEDURE dbo.usp_WebInviteWaiting
	@account varchar(32), @max int, @skip int = 0
AS
SET NOCOUNT ON
SELECT newAccount FROM dbo.WEB_INVITE_JOIN
WHERE inviter = @account AND sameOrigin = 0 AND reachedAt IS NULL
ORDER BY joinedAt, newAccount OFFSET @skip ROWS FETCH NEXT @max ROWS ONLY
GO

-- The website saw @friend at the level (usp_WebInviteLevel): stamped once, and only for @inviter's own friend.
IF OBJECT_ID(N'dbo.usp_WebInviteReached', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebInviteReached
GO
CREATE PROCEDURE dbo.usp_WebInviteReached
	@inviter varchar(32), @friend varchar(32)
AS
SET NOCOUNT ON
UPDATE dbo.WEB_INVITE_JOIN SET reachedAt = SYSUTCDATETIME()
WHERE newAccount = @friend AND inviter = @inviter AND sameOrigin = 0 AND reachedAt IS NULL
SELECT @@ROWCOUNT AS changed
GO

-- A new account made through an invite link (the website calls it right after usp_CreateNewAccount made the account):
-- 1 linked, 2 linked as same origin (the sign-up came from the inviter's last address, or from its browser), 0 ignored (no
-- such code, the account's own code, or the account has an inviter already). Two empty browser ids are never the same
-- browser, and an address the website could not read ('unknown': every IPv6 visitor, or '') is nobody's address.
IF OBJECT_ID(N'dbo.usp_WebInviteJoin', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebInviteJoin
GO
CREATE PROCEDURE dbo.usp_WebInviteJoin
	@newAccount varchar(32), @code char(6), @ip varchar(45), @browser varchar(64)
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @inviter varchar(32), @lastIp varchar(45), @lastBrowser varchar(64), @same bit
SELECT @inviter = account, @lastIp = lastIp, @lastBrowser = lastBrowser FROM dbo.WEB_INVITE_CODE WHERE code = @code
IF @inviter IS NULL OR @inviter = @newAccount
BEGIN
	SELECT 0 AS result
	RETURN
END
BEGIN TRANSACTION
IF EXISTS (SELECT 1 FROM dbo.WEB_INVITE_JOIN WITH (UPDLOCK, HOLDLOCK) WHERE newAccount = @newAccount)
BEGIN
	COMMIT
	SELECT 0 AS result
	RETURN
END
SET @same = CASE WHEN @ip <> '' AND @ip <> 'unknown' AND @ip = @lastIp THEN 1 WHEN @browser <> '' AND @browser = @lastBrowser THEN 1 ELSE 0 END
INSERT dbo.WEB_INVITE_JOIN (newAccount, inviter, joinedAt, sameOrigin) VALUES (@newAccount, @inviter, SYSUTCDATETIME(), @same)
COMMIT
SELECT CASE WHEN @same = 1 THEN 2 ELSE 1 END AS result
GO

-- Claims one reward: one transaction under the account's lock, so two presses or two tabs at once get one reward.
-- 1 claimed now, 3 this request id claimed within the hour (an answer lost on the way: the first answer again, no second
-- reward), -1 nothing to claim, -2 the week's friend rewards are used up (F only; the friends wait for a later week).
--   S  the weekly share: once per account and @week;
--   W  the welcome gift: once, for an account that joined through a link and not from its inviter's address or browser;
--   F  the oldest friend seen at the level and not paid yet, at most @perWeek a week (never over 5).
-- @idPlayer: the character the mail goes to (a claim made in the game), or NULL (made on the site: the mail procedure
-- chooses). The mail is written after it by the panel's login, so a failed mail write never loses the reward.
IF OBJECT_ID(N'dbo.usp_WebInviteClaim', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebInviteClaim
GO
CREATE PROCEDURE dbo.usp_WebInviteClaim
	@account varchar(32), @kind char(1), @requestId varchar(64), @idPlayer char(7) = NULL, @address varchar(45),
	@week char(10), @perWeek int
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @now datetime2(0), @id int, @lock char(6), @friend varchar(32), @paid int, @slot varchar(40), @result int
SET @now = SYSUTCDATETIME()
IF @perWeek IS NULL OR @perWeek < 0 OR @perWeek > 5 SET @perWeek = 5
SELECT @id = id FROM dbo.WEB_INVITE_CLAIM WHERE account = @account AND requestId = @requestId AND claimedAt > DATEADD(hour, -1, @now)
IF @id IS NOT NULL
BEGIN
	SELECT 3 AS result, @id AS claimId
	RETURN
END
BEGIN TRANSACTION
SELECT @lock = code FROM dbo.WEB_INVITE_CODE WITH (UPDLOCK, HOLDLOCK) WHERE account = @account
-- the same press may have won the race while this one waited for the lock
SELECT @id = id FROM dbo.WEB_INVITE_CLAIM WHERE account = @account AND requestId = @requestId AND claimedAt > DATEADD(hour, -1, @now)
IF @id IS NOT NULL
BEGIN
	COMMIT
	SELECT 3 AS result, @id AS claimId
	RETURN
END
SET @result = -1
IF @kind = 'S'
BEGIN
	SET @slot = 'S' + @week
	IF NOT EXISTS (SELECT 1 FROM dbo.WEB_INVITE_CLAIM WHERE account = @account AND slot = @slot) SET @result = 1
END
ELSE IF @kind = 'W'
BEGIN
	SET @slot = 'W'
	IF EXISTS (SELECT 1 FROM dbo.WEB_INVITE_JOIN WHERE newAccount = @account AND sameOrigin = 0)
		AND NOT EXISTS (SELECT 1 FROM dbo.WEB_INVITE_CLAIM WHERE account = @account AND slot = @slot) SET @result = 1
END
ELSE IF @kind = 'F'
BEGIN
	SELECT TOP 1 @friend = j.newAccount FROM dbo.WEB_INVITE_JOIN j
	WHERE j.inviter = @account AND j.sameOrigin = 0 AND j.reachedAt IS NOT NULL
		AND NOT EXISTS (SELECT 1 FROM dbo.WEB_INVITE_CLAIM c WHERE c.account = @account AND c.slot = 'F' + j.newAccount)
	ORDER BY j.reachedAt, j.newAccount
	IF @friend IS NOT NULL
	BEGIN
		SELECT @paid = COUNT(*) FROM dbo.WEB_INVITE_CLAIM WHERE account = @account AND kind = 'F' AND week = @week
		SET @slot = 'F' + @friend
		SET @result = CASE WHEN @paid >= @perWeek THEN -2 ELSE 1 END
	END
END
IF @result <> 1
BEGIN
	ROLLBACK
	SELECT @result AS result, CAST(NULL AS int) AS claimId
	RETURN
END
INSERT dbo.WEB_INVITE_CLAIM (account, kind, slot, week, friend, requestId, idPlayer, claimAddress, claimedAt)
VALUES (@account, @kind, @slot, CASE WHEN @kind = 'W' THEN NULL ELSE @week END, @friend, @requestId, @idPlayer, @address, @now)
SET @id = SCOPE_IDENTITY()
COMMIT
SELECT 1 AS result, @id AS claimId
GO

-- The claims whose mail is not written yet, oldest first, after the claim @afterId (the panel's login, every 5 minutes,
-- and right after a claim with the one claim).
IF OBJECT_ID(N'dbo.usp_AdminInvitePending', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminInvitePending
GO
CREATE PROCEDURE dbo.usp_AdminInvitePending
	@max int, @afterId int = 0
AS
SET NOCOUNT ON
SELECT TOP (@max) id, account, kind, idPlayer FROM dbo.WEB_INVITE_CLAIM
WHERE deliveredAt IS NULL AND id > @afterId
ORDER BY id
GO
IF OBJECT_ID(N'dbo.usp_AdminInvitePendingOne', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminInvitePendingOne
GO
CREATE PROCEDURE dbo.usp_AdminInvitePendingOne
	@claimId int
AS
SET NOCOUNT ON
SELECT id, account, kind, idPlayer FROM dbo.WEB_INVITE_CLAIM WHERE id = @claimId AND deliveredAt IS NULL
GO
-- A claim's mail was written (to @idPlayer): 1 marked now, 0 marked before or no such claim.
IF OBJECT_ID(N'dbo.usp_AdminInviteMarkDelivered', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminInviteMarkDelivered
GO
CREATE PROCEDURE dbo.usp_AdminInviteMarkDelivered
	@claimId int, @idPlayer char(7), @characterName varchar(32) = NULL
AS
SET NOCOUNT ON
UPDATE dbo.WEB_INVITE_CLAIM SET deliveredAt = SYSUTCDATETIME(), idPlayer = @idPlayer, deliveredName = @characterName
WHERE id = @claimId AND deliveredAt IS NULL
SELECT @@ROWCOUNT AS changed
GO

-- The panel's Invites list: the inviters with the most friends. sameOrigin: the joins from the inviter's own address or
-- browser (they never pay); friends and reached leave those out; paid: the friend rewards claimed.
IF OBJECT_ID(N'dbo.usp_AdminInviteTop', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminInviteTop
GO
CREATE PROCEDURE dbo.usp_AdminInviteTop
	@max int
AS
SET NOCOUNT ON
SELECT TOP (@max) j.inviter,
	SUM(CASE WHEN j.sameOrigin = 0 THEN 1 ELSE 0 END) AS friends,
	SUM(CASE WHEN j.sameOrigin = 1 THEN 1 ELSE 0 END) AS sameOrigin,
	SUM(CASE WHEN j.sameOrigin = 0 AND j.reachedAt IS NOT NULL THEN 1 ELSE 0 END) AS reached,
	(SELECT COUNT(*) FROM dbo.WEB_INVITE_CLAIM c WHERE c.account = j.inviter AND c.kind = 'F') AS paid
FROM dbo.WEB_INVITE_JOIN j
GROUP BY j.inviter
ORDER BY friends DESC, sameOrigin DESC, j.inviter
GO

IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_site')
BEGIN
	GRANT EXECUTE ON OBJECT::dbo.usp_WebInviteState TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebInviteWaiting TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebInviteReached TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebInviteJoin TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebInviteClaim TO [flyffweb_site]
END
GO
IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_admin')
BEGIN
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminInvitePending TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminInvitePendingOne TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminInviteMarkDelivered TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminInviteTop TO [flyffweb_admin]
END
GO

USE [CHARACTER_01_DBF]
GO
-- Each claim whose mail was written, with the character it went to.
IF OBJECT_ID(N'dbo.WEB_INVITE_SENT', N'U') IS NULL
	CREATE TABLE dbo.WEB_INVITE_SENT (
		claimId int NOT NULL CONSTRAINT PK_WEB_INVITE_SENT PRIMARY KEY,
		idPlayer char(7) NOT NULL,
		characterName varchar(32) NULL,
		sentAt datetime2(0) NOT NULL CONSTRAINT DF_WEB_INVITE_SENT_sentAt DEFAULT SYSUTCDATETIME()
	)
GO

-- The highest level of the account's living characters on server 01 (NULL: it has none). A Master or Hero (job 16 and
-- up) went past level 120 before its level began again at 60, so it counts as 120 at least.
IF OBJECT_ID(N'dbo.usp_WebInviteLevel', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebInviteLevel
GO
CREATE PROCEDURE dbo.usp_WebInviteLevel
	@account varchar(32)
AS
SET NOCOUNT ON
SELECT MAX(CASE WHEN m_nJob >= 16 AND m_nLevel < 120 THEN 120 ELSE m_nLevel END) AS maxLevel
FROM dbo.CHARACTER_TBL
WHERE account = @account AND serverindex = '01' AND (isblock IS NULL OR isblock <> 'D')
GO

-- Writes a claim's mail, once: 1 sent (to idPlayer), 2 sent before (to idPlayer), 0 the account has no character. The
-- character: @idPlayer when it is given, still the account's and not deleted, else the one in the game now, else the one
-- with the most play time (a claim made on the site has no @idPlayer). One mail from the game (sender 0), into server
-- index 51 where the Database server's real-time mail hands it to the player's mailbox; byFlag 2 (CItemElem::binds), so
-- the item cannot be traded, dropped, mailed, put in a bank or guild bank, or sold in a private shop. The mail and the
-- sent mark are one transaction.
IF OBJECT_ID(N'dbo.usp_AdminInviteMailSend', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminInviteMailSend
GO
CREATE PROCEDURE dbo.usp_AdminInviteMailSend
	@claimId int, @account varchar(32), @idPlayer char(7) = NULL, @title varchar(128), @text varchar(255),
	@item int, @count int
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @to char(7), @name varchar(32), @tmCreate int, @nMail int
BEGIN TRANSACTION
IF EXISTS (SELECT 1 FROM dbo.WEB_INVITE_SENT WITH (UPDLOCK, HOLDLOCK) WHERE claimId = @claimId)
BEGIN
	SELECT @to = idPlayer, @name = characterName FROM dbo.WEB_INVITE_SENT WHERE claimId = @claimId
	COMMIT
	SELECT 2 AS result, @to AS idPlayer, @name AS characterName
	RETURN
END
IF @idPlayer IS NOT NULL
	SELECT @to = m_idPlayer, @name = m_szName FROM dbo.CHARACTER_TBL
	WHERE m_idPlayer = @idPlayer AND account = @account AND serverindex = '01' AND (isblock IS NULL OR isblock <> 'D')
IF @to IS NULL
	SELECT TOP 1 @to = m_idPlayer, @name = m_szName FROM dbo.CHARACTER_TBL
	WHERE account = @account AND serverindex = '01' AND (isblock IS NULL OR isblock <> 'D')
	ORDER BY CASE WHEN MultiServer > 0 THEN 0 ELSE 1 END, TotalPlayTime DESC, m_idPlayer
IF @to IS NULL OR @item <= 0 OR @count <= 0
BEGIN
	COMMIT
	SELECT 0 AS result, CAST(NULL AS char(7)) AS idPlayer, CAST(NULL AS varchar(32)) AS characterName
	RETURN
END
SET @tmCreate = DATEDIFF(second, '1970-01-01', SYSUTCDATETIME())
SELECT @nMail = ISNULL(MAX(nMail), 0) + 1 FROM dbo.MAIL_TBL WITH (UPDLOCK, HOLDLOCK) WHERE serverindex = '51'
EXEC dbo.MAIL_STR @iGu = 'A1', @nMail = @nMail, @serverindex = '51', @idReceiver = @to, @idSender = '0000000',
	@nGold = 0, @tmCreate = @tmCreate, @byRead = 0, @szTitle = @title, @szText = @text, @dwItemId = @item, @nItemNum = @count,
	@byFlag = 2
INSERT dbo.WEB_INVITE_SENT (claimId, idPlayer, characterName) VALUES (@claimId, @to, @name)
COMMIT
SELECT 1 AS result, @to AS idPlayer, @name AS characterName
GO

IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_site')
BEGIN
	GRANT EXECUTE ON OBJECT::dbo.usp_WebInviteLevel TO [flyffweb_site]
END
GO
IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_admin')
BEGIN
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminInviteMailSend TO [flyffweb_admin]
END
GO
