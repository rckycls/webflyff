-- Quiz Event (2026-11-28, docs/superpowers/specs/2026-11-28-quiz-event-design.md). The server repo's
-- deploy\BB_QuizEvent.ps1 runs it in the VM or on the VPS with your Windows login, then loads the questions (they are
-- never in this public repo: only the categories are made here); it can be run again (the tables and their rows stay,
-- the procedures are made again). It needs vip.sql first (the logins' users, and usp_WebCodeCharacter, which the join's
-- character check reuses). The file is UTF-8 (the default announcement texts have an emoji): sqlcmd needs -f 65001.
--
-- It makes, in ACCOUNT_DBF:
--   dbo.WEB_QUIZ_SETTINGS        the panel's settings, one row (id 1), in columns;
--   dbo.WEB_QUIZ_SLOT            the day's slots (Manila time), each with its announcement text and on/off;
--   dbo.WEB_QUIZ_REWARD_ITEM     the reward's item stacks (1 to 6);
--   dbo.WEB_QUIZ_CATEGORY        the question categories: the spec's 10 by key, and those the panel adds (no key);
--   dbo.WEB_QUIZ_QUESTION        the questions; one that was ever used is hidden (deleted = 1), never deleted;
--   dbo.WEB_QUIZ_EVENT           one row per (Manila date, slot time): its times, status, the settings' snapshot taken
--                                when it opened (question time, question count, the reward) and its counts once done;
--   dbo.WEB_QUIZ_EVENT_QUESTION  each event's questions as picked (text, the choices in the shown order, the shown index
--                                of the right one, the explanation): a panel edit never changes a running event, and
--                                it is the usage history (what "used in the last N events" reads);
--   dbo.WEB_QUIZ_BOT             the quiz's own bot entries (no character, never the town bots);
--   dbo.WEB_QUIZ_PARTICIPANT     one per (event, account) for a player and per (event, bot) for a bot: its status, its
--                                current position and that question's times;
--   dbo.WEB_QUIZ_ANSWER          one per (participant, position): a second answer to the same question never counts;
--   dbo.WEB_QUIZ_REWARD          one per winner (participant): `waiting` for its mails, `sent`, or `bot` (only
--                                counted, a bot has no character), with a copy of the event's reward;
--   dbo.WEB_QUIZ_ANNOUNCEMENT    one chat line per (event, kind);
--   and in CHARACTER_01_DBF, dbo.WEB_QUIZ_SENT (each reward whose mails were written, so none goes twice).
-- Every change of state is one conditional step, in one transaction where it writes more than one row: a status only
-- from the expected one, the start once and whole, a join only while the event is open (both under the event row's
-- lock), an answer only for the participant's current position and once (under the participant row's lock), one chat
-- line per (event, kind). So a tick run twice, or two tabs answering at once, change a thing once.
--
-- The site's login flyffweb_site gets EXECUTE on usp_WebQuiz* (the quiz engine); the panel's login flyffweb_admin on
-- usp_AdminQuiz* (the Quiz tab, and the reward mails, as for the vote). No table rights: the procedures reach their
-- tables through ownership chaining. Every procedure takes typed parameters and builds no SQL from text; lists come as
-- xml (the old databases' compatibility level may not have STRING_SPLIT or OPENJSON). Times are UTC datetime2(3), sent
-- and answered as text ending in Z (2026-11-28T23:00:00.000Z); the engine sends its own clock (@at, @before ...) and the
-- procedures compare those, never SYSUTCDATETIME(), so every rule runs on the one clock.

SET ANSI_NULLS ON
SET QUOTED_IDENTIFIER ON
GO
USE [ACCOUNT_DBF]
GO
IF OBJECT_ID(N'dbo.WEB_QUIZ_SETTINGS', N'U') IS NULL
	CREATE TABLE dbo.WEB_QUIZ_SETTINGS (
		id tinyint NOT NULL CONSTRAINT PK_WEB_QUIZ_SETTINGS PRIMARY KEY,
		enabled bit NOT NULL,
		announceLeadMin int NOT NULL,
		preCountdownSec int NOT NULL,
		questionSec int NOT NULL,
		questionsPerEvent int NOT NULL,
		recentEvents int NOT NULL,
		rewardBound bit NOT NULL,
		botsEnabled bit NOT NULL,
		botsMin int NOT NULL,
		botsMax int NOT NULL,
		botChance int NOT NULL,
		botJoin varchar(10) NOT NULL,
		botDelayMinMs int NOT NULL,
		botDelayMaxMs int NOT NULL,
		botRewards bit NOT NULL,
		updatedAt datetime2(0) NULL,
		CONSTRAINT CK_WEB_QUIZ_SETTINGS_id CHECK (id = 1),
		CONSTRAINT CK_WEB_QUIZ_SETTINGS_botJoin CHECK (botJoin IN ('spread', 'start'))
	)
GO
IF OBJECT_ID(N'dbo.WEB_QUIZ_SLOT', N'U') IS NULL
	CREATE TABLE dbo.WEB_QUIZ_SLOT (
		id int NOT NULL CONSTRAINT PK_WEB_QUIZ_SLOT PRIMARY KEY,
		-- HH:MM, Manila time
		slotTime char(5) NOT NULL CONSTRAINT UQ_WEB_QUIZ_SLOT_time UNIQUE,
		label nvarchar(40) NOT NULL,
		announceText nvarchar(300) NOT NULL,
		enabled bit NOT NULL
	)
GO
IF OBJECT_ID(N'dbo.WEB_QUIZ_REWARD_ITEM', N'U') IS NULL
	CREATE TABLE dbo.WEB_QUIZ_REWARD_ITEM (
		slot tinyint NOT NULL CONSTRAINT PK_WEB_QUIZ_REWARD_ITEM PRIMARY KEY,
		itemId int NOT NULL,
		itemCount int NOT NULL,
		CONSTRAINT CK_WEB_QUIZ_REWARD_ITEM_slot CHECK (slot BETWEEN 1 AND 6)
	)
GO
IF OBJECT_ID(N'dbo.WEB_QUIZ_CATEGORY', N'U') IS NULL
	CREATE TABLE dbo.WEB_QUIZ_CATEGORY (
		id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_WEB_QUIZ_CATEGORY PRIMARY KEY,
		-- the spec's categories have a key (the deploy script's questions name it); the panel's own have none
		categoryKey varchar(20) NULL,
		name nvarchar(60) NOT NULL,
		enabled bit NOT NULL CONSTRAINT DF_WEB_QUIZ_CATEGORY_enabled DEFAULT 1
	)
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_WEB_QUIZ_CATEGORY_key' AND object_id = OBJECT_ID(N'dbo.WEB_QUIZ_CATEGORY'))
	CREATE UNIQUE INDEX UX_WEB_QUIZ_CATEGORY_key ON dbo.WEB_QUIZ_CATEGORY (categoryKey) WHERE categoryKey IS NOT NULL
GO
IF OBJECT_ID(N'dbo.WEB_QUIZ_QUESTION', N'U') IS NULL
	CREATE TABLE dbo.WEB_QUIZ_QUESTION (
		id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_WEB_QUIZ_QUESTION PRIMARY KEY,
		categoryId int NOT NULL CONSTRAINT FK_WEB_QUIZ_QUESTION_category REFERENCES dbo.WEB_QUIZ_CATEGORY (id),
		questionText nvarchar(200) NOT NULL,
		choice1 nvarchar(60) NOT NULL,
		choice2 nvarchar(60) NOT NULL,
		choice3 nvarchar(60) NOT NULL,
		choice4 nvarchar(60) NOT NULL,
		-- 0 to 3: choice1 to choice4
		rightChoice tinyint NOT NULL,
		explanation nvarchar(300) NOT NULL,
		enabled bit NOT NULL CONSTRAINT DF_WEB_QUIZ_QUESTION_enabled DEFAULT 1,
		deleted bit NOT NULL CONSTRAINT DF_WEB_QUIZ_QUESTION_deleted DEFAULT 0,
		createdAt datetime2(0) NOT NULL CONSTRAINT DF_WEB_QUIZ_QUESTION_createdAt DEFAULT SYSUTCDATETIME(),
		updatedAt datetime2(0) NULL,
		CONSTRAINT CK_WEB_QUIZ_QUESTION_right CHECK (rightChoice BETWEEN 0 AND 3)
	)
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WEB_QUIZ_QUESTION_category' AND object_id = OBJECT_ID(N'dbo.WEB_QUIZ_QUESTION'))
	CREATE INDEX IX_WEB_QUIZ_QUESTION_category ON dbo.WEB_QUIZ_QUESTION (categoryId)
GO
IF OBJECT_ID(N'dbo.WEB_QUIZ_EVENT', N'U') IS NULL
	CREATE TABLE dbo.WEB_QUIZ_EVENT (
		id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_WEB_QUIZ_EVENT PRIMARY KEY,
		slotId int NOT NULL,
		label nvarchar(40) NOT NULL,
		-- the Manila date and slot time
		eventDate date NOT NULL,
		slotTime char(5) NOT NULL,
		announceAt datetime2(3) NOT NULL,
		startAt datetime2(3) NOT NULL,
		quizStartsAt datetime2(3) NULL,
		startedAt datetime2(3) NULL,
		endedAt datetime2(3) NULL,
		status varchar(10) NOT NULL,
		-- questions | disabled (cancelled), late | unannounced (missed)
		reason varchar(20) NULL,
		botsPlanned int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_botsPlanned DEFAULT 0,
		-- the snapshot taken when it opened
		questionSec int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_questionSec DEFAULT 0,
		questionsTotal int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_questionsTotal DEFAULT 0,
		item1 int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_item1 DEFAULT 0,
		count1 int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_count1 DEFAULT 0,
		item2 int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_item2 DEFAULT 0,
		count2 int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_count2 DEFAULT 0,
		item3 int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_item3 DEFAULT 0,
		count3 int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_count3 DEFAULT 0,
		item4 int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_item4 DEFAULT 0,
		count4 int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_count4 DEFAULT 0,
		item5 int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_item5 DEFAULT 0,
		count5 int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_count5 DEFAULT 0,
		item6 int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_item6 DEFAULT 0,
		count6 int NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_count6 DEFAULT 0,
		rewardBound bit NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_rewardBound DEFAULT 0,
		botRewards bit NOT NULL CONSTRAINT DF_WEB_QUIZ_EVENT_botRewards DEFAULT 0,
		-- the counts, once done
		humans int NULL,
		bots int NULL,
		humansOut int NULL,
		botsOut int NULL,
		humanWinners int NULL,
		botWinners int NULL,
		CONSTRAINT UQ_WEB_QUIZ_EVENT_slot UNIQUE (eventDate, slotTime),
		CONSTRAINT CK_WEB_QUIZ_EVENT_status CHECK (status IN ('scheduled', 'open', 'running', 'done', 'cancelled', 'missed'))
	)
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WEB_QUIZ_EVENT_status' AND object_id = OBJECT_ID(N'dbo.WEB_QUIZ_EVENT'))
	CREATE INDEX IX_WEB_QUIZ_EVENT_status ON dbo.WEB_QUIZ_EVENT (status, startAt)
