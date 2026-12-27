// Starts Support / VIP next to the site (2026-11-16). It never takes the site down: a bad `vip` section or an uploads
// folder that cannot be made only writes `vip: off: <reason>`, and /api/vip answers 503 `off`. Without a `vip`
// section nothing is said: it is off. The panel's VIP tab needs the admin section too. With it, rejected requests' receipt
// pictures are deleted `deleteRejectedAfterDays` days after the rejection (checked a minute after start, then every 6 hours).
// 2026-11-19 (VIP perks): with the admin section, the VIP job (vipPerksJob.ts) runs a minute after start, then every
// 5 minutes: the in-game VIP letters follow the VIP list, and the gift boxes go out by in-game mail.
// 2026-11-20 (redeem codes): with the admin section, /api/codes/* (codes/siteCodes.ts) and the code mails.
// 2026-11-26 (GTOP100 daily vote, docs/2026-11-26-gtop-vote.md): with the admin section and a VoteSetup, /api/vote/* on
// the session (vote/siteVote.ts), GTOP100's pingback (vote/pingback.ts) and the vote mails (vote/voteDelivery.ts); it
// answers off until the --env file has GTOP100_PINGBACK_KEY (vote/voteSettings.ts).

import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { SessionBook } from '../admin/sessions';
import { deliverOne } from '../codes/codeDelivery';
import type { CodeAdminStore, CodeMailStore, CodeSiteStore } from '../codes/codeStore';
import { CODE_FAILS_PER_ADDRESS_HOUR, CODE_FAILS_PER_HOUR, CODE_REDEEMS_PER_HOUR, codeRoutes } from '../codes/siteCodes';
import type { CodeRoutes } from '../codes/siteCodes';
import { sqlCodeAdminStore, sqlCodeMailStore, sqlCodeSiteStore } from '../codes/sqlCodeStore';
import type { AdminConfig } from '../admin/config';
import type { WebConfig } from '../config';
import { HourlyLimit } from '../hourlyLimit';
import type { Logger } from '../log';
import type { VipRoutes } from '../server';
import { AutoPlayUsage } from './autoPlayUsage';
import { PlayTokens } from './playToken';
import { logWord, siteVipRoutes } from './siteVip';
import { sqlVipCharacterStore } from './sqlVipCharacterStore';
import { sqlVipAdminStore, sqlVipSiteStore } from './sqlVipStore';
import { VipFiles } from './vipFiles';
import { VipPerksJob } from './vipPerksJob';
import type { VipAdminStore, VipCharacterStore, VipSiteStore } from './vipStore';
import { DEFAULT_CAPSULE_FILE } from './vipConfig';
import type { VipConfig } from './vipConfig';
import { deliverInviteClaim, InviteMailJob } from '../invite/inviteDelivery';
import type { InviteAdminStore, InviteMailStore, InviteSiteStore } from '../invite/inviteStore';
import { INVITE_CLAIMS_PER_HOUR, INVITE_STATUS_PER_HOUR, inviteRoutes } from '../invite/siteInvite';
import type { InviteRoutes } from '../invite/siteInvite';
import { sqlInviteAdminStore, sqlInviteMailStore, sqlInviteSiteStore } from '../invite/sqlInviteStore';
import type { SignUpDeps } from '../signUpHandler';
import { handlePingback, PINGBACK_BAD_KEYS_PER_HOUR } from '../vote/pingback';
import { VOTE_CLAIMS_PER_HOUR, VOTE_STATUS_PER_HOUR, voteRoutes } from '../vote/siteVote';
import type { VoteRoutes } from '../vote/siteVote';
import { sqlVoteAdminStore, sqlVoteMailStore, sqlVoteSiteStore } from '../vote/sqlVoteStore';
import { deliverVoteClaim, VoteMailJob } from '../vote/voteDelivery';
import type { VoteSettings } from '../vote/voteSettings';
import type { VoteAdminStore, VoteMailStore, VoteSiteStore } from '../vote/voteStore';
import type { VipAlerts } from '../notify/vipAlerts';
import { QuizMailJob } from '../quiz/quizDelivery';
import { QuizEngine } from '../quiz/quizEngine';
import type { QuizPublicView } from '../quiz/quizEngine';
import type { QuizAdminStore, QuizMailStore, QuizStore } from '../quiz/quizStore';
import { QUIZ_ANSWERS_PER_HOUR, QUIZ_JOINS_PER_HOUR, QUIZ_ME_PER_HOUR, quizRoutes } from '../quiz/siteQuiz';
import type { QuizRoutes } from '../quiz/siteQuiz';
import { sqlQuizAdminStore, sqlQuizMailStore, sqlQuizStore } from '../quiz/sqlQuizStore';
import { deliverDrop, DropJob } from '../vipdrops/dropJob';
import type { DropAdminStore, DropSiteStore } from '../vipdrops/dropStore';
import { DROP_CLAIMS_PER_HOUR, DROP_GM_PER_HOUR, DROP_STATES_PER_HOUR, dropRoutes } from '../vipdrops/siteDrops';
import type { DropRoutes } from '../vipdrops/siteDrops';
import { sqlDropAdminStore, sqlDropSiteStore } from '../vipdrops/sqlDropStore';

