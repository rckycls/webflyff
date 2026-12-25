import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { parseArgs } from 'node:util';
import { ADMIN_ACTIONS } from './admin/actions';
import { loadItemCatalog } from './admin/itemCatalog';
import { sqlAdminStore } from './admin/sqlAdminStore';
import { ALERT_KEYS, SmtpSetting } from './notify/alertSettings';
import { sendMail } from './notify/smtp';
import { VipAlerts } from './notify/vipAlerts';
import { GM_TRADES_EVERY_MS, GM_TRADES_KEY, GmTradesPoster, gmTradesPath, loadTidTexts } from './admin/gmTradesDiscord';
import { probeState } from './admin/serverState';
import { startAdmin } from './admin/startAdmin';
import { readErrorLogs, scriptControl } from './admin/serverControl';
import { ADMIN_ALERTS_KEY, AdminAlerts } from './admin/adminAlerts';
import { readBackups } from './admin/insights';
import { WATCH_EVERY_MS, WATCH_FILE, Watcher } from './admin/watch';
import { dirname, join } from 'node:path';
import { readServers } from './admin/serverState';
import { publicCodesView } from './codes/publicCodes';
import { CodesWebhookSetting, WebhookSetting, webhookPoster } from './codes/discordCodes';
import { BotsSecretSetting, botsClient } from './admin/botsApi';
import { parseWebConfig, type WebConfig } from './config';
import { ClientReports, REPORTS_PER_HOUR } from './diag/clientReports';
import { DiscordCache, loadDiscord } from './discord';
import { BadgeFiles } from './worldBoss';
import { HourlyLimit } from './hourlyLimit';
import { consoleLogger } from './log';
import { RefusalLog } from './refusalLog';
import { createWebServer } from './server';
import { SiegeCache } from './siege';
import { PreregSettings, SignUpBook } from './signUpBook';
import { sqlAccountStore } from './sqlAccountStore';
import { loadStatus, StatusCache, withMaintenance } from './status';
import { OffsetSetting, StatusOffset } from './statusOffset';
import { OnlinePeaks, PEAK_EVERY_MS, peakPath } from './onlinePeak';
import { TicketBook } from './ticket';
import { startVip } from './vip/startVip';
import { InviteSetting } from './invite/inviteSetting';
import { VoteSetting } from './vote/voteSettings';

const USAGE = [
  'Usage: npm run web',
  '       tsx apps/web/src/main.ts --config <path to a web.config.json> [--env <.env>] [--signups <signups.jsonl>]',
  '',
  'Needs a web.config.json, which stays out of git and out of the served folders: copy web.config.example.json and set',
  'the site origin, the SQL login and the ticket secret (apps/web/README.md). Exit code: 0 stopped, 1 could not start,',
  '2 bad command line.',
  '--env: the pre-registration settings (apps/gateway/.env.example). --signups: where every account made is kept, one',
  'line each (time, account, IP, browser), for the pre-registration cap and the VIP list (docs/2026-11-15-prereg-login.md).',
].join('\n');

function fail(message: string, exitCode: number): never {
  console.error(message);
  process.exit(exitCode);
}

let configPath: string | undefined;
let envPath: string | undefined;
let signUpsPath: string | undefined;
try {
  ({ config: configPath, env: envPath, signups: signUpsPath } = parseArgs({
    options: { config: { type: 'string' }, env: { type: 'string' }, signups: { type: 'string' } },
  }).values);
} catch (error) {
  fail(`${(error as Error).message}\n\n${USAGE}`, 2);
}
if (configPath === undefined) fail(USAGE, 2);

let config: WebConfig;
try {
  config = parseWebConfig(JSON.parse(readFileSync(configPath, 'utf8')));
} catch (error) {
  fail(`web: cannot use ${configPath}: ${(error as Error).message}`, 1);
}