GO
IF OBJECT_ID(N'dbo.WEB_QUIZ_EVENT_QUESTION', N'U') IS NULL
	CREATE TABLE dbo.WEB_QUIZ_EVENT_QUESTION (
		eventId int NOT NULL CONSTRAINT FK_WEB_QUIZ_EVENT_QUESTION_event REFERENCES dbo.WEB_QUIZ_EVENT (id),
		position int NOT NULL,
		questionId int NOT NULL CONSTRAINT FK_WEB_QUIZ_EVENT_QUESTION_question REFERENCES dbo.WEB_QUIZ_QUESTION (id),
		questionText nvarchar(200) NOT NULL,
		-- in the shown order
		choice1 nvarchar(60) NOT NULL,
		choice2 nvarchar(60) NOT NULL,
		choice3 nvarchar(60) NOT NULL,
		choice4 nvarchar(60) NOT NULL,
		-- the shown index of the right one
		rightChoice tinyint NOT NULL,
		explanation nvarchar(300) NOT NULL,
		CONSTRAINT PK_WEB_QUIZ_EVENT_QUESTION PRIMARY KEY (eventId, position),
		CONSTRAINT UQ_WEB_QUIZ_EVENT_QUESTION_question UNIQUE (eventId, questionId),
		CONSTRAINT CK_WEB_QUIZ_EVENT_QUESTION_right CHECK (rightChoice BETWEEN 0 AND 3)
	)
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WEB_QUIZ_EVENT_QUESTION_question' AND object_id = OBJECT_ID(N'dbo.WEB_QUIZ_EVENT_QUESTION'))
	CREATE INDEX IX_WEB_QUIZ_EVENT_QUESTION_question ON dbo.WEB_QUIZ_EVENT_QUESTION (questionId)
GO
IF OBJECT_ID(N'dbo.WEB_QUIZ_BOT', N'U') IS NULL
	CREATE TABLE dbo.WEB_QUIZ_BOT (
		id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_WEB_QUIZ_BOT PRIMARY KEY,
		label nvarchar(32) NOT NULL CONSTRAINT UQ_WEB_QUIZ_BOT_label UNIQUE
	)
GO
IF OBJECT_ID(N'dbo.WEB_QUIZ_PARTICIPANT', N'U') IS NULL
	CREATE TABLE dbo.WEB_QUIZ_PARTICIPANT (
		id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_WEB_QUIZ_PARTICIPANT PRIMARY KEY,
		eventId int NOT NULL CONSTRAINT FK_WEB_QUIZ_PARTICIPANT_event REFERENCES dbo.WEB_QUIZ_EVENT (id),
		-- H a player (account, the character that joined), B a bot (botId)
		kind char(1) NOT NULL,
		account varchar(32) NULL,
		idPlayer char(7) NULL,
		characterName nvarchar(32) NULL,
		botId int NULL CONSTRAINT FK_WEB_QUIZ_PARTICIPANT_bot REFERENCES dbo.WEB_QUIZ_BOT (id),
		status varchar(10) NOT NULL,
		position int NOT NULL,
		-- 1970-01-01 (0) until the start arms everyone for question 1
		opensAt datetime2(3) NOT NULL,
		deadline datetime2(3) NOT NULL,
		outReason varchar(10) NULL,
		outPosition int NULL,
		joinedAt datetime2(3) NOT NULL,
		endedAt datetime2(3) NULL,
		rewardId int NULL,
		CONSTRAINT CK_WEB_QUIZ_PARTICIPANT_kind CHECK ((kind = 'H' AND account IS NOT NULL) OR (kind = 'B' AND botId IS NOT NULL)),
		CONSTRAINT CK_WEB_QUIZ_PARTICIPANT_status CHECK (status IN ('active', 'out', 'winner')),
		CONSTRAINT CK_WEB_QUIZ_PARTICIPANT_outReason CHECK (outReason IN ('wrong', 'timeout'))
	)
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WEB_QUIZ_PARTICIPANT_event' AND object_id = OBJECT_ID(N'dbo.WEB_QUIZ_PARTICIPANT'))
	CREATE INDEX IX_WEB_QUIZ_PARTICIPANT_event ON dbo.WEB_QUIZ_PARTICIPANT (eventId, status)