/** A player's site session: 60 minutes without a request, 12 hours at most. */
export const PLAYER_SESSION_IDLE_MS = 60 * 60_000;
export const PLAYER_SESSION_MAX_MS = 12 * 3_600_000;
/** Failed logins in an hour, from one address and for one account. */
export const LOGIN_FAILS_PER_HOUR = 10;
/** Logins of one account in an hour. */
export const LOGINS_PER_HOUR = 20;
/** Requests one account may send in an hour (each also needs its own reference). */
export const REQUESTS_PER_HOUR = 6;
/** When old rejected receipts are looked for: a minute after start, then every 6 hours. */
export const RECEIPT_SWEEP_FIRST_MS = 60_000;
export const RECEIPT_SWEEP_EVERY_MS = 6 * 3_600_000;

type Closable<T> = T & { close(): Promise<void> };

/** 2026-11-26 (GTOP100 daily vote): GTOP100's pingback, `POST /api/vote/gtop100` (no session). */
export type VotePingback = (req: IncomingMessage, res: ServerResponse, address: string) => Promise<void>;

/** 2026-11-26 (GTOP100 daily vote): the settings from the --env file, and the stores (the SQL ones when not given). */
export interface VoteSetup {
  settings(): VoteSettings | null;
  site?(): Closable<VoteSiteStore>;
  admin?(login: AdminConfig['sql']): Closable<VoteAdminStore>;
  mail?(login: AdminConfig['sql']): Closable<VoteMailStore>;
  /** The mail job's first run and period (tests). */
  jobMs?: { first: number; every: number };
}

/** 2026-11-28 (Quiz Event): the stores (the SQL ones when not given); it runs only with the admin section, whose login writes the mails. */
export interface QuizSetup {
  store?(): Closable<QuizStore>;
  admin?(login: AdminConfig['sql']): Closable<QuizAdminStore>;
  mail?(login: AdminConfig['sql']): Closable<QuizMailStore>;
  /** The mail job's first run and period, and the engine's tick (tests). */
  jobMs?: { first: number; every: number };
  tickMs?: number;
  random?: () => number;
}

/** custom (owner 2026-12-23, VIP Drops): the stores (the SQL ones when not given); only with the admin section, whose login rolls and mails. */
export interface DropSetup {
  site?(): Closable<DropSiteStore>;
  admin?(login: AdminConfig['sql']): Closable<DropAdminStore>;
  /** The job's first run and period (tests). */
  jobMs?: { first: number; every: number };
}

/** 2026-12-25 (Invite Friends): its switch from the --env file, and the stores (the SQL ones when not given). */
export interface InviteSetup {
  on(): boolean;
  site?(): Closable<InviteSiteStore>;
  admin?(login: AdminConfig['sql']): Closable<InviteAdminStore>;
  mail?(login: AdminConfig['sql']): Closable<InviteMailStore>;
  jobMs?: { first: number; every: number };
}

