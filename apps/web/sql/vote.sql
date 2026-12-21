-- GTOP100 daily vote (2026-11-26, docs/2026-11-26-gtop-vote.md). The server repo's deploy\BB_GtopVote.ps1 runs it in
-- the VM or on the VPS with your Windows login; it can be run again (the tables and their rows stay, the procedures are
-- made again). It needs vip.sql first (the logins' users, and usp_WebCodeCharacter, which the claim reuses).
--
-- It makes, in ACCOUNT_DBF:
--   dbo.WEB_VOTE_ACCOUNT  one row per account that opened the Vote window: the time of its last claimed reward (UTC),
--                         from which the next one is 24 hours away; the row is also the lock that keeps one account's
--                         claims (and its token) one at a time;
--   dbo.WEB_VOTE          one row per vote: the random token sent to GTOP100 as pingUsername (16 capitals and digits,
--                         never the account name), when the player pressed Vote Now, when GTOP100's pingback said the
--                         vote counted (with the voter's IP and GTOP100's pb_id) or not (with its reason), and the claim
--                         (time, the game's request id, the character, the address) and its in-game mail;
--   and in CHARACTER_01_DBF, dbo.WEB_VOTE_SENT (each claim whose mails were written, so none goes twice).
-- An account has at most one unclaimed vote: its token is the one the Vote window opens GTOP100 with. A new one is made
-- only once the last reward is 24 hours old. Nothing here reads or writes a player's characters, items or bank: the
-- reward goes by the game's own mail (MAIL_STR 'A1' into server index 51, as the redeem codes' mails do), bound to the
-- character (byFlag 2 = CItemElem::binds).
--
-- The site's login flyffweb_site gets EXECUTE on usp_WebVote*; the panel's login flyffweb_admin on usp_AdminVote* (it
-- writes the mails, as for the codes). No table rights: the procedures reach their tables through ownership chaining.
-- Every procedure takes typed parameters and builds no SQL from text. Times are UTC, sent as text ending in Z.

USE [ACCOUNT_DBF]
GO
IF OBJECT_ID(N'dbo.WEB_VOTE_ACCOUNT', N'U') IS NULL
	CREATE TABLE dbo.WEB_VOTE_ACCOUNT (
		account varchar(32) NOT NULL CONSTRAINT PK_WEB_VOTE_ACCOUNT PRIMARY KEY,
		lastClaimAt datetime2(0) NULL
	)
GO
IF OBJECT_ID(N'dbo.WEB_VOTE', N'U') IS NULL
	CREATE TABLE dbo.WEB_VOTE (
		id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_WEB_VOTE PRIMARY KEY,
		account varchar(32) NOT NULL,
		token char(16) NOT NULL CONSTRAINT UQ_WEB_VOTE_token UNIQUE,
		createdAt datetime2(0) NOT NULL,
		openedAt datetime2(0) NULL,
		verifiedAt datetime2(0) NULL,
		voterIp varchar(45) NULL,
		pingbackId int NULL,
		failedAt datetime2(0) NULL,
		failReason nvarchar(100) NULL,
		claimedAt datetime2(0) NULL,
		requestId varchar(64) NULL,
		idPlayer char(7) NULL,
		characterName varchar(32) NULL,
		claimAddress varchar(45) NULL,
		deliveredAt datetime2(0) NULL,
		deliveredName varchar(32) NULL,
		-- a reward only for a vote GTOP100 said counted
		CONSTRAINT CK_WEB_VOTE_claim CHECK (claimedAt IS NULL OR verifiedAt IS NOT NULL)
	)
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WEB_VOTE_account' AND object_id = OBJECT_ID(N'dbo.WEB_VOTE'))
	CREATE INDEX IX_WEB_VOTE_account ON dbo.WEB_VOTE (account, id)
GO

-- The Vote window's state, made under the account's lock: the last claim and the next one's time, and the account's
-- unclaimed vote. With @newToken, a vote is made when there is none and the last reward is @cooldownHours old (or there
-- was none); with @opened = 1 (the player just pressed Vote Now) the open vote's openedAt becomes now, unless GTOP100
-- already counted it. waitSec and openedAgoSec are counted here, on the server's clock, never the player's.
IF OBJECT_ID(N'dbo.usp_WebVoteState', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebVoteState
GO
CREATE PROCEDURE dbo.usp_WebVoteState
	@account varchar(32), @newToken char(16) = NULL, @opened bit = 0, @cooldownHours int
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @now datetime2(0), @last datetime2(0), @next datetime2(0), @voteId int, @hasRow bit
SET @now = SYSUTCDATETIME()
-- never under 24 hours, whatever the caller sends (the final review: no free claims from a bad parameter)
IF @cooldownHours IS NULL OR @cooldownHours < 24 SET @cooldownHours = 24
BEGIN TRANSACTION
SELECT @last = lastClaimAt, @hasRow = 1 FROM dbo.WEB_VOTE_ACCOUNT WITH (UPDLOCK, HOLDLOCK) WHERE account = @account
IF @hasRow IS NULL
	INSERT dbo.WEB_VOTE_ACCOUNT (account, lastClaimAt) VALUES (@account, NULL)
IF @last IS NOT NULL SET @next = DATEADD(hour, @cooldownHours, @last)
SELECT TOP 1 @voteId = id FROM dbo.WEB_VOTE WITH (UPDLOCK, HOLDLOCK) WHERE account = @account AND claimedAt IS NULL ORDER BY id DESC
IF @voteId IS NULL AND @newToken IS NOT NULL AND (@next IS NULL OR @next <= @now)
BEGIN
	INSERT dbo.WEB_VOTE (account, token, createdAt) VALUES (@account, @newToken, @now)
	SET @voteId = SCOPE_IDENTITY()
END
IF @opened = 1 AND @voteId IS NOT NULL
	UPDATE dbo.WEB_VOTE SET openedAt = @now WHERE id = @voteId AND verifiedAt IS NULL
COMMIT
SELECT CONVERT(varchar(19), @now, 126) + 'Z' AS nowAt,
	CONVERT(varchar(19), @last, 126) + 'Z' AS lastClaimAt,
	CONVERT(varchar(19), @next, 126) + 'Z' AS nextAt,
	CASE WHEN @next > @now THEN DATEDIFF(second, @now, @next) ELSE 0 END AS waitSec,
	v.id AS voteId, v.token,
	CONVERT(varchar(19), v.openedAt, 126) + 'Z' AS openedAt,
	DATEDIFF(second, v.openedAt, @now) AS openedAgoSec,
	CONVERT(varchar(19), v.verifiedAt, 126) + 'Z' AS verifiedAt,
	CONVERT(varchar(19), v.failedAt, 126) + 'Z' AS failedAt, v.failReason
FROM (SELECT 1 AS one) AS o
LEFT JOIN dbo.WEB_VOTE v ON v.id = @voteId
GO

-- One vote of a GTOP100 pingback (the website checked its key and site id first): @counted 1 when GTOP100 said the
-- vote counted (its "success" 0), 0 when it did not (with its reason). 1 the vote is verified now, 2 it was verified
-- before (a repeated pingback, or another vote with the same token: nothing more), 3 GTOP100's refusal is kept on a vote
-- not verified yet, 0 no such token. A vote is verified once, and only a verified vote can be claimed.
IF OBJECT_ID(N'dbo.usp_WebVotePingback', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebVotePingback
GO
CREATE PROCEDURE dbo.usp_WebVotePingback
	@token char(16), @counted bit, @reason nvarchar(100) = NULL, @ip varchar(45) = NULL, @pingbackId int = NULL
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @now datetime2(0), @id int, @verified datetime2(0)
SET @now = SYSUTCDATETIME()
BEGIN TRANSACTION
SELECT @id = id, @verified = verifiedAt FROM dbo.WEB_VOTE WITH (UPDLOCK, HOLDLOCK) WHERE token = @token
IF @id IS NULL
BEGIN
	COMMIT
	SELECT 0 AS result
	RETURN
END
IF @verified IS NOT NULL
BEGIN
	COMMIT
	SELECT 2 AS result
	RETURN
END
IF @counted = 1
	UPDATE dbo.WEB_VOTE SET verifiedAt = @now, voterIp = @ip, pingbackId = @pingbackId WHERE id = @id
ELSE
	UPDATE dbo.WEB_VOTE SET failedAt = @now, failReason = @reason WHERE id = @id
COMMIT
SELECT CASE WHEN @counted = 1 THEN 1 ELSE 3 END AS result
GO

-- Claims the account's verified vote for @idPlayer (checked by the site to be the account's): one transaction under the
-- account's lock, so two presses, two characters or two tabs at once get one reward. 1 claimed now, 3 this request id
-- claimed before (an answer lost on the way: the first answer again, no second reward), -1 no verified vote, -2 the last
-- reward is under @cooldownHours old (nextAt / waitSec say when). The mails are written after it by the panel's login
-- (usp_AdminVotePending / usp_AdminVoteMailSend), so a failed mail write never loses the reward.
IF OBJECT_ID(N'dbo.usp_WebVoteClaim', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebVoteClaim
GO
CREATE PROCEDURE dbo.usp_WebVoteClaim
	@account varchar(32), @requestId varchar(64), @idPlayer char(7), @characterName varchar(32), @address varchar(45),
	@cooldownHours int
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @now datetime2(0), @last datetime2(0), @next datetime2(0), @hasRow bit, @id int, @verified datetime2(0), @result int
SET @now = SYSUTCDATETIME()
IF @cooldownHours IS NULL OR @cooldownHours < 24 SET @cooldownHours = 24
-- a repeat is the same press within the hour (the final review: an old press id never answers for a later vote)
SELECT @id = id FROM dbo.WEB_VOTE WHERE account = @account AND requestId = @requestId AND claimedAt > DATEADD(hour, -1, @now)
IF @id IS NULL
BEGIN
	BEGIN TRANSACTION
	SELECT @last = lastClaimAt, @hasRow = 1 FROM dbo.WEB_VOTE_ACCOUNT WITH (UPDLOCK, HOLDLOCK) WHERE account = @account
	-- the same press may have won the race while this one waited for the lock
	SELECT @id = id FROM dbo.WEB_VOTE WHERE account = @account AND requestId = @requestId AND claimedAt > DATEADD(hour, -1, @now)
	IF @id IS NOT NULL
		COMMIT
	ELSE
	BEGIN
		IF @last IS NOT NULL SET @next = DATEADD(hour, @cooldownHours, @last)
		SELECT TOP 1 @id = id, @verified = verifiedAt FROM dbo.WEB_VOTE WITH (UPDLOCK, HOLDLOCK)
		WHERE account = @account AND claimedAt IS NULL ORDER BY id DESC
		SET @result = CASE WHEN @next > @now THEN -2 WHEN @verified IS NULL THEN -1 ELSE 1 END
		IF @result <> 1
		BEGIN
			ROLLBACK
			SELECT @result AS result, CAST(NULL AS int) AS claimId, CONVERT(varchar(19), @next, 126) + 'Z' AS nextAt,
				CASE WHEN @next > @now THEN DATEDIFF(second, @now, @next) ELSE 0 END AS waitSec
			RETURN
		END
		UPDATE dbo.WEB_VOTE SET claimedAt = @now, requestId = @requestId, idPlayer = @idPlayer, characterName = @characterName,
			claimAddress = @address
		WHERE id = @id
		IF @hasRow IS NULL
			INSERT dbo.WEB_VOTE_ACCOUNT (account, lastClaimAt) VALUES (@account, @now)
		ELSE
			UPDATE dbo.WEB_VOTE_ACCOUNT SET lastClaimAt = @now WHERE account = @account
		COMMIT
		SET @next = DATEADD(hour, @cooldownHours, @now)
		SELECT 1 AS result, @id AS claimId, CONVERT(varchar(19), @next, 126) + 'Z' AS nextAt, DATEDIFF(second, @now, @next) AS waitSec
		RETURN
	END
END
SELECT 3 AS result, v.id AS claimId, CONVERT(varchar(19), DATEADD(hour, @cooldownHours, v.claimedAt), 126) + 'Z' AS nextAt,
	CASE WHEN DATEADD(hour, @cooldownHours, v.claimedAt) > @now THEN DATEDIFF(second, @now, DATEADD(hour, @cooldownHours, v.claimedAt)) ELSE 0 END AS waitSec
FROM dbo.WEB_VOTE v WHERE v.id = @id
GO

-- The claims whose mails are not written yet, oldest first, after the claim @afterId (the panel's login, every 5
-- minutes, and right after a claim with the one claim).
IF OBJECT_ID(N'dbo.usp_AdminVotePending', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVotePending
GO
CREATE PROCEDURE dbo.usp_AdminVotePending
	@max int, @afterId int = 0
AS
SET NOCOUNT ON
SELECT TOP (@max) id, account, idPlayer FROM dbo.WEB_VOTE
WHERE claimedAt IS NOT NULL AND deliveredAt IS NULL AND id > @afterId
ORDER BY id
GO
IF OBJECT_ID(N'dbo.usp_AdminVotePendingOne', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVotePendingOne
GO
CREATE PROCEDURE dbo.usp_AdminVotePendingOne
	@claimId int
AS
SET NOCOUNT ON
SELECT id, account, idPlayer FROM dbo.WEB_VOTE WHERE id = @claimId AND claimedAt IS NOT NULL AND deliveredAt IS NULL
GO
-- A claim's mails were written (to @idPlayer): 1 marked now, 0 marked before or no such claim.
IF OBJECT_ID(N'dbo.usp_AdminVoteMarkDelivered', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVoteMarkDelivered
GO
CREATE PROCEDURE dbo.usp_AdminVoteMarkDelivered
	@claimId int, @idPlayer char(7), @characterName varchar(32) = NULL
AS
SET NOCOUNT ON
UPDATE dbo.WEB_VOTE SET deliveredAt = SYSUTCDATETIME(), idPlayer = @idPlayer, deliveredName = @characterName
WHERE id = @claimId AND claimedAt IS NOT NULL AND deliveredAt IS NULL
SELECT @@ROWCOUNT AS changed
GO

IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_site')
BEGIN
	GRANT EXECUTE ON OBJECT::dbo.usp_WebVoteState TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebVotePingback TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebVoteClaim TO [flyffweb_site]
END
GO
IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_admin')
BEGIN
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVotePending TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVotePendingOne TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVoteMarkDelivered TO [flyffweb_admin]
END
GO

USE [CHARACTER_01_DBF]
GO
-- Each claim whose mails were written, with the character they went to.
IF OBJECT_ID(N'dbo.WEB_VOTE_SENT', N'U') IS NULL
	CREATE TABLE dbo.WEB_VOTE_SENT (
		claimId int NOT NULL CONSTRAINT PK_WEB_VOTE_SENT PRIMARY KEY,
		idPlayer char(7) NOT NULL,
		characterName varchar(32) NULL,
		sentAt datetime2(0) NOT NULL CONSTRAINT DF_WEB_VOTE_SENT_sentAt DEFAULT SYSUTCDATETIME()
	)
GO

-- Writes a claim's mails, once: 1 sent (to idPlayer), 2 sent before (to idPlayer), 0 the account has no character. The
-- character: @idPlayer when it is still the account's and not deleted, else the one in the game now, else the one with
-- the most play time. One mail per item stack, from the game (sender 0), into server index 51 where the Database
-- server's real-time mail (MAIL_STR_REALTIME 'S1') hands it to the player's mailbox; byFlag 2 (CItemElem::binds), so the
-- items cannot be traded, dropped, mailed, put in a bank or guild bank, or sold in a private shop. The mails and the
-- sent mark are one transaction. 2026-11-27 (vote scrolls): six stacks (the two 2-hour scrolls joined the reward); the
-- slots a caller leaves out are 0 and send nothing, so the website from before still runs against this procedure. 2026-12-22 (owner): seven stacks (the 1-hour Auto Play
-- Time Capsule joined), the same way.
IF OBJECT_ID(N'dbo.usp_AdminVoteMailSend', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminVoteMailSend
GO
CREATE PROCEDURE dbo.usp_AdminVoteMailSend
	@claimId int, @account varchar(32), @idPlayer char(7), @title varchar(128), @text varchar(255),
	@item1 int = 0, @count1 int = 0, @item2 int = 0, @count2 int = 0, @item3 int = 0, @count3 int = 0,
	@item4 int = 0, @count4 int = 0, @item5 int = 0, @count5 int = 0, @item6 int = 0, @count6 int = 0,
	@item7 int = 0, @count7 int = 0
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @to char(7), @name varchar(32), @tmCreate int, @nMail int, @slot int, @item int, @count int
BEGIN TRANSACTION
IF EXISTS (SELECT 1 FROM dbo.WEB_VOTE_SENT WITH (UPDLOCK, HOLDLOCK) WHERE claimId = @claimId)
BEGIN
	SELECT @to = idPlayer, @name = characterName FROM dbo.WEB_VOTE_SENT WHERE claimId = @claimId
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
SET @slot = 1
WHILE @slot <= 7
BEGIN
	SELECT @item = CASE @slot WHEN 1 THEN @item1 WHEN 2 THEN @item2 WHEN 3 THEN @item3 WHEN 4 THEN @item4 WHEN 5 THEN @item5 WHEN 6 THEN @item6 ELSE @item7 END,
		@count = CASE @slot WHEN 1 THEN @count1 WHEN 2 THEN @count2 WHEN 3 THEN @count3 WHEN 4 THEN @count4 WHEN 5 THEN @count5 WHEN 6 THEN @count6 ELSE @count7 END
	IF @item > 0 AND @count > 0
	BEGIN
		SELECT @nMail = ISNULL(MAX(nMail), 0) + 1 FROM dbo.MAIL_TBL WITH (UPDLOCK, HOLDLOCK) WHERE serverindex = '51'
		EXEC dbo.MAIL_STR @iGu = 'A1', @nMail = @nMail, @serverindex = '51', @idReceiver = @to, @idSender = '0000000',
			@nGold = 0, @tmCreate = @tmCreate, @byRead = 0, @szTitle = @title, @szText = @text, @dwItemId = @item, @nItemNum = @count,
			@byFlag = 2
	END
	SET @slot = @slot + 1
END
INSERT dbo.WEB_VOTE_SENT (claimId, idPlayer, characterName) VALUES (@claimId, @to, @name)
COMMIT
SELECT 1 AS result, @to AS idPlayer, @name AS characterName
GO

IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_admin')
BEGIN
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminVoteMailSend TO [flyffweb_admin]
END
GO