let signUps: SignUpBook;
try {
  signUps = SignUpBook.open(signUpsPath, consoleLogger);
} catch (error) {
  fail(`web: cannot read ${signUpsPath}: ${(error as Error).message}`, 1);
}
const prereg = new PreregSettings(envPath, consoleLogger);
prereg.rule(); // its state in the log from the start

const clock = () => Date.now();
const store = sqlAccountStore(config.sql);
// the public status's count, plus STATUS_COUNT_OFFSET from the --env file when it is set (statusOffset.ts; off by default)
const offsetSetting = new OffsetSetting(envPath, consoleLogger);
const statusOffset = new StatusOffset(() => offsetSetting.range(), clock);
offsetSetting.range(); // its state in the log from the start
// Support / VIP (vip/startVip.ts): off without web.config.json's vip section, never stops the site.
// 2026-11-26: the GTOP100 daily vote rides on it (vote/), on while the --env file has GTOP100_PINGBACK_KEY.
const voteSetting = new VoteSetting(envPath, consoleLogger);
voteSetting.current(); // its state in the log from the start
// 2026-12-21: the owner's alert for every new Support / VIP request: Discord (DISCORD_VIPALERTS_WEBHOOK_URL) and mail (VIP_ALERT_*), both from the --env file
const vipAlertsWebhook = new WebhookSetting(envPath, consoleLogger, ALERT_KEYS.discord, 'vip alerts discord');
const vipAlertsMail = new SmtpSetting(envPath, consoleLogger);
vipAlertsWebhook.current(); // their state in the log from the start
vipAlertsMail.current();
const vipAlerts = new VipAlerts(webhookPoster(() => vipAlertsWebhook.current(), fetch), () => vipAlertsMail.current(), sendMail, consoleLogger, clock);
// 2026-12-25: Invite Friends rides on it too (invite/), on while the --env file has INVITE_FRIENDS=on
const inviteSetting = new InviteSetting(envPath, consoleLogger);
inviteSetting.current(); // its state in the log from the start
const vip = startVip(config, consoleLogger, clock, undefined, { settings: () => voteSetting.current() }, {}, vipAlerts, {}, { on: () => inviteSetting.current() }); // 2026-11-28: the Quiz Event (quiz/), on with the admin section
// The home page's Discord button (discord.ts): off without web.config.json's discord section, never stops the site
if (config.discordProblem !== undefined) consoleLogger.warn(`discord: off: ${config.discordProblem}`);
const discordConfig = config.discord;
const discord = discordConfig === undefined ? undefined
  : new DiscordCache(() => loadDiscord(discordConfig, fetch), clock, consoleLogger);
// 2026-12-03: the online peak (onlinePeak.ts), kept next to the sign-ups file (C:\flyff-web\online-peak.json on the VPS)
const peaks = OnlinePeaks.open(peakPath(signUpsPath), consoleLogger, clock);
const status = new StatusCache(async () => peaks.withSitePeak(
  withMaintenance(statusOffset.apply(await loadStatus(config, store)), prereg.rule().maintenance)), clock);