export interface StartedVip {
  routes: VipRoutes | undefined;
  /** 2026-11-28 (Quiz Event): GET /api/quiz/public; none while the quiz cannot run here. */
  quizPublic?: () => Promise<QuizPublicView>;
  /** 2026-12-22: the site's codes store, for the Codes page's list; only with the admin section, as redeem is. */
  codeList?: Pick<CodeSiteStore, 'publicCodes'>;
  /** 2026-11-28: the panel's Quiz tab (Task 6): the admin store and "mail the waiting rewards now". */
  quizAdmin?: { store: QuizAdminStore; runRewards: () => Promise<number | undefined> };
  /** 2026-11-26: GTOP100's pingback; none while the vote cannot run (no vip or admin section, or no VoteSetup). */
  votePingback?: VotePingback;
  /** 2026-12-25 (Invite Friends): links a new account to its inviter (the sign-up's `invite`); none while it cannot run. */
  inviteJoin?: NonNullable<SignUpDeps['invite']>;
  /** 2026-12-25 (Invite Friends): the panel's Invites list. */
  inviteAdmin?: InviteAdminStore;
  /** `codes` (2026-11-20): the panel's Codes view. */
  admin: { store: VipAdminStore; files: VipFiles; codes?: CodeAdminStore } | undefined;
  close(): Promise<void>;
}

export interface VipStores {
  site(): Closable<VipSiteStore>;
  admin(login: AdminConfig['sql']): Closable<VipAdminStore>;
  /** 2026-11-19: the VIP job's CHARACTER_01_DBF side (the SQL one when not given). */
  characters?(login: AdminConfig['sql']): Closable<VipCharacterStore>;
  /** 2026-11-20 (redeem codes): the code stores (the SQL ones when not given). */
  codeSite?(): Closable<CodeSiteStore>;
  codeAdmin?(login: AdminConfig['sql']): Closable<CodeAdminStore>;
  codeMail?(login: AdminConfig['sql']): Closable<CodeMailStore>;
}

/**
 * Deletes the receipt pictures of requests rejected more than `vip.deleteRejectedAfterDays` days ago (the requests stay,
 * without a picture). Never throws: a failure is one log line, and the next sweep tries again.
 */
export async function forgetOldReceipts(vip: VipConfig, store: VipAdminStore, files: VipFiles, log: Logger): Promise<number> {
  if (vip.deleteRejectedAfterDays <= 0) return 0;
  try {
    const names = await store.forgetReceipts(vip.deleteRejectedAfterDays);
    for (const name of names) await files.remove('receipts', name);
    if (names.length > 0) log.info(`vip: deleted ${names.length} receipt picture(s) of requests rejected over ${vip.deleteRejectedAfterDays} days ago`);
    return names.length;
  } catch (error) {
    log.warn(`vip: old receipts not deleted: ${String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ')}`);
    return 0;
  }
}