GO
-- one join per account per event (it covers the account's characters), one per bot per event
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_WEB_QUIZ_PARTICIPANT_account' AND object_id = OBJECT_ID(N'dbo.WEB_QUIZ_PARTICIPANT'))
	CREATE UNIQUE INDEX UX_WEB_QUIZ_PARTICIPANT_account ON dbo.WEB_QUIZ_PARTICIPANT (eventId, account) WHERE kind = 'H'
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_WEB_QUIZ_PARTICIPANT_bot' AND object_id = OBJECT_ID(N'dbo.WEB_QUIZ_PARTICIPANT'))
	CREATE UNIQUE INDEX UX_WEB_QUIZ_PARTICIPANT_bot ON dbo.WEB_QUIZ_PARTICIPANT (eventId, botId) WHERE kind = 'B'
GO
IF OBJECT_ID(N'dbo.WEB_QUIZ_ANSWER', N'U') IS NULL
	CREATE TABLE dbo.WEB_QUIZ_ANSWER (
		participantId int NOT NULL CONSTRAINT FK_WEB_QUIZ_ANSWER_participant REFERENCES dbo.WEB_QUIZ_PARTICIPANT (id),
		position int NOT NULL,
		-- the shown index (0 to 3)
		choice tinyint NOT NULL,
		isRight bit NOT NULL,
		answeredAt datetime2(3) NOT NULL,
		CONSTRAINT PK_WEB_QUIZ_ANSWER PRIMARY KEY (participantId, position),
		CONSTRAINT CK_WEB_QUIZ_ANSWER_choice CHECK (choice BETWEEN 0 AND 3)
	)
GO
IF OBJECT_ID(N'dbo.WEB_QUIZ_REWARD', N'U') IS NULL
	CREATE TABLE dbo.WEB_QUIZ_REWARD (
		id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_WEB_QUIZ_REWARD PRIMARY KEY,
		participantId int NOT NULL CONSTRAINT FK_WEB_QUIZ_REWARD_participant REFERENCES dbo.WEB_QUIZ_PARTICIPANT (id),
		eventId int NOT NULL CONSTRAINT FK_WEB_QUIZ_REWARD_event REFERENCES dbo.WEB_QUIZ_EVENT (id),
		-- waiting (its mails not written yet), sent, or bot (a bot's: only counted, no mail)
		status varchar(10) NOT NULL,
		idPlayer char(7) NULL,
		characterName nvarchar(32) NULL,
		-- the event's reward, copied at the win
		item1 int NOT NULL,
		count1 int NOT NULL,
		item2 int NOT NULL,
		count2 int NOT NULL,
		item3 int NOT NULL,
		count3 int NOT NULL,
		item4 int NOT NULL,
		count4 int NOT NULL,
		item5 int NOT NULL,
		count5 int NOT NULL,
		item6 int NOT NULL,
		count6 int NOT NULL,
		bound bit NOT NULL,
		createdAt datetime2(3) NOT NULL,
		-- the mail tries that failed, and the last one's error
		tries int NOT NULL CONSTRAINT DF_WEB_QUIZ_REWARD_tries DEFAULT 0,
		lastError nvarchar(200) NULL,
		lastTryAt datetime2(3) NULL,
		sentAt datetime2(3) NULL,
		CONSTRAINT UQ_WEB_QUIZ_REWARD_participant UNIQUE (participantId),
		CONSTRAINT CK_WEB_QUIZ_REWARD_status CHECK (status IN ('waiting', 'sent', 'bot'))
	)
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WEB_QUIZ_REWARD_status' AND object_id = OBJECT_ID(N'dbo.WEB_QUIZ_REWARD'))
	CREATE INDEX IX_WEB_QUIZ_REWARD_status ON dbo.WEB_QUIZ_REWARD (status, id)
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WEB_QUIZ_REWARD_event' AND object_id = OBJECT_ID(N'dbo.WEB_QUIZ_REWARD'))
	CREATE INDEX IX_WEB_QUIZ_REWARD_event ON dbo.WEB_QUIZ_REWARD (eventId)
GO
IF OBJECT_ID(N'dbo.WEB_QUIZ_ANNOUNCEMENT', N'U') IS NULL
	CREATE TABLE dbo.WEB_QUIZ_ANNOUNCEMENT (
		id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_WEB_QUIZ_ANNOUNCEMENT PRIMARY KEY,
		eventId int NOT NULL CONSTRAINT FK_WEB_QUIZ_ANNOUNCEMENT_event REFERENCES dbo.WEB_QUIZ_EVENT (id),
		kind varchar(10) NOT NULL,
		lineText nvarchar(400) NOT NULL,
		announcedAt datetime2(3) NOT NULL,
		CONSTRAINT UQ_WEB_QUIZ_ANNOUNCEMENT_kind UNIQUE (eventId, kind),
		CONSTRAINT CK_WEB_QUIZ_ANNOUNCEMENT_kind CHECK (kind IN ('soon', 'end', 'cancel', 'missed'))
	)
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WEB_QUIZ_ANNOUNCEMENT_at' AND object_id = OBJECT_ID(N'dbo.WEB_QUIZ_ANNOUNCEMENT'))
	CREATE INDEX IX_WEB_QUIZ_ANNOUNCEMENT_at ON dbo.WEB_QUIZ_ANNOUNCEMENT (announcedAt)
GO

-- The defaults (the spec's table, quizTypes.ts DEFAULT_QUIZ_SETTINGS), each only when missing: a run again keeps the
-- owner's settings, slots, reward and category names. The slots and the reward are made only while their table is
-- empty (the panel always keeps at least one of each), so a slot the owner removed does not come back.
IF NOT EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_SETTINGS WHERE id = 1)
	INSERT dbo.WEB_QUIZ_SETTINGS (id, enabled, announceLeadMin, preCountdownSec, questionSec, questionsPerEvent, recentEvents,
		rewardBound, botsEnabled, botsMin, botsMax, botChance, botJoin, botDelayMinMs, botDelayMaxMs, botRewards)
	VALUES (1, 1, 15, 15, 10, 10, 5, 0, 1, 3, 8, 100, 'spread', 1500, 7000, 0)
GO
IF NOT EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_SLOT)
	INSERT dbo.WEB_QUIZ_SLOT (id, slotTime, label, announceText, enabled)
	VALUES
		(1, '07:00', N'Morning', N'📢 [FLYFF QUIZ EVENT] Good morning, Madrigalians! The Quiz Event will begin in 15 minutes! Test your FlyFF knowledge, compete against other players, and win exciting rewards! Click the Quiz Event icon to join!', 1),
		(2, '15:00', N'Afternoon', N'📢 [FLYFF QUIZ EVENT] Attention, Madrigalians! The Quiz Event will begin in 15 minutes! Prepare yourself and get ready to win exciting rewards!', 1),
		(3, '23:00', N'Evening', N'📢 [FLYFF QUIZ EVENT] The Evening Quiz Event will begin in 15 minutes! Join now, test your FlyFF knowledge, and claim your rewards!', 1)
GO
-- 5 OSF Premium Gacha Boxes (owner 2026-11-30; II_SYS_SYS_SCR_QUIZGACHA 20283, the server repo's Resource: 1 of 25 items per open)
IF NOT EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_REWARD_ITEM)
	INSERT dbo.WEB_QUIZ_REWARD_ITEM (slot, itemId, itemCount)
	VALUES (1, 20283, 5)
GO
-- A reward still the first default (the vote's four items, one each: Upcut Stone, Activition, Refresher Hold, Vital Drink
-- X) becomes the boxes, once, and stops being bound (the owner: the boxes trade); a reward the owner changed in the panel
-- stays, bound or not as set.
SET XACT_ABORT ON
BEGIN TRANSACTION
IF (SELECT COUNT(*) FROM dbo.WEB_QUIZ_REWARD_ITEM WITH (UPDLOCK, HOLDLOCK)) = 4
	AND NOT EXISTS (
		SELECT 1 FROM dbo.WEB_QUIZ_REWARD_ITEM r
		WHERE NOT EXISTS (
			SELECT 1 FROM (VALUES (1, 10270, 1), (2, 10218, 1), (3, 10207, 1), (4, 10208, 1)) AS d (slot, itemId, itemCount)
			WHERE d.slot = r.slot AND d.itemId = r.itemId AND d.itemCount = r.itemCount))
BEGIN
	DELETE FROM dbo.WEB_QUIZ_REWARD_ITEM
	INSERT dbo.WEB_QUIZ_REWARD_ITEM (slot, itemId, itemCount) VALUES (1, 20283, 5)
	UPDATE dbo.WEB_QUIZ_SETTINGS SET rewardBound = 0 WHERE id = 1
END
COMMIT TRANSACTION
SET XACT_ABORT OFF
GO
INSERT dbo.WEB_QUIZ_CATEGORY (categoryKey, name)
SELECT v.categoryKey, v.name
FROM (VALUES
	(1, 'general', N'General Knowledge'),
	(2, 'jobs', N'Classes and Jobs'),
	(3, 'monsters', N'Monsters and Bosses'),
	(4, 'npcs', N'NPCs and Locations'),
	(5, 'equipment', N'Weapons and Equipment'),
	(6, 'skills', N'Skills and Buffs'),
	(7, 'systems', N'Quests and Systems'),
	(8, 'dungeons', N'Dungeons and Instances'),
	(9, 'pets', N'Pets and Collectibles'),
	(10, 'v15', N'v15 Features')
) AS v (ord, categoryKey, name)
WHERE NOT EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_CATEGORY c WHERE c.categoryKey = v.categoryKey)
ORDER BY v.ord
GO

-- ---------------------------------------------------------------------------------------------------------------------
-- The engine's (flyffweb_site)
-- ---------------------------------------------------------------------------------------------------------------------