const itemCatalog = config.admin === undefined ? [] : loadItemCatalog(config.admin.assetsDir, (line) => consoleLogger.warn(line));
const itemNames = new Map(itemCatalog.map((item) => [item.id, item.name]));
// 2026-12-25 (diagnostics): the game client's reports, beside the sign-ups file
const clientReports = ClientReports.beside(signUpsPath, consoleLogger, clock);
const server = createWebServer({
  config,
  store,
  log: consoleLogger,
  refusals: new RefusalLog(consoleLogger),
  tickets: new TicketBook(config.ticketSecret, clock),
  attempts: new HourlyLimit(config.limits.attemptsPerHour, clock),
  createdByAddress: new HourlyLimit(config.limits.createdPerHourPerAddress, clock),
  createdInAll: new HourlyLimit(config.limits.createdPerHour, clock),
  ticketsByAddress: new HourlyLimit(config.limits.ticketsPerHourPerAddress, clock),
  signUps,
  prereg: () => prereg.rule(),
  // 2026-11-26: "Maintenance" on the home page while the --env file has MAINTENANCE on (the gateway lets in only the list)
  // 2026-12-03: and the home page's peak, today and ever (onlinePeak.ts); each answer's count is noted first
  status,
  siege: new SiegeCache(store, clock),
  vip: vip.routes,
  ...(vip.votePingback === undefined ? {} : { votePingback: vip.votePingback }),
  ...(vip.inviteJoin === undefined ? {} : { invite: vip.inviteJoin }), // 2026-12-25 (Invite Friends)
  ...(vip.quizPublic === undefined ? {} : { quizPublic: vip.quizPublic }),
  discord,
  ...(vip.codeList === undefined ? {} : { codesPublic: publicCodesView(vip.codeList, (id) => itemNames.get(id), clock) }), // 2026-12-22 (Codes page)
  badges: new BadgeFiles(clock), // 2026-12-21 (World Boss): the Slayer / Hunter marks and the badge choices
  diag: { reports: clientReports, byAddress: new HourlyLimit(REPORTS_PER_HOUR, clock) },
});

server.once('error', (error: Error) => fail(`web: cannot listen on ${config.listen.host}:${config.listen.port}: ${error.message}`, 1));
server.listen(config.listen.port, config.listen.host, () => {
  consoleLogger.info(`listening ${config.listen.host}:${config.listen.port}`);
});

// The admin panel on its own port, when web.config.json has a good admin section. It never stops the site: any problem
// only writes "admin: panel off: ..." (admin/startAdmin.ts).
let adminStore: ReturnType<typeof sqlAdminStore> | undefined;
let adminServer: Server | undefined;
// 2026-12-01: the Codes view posts codes to Discord #codes while the --env file has DISCORD_CODES_WEBHOOK_URL
// (codes/discordCodes.ts; the log never shows the link)
const codesWebhook = new CodesWebhookSetting(envPath, consoleLogger);
if (config.admin !== undefined) codesWebhook.current(); // its state in the log from the start
// 2026-12-09 (bot service): the Bots tab reaches the bot service with TOWNBOTS_CONTROL_SECRET from the --env file
const botsSecret = new BotsSecretSetting(envPath, consoleLogger);
if (config.admin !== undefined) botsSecret.current();
// 2026-12-25: the owner's Discord alerts (admin/adminAlerts.ts), while the --env file has DISCORD_ADMIN_ALERTS_WEBHOOK_URL
const adminAlertsWebhook = new WebhookSetting(envPath, consoleLogger, ADMIN_ALERTS_KEY, 'admin alerts discord');
if (config.admin !== undefined) adminAlertsWebhook.current();
const adminAlerts = new AdminAlerts(webhookPoster(() => adminAlertsWebhook.current(), fetch), consoleLogger);
const backupDir = config.admin?.backupDir;
// 2026-12-25: the Watch tab's rules and findings, in a file next to the sign-up log (admin/watch.ts)
const watcher = new Watcher(signUpsPath === undefined ? undefined : join(dirname(signUpsPath), WATCH_FILE),
  () => (adminServer === undefined ? undefined : adminStore), (id) => itemNames.get(id) ?? `item ${id}`, consoleLogger, adminAlerts);
void startAdmin(config, consoleLogger, () => {
  adminStore = sqlAdminStore(config.sql, config.admin!.sql);
  return adminStore;
}, itemCatalog, ADMIN_ACTIONS, vip.admin, vip.quizAdmin,
webhookPoster(() => codesWebhook.current(), fetch), peaks,
config.admin === undefined ? undefined : botsClient(config.admin.bots, () => botsSecret.current()),
// 2026-12-25: the Status tab's server buttons and error view, while web.config.json has admin.gameDir
{
  maintenance: () => prereg.rule().maintenance,
  alerts: adminAlerts,
  watch: watcher,
  clientReports: (since) => clientReports.read(since), // 2026-12-25 (diagnostics): the Health tab
  ...(vip.inviteAdmin === undefined ? {} : { invites: vip.inviteAdmin }), // 2026-12-25 (Invite Friends): the Invites tab
  ...(backupDir === undefined ? {} : { backups: () => readBackups(backupDir) }),
  ...(config.admin?.gameDir === undefined ? {} : (() => {
    const gameDir = config.admin.gameDir;
    return { control: scriptControl(gameDir, consoleLogger, () => Date.now()), errorLogs: () => readErrorLogs(gameDir) };
  })()),
})
  .then((started) => { adminServer = started; });