export function startVip(config: WebConfig, log: Logger, now: () => number, stores: VipStores = {
  site: () => sqlVipSiteStore(config.sql),
  admin: (login) => sqlVipAdminStore(config.sql, login),
}, voteSetup?: VoteSetup, quizSetup?: QuizSetup, alerts?: VipAlerts, dropSetup?: DropSetup, inviteSetup?: InviteSetup): StartedVip {
  const off: StartedVip = { routes: undefined, admin: undefined, close: async () => undefined };
  if (config.vipProblem !== undefined) {
    log.warn(`vip: off: ${config.vipProblem}`);
    return off;
  }
  const vip = config.vip;
  if (vip === undefined) return off;
  let files: VipFiles;
  try {
    files = new VipFiles(vip.uploadsDir);
  } catch (error) {
    log.warn(`vip: off: cannot make ${vip.uploadsDir}: ${String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ')}`);
    return off;
  }
  const site = stores.site();
  const admin = config.admin === undefined ? undefined : stores.admin(config.admin.sql);
  // 2026-11-20 (redeem codes): only with the admin section, whose login writes the code mails
  let codeSite: Closable<CodeSiteStore> | undefined;
  let codeAdmin: Closable<CodeAdminStore> | undefined;
  let codeMail: Closable<CodeMailStore> | undefined;
  let codes: CodeRoutes | undefined;
  if (admin !== undefined && config.admin !== undefined) {
    const login = config.admin.sql;
    codeSite = stores.codeSite?.() ?? sqlCodeSiteStore(config.sql);
    codeAdmin = stores.codeAdmin?.(login) ?? sqlCodeAdminStore(config.sql, login);
    codeMail = stores.codeMail?.(login) ?? sqlCodeMailStore(config.sql, login);
    const delivery = { admin: codeAdmin, mail: codeMail };
    codes = codeRoutes({
      store: codeSite, log,
      failsByAccount: new HourlyLimit(CODE_FAILS_PER_HOUR, now),
      failsByAddress: new HourlyLimit(CODE_FAILS_PER_ADDRESS_HOUR, now),
      redeemsByAccount: new HourlyLimit(CODE_REDEEMS_PER_HOUR, now),
      deliver: (useId) => deliverOne(delivery, log, useId),
    });
  }
  // 2026-11-26 (GTOP100 daily vote): only with the admin section too, whose login writes the vote mails
  let voteSite: Closable<VoteSiteStore> | undefined;
  let voteAdmin: Closable<VoteAdminStore> | undefined;
  let voteMail: Closable<VoteMailStore> | undefined;
  let vote: VoteRoutes | undefined;
  let votePingback: VotePingback | undefined;
  let voteJob: VoteMailJob | undefined;
  if (voteSetup !== undefined && admin !== undefined && config.admin !== undefined) {
    const login = config.admin.sql;
    const voteStore = voteSetup.site?.() ?? sqlVoteSiteStore(config.sql);
    voteSite = voteStore;
    voteAdmin = voteSetup.admin?.(login) ?? sqlVoteAdminStore(config.sql, login);
    voteMail = voteSetup.mail?.(login) ?? sqlVoteMailStore(config.sql, login);
    const delivery = { admin: voteAdmin, mail: voteMail };
    const settings = (): VoteSettings | null => voteSetup.settings();
    vote = voteRoutes({
      store: voteStore, settings, log,
      statusByAccount: new HourlyLimit(VOTE_STATUS_PER_HOUR, now),
      claimsByAccount: new HourlyLimit(VOTE_CLAIMS_PER_HOUR, now),
      deliver: (claimId) => deliverVoteClaim(delivery, log, claimId),
    });
    const badKeys = new HourlyLimit(PINGBACK_BAD_KEYS_PER_HOUR, now);
    votePingback = (req, res, address) => handlePingback(req, res, address, { store: voteStore, settings, badKeys, log });
    voteJob = new VoteMailJob(delivery, log);
    voteJob.start(voteSetup.jobMs?.first, voteSetup.jobMs?.every);
  }
  // 2026-11-28 (Quiz Event): only with the admin section too, whose login writes the reward mails
  let quizStore: Closable<QuizStore> | undefined;
  let quizAdminStore: Closable<QuizAdminStore> | undefined;
  let quizMail: Closable<QuizMailStore> | undefined;
  let quizEngine: QuizEngine | undefined;
  let quizJob: QuizMailJob | undefined;
  let quiz: QuizRoutes | undefined;
  if (quizSetup !== undefined && admin !== undefined && config.admin !== undefined) {
    const login = config.admin.sql;
    quizStore = quizSetup.store?.() ?? sqlQuizStore(config.sql);
    quizAdminStore = quizSetup.admin?.(login) ?? sqlQuizAdminStore(config.sql, login);
    quizMail = quizSetup.mail?.(login) ?? sqlQuizMailStore(config.sql, login);
    const job = new QuizMailJob(quizMail, log, now);
    const engine = new QuizEngine({
      store: quizStore, log, clock: now, ...(quizSetup.random === undefined ? {} : { random: quizSetup.random }),
      onReward: (rewardId) => { void job.runOne(rewardId); },
    });
    quizJob = job;
    quizEngine = engine;
    quiz = quizRoutes({
      engine, log,
      meByAccount: new HourlyLimit(QUIZ_ME_PER_HOUR, now),
      joinsByAccount: new HourlyLimit(QUIZ_JOINS_PER_HOUR, now),
      answersByAccount: new HourlyLimit(QUIZ_ANSWERS_PER_HOUR, now),
    });
    engine.start(quizSetup.tickMs);
    job.start(quizSetup.jobMs?.first, quizSetup.jobMs?.every);
  }
  // custom (owner 2026-12-23, VIP Drops): only with the admin section too, whose login rolls, sends and writes the mails
  let dropSite: Closable<DropSiteStore> | undefined;
  let dropAdmin: Closable<DropAdminStore> | undefined;
  let dropJob: DropJob | undefined;
  let drops: DropRoutes | undefined;
  if (dropSetup !== undefined && admin !== undefined && config.admin !== undefined) {
    const login = config.admin.sql;
    const dropStore = dropSetup.admin?.(login) ?? sqlDropAdminStore(config.sql, login);
    dropSite = dropSetup.site?.() ?? sqlDropSiteStore(config.sql);
    dropAdmin = dropStore;
    drops = dropRoutes({
      site: dropSite, admin: dropStore, log,
      statesByAccount: new HourlyLimit(DROP_STATES_PER_HOUR, now),
      claimsByAccount: new HourlyLimit(DROP_CLAIMS_PER_HOUR, now),
      gmByAccount: new HourlyLimit(DROP_GM_PER_HOUR, now),
      deliver: (dropId) => deliverDrop(dropStore, log, dropId),
    });
    dropJob = new DropJob(dropStore, log);
    dropJob.start(dropSetup.jobMs?.first, dropSetup.jobMs?.every);
  }
  // 2026-12-25 (Invite Friends): only with the admin section too, whose login writes the reward mails
  let inviteSite: Closable<InviteSiteStore> | undefined;
  let inviteAdmin: Closable<InviteAdminStore> | undefined;
  let inviteMail: Closable<InviteMailStore> | undefined;
  let invite: InviteRoutes | undefined;
  let inviteJoin: NonNullable<SignUpDeps['invite']> | undefined;
  let inviteJob: InviteMailJob | undefined;
  if (inviteSetup !== undefined && admin !== undefined && config.admin !== undefined) {
    const login = config.admin.sql;
    const inviteStore = inviteSetup.site?.() ?? sqlInviteSiteStore(config.sql);
    inviteSite = inviteStore;
    inviteAdmin = inviteSetup.admin?.(login) ?? sqlInviteAdminStore(config.sql, login);
    inviteMail = inviteSetup.mail?.(login) ?? sqlInviteMailStore(config.sql, login);
    const delivery = { admin: inviteAdmin, mail: inviteMail };
    invite = inviteRoutes({
      store: inviteStore, on: () => inviteSetup.on(), secure: config.siteOrigin.startsWith('https:'), log, now,
      statusByAccount: new HourlyLimit(INVITE_STATUS_PER_HOUR, now),
      claimsByAccount: new HourlyLimit(INVITE_CLAIMS_PER_HOUR, now),
      deliver: (claimId) => deliverInviteClaim(delivery, log, claimId),
    });
    // the sign-up's link to the inviter: nothing while the feature is off
    inviteJoin = async (join) => {
      if (!inviteSetup.on()) return;
      const result = await inviteStore.join(join);
      log.info(`invite ${join.address} ${logWord(join.newAccount)} ${result === 1 ? 'joined' : result === 2 ? 'same_origin' : 'ignored'}`);
    };
    inviteJob = new InviteMailJob(delivery, log, () => inviteSetup.on());
    inviteJob.start(inviteSetup.jobMs?.first, inviteSetup.jobMs?.every);
  }
  const routes = siteVipRoutes({
    codes,
    vote,
    invite,
    quiz,
    drops,
    config, vip, store: site, files, log,
    sessions: new SessionBook(now, PLAYER_SESSION_IDLE_MS, PLAYER_SESSION_MAX_MS),
    loginFailsByAddress: new HourlyLimit(LOGIN_FAILS_PER_HOUR, now),
    loginFailsByAccount: new HourlyLimit(LOGIN_FAILS_PER_HOUR, now),
    loginsByAccount: new HourlyLimit(LOGINS_PER_HOUR, now),
    requestsByAccount: new HourlyLimit(REQUESTS_PER_HOUR, now),
    // 2026-12-21 (VIP alerts): the owner's Discord and mail alert for each new request (notify/vipAlerts.ts)
    ...(alerts === undefined ? {} : {
      onRequest: (request) => {
        void site.tiers()
          .then((tiers) => tiers.find((t) => t.level === request.level), () => undefined)
          .then((tier) => alerts.submitted({
            ...request, tierName: tier?.name ?? null,
            priceCents: tier === undefined ? null : request.currency === 'PHP' ? tier.pricePhpCents : tier.priceCents,
          }))
          .catch(() => undefined);
      },
    }),
    // custom (owner 2026-11-17): Auto Play's weekly hours, in the VIP uploads folder the service already writes to
    // (C:\flyff-web\vip-uploads\autoplay-usage.json on the VPS)
    // 2026-12-21 (Auto Play Time Capsules): and the file the World server writes a line to for each capsule used
    autoPlay: new AutoPlayUsage(path.join(vip.uploadsDir, 'autoplay-usage.json'), now, vip.capsuleFile ?? DEFAULT_CAPSULE_FILE),
    // 2026-12-27 (owner bug): the game tabs' own tokens for those hours (vip/playToken.ts)
    playTokens: new PlayTokens(config.ticketSecret, now),
  });
  log.info(`vip: on, pictures in ${vip.uploadsDir}${admin === undefined ? ' (no admin section: nobody can approve)' : ''}`);
  const timers: NodeJS.Timeout[] = [];
  if (admin !== undefined && vip.deleteRejectedAfterDays > 0) {
    const sweep = () => { void forgetOldReceipts(vip, admin, files, log); };
    timers.push(setTimeout(sweep, RECEIPT_SWEEP_FIRST_MS).unref(), setInterval(sweep, RECEIPT_SWEEP_EVERY_MS).unref());
  }
  // 2026-11-19 (VIP perks): the VIP job, with the panel's login (it reaches CHARACTER_01_DBF too)
  let characters: Closable<VipCharacterStore> | undefined;
  let job: VipPerksJob | undefined;
  if (admin !== undefined && config.admin !== undefined) {
    const login = config.admin.sql;
    characters = stores.characters?.(login) ?? sqlVipCharacterStore(config.sql, login);
    job = new VipPerksJob({ admin, characters, ...(codeAdmin !== undefined && codeMail !== undefined ? { codes: { admin: codeAdmin, mail: codeMail } } : {}) }, log);
    job.start();
  }
  return {
    routes,
    ...(votePingback === undefined ? {} : { votePingback }),
    ...(inviteJoin === undefined ? {} : { inviteJoin }),
    ...(inviteAdmin === undefined ? {} : { inviteAdmin }),
    ...(quizEngine === undefined ? {} : { quizPublic: () => quizEngine.publicView() }),
    ...(codeSite === undefined ? {} : { codeList: codeSite }),
    ...(quizAdminStore === undefined || quizJob === undefined ? {} : { quizAdmin: { store: quizAdminStore, runRewards: () => quizJob.run() } }),
    admin: admin === undefined ? undefined : { store: admin, files, ...(codeAdmin === undefined ? {} : { codes: codeAdmin }) },
    close: async () => {
      for (const timer of timers) clearTimeout(timer);
      job?.stop();
      voteJob?.stop();
      inviteJob?.stop();
      quizEngine?.stop();
      quizJob?.stop();
      dropJob?.stop();
      await Promise.all([dropSite?.close(), dropAdmin?.close(), quizStore?.close(), quizAdminStore?.close(), quizMail?.close(),
site.close(), admin?.close(), characters?.close(), codeSite?.close(), codeAdmin?.close(), codeMail?.close(),
        voteSite?.close(), voteAdmin?.close(), voteMail?.close(), inviteSite?.close(), inviteAdmin?.close(), inviteMail?.close()]);
    },
  };
}