-- The settings: the row, the slots (by time), the reward's stacks (by slot).
IF OBJECT_ID(N'dbo.usp_WebQuizSettings', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizSettings
GO
CREATE PROCEDURE dbo.usp_WebQuizSettings
AS
SET NOCOUNT ON
SELECT s.enabled, s.announceLeadMin, s.preCountdownSec, s.questionSec, s.questionsPerEvent, s.recentEvents, s.rewardBound,
	s.botsEnabled, s.botsMin, s.botsMax, s.botChance, s.botJoin, s.botDelayMinMs, s.botDelayMaxMs, s.botRewards
FROM dbo.WEB_QUIZ_SETTINGS s WHERE s.id = 1
SELECT l.id, l.slotTime, l.label, l.announceText, l.enabled FROM dbo.WEB_QUIZ_SLOT l ORDER BY l.slotTime, l.id
SELECT i.itemId, i.itemCount FROM dbo.WEB_QUIZ_REWARD_ITEM i ORDER BY i.slot
GO

-- One (Manila date, slot time) event, status scheduled, when it is not there yet: 1 made, 0 there before.
IF OBJECT_ID(N'dbo.usp_WebQuizEnsureEvent', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizEnsureEvent
GO
CREATE PROCEDURE dbo.usp_WebQuizEnsureEvent
	@slotId int, @label nvarchar(40), @eventDate varchar(10), @slotTime char(5), @announceAt varchar(30), @startAt varchar(30)
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @date date
SET @date = CONVERT(date, @eventDate, 23)
BEGIN TRANSACTION
IF EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_EVENT WITH (UPDLOCK, HOLDLOCK) WHERE eventDate = @date AND slotTime = @slotTime)
BEGIN
	COMMIT
	SELECT 0 AS made
	RETURN
END
INSERT dbo.WEB_QUIZ_EVENT (slotId, label, eventDate, slotTime, announceAt, startAt, status)
VALUES (@slotId, @label, @date, @slotTime, CONVERT(datetime2(3), @announceAt, 127), CONVERT(datetime2(3), @startAt, 127), 'scheduled')
COMMIT
SELECT 1 AS made
GO

-- The events not over yet (scheduled, open, running), by start.
IF OBJECT_ID(N'dbo.usp_WebQuizLiveEvents', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizLiveEvents
GO
CREATE PROCEDURE dbo.usp_WebQuizLiveEvents
AS
SET NOCOUNT ON
SELECT e.id, e.slotId, e.label, CONVERT(char(10), e.eventDate, 23) AS eventDate, e.slotTime,
	CONVERT(varchar(23), e.announceAt, 126) + 'Z' AS announceAt, CONVERT(varchar(23), e.startAt, 126) + 'Z' AS startAt,
	CONVERT(varchar(23), e.quizStartsAt, 126) + 'Z' AS quizStartsAt, CONVERT(varchar(23), e.startedAt, 126) + 'Z' AS startedAt,
	CONVERT(varchar(23), e.endedAt, 126) + 'Z' AS endedAt, e.status, e.reason, e.botsPlanned, e.questionSec, e.questionsTotal,
	e.item1, e.count1, e.item2, e.count2, e.item3, e.count3, e.item4, e.count4, e.item5, e.count5, e.item6, e.count6,
	e.rewardBound, e.botRewards, e.humans, e.bots, e.humansOut, e.botsOut, e.humanWinners, e.botWinners
FROM dbo.WEB_QUIZ_EVENT e
WHERE e.status IN ('scheduled', 'open', 'running')
ORDER BY e.startAt, e.id
GO

-- The latest ended event (done, cancelled or missed), by its end.
IF OBJECT_ID(N'dbo.usp_WebQuizLastEnded', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizLastEnded
GO
CREATE PROCEDURE dbo.usp_WebQuizLastEnded
AS
SET NOCOUNT ON
SELECT TOP 1 e.id, e.slotId, e.label, CONVERT(char(10), e.eventDate, 23) AS eventDate, e.slotTime,
	CONVERT(varchar(23), e.announceAt, 126) + 'Z' AS announceAt, CONVERT(varchar(23), e.startAt, 126) + 'Z' AS startAt,
	CONVERT(varchar(23), e.quizStartsAt, 126) + 'Z' AS quizStartsAt, CONVERT(varchar(23), e.startedAt, 126) + 'Z' AS startedAt,
	CONVERT(varchar(23), e.endedAt, 126) + 'Z' AS endedAt, e.status, e.reason, e.botsPlanned, e.questionSec, e.questionsTotal,
	e.item1, e.count1, e.item2, e.count2, e.item3, e.count3, e.item4, e.count4, e.item5, e.count5, e.item6, e.count6,
	e.rewardBound, e.botRewards, e.humans, e.bots, e.humansOut, e.botsOut, e.humanWinners, e.botWinners
FROM dbo.WEB_QUIZ_EVENT e
WHERE e.status IN ('done', 'cancelled', 'missed')
ORDER BY e.endedAt DESC, e.id DESC
GO

-- A status change, only while the event is still @from: 1 changed, 0 it was not. Each @setX = 1 writes X too (the
-- others stay as they are); @setReward writes the six stacks (the slots left out are 0).
IF OBJECT_ID(N'dbo.usp_WebQuizTransition', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizTransition
GO
CREATE PROCEDURE dbo.usp_WebQuizTransition
	@eventId int, @from varchar(10), @to varchar(10),
	@setQuizStartsAt bit = 0, @quizStartsAt varchar(30) = NULL,
	@setStartedAt bit = 0, @startedAt varchar(30) = NULL,
	@setEndedAt bit = 0, @endedAt varchar(30) = NULL,
	@setReason bit = 0, @reason varchar(20) = NULL,
	@setBotsPlanned bit = 0, @botsPlanned int = NULL,
	@setQuestionSec bit = 0, @questionSec int = NULL,
	@setQuestionsTotal bit = 0, @questionsTotal int = NULL,
	@setReward bit = 0,
	@item1 int = 0, @count1 int = 0, @item2 int = 0, @count2 int = 0, @item3 int = 0, @count3 int = 0,
	@item4 int = 0, @count4 int = 0, @item5 int = 0, @count5 int = 0, @item6 int = 0, @count6 int = 0,
	@setRewardBound bit = 0, @rewardBound bit = NULL,
	@setBotRewards bit = 0, @botRewards bit = NULL
AS
SET NOCOUNT ON
DECLARE @changed int
UPDATE dbo.WEB_QUIZ_EVENT SET status = @to,
	quizStartsAt = CASE WHEN @setQuizStartsAt = 1 THEN CONVERT(datetime2(3), @quizStartsAt, 127) ELSE quizStartsAt END,
	startedAt = CASE WHEN @setStartedAt = 1 THEN CONVERT(datetime2(3), @startedAt, 127) ELSE startedAt END,
	endedAt = CASE WHEN @setEndedAt = 1 THEN CONVERT(datetime2(3), @endedAt, 127) ELSE endedAt END,
	reason = CASE WHEN @setReason = 1 THEN @reason ELSE reason END,
	botsPlanned = CASE WHEN @setBotsPlanned = 1 THEN @botsPlanned ELSE botsPlanned END,
	questionSec = CASE WHEN @setQuestionSec = 1 THEN @questionSec ELSE questionSec END,
	questionsTotal = CASE WHEN @setQuestionsTotal = 1 THEN @questionsTotal ELSE questionsTotal END,
	item1 = CASE WHEN @setReward = 1 THEN @item1 ELSE item1 END, count1 = CASE WHEN @setReward = 1 THEN @count1 ELSE count1 END,
	item2 = CASE WHEN @setReward = 1 THEN @item2 ELSE item2 END, count2 = CASE WHEN @setReward = 1 THEN @count2 ELSE count2 END,
	item3 = CASE WHEN @setReward = 1 THEN @item3 ELSE item3 END, count3 = CASE WHEN @setReward = 1 THEN @count3 ELSE count3 END,
	item4 = CASE WHEN @setReward = 1 THEN @item4 ELSE item4 END, count4 = CASE WHEN @setReward = 1 THEN @count4 ELSE count4 END,
	item5 = CASE WHEN @setReward = 1 THEN @item5 ELSE item5 END, count5 = CASE WHEN @setReward = 1 THEN @count5 ELSE count5 END,
	item6 = CASE WHEN @setReward = 1 THEN @item6 ELSE item6 END, count6 = CASE WHEN @setReward = 1 THEN @count6 ELSE count6 END,
	rewardBound = CASE WHEN @setRewardBound = 1 THEN @rewardBound ELSE rewardBound END,
	botRewards = CASE WHEN @setBotRewards = 1 THEN @botRewards ELSE botRewards END
WHERE id = @eventId AND status = @from
SET @changed = @@ROWCOUNT
SELECT @changed AS changed
GO

-- The enabled questions of enabled categories, not deleted; recent = 1 for those in the last @recentEvents events that
-- had questions (by start, newest first).
IF OBJECT_ID(N'dbo.usp_WebQuizQuestionPool', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizQuestionPool
GO
CREATE PROCEDURE dbo.usp_WebQuizQuestionPool
	@recentEvents int
AS
SET NOCOUNT ON
DECLARE @recent TABLE (eventId int NOT NULL PRIMARY KEY)
IF @recentEvents IS NULL OR @recentEvents < 0 SET @recentEvents = 0
INSERT @recent (eventId)
SELECT TOP (@recentEvents) e.id FROM dbo.WEB_QUIZ_EVENT e
WHERE EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_EVENT_QUESTION eq WHERE eq.eventId = e.id)
ORDER BY e.startAt DESC, e.id DESC
SELECT q.id, q.categoryId, q.questionText, q.choice1, q.choice2, q.choice3, q.choice4, q.rightChoice, q.explanation,
	CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_EVENT_QUESTION eq JOIN @recent r ON r.eventId = eq.eventId WHERE eq.questionId = q.id)
		THEN 1 ELSE 0 END AS bit) AS recent
FROM dbo.WEB_QUIZ_QUESTION q
JOIN dbo.WEB_QUIZ_CATEGORY c ON c.id = q.categoryId
WHERE q.enabled = 1 AND q.deleted = 0 AND c.enabled = 1
ORDER BY q.id
GO

-- The start, one transaction under the event row's lock (the joins take the same lock, so none slips in after it):
-- only while the event is open, it becomes running with its start times, its picked questions are saved
-- (<q p="position" id="questionId" r="right"><t>text</t><c>choice</c> x4<e>explanation</e></q>...), and every
-- participant is armed for question 1. 1 started, 0 the event was not open (nothing written).
IF OBJECT_ID(N'dbo.usp_WebQuizStart', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizStart
GO
CREATE PROCEDURE dbo.usp_WebQuizStart
	@eventId int, @startedAt varchar(30), @quizStartsAt varchar(30), @deadline varchar(30), @questions xml
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @status varchar(10), @startedDt datetime2(3), @quizStartsDt datetime2(3), @deadlineDt datetime2(3)
SET @startedDt = CONVERT(datetime2(3), @startedAt, 127)
SET @quizStartsDt = CONVERT(datetime2(3), @quizStartsAt, 127)
SET @deadlineDt = CONVERT(datetime2(3), @deadline, 127)
BEGIN TRANSACTION
SELECT @status = status FROM dbo.WEB_QUIZ_EVENT WITH (UPDLOCK, HOLDLOCK) WHERE id = @eventId
IF @status IS NULL OR @status <> 'open'
BEGIN
	ROLLBACK
	SELECT 0 AS started
	RETURN
END
UPDATE dbo.WEB_QUIZ_EVENT SET status = 'running', startedAt = @startedDt, quizStartsAt = @quizStartsDt WHERE id = @eventId
DELETE FROM dbo.WEB_QUIZ_EVENT_QUESTION WHERE eventId = @eventId
INSERT dbo.WEB_QUIZ_EVENT_QUESTION (eventId, position, questionId, questionText, choice1, choice2, choice3, choice4, rightChoice, explanation)
SELECT @eventId, n.q.value('@p', 'int'), n.q.value('@id', 'int'),
	ISNULL(n.q.value('(t/text())[1]', 'nvarchar(200)'), N''),
	ISNULL(n.q.value('(c[1]/text())[1]', 'nvarchar(60)'), N''),
	ISNULL(n.q.value('(c[2]/text())[1]', 'nvarchar(60)'), N''),
	ISNULL(n.q.value('(c[3]/text())[1]', 'nvarchar(60)'), N''),
	ISNULL(n.q.value('(c[4]/text())[1]', 'nvarchar(60)'), N''),
	n.q.value('@r', 'tinyint'),
	ISNULL(n.q.value('(e/text())[1]', 'nvarchar(300)'), N'')
FROM @questions.nodes('/q') AS n(q)
UPDATE dbo.WEB_QUIZ_PARTICIPANT SET position = 1, opensAt = @quizStartsDt, deadline = @deadlineDt WHERE eventId = @eventId
COMMIT
SELECT 1 AS started
GO

-- An event's questions as picked, in order.
IF OBJECT_ID(N'dbo.usp_WebQuizEventQuestions', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizEventQuestions
GO
CREATE PROCEDURE dbo.usp_WebQuizEventQuestions
	@eventId int
AS
SET NOCOUNT ON
SELECT eq.position, eq.questionId, eq.questionText, eq.choice1, eq.choice2, eq.choice3, eq.choice4, eq.rightChoice, eq.explanation
FROM dbo.WEB_QUIZ_EVENT_QUESTION eq WHERE eq.eventId = @eventId ORDER BY eq.position
GO

-- The first @count bots, made (QuizBot1, QuizBot2 ...) up to @count when there are fewer, under the table's lock.
IF OBJECT_ID(N'dbo.usp_WebQuizEnsureBots', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizEnsureBots
GO
CREATE PROCEDURE dbo.usp_WebQuizEnsureBots
	@count int
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @have int
IF @count IS NULL OR @count < 0 SET @count = 0
IF @count > 200 SET @count = 200
BEGIN TRANSACTION
SELECT @have = COUNT(*) FROM dbo.WEB_QUIZ_BOT WITH (UPDLOCK, HOLDLOCK)
WHILE @have < @count
BEGIN
	SET @have = @have + 1
	INSERT dbo.WEB_QUIZ_BOT (label) VALUES (N'QuizBot' + CAST(@have AS nvarchar(10)))
END
COMMIT
SELECT TOP (@count) b.id, b.label FROM dbo.WEB_QUIZ_BOT b ORDER BY b.id
GO

-- A join, one transaction under the event row's lock (the start takes the same lock): only while the event is open,
-- one row per (event, account) for a player (kind H) and per (event, bot) for a bot (kind B). 1 joined now, 2 joined
-- before (the first row again), 0 the event is not open (nothing written). The site checked the character is the
-- account's first (usp_WebCodeCharacter).
IF OBJECT_ID(N'dbo.usp_WebQuizJoin', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizJoin
GO
CREATE PROCEDURE dbo.usp_WebQuizJoin
	@eventId int, @kind char(1), @account varchar(32) = NULL, @idPlayer char(7) = NULL, @characterName nvarchar(32) = NULL,
	@botId int = NULL, @joinedAt varchar(30)
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @status varchar(10), @id int, @result int
BEGIN TRANSACTION
SELECT @status = status FROM dbo.WEB_QUIZ_EVENT WITH (UPDLOCK, HOLDLOCK) WHERE id = @eventId
IF @status IS NULL OR @status <> 'open'
BEGIN
	ROLLBACK
	SELECT 0 AS result
	RETURN
END
IF @kind = 'H'
	SELECT @id = id FROM dbo.WEB_QUIZ_PARTICIPANT WITH (UPDLOCK, HOLDLOCK) WHERE eventId = @eventId AND kind = 'H' AND account = @account
ELSE
	SELECT @id = id FROM dbo.WEB_QUIZ_PARTICIPANT WITH (UPDLOCK, HOLDLOCK) WHERE eventId = @eventId AND kind = 'B' AND botId = @botId
IF @id IS NOT NULL
	SET @result = 2
ELSE
BEGIN
	INSERT dbo.WEB_QUIZ_PARTICIPANT (eventId, kind, account, idPlayer, characterName, botId, status, position, opensAt, deadline, joinedAt)
	VALUES (@eventId, @kind, @account, @idPlayer, @characterName, @botId, 'active', 1, '1970-01-01', '1970-01-01',
		CONVERT(datetime2(3), @joinedAt, 127))
	SET @id = SCOPE_IDENTITY()
	SET @result = 1
END
COMMIT
SELECT @result AS result, p.id, p.eventId, p.kind, p.account, p.idPlayer, p.characterName, p.botId, p.status, p.position,
	CONVERT(varchar(23), p.opensAt, 126) + 'Z' AS opensAt, CONVERT(varchar(23), p.deadline, 126) + 'Z' AS deadline,
	p.outReason, p.outPosition, CONVERT(varchar(23), p.joinedAt, 126) + 'Z' AS joinedAt,
	CONVERT(varchar(23), p.endedAt, 126) + 'Z' AS endedAt, p.rewardId
FROM dbo.WEB_QUIZ_PARTICIPANT p WHERE p.id = @id
GO

-- An event's participants (players and bots), in join order.
IF OBJECT_ID(N'dbo.usp_WebQuizParticipants', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizParticipants
GO
CREATE PROCEDURE dbo.usp_WebQuizParticipants
	@eventId int
AS
SET NOCOUNT ON
SELECT p.id, p.eventId, p.kind, p.account, p.idPlayer, p.characterName, p.botId, p.status, p.position,
	CONVERT(varchar(23), p.opensAt, 126) + 'Z' AS opensAt, CONVERT(varchar(23), p.deadline, 126) + 'Z' AS deadline,
	p.outReason, p.outPosition, CONVERT(varchar(23), p.joinedAt, 126) + 'Z' AS joinedAt,
	CONVERT(varchar(23), p.endedAt, 126) + 'Z' AS endedAt, p.rewardId
FROM dbo.WEB_QUIZ_PARTICIPANT p WHERE p.eventId = @eventId ORDER BY p.id
GO

-- The account's row in the event, if it joined.
IF OBJECT_ID(N'dbo.usp_WebQuizParticipantOf', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizParticipantOf
GO
CREATE PROCEDURE dbo.usp_WebQuizParticipantOf
	@eventId int, @account varchar(32)
AS
SET NOCOUNT ON
SELECT p.id, p.eventId, p.kind, p.account, p.idPlayer, p.characterName, p.botId, p.status, p.position,
	CONVERT(varchar(23), p.opensAt, 126) + 'Z' AS opensAt, CONVERT(varchar(23), p.deadline, 126) + 'Z' AS deadline,
	p.outReason, p.outPosition, CONVERT(varchar(23), p.joinedAt, 126) + 'Z' AS joinedAt,
	CONVERT(varchar(23), p.endedAt, 126) + 'Z' AS endedAt, p.rewardId
FROM dbo.WEB_QUIZ_PARTICIPANT p WHERE p.eventId = @eventId AND p.kind = 'H' AND p.account = @account
GO

-- A counted answer, one transaction under the participant row's lock: only while the participant is active at
-- @position and no answer for (participant, position) is there yet (two tabs, a replay: one counts). It writes the
-- answer row, then the engine's outcome: next (position + 1 with the next question's times), out (wrong at @position),
-- or winner, with a reward row for @reward mail (waiting) or bot (only counted) holding the event's reward, its id in
-- the participant's rewardId. 1 written, 0 the condition failed (nothing written), -3 a bad outcome.
IF OBJECT_ID(N'dbo.usp_WebQuizAnswer', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizAnswer
GO
CREATE PROCEDURE dbo.usp_WebQuizAnswer
	@participantId int, @position int, @choice tinyint, @right bit, @at varchar(30), @outcome varchar(10),
	@opensAt varchar(30) = NULL, @deadline varchar(30) = NULL, @reward varchar(10) = NULL
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @atDt datetime2(3), @opensDt datetime2(3), @deadlineDt datetime2(3), @status varchar(10), @current int,
	@eventId int, @idPlayer char(7), @name nvarchar(32), @rewardId int
SET @atDt = CONVERT(datetime2(3), @at, 127)
SET @opensDt = CONVERT(datetime2(3), @opensAt, 127)
SET @deadlineDt = CONVERT(datetime2(3), @deadline, 127)
IF @atDt IS NULL OR @outcome IS NULL OR @outcome NOT IN ('next', 'out', 'winner')
	OR (@outcome = 'next' AND (@opensDt IS NULL OR @deadlineDt IS NULL))
	OR (@reward IS NOT NULL AND @reward NOT IN ('mail', 'bot'))
BEGIN
	SELECT -3 AS recorded
	RETURN
END
BEGIN TRANSACTION
SELECT @status = status, @current = position, @eventId = eventId, @idPlayer = idPlayer, @name = characterName
FROM dbo.WEB_QUIZ_PARTICIPANT WITH (UPDLOCK, HOLDLOCK) WHERE id = @participantId
IF @status IS NULL OR @status <> 'active' OR @current <> @position
	OR EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_ANSWER WITH (UPDLOCK, HOLDLOCK) WHERE participantId = @participantId AND position = @position)
BEGIN
	ROLLBACK
	SELECT 0 AS recorded
	RETURN
END
INSERT dbo.WEB_QUIZ_ANSWER (participantId, position, choice, isRight, answeredAt)
VALUES (@participantId, @position, @choice, @right, @atDt)
IF @outcome = 'next'
	UPDATE dbo.WEB_QUIZ_PARTICIPANT SET position = @position + 1, opensAt = @opensDt, deadline = @deadlineDt
	WHERE id = @participantId
ELSE IF @outcome = 'out'
	UPDATE dbo.WEB_QUIZ_PARTICIPANT SET status = 'out', outReason = 'wrong', outPosition = @position, endedAt = @atDt
	WHERE id = @participantId
ELSE
BEGIN
	UPDATE dbo.WEB_QUIZ_PARTICIPANT SET status = 'winner', endedAt = @atDt WHERE id = @participantId
	-- one reward row per participant (the table's unique key)
	IF @reward IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_REWARD WHERE participantId = @participantId)
	BEGIN
		INSERT dbo.WEB_QUIZ_REWARD (participantId, eventId, status, idPlayer, characterName,
			item1, count1, item2, count2, item3, count3, item4, count4, item5, count5, item6, count6, bound, createdAt)
		SELECT @participantId, e.id, CASE WHEN @reward = 'mail' THEN 'waiting' ELSE 'bot' END, @idPlayer, @name,
			e.item1, e.count1, e.item2, e.count2, e.item3, e.count3, e.item4, e.count4, e.item5, e.count5, e.item6, e.count6,
			e.rewardBound, @atDt
		FROM dbo.WEB_QUIZ_EVENT e WHERE e.id = @eventId
		SET @rewardId = SCOPE_IDENTITY()
		UPDATE dbo.WEB_QUIZ_PARTICIPANT SET rewardId = @rewardId WHERE id = @participantId
	END
END
COMMIT
SELECT 1 AS recorded
GO

-- The event's active participants whose deadline is before @before are out (timeout) at their position: how many.
IF OBJECT_ID(N'dbo.usp_WebQuizTimeOut', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizTimeOut
GO
CREATE PROCEDURE dbo.usp_WebQuizTimeOut
	@eventId int, @before varchar(30), @at varchar(30)
AS
SET NOCOUNT ON
DECLARE @beforeDt datetime2(3), @atDt datetime2(3), @changed int
SET @beforeDt = CONVERT(datetime2(3), @before, 127)
SET @atDt = CONVERT(datetime2(3), @at, 127)
UPDATE dbo.WEB_QUIZ_PARTICIPANT SET status = 'out', outReason = 'timeout', outPosition = position, endedAt = @atDt
WHERE eventId = @eventId AND status = 'active' AND deadline < @beforeDt
SET @changed = @@ROWCOUNT
SELECT @changed AS changed
GO

-- A running event with nobody active is done, with its counts (from its participants), one transaction under the event
-- row's lock: 1 with the counts, 0 not running or someone is still active (nothing written).
IF OBJECT_ID(N'dbo.usp_WebQuizFinish', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizFinish
GO
CREATE PROCEDURE dbo.usp_WebQuizFinish
	@eventId int, @at varchar(30)
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @status varchar(10), @humans int, @bots int, @humansOut int, @botsOut int, @humanWinners int, @botWinners int
BEGIN TRANSACTION
SELECT @status = status FROM dbo.WEB_QUIZ_EVENT WITH (UPDLOCK, HOLDLOCK) WHERE id = @eventId
IF @status IS NULL OR @status <> 'running'
	OR EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_PARTICIPANT WHERE eventId = @eventId AND status = 'active')
BEGIN
	ROLLBACK
	SELECT 0 AS finished
	RETURN
END
SELECT @humans = ISNULL(SUM(CASE WHEN kind = 'H' THEN 1 ELSE 0 END), 0),
	@bots = ISNULL(SUM(CASE WHEN kind = 'B' THEN 1 ELSE 0 END), 0),
	@humansOut = ISNULL(SUM(CASE WHEN kind = 'H' AND status = 'out' THEN 1 ELSE 0 END), 0),
	@botsOut = ISNULL(SUM(CASE WHEN kind = 'B' AND status = 'out' THEN 1 ELSE 0 END), 0),
	@humanWinners = ISNULL(SUM(CASE WHEN kind = 'H' AND status = 'winner' THEN 1 ELSE 0 END), 0),
	@botWinners = ISNULL(SUM(CASE WHEN kind = 'B' AND status = 'winner' THEN 1 ELSE 0 END), 0)
FROM dbo.WEB_QUIZ_PARTICIPANT WHERE eventId = @eventId
UPDATE dbo.WEB_QUIZ_EVENT SET status = 'done', endedAt = CONVERT(datetime2(3), @at, 127), humans = @humans, bots = @bots,
	humansOut = @humansOut, botsOut = @botsOut, humanWinners = @humanWinners, botWinners = @botWinners
WHERE id = @eventId
COMMIT
SELECT 1 AS finished, @humans AS humans, @bots AS bots, @humansOut AS humansOut, @botsOut AS botsOut,
	@humanWinners AS humanWinners, @botWinners AS botWinners
GO

-- One chat line per (event, kind): 1 written now, 0 there before (nothing written).
IF OBJECT_ID(N'dbo.usp_WebQuizAnnounce', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizAnnounce
GO
CREATE PROCEDURE dbo.usp_WebQuizAnnounce
	@eventId int, @kind varchar(10), @text nvarchar(400), @at varchar(30)
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @made int
SET @made = 0
BEGIN TRANSACTION
IF NOT EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_ANNOUNCEMENT WITH (UPDLOCK, HOLDLOCK) WHERE eventId = @eventId AND kind = @kind)
BEGIN
	INSERT dbo.WEB_QUIZ_ANNOUNCEMENT (eventId, kind, lineText, announcedAt) VALUES (@eventId, @kind, @text, CONVERT(datetime2(3), @at, 127))
	SET @made = 1
END
COMMIT
SELECT @made AS made
GO

-- The chat lines written at @since or later, in order.
IF OBJECT_ID(N'dbo.usp_WebQuizAnnouncements', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizAnnouncements
GO
CREATE PROCEDURE dbo.usp_WebQuizAnnouncements
	@since varchar(30)
AS
SET NOCOUNT ON
DECLARE @sinceDt datetime2(3)
SET @sinceDt = CONVERT(datetime2(3), @since, 127)
SELECT a.id, a.eventId, a.kind, a.lineText, CONVERT(varchar(23), a.announcedAt, 126) + 'Z' AS announcedAt
FROM dbo.WEB_QUIZ_ANNOUNCEMENT a WHERE a.announcedAt >= @sinceDt ORDER BY a.id
GO

-- How many joined the event (players and bots).
IF OBJECT_ID(N'dbo.usp_WebQuizRegistered', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_WebQuizRegistered
GO
CREATE PROCEDURE dbo.usp_WebQuizRegistered
	@eventId int
AS
SET NOCOUNT ON
SELECT COUNT(*) AS registered FROM dbo.WEB_QUIZ_PARTICIPANT WHERE eventId = @eventId
GO

-- ---------------------------------------------------------------------------------------------------------------------
-- The panel's (flyffweb_admin): the Quiz tab and the reward mails
-- ---------------------------------------------------------------------------------------------------------------------

-- The settings, as the engine reads them.
IF OBJECT_ID(N'dbo.usp_AdminQuizSettings', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminQuizSettings
GO
CREATE PROCEDURE dbo.usp_AdminQuizSettings
AS
SET NOCOUNT ON
EXEC dbo.usp_WebQuizSettings
GO

-- The whole settings (the panel checked them: validateSettings), one transaction: the row, and the slots
-- (<s id="1" time="07:00" on="1"><l>label</l><a>announcement text</a></s>...) and the reward's stacks replaced.
-- 1 saved, -3 no slot, more than six, or no reward stack (nothing written).
IF OBJECT_ID(N'dbo.usp_AdminQuizSettingsSave', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminQuizSettingsSave
GO
CREATE PROCEDURE dbo.usp_AdminQuizSettingsSave
	@enabled bit, @announceLeadMin int, @preCountdownSec int, @questionSec int, @questionsPerEvent int, @recentEvents int,
	@rewardBound bit, @botsEnabled bit, @botsMin int, @botsMax int, @botChance int, @botJoin varchar(10),
	@botDelayMinMs int, @botDelayMaxMs int, @botRewards bit, @slots xml,
	@item1 int = 0, @count1 int = 0, @item2 int = 0, @count2 int = 0, @item3 int = 0, @count3 int = 0,
	@item4 int = 0, @count4 int = 0, @item5 int = 0, @count5 int = 0, @item6 int = 0, @count6 int = 0
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @slotCount int, @itemCount int
DECLARE @slotList TABLE (id int NOT NULL PRIMARY KEY, slotTime char(5) NOT NULL, label nvarchar(40) NOT NULL,
	announceText nvarchar(300) NOT NULL, enabled bit NOT NULL)
DECLARE @itemList TABLE (slot tinyint NOT NULL PRIMARY KEY, itemId int NOT NULL, itemCount int NOT NULL)
INSERT @slotList (id, slotTime, label, announceText, enabled)
SELECT n.s.value('@id', 'int'), n.s.value('@time', 'char(5)'), ISNULL(n.s.value('(l/text())[1]', 'nvarchar(40)'), N''),
	ISNULL(n.s.value('(a/text())[1]', 'nvarchar(300)'), N''), n.s.value('@on', 'bit')
FROM @slots.nodes('/s') AS n(s)
INSERT @itemList (slot, itemId, itemCount)
SELECT v.slot, v.itemId, v.itemCount
FROM (VALUES (1, @item1, @count1), (2, @item2, @count2), (3, @item3, @count3), (4, @item4, @count4), (5, @item5, @count5), (6, @item6, @count6))
	AS v (slot, itemId, itemCount)
WHERE v.itemId > 0 AND v.itemCount > 0
SELECT @slotCount = COUNT(*) FROM @slotList
SELECT @itemCount = COUNT(*) FROM @itemList
IF @slotCount < 1 OR @slotCount > 6 OR @itemCount < 1
BEGIN
	SELECT -3 AS result
	RETURN
END
BEGIN TRANSACTION
UPDATE dbo.WEB_QUIZ_SETTINGS WITH (HOLDLOCK) SET enabled = @enabled, announceLeadMin = @announceLeadMin,
	preCountdownSec = @preCountdownSec, questionSec = @questionSec, questionsPerEvent = @questionsPerEvent,
	recentEvents = @recentEvents, rewardBound = @rewardBound, botsEnabled = @botsEnabled, botsMin = @botsMin,
	botsMax = @botsMax, botChance = @botChance, botJoin = @botJoin, botDelayMinMs = @botDelayMinMs,
	botDelayMaxMs = @botDelayMaxMs, botRewards = @botRewards, updatedAt = SYSUTCDATETIME()
WHERE id = 1
IF @@ROWCOUNT = 0
	INSERT dbo.WEB_QUIZ_SETTINGS (id, enabled, announceLeadMin, preCountdownSec, questionSec, questionsPerEvent, recentEvents,
		rewardBound, botsEnabled, botsMin, botsMax, botChance, botJoin, botDelayMinMs, botDelayMaxMs, botRewards, updatedAt)
	VALUES (1, @enabled, @announceLeadMin, @preCountdownSec, @questionSec, @questionsPerEvent, @recentEvents,
		@rewardBound, @botsEnabled, @botsMin, @botsMax, @botChance, @botJoin, @botDelayMinMs, @botDelayMaxMs, @botRewards, SYSUTCDATETIME())
DELETE FROM dbo.WEB_QUIZ_SLOT
INSERT dbo.WEB_QUIZ_SLOT (id, slotTime, label, announceText, enabled)
SELECT id, slotTime, label, announceText, enabled FROM @slotList
DELETE FROM dbo.WEB_QUIZ_REWARD_ITEM
INSERT dbo.WEB_QUIZ_REWARD_ITEM (slot, itemId, itemCount)
SELECT slot, itemId, itemCount FROM @itemList
COMMIT
SELECT 1 AS result
GO

-- The categories, with how many questions (not deleted) each has.
IF OBJECT_ID(N'dbo.usp_AdminQuizCategories', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminQuizCategories
GO
CREATE PROCEDURE dbo.usp_AdminQuizCategories
AS
SET NOCOUNT ON
SELECT c.id, c.categoryKey, c.name, c.enabled,
	(SELECT COUNT(*) FROM dbo.WEB_QUIZ_QUESTION q WHERE q.categoryId = c.id AND q.deleted = 0) AS questions
FROM dbo.WEB_QUIZ_CATEGORY c ORDER BY c.id
GO

-- A new category (no @id: it has no key) or a renamed / switched one: 1 with its id, -1 no such category, -3 no name.
IF OBJECT_ID(N'dbo.usp_AdminQuizCategorySave', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminQuizCategorySave
GO
CREATE PROCEDURE dbo.usp_AdminQuizCategorySave
	@id int = NULL, @name nvarchar(60), @enabled bit
AS
SET NOCOUNT ON
SET @name = LTRIM(RTRIM(@name))
IF @name IS NULL OR @name = N'' OR @enabled IS NULL
BEGIN
	SELECT -3 AS result, CAST(NULL AS int) AS id
	RETURN
END
IF @id IS NULL
BEGIN
	INSERT dbo.WEB_QUIZ_CATEGORY (categoryKey, name, enabled) VALUES (NULL, @name, @enabled)
	SELECT 1 AS result, CAST(SCOPE_IDENTITY() AS int) AS id
	RETURN
END
UPDATE dbo.WEB_QUIZ_CATEGORY SET name = @name, enabled = @enabled WHERE id = @id
IF @@ROWCOUNT = 0
BEGIN
	SELECT -1 AS result, CAST(NULL AS int) AS id
	RETURN
END
SELECT 1 AS result, @id AS id
GO

-- One page of the questions: @count (1 to 100) from row @offset, by id, of one category or all, with a search in the
-- text, the choices and the explanation, hidden (deleted) ones only with @showDeleted; @total, how many match in all.
-- uses: in how many events it was asked; lastUsedAt: the last one's start.
IF OBJECT_ID(N'dbo.usp_AdminQuizQuestions', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminQuizQuestions
GO
CREATE PROCEDURE dbo.usp_AdminQuizQuestions
	@offset int, @count int, @categoryId int = NULL, @search nvarchar(100) = NULL, @showDeleted bit = 0, @total int OUTPUT
AS
SET NOCOUNT ON
DECLARE @pattern nvarchar(310)
IF @offset IS NULL OR @offset < 0 SET @offset = 0
IF @count IS NULL OR @count < 1 SET @count = 20
IF @count > 100 SET @count = 100
IF @showDeleted IS NULL SET @showDeleted = 0
SET @search = LTRIM(RTRIM(@search))
IF @search = N'' SET @search = NULL
SET @pattern = N'%' + REPLACE(REPLACE(REPLACE(ISNULL(@search, N''), N'[', N'[[]'), N'%', N'[%]'), N'_', N'[_]') + N'%'
SELECT @total = COUNT(*) FROM dbo.WEB_QUIZ_QUESTION q
WHERE (@categoryId IS NULL OR q.categoryId = @categoryId) AND (@showDeleted = 1 OR q.deleted = 0)
	AND (@search IS NULL OR q.questionText LIKE @pattern OR q.choice1 LIKE @pattern OR q.choice2 LIKE @pattern
		OR q.choice3 LIKE @pattern OR q.choice4 LIKE @pattern OR q.explanation LIKE @pattern)
SELECT q.id, q.categoryId, q.questionText, q.choice1, q.choice2, q.choice3, q.choice4, q.rightChoice, q.explanation,
	q.enabled, q.deleted,
	(SELECT COUNT(*) FROM dbo.WEB_QUIZ_EVENT_QUESTION eq WHERE eq.questionId = q.id) AS uses,
	(SELECT CONVERT(varchar(23), MAX(ISNULL(e.startedAt, e.startAt)), 126) + 'Z'
		FROM dbo.WEB_QUIZ_EVENT_QUESTION eq JOIN dbo.WEB_QUIZ_EVENT e ON e.id = eq.eventId WHERE eq.questionId = q.id) AS lastUsedAt
FROM dbo.WEB_QUIZ_QUESTION q
WHERE (@categoryId IS NULL OR q.categoryId = @categoryId) AND (@showDeleted = 1 OR q.deleted = 0)
	AND (@search IS NULL OR q.questionText LIKE @pattern OR q.choice1 LIKE @pattern OR q.choice2 LIKE @pattern
		OR q.choice3 LIKE @pattern OR q.choice4 LIKE @pattern OR q.explanation LIKE @pattern)
ORDER BY q.id
OFFSET @offset ROWS FETCH NEXT @count ROWS ONLY
GO

-- Adds a question (no @id) or changes one (the panel's add / edit; the deploy script's loader adds with @categoryKey).
-- The category: @categoryId, else the one with @categoryKey. A text another question already has (not deleted; any
-- question with @newOnly = 1, so the loader never brings back one the owner deleted), compared trimmed and in capitals,
-- is refused. One transaction under the questions' lock, so two saves at once cannot both add the same text.
-- 1 saved (with its id), -1 that text is there (with that question's id), -2 no such category, -3 an empty or bad
-- value, -4 no such question (or it is deleted).
IF OBJECT_ID(N'dbo.usp_AdminQuizQuestionSave', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminQuizQuestionSave
GO
CREATE PROCEDURE dbo.usp_AdminQuizQuestionSave
	@id int = NULL, @categoryId int = NULL, @categoryKey varchar(20) = NULL, @text nvarchar(200),
	@choice1 nvarchar(60), @choice2 nvarchar(60), @choice3 nvarchar(60), @choice4 nvarchar(60), @right tinyint,
	@explanation nvarchar(300), @enabled bit = 1, @newOnly bit = 0
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @category int, @same int
SET @text = LTRIM(RTRIM(@text))
SET @choice1 = LTRIM(RTRIM(@choice1))
SET @choice2 = LTRIM(RTRIM(@choice2))
SET @choice3 = LTRIM(RTRIM(@choice3))
SET @choice4 = LTRIM(RTRIM(@choice4))
SET @explanation = LTRIM(RTRIM(@explanation))
IF @newOnly IS NULL SET @newOnly = 0
IF @text IS NULL OR @text = N'' OR @choice1 IS NULL OR @choice1 = N'' OR @choice2 IS NULL OR @choice2 = N''
	OR @choice3 IS NULL OR @choice3 = N'' OR @choice4 IS NULL OR @choice4 = N'' OR @explanation IS NULL OR @explanation = N''
	OR @right IS NULL OR @right > 3 OR @enabled IS NULL
BEGIN
	SELECT -3 AS result, CAST(NULL AS int) AS id
	RETURN
END
IF @categoryId IS NOT NULL
	SELECT @category = id FROM dbo.WEB_QUIZ_CATEGORY WHERE id = @categoryId
ELSE
	SELECT @category = id FROM dbo.WEB_QUIZ_CATEGORY WHERE categoryKey = @categoryKey
IF @category IS NULL
BEGIN
	SELECT -2 AS result, CAST(NULL AS int) AS id
	RETURN
END
BEGIN TRANSACTION
SELECT TOP 1 @same = id FROM dbo.WEB_QUIZ_QUESTION WITH (UPDLOCK, HOLDLOCK)
WHERE (deleted = 0 OR @newOnly = 1) AND UPPER(LTRIM(RTRIM(questionText))) = UPPER(@text) AND (@id IS NULL OR id <> @id)
ORDER BY id
IF @same IS NOT NULL
BEGIN
	ROLLBACK
	SELECT -1 AS result, @same AS id
	RETURN
END
IF @id IS NULL
BEGIN
	INSERT dbo.WEB_QUIZ_QUESTION (categoryId, questionText, choice1, choice2, choice3, choice4, rightChoice, explanation, enabled)
	VALUES (@category, @text, @choice1, @choice2, @choice3, @choice4, @right, @explanation, @enabled)
	SET @id = SCOPE_IDENTITY()
END
ELSE
BEGIN
	UPDATE dbo.WEB_QUIZ_QUESTION SET categoryId = @category, questionText = @text, choice1 = @choice1, choice2 = @choice2,
		choice3 = @choice3, choice4 = @choice4, rightChoice = @right, explanation = @explanation, enabled = @enabled,
		updatedAt = SYSUTCDATETIME()
	WHERE id = @id AND deleted = 0
	IF @@ROWCOUNT = 0
	BEGIN
		ROLLBACK
		SELECT -4 AS result, CAST(NULL AS int) AS id
		RETURN
	END
END
COMMIT
SELECT 1 AS result, @id AS id
GO

-- Deletes a question: hidden (deleted = 1, kept for the events that asked it) when it was ever used, else deleted.
-- 1 deleted, 2 hidden, 3 no such question (deleted before). One transaction: a start cannot pick it in between.
IF OBJECT_ID(N'dbo.usp_AdminQuizQuestionDelete', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminQuizQuestionDelete
GO
CREATE PROCEDURE dbo.usp_AdminQuizQuestionDelete
	@id int
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @found int, @result int
BEGIN TRANSACTION
SELECT @found = id FROM dbo.WEB_QUIZ_QUESTION WITH (UPDLOCK, HOLDLOCK) WHERE id = @id
IF @found IS NULL
	SET @result = 3
ELSE IF EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_EVENT_QUESTION WITH (HOLDLOCK) WHERE questionId = @id)
BEGIN
	UPDATE dbo.WEB_QUIZ_QUESTION SET deleted = 1, updatedAt = SYSUTCDATETIME() WHERE id = @id
	SET @result = 2
END
ELSE
BEGIN
	DELETE FROM dbo.WEB_QUIZ_QUESTION WHERE id = @id
	SET @result = 1
END
COMMIT
SELECT @result AS result
GO

-- One page of the events (the History view): @count (1 to 100) from row @offset, newest start first, with their reward
-- mails sent, waiting (not tried yet) and failed (tried and still waiting); @total, how many in all.
IF OBJECT_ID(N'dbo.usp_AdminQuizEvents', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminQuizEvents
GO
CREATE PROCEDURE dbo.usp_AdminQuizEvents
	@offset int, @count int, @total int OUTPUT
AS
SET NOCOUNT ON
IF @offset IS NULL OR @offset < 0 SET @offset = 0
IF @count IS NULL OR @count < 1 SET @count = 20
IF @count > 100 SET @count = 100
SELECT @total = COUNT(*) FROM dbo.WEB_QUIZ_EVENT
SELECT e.id, e.slotId, e.label, CONVERT(char(10), e.eventDate, 23) AS eventDate, e.slotTime,
	CONVERT(varchar(23), e.announceAt, 126) + 'Z' AS announceAt, CONVERT(varchar(23), e.startAt, 126) + 'Z' AS startAt,
	CONVERT(varchar(23), e.quizStartsAt, 126) + 'Z' AS quizStartsAt, CONVERT(varchar(23), e.startedAt, 126) + 'Z' AS startedAt,
	CONVERT(varchar(23), e.endedAt, 126) + 'Z' AS endedAt, e.status, e.reason, e.botsPlanned, e.questionSec, e.questionsTotal,
	e.item1, e.count1, e.item2, e.count2, e.item3, e.count3, e.item4, e.count4, e.item5, e.count5, e.item6, e.count6,
	e.rewardBound, e.botRewards, e.humans, e.bots, e.humansOut, e.botsOut, e.humanWinners, e.botWinners,
	(SELECT COUNT(*) FROM dbo.WEB_QUIZ_REWARD r WHERE r.eventId = e.id AND r.status = 'sent') AS rewardsSent,
	(SELECT COUNT(*) FROM dbo.WEB_QUIZ_REWARD r WHERE r.eventId = e.id AND r.status = 'waiting' AND r.tries = 0) AS rewardsWaiting,
	(SELECT COUNT(*) FROM dbo.WEB_QUIZ_REWARD r WHERE r.eventId = e.id AND r.status = 'waiting' AND r.tries > 0) AS rewardsFailed
FROM dbo.WEB_QUIZ_EVENT e
ORDER BY e.startAt DESC, e.id DESC
OFFSET @offset ROWS FETCH NEXT @count ROWS ONLY
GO

-- The rewards whose mails are not written yet (status waiting), oldest first, after the reward @afterId (the panel's
-- login, every 5 minutes, and right after a win with the one reward).
IF OBJECT_ID(N'dbo.usp_AdminQuizPending', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminQuizPending
GO
CREATE PROCEDURE dbo.usp_AdminQuizPending
	@max int, @afterId int = 0
AS
SET NOCOUNT ON
IF @max IS NULL OR @max < 0 SET @max = 0
IF @afterId IS NULL SET @afterId = 0
SELECT TOP (@max) r.id, r.eventId, r.idPlayer, r.characterName,
	r.item1, r.count1, r.item2, r.count2, r.item3, r.count3, r.item4, r.count4, r.item5, r.count5, r.item6, r.count6,
	r.bound, r.tries
FROM dbo.WEB_QUIZ_REWARD r WHERE r.status = 'waiting' AND r.id > @afterId ORDER BY r.id
GO
IF OBJECT_ID(N'dbo.usp_AdminQuizPendingOne', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminQuizPendingOne
GO
CREATE PROCEDURE dbo.usp_AdminQuizPendingOne
	@rewardId int
AS
SET NOCOUNT ON
SELECT r.id, r.eventId, r.idPlayer, r.characterName,
	r.item1, r.count1, r.item2, r.count2, r.item3, r.count3, r.item4, r.count4, r.item5, r.count5, r.item6, r.count6,
	r.bound, r.tries
FROM dbo.WEB_QUIZ_REWARD r WHERE r.id = @rewardId AND r.status = 'waiting'
GO
-- A reward's mails were written: 1 marked now, 0 marked before or no such waiting reward.
IF OBJECT_ID(N'dbo.usp_AdminQuizMarkSent', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminQuizMarkSent
GO
CREATE PROCEDURE dbo.usp_AdminQuizMarkSent
	@rewardId int, @at varchar(30)
AS
SET NOCOUNT ON
DECLARE @changed int
UPDATE dbo.WEB_QUIZ_REWARD SET status = 'sent', sentAt = CONVERT(datetime2(3), @at, 127)
WHERE id = @rewardId AND status = 'waiting'
SET @changed = @@ROWCOUNT
SELECT @changed AS changed
GO
-- A mail try failed: tries + 1 and its error, the reward still waiting (the next run tries again). 1 marked, 0 not
-- waiting.
IF OBJECT_ID(N'dbo.usp_AdminQuizMarkFailed', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminQuizMarkFailed
GO
CREATE PROCEDURE dbo.usp_AdminQuizMarkFailed
	@rewardId int, @error nvarchar(200), @at varchar(30)
AS
SET NOCOUNT ON
DECLARE @changed int
UPDATE dbo.WEB_QUIZ_REWARD SET tries = tries + 1, lastError = @error, lastTryAt = CONVERT(datetime2(3), @at, 127)
WHERE id = @rewardId AND status = 'waiting'
SET @changed = @@ROWCOUNT
SELECT @changed AS changed
GO

IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_site')
BEGIN
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizSettings TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizEnsureEvent TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizLiveEvents TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizLastEnded TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizTransition TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizQuestionPool TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizStart TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizEventQuestions TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizEnsureBots TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizJoin TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizParticipants TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizParticipantOf TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizAnswer TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizTimeOut TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizFinish TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizAnnounce TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizAnnouncements TO [flyffweb_site]
	GRANT EXECUTE ON OBJECT::dbo.usp_WebQuizRegistered TO [flyffweb_site]
END
GO
IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_admin')
BEGIN
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminQuizSettings TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminQuizSettingsSave TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminQuizCategories TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminQuizCategorySave TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminQuizQuestions TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminQuizQuestionSave TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminQuizQuestionDelete TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminQuizEvents TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminQuizPending TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminQuizPendingOne TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminQuizMarkSent TO [flyffweb_admin]
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminQuizMarkFailed TO [flyffweb_admin]
END
GO

USE [CHARACTER_01_DBF]
GO
-- Each reward whose mails were written, with the character they went to.
IF OBJECT_ID(N'dbo.WEB_QUIZ_SENT', N'U') IS NULL
	CREATE TABLE dbo.WEB_QUIZ_SENT (
		rewardId int NOT NULL CONSTRAINT PK_WEB_QUIZ_SENT PRIMARY KEY,
		idPlayer char(7) NOT NULL,
		characterName varchar(32) NULL,
		sentAt datetime2(0) NOT NULL CONSTRAINT DF_WEB_QUIZ_SENT_sentAt DEFAULT SYSUTCDATETIME()
	)
GO

-- Writes a reward's mails, once, as usp_AdminVoteMailSend writes a vote's: 1 sent (to idPlayer), 2 sent before (to
-- idPlayer), 0 no character. The character: @idPlayer (the one that joined) while it is not deleted, else another of its
-- account's (the one in the game now, else the most play time). One mail per item stack (six at most), from the game
-- (sender 0), into server index 51 where the Database server's real-time mail (MAIL_STR_REALTIME 'S1') hands it to the
-- player's mailbox; byFlag 2 (CItemElem::binds) when @bound, so the items cannot be traded, dropped, mailed, put in a
-- bank or guild bank, or sold in a private shop. The mails and the sent mark are one transaction.
IF OBJECT_ID(N'dbo.usp_AdminQuizMailSend', N'P') IS NOT NULL DROP PROCEDURE dbo.usp_AdminQuizMailSend
GO
CREATE PROCEDURE dbo.usp_AdminQuizMailSend
	@rewardId int, @idPlayer char(7), @title varchar(128), @text varchar(255),
	@item1 int = 0, @count1 int = 0, @item2 int = 0, @count2 int = 0, @item3 int = 0, @count3 int = 0,
	@item4 int = 0, @count4 int = 0, @item5 int = 0, @count5 int = 0, @item6 int = 0, @count6 int = 0,
	@bound bit = 0
AS
SET NOCOUNT ON
SET XACT_ABORT ON
DECLARE @to char(7), @name varchar(32), @account varchar(32), @tmCreate int, @nMail int, @slot int, @item int, @count int,
	@flag int
-- CItemElem::binds (0x02), as MAIL_TBL.byFlag (GetItemFromMail reads it back); EXEC takes no expression
SET @flag = CASE WHEN @bound = 1 THEN 2 ELSE 0 END
BEGIN TRANSACTION
IF EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_SENT WITH (UPDLOCK, HOLDLOCK) WHERE rewardId = @rewardId)
BEGIN
	SELECT @to = idPlayer, @name = characterName FROM dbo.WEB_QUIZ_SENT WHERE rewardId = @rewardId
	COMMIT
	SELECT 2 AS result, @to AS idPlayer, @name AS characterName
	RETURN
END
SELECT @to = m_idPlayer, @name = m_szName FROM dbo.CHARACTER_TBL
WHERE m_idPlayer = @idPlayer AND serverindex = '01' AND (isblock IS NULL OR isblock <> 'D')
IF @to IS NULL
BEGIN
	SELECT TOP 1 @account = account FROM dbo.CHARACTER_TBL WHERE m_idPlayer = @idPlayer AND serverindex = '01'
	IF @account IS NOT NULL
		SELECT TOP 1 @to = m_idPlayer, @name = m_szName FROM dbo.CHARACTER_TBL
		WHERE account = @account AND serverindex = '01' AND (isblock IS NULL OR isblock <> 'D')
		ORDER BY CASE WHEN MultiServer > 0 THEN 0 ELSE 1 END, TotalPlayTime DESC, m_idPlayer
END
IF @to IS NULL
BEGIN
	COMMIT
	SELECT 0 AS result, CAST(NULL AS char(7)) AS idPlayer, CAST(NULL AS varchar(32)) AS characterName
	RETURN
END
SET @tmCreate = DATEDIFF(second, '1970-01-01', SYSUTCDATETIME())
SET @slot = 1
WHILE @slot <= 6
BEGIN
	SELECT @item = CASE @slot WHEN 1 THEN @item1 WHEN 2 THEN @item2 WHEN 3 THEN @item3 WHEN 4 THEN @item4 WHEN 5 THEN @item5 ELSE @item6 END,
		@count = CASE @slot WHEN 1 THEN @count1 WHEN 2 THEN @count2 WHEN 3 THEN @count3 WHEN 4 THEN @count4 WHEN 5 THEN @count5 ELSE @count6 END
	IF @item > 0 AND @count > 0
	BEGIN
		SELECT @nMail = ISNULL(MAX(nMail), 0) + 1 FROM dbo.MAIL_TBL WITH (UPDLOCK, HOLDLOCK) WHERE serverindex = '51'
		EXEC dbo.MAIL_STR @iGu = 'A1', @nMail = @nMail, @serverindex = '51', @idReceiver = @to, @idSender = '0000000',
			@nGold = 0, @tmCreate = @tmCreate, @byRead = 0, @szTitle = @title, @szText = @text, @dwItemId = @item, @nItemNum = @count,
			@byFlag = @flag
	END
	SET @slot = @slot + 1
END
INSERT dbo.WEB_QUIZ_SENT (rewardId, idPlayer, characterName) VALUES (@rewardId, @to, @name)
COMMIT
SELECT 1 AS result, @to AS idPlayer, @name AS characterName
GO

IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'flyffweb_admin')
BEGIN
	GRANT EXECUTE ON OBJECT::dbo.usp_AdminQuizMailSend TO [flyffweb_admin]
END
GO