// 2026-12-03: the counts for the peaks every minute, also while nobody looks at the home page or the panel. The players
// (bots left out) come from the panel's store, so only while the panel is on, and only while the World server runs:
// without it the online flags are stale (as on the Status tab, admin/actions/status.ts).
const peakWorld = config.admin?.servers.find((s) => s.name === 'World');
const peakTimer = setInterval(() => {
  void status.get().then(async (answer) => {
    if (!answer.online || adminServer === undefined || adminStore === undefined || peakWorld === undefined) return;
    const world = await Promise.all(peakWorld.ports.map((port) => probeState(peakWorld.host, port)));
    if (world.some((state) => state !== 'open')) return;
    const online = await adminStore.onlineCharacters();
    peaks.note('players', online.filter((c) => c.counted !== false).length);
  }).catch(() => { /* the next minute tries again */ });
}, PEAK_EVERY_MS);
peakTimer.unref();

// 2026-12-25: every minute the alerts look at the servers (the World down while the Database server runs) and, with
// admin.backupDir, at the newest backup; every hour the day's penya rows are written once (the Economy tab's gains).
let watchTicks = 0;
const watchTimer = setInterval(() => {
  const admin = config.admin;
  if (admin === undefined || adminServer === undefined) return;
  const tick = watchTicks++;
  void (async () => {
    if (adminAlertsWebhook.current() !== null) {
      await adminAlerts.servers(await readServers({ config: { admin }, probe: probeState }));
      if (backupDir !== undefined) await adminAlerts.backups((await readBackups(backupDir))[0]?.at ?? null);
    }
    if (tick % 60 === 0) await adminStore?.goldSnapshot();
    if (tick % Math.round(WATCH_EVERY_MS / 60_000) === 1) await watcher.check();
  })().catch(() => { /* the next minute tries again */ });
}, 60_000);
watchTimer.unref();

// 2026-12-10: every Event GM (letter K) trade posted to Discord #gm-trades while the --env file has
// DISCORD_GMTRADES_WEBHOOK_URL (admin/gmTradesDiscord.ts). The trades come from the panel's store, so only with the panel.
let gmTradesTimer: NodeJS.Timeout | undefined;
if (config.admin !== undefined) {
  const gmTradesWebhook = new WebhookSetting(envPath, consoleLogger, GM_TRADES_KEY, 'discord gm trades');
  gmTradesWebhook.current(); // its state in the log from the start
  const gmTrades = new GmTradesPoster(() => (adminServer === undefined ? undefined : adminStore),
    webhookPoster(() => gmTradesWebhook.current(), fetch), (id) => itemNames.get(id) ?? `item ${id}`,
    loadTidTexts(config.admin.assetsDir, (line) => consoleLogger.warn(line)), gmTradesPath(signUpsPath), consoleLogger);
  gmTradesTimer = setInterval(() => void gmTrades.tick(), GM_TRADES_EVERY_MS);
  gmTradesTimer.unref();
}

const stop = (): void => {
  clearInterval(peakTimer);
  clearInterval(watchTimer);
  clearInterval(gmTradesTimer);
  server.close();
  server.closeAllConnections();
  adminServer?.close();
  adminServer?.closeAllConnections();
  void Promise.all([store.close(), adminStore?.close(), vip.close()]).finally(() => process.exit(0));
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
