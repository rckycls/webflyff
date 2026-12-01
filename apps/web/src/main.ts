import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { parseArgs } from 'node:util';
import { ADMIN_ACTIONS } from './admin/actions';
import { loadItemCatalog } from './admin/itemCatalog';
import { sqlAdminStore } from './admin/sqlAdminStore';
import { startAdmin } from './admin/startAdmin';
import { CodesWebhookSetting, webhookPoster } from './codes/discordCodes';
import { parseWebConfig, type WebConfig } from './config';
import { DiscordCache, loadDiscord } from './discord';
import { HourlyLimit } from './hourlyLimit';
import { consoleLogger } from './log';
import { RefusalLog } from './refusalLog';
import { createWebServer } from './server';
import { SiegeCache } from './siege';
import { PreregSettings, SignUpBook } from './signUpBook';
import { sqlAccountStore } from './sqlAccountStore';
import { loadStatus, StatusCache, withMaintenance } from './status';
import { OffsetSetting, StatusOffset } from './statusOffset';
import { TicketBook } from './ticket';
import { startVip } from './vip/startVip';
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
const vip = startVip(config, consoleLogger, clock, undefined, { settings: () => voteSetting.current() }, {}); // 2026-11-28: the Quiz Event (quiz/), on with the admin section
// The home page's Discord button (discord.ts): off without web.config.json's discord section, never stops the site
if (config.discordProblem !== undefined) consoleLogger.warn(`discord: off: ${config.discordProblem}`);
const discordConfig = config.discord;
const discord = discordConfig === undefined ? undefined
  : new DiscordCache(() => loadDiscord(discordConfig, fetch), clock, consoleLogger);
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
  status: new StatusCache(async () => withMaintenance(statusOffset.apply(await loadStatus(config, store)), prereg.rule().maintenance), clock),
  siege: new SiegeCache(store, clock),
  vip: vip.routes,
  ...(vip.votePingback === undefined ? {} : { votePingback: vip.votePingback }),
  ...(vip.quizPublic === undefined ? {} : { quizPublic: vip.quizPublic }),
  discord,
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
void startAdmin(config, consoleLogger, () => {
  adminStore = sqlAdminStore(config.sql, config.admin!.sql);
  return adminStore;
}, config.admin === undefined ? [] : loadItemCatalog(config.admin.assetsDir, (line) => consoleLogger.warn(line)), ADMIN_ACTIONS, vip.admin, vip.quizAdmin,
webhookPoster(() => codesWebhook.current(), fetch))
  .then((started) => { adminServer = started; });

const stop = (): void => {
  server.close();
  server.closeAllConnections();
  adminServer?.close();
  adminServer?.closeAllConnections();
  void Promise.all([store.close(), adminStore?.close(), vip.close()]).finally(() => process.exit(0));
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
