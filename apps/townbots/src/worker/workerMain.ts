// 2026-12-09 (bot service): a worker thread. It runs the bots of its regions as the program ran them before the
// service (main.ts): one role planner, spot book, town graph and place book per region, the parties, the shouts and
// the scripted conversations; `BotWorker` logs them in and out on the manager's word and steps them. Everything the
// bots log goes up to the manager's log; a death or a bot stuck goes up as an event.
import { performance } from 'node:perf_hooks';
import { parentPort, workerData } from 'node:worker_threads';
import { DiskAssets } from '@flyffweb/client/src/headless/diskAssets';
import { loadGameData } from '@flyffweb/client/src/world/gameData';
import { BotBody } from '../body';
import { BotController } from '../controller';
import type { BotWorld } from '../controller';
import { MonsterBook } from '../hunt/monsters';
import { RemoteHabits } from '../habits/gate';
import { ConversationBook } from '../conversations';
import { BotNames } from '../names';
import { PartyBook } from '../party';
import { makeShared, supplyIds } from '../program/shared';
import { RolePlanner } from '../roles';
import { ASIDE_APART_M } from '../roles/entry';
import { SpotBook } from '../roles/farm';
import { PlaceBook } from '../roles/places';
import { loadSettings } from '../settings';
import type { TownBotsSettings } from '../settings';
import { LinePicker, ShoutClock } from '../talk';
import { TownGraph } from '../townGraph';
import { BotWorker } from './botWorker';
import type { WorkerBot } from './botWorker';
import type { FromWorker, ToWorker, WorkerInit } from './protocol';

const init = workerData as WorkerInit;
const port = parentPort!;
const post = (m: FromWorker): void => port.postMessage(m);
const log = (line: string): void => post({ type: 'log', line });

async function run(): Promise<void> {
  const all = loadSettings(init.configPath);
  const mine = new Set(init.regions);
  // this worker's bots and regions; the names of every bot are known all the same (bots never count bots as players)
  const settings: TownBotsSettings = {
    ...all,
    regions: Object.fromEntries(Object.entries(all.regions).filter(([name]) => mine.has(name))),
    bots: all.bots.filter((b) => mine.has(b.home)),
  };
  const assets = DiskAssets.open(settings.assetsDir);
  const data = await loadGameData(assets);
  const shared = makeShared(settings, assets, data, init.gatewayPort, init.certifierAddress, log);
  const botNames = new BotNames();
  for (const bot of all.bots) botNames.set(bot.account, bot.name);

  // one planner, spot book, town graph and place book per region; the names and the fighting switch are every bot's
  const fighting = { allowed: true };
  const parties = new PartyBook(settings.bots);
  const entrySpots = new PlaceBook(ASIDE_APART_M);
  const report: BotWorld['report'] = (account, kind, detail) => post({ type: 'event', account, kind, detail });
  // 2026-12-09 (part 2): the monsters the worker's hunters hold, one book for all its regions
  const monsters = new MonsterBook();
  // 2026-12-09 (part 2): the manager's habit book, asked through the port (with the behaviour settings only)
  const habits = settings.behaviour === undefined ? undefined : new RemoteHabits(post, () => Date.now());
  const regions = new Map<string, BotWorld>(Object.entries(settings.regions).map(([name, region]) => [name, {
    settings, region, botNames, fighting, parties, monsters, random: Math.random, log, report,
    ...(habits === undefined ? {} : { habits }),
    planner: new RolePlanner(region.roleTargets, Math.random, () => Date.now()),
    spots: new SpotBook(region.places.spots),
    places: new PlaceBook(),
    entrySpots,
    town: new TownGraph(region.places),
  }]));
  const controllers = settings.bots.map((spec) => new BotController(new BotBody(spec, shared, log), regions.get(spec.home)!));
  const ids = supplyIds(settings);
  const jobTitle = (job: number): string => data.jobs[job]?.title || String(job);
  const bots: WorkerBot[] = controllers.map((c) => ({
    get name() { return c.name; },
    account: c.body.spec.account,
    enter: () => c.body.enter(),
    leave: () => c.body.leave(),
    end: (sessionOver) => c.end(sessionOver),
    playing: () => c.body.playing,
    frame: () => c.body.frame(),
    step: () => c.step(),
    fighting: () => c.fighting(),
    status: () => {
      const own = c.body.own();
      return {
        account: c.body.spec.account, name: c.name, level: own?.level ?? c.body.spec.level, job: jobTitle(own?.job ?? c.body.spec.job),
        role: c.role(), worldId: c.body.playing ? c.body.worldId() : undefined,
      };
    },
    supplies: () => c.supplies(ids),
    onEnded: undefined,
  }));
  controllers.forEach((c, i) => {
    c.body.onEnded = (message) => {
      c.end(true);
      bots[i]!.onEnded?.(message, false);
    };
    // a relog (a sold-out vendor's restock): it leaves, and the manager logs it in again first in line
    c.relog = () => {
      c.end(true);
      void c.body.leave().then(() => bots[i]!.onEnded?.('relogs for its restock', true));
    };
  });

  // a shout every 3-5 minutes from one shouter in the game; each worker shouts its share of them
  const shouters = controllers.filter((c) => c.body.spec.shout);
  const allShouters = all.bots.filter((b) => b.shout).length;
  const clock = new ShoutClock(Math.random, () => Date.now(), settings.talk === undefined || allShouters === 0 ? 0 : (shouters.length / allShouters) * (settings.talk.talkShare ?? 1),
    settings.talk?.shoutEverySeconds);
  const shoutLines = new LinePicker(Math.random), viShoutLines = new LinePicker(Math.random);
  const shoutTimer = setInterval(() => {
    if (!clock.due()) return;
    const online = shouters.filter((c) => c.body.playing);
    online[Math.floor(Math.random() * online.length)]?.shout(shoutLines, viShoutLines);
  }, 5_000);
  // scripted conversations between bots of one language (this worker's bots only)
  const scripts = Object.fromEntries(Object.entries(settings.talk?.langs ?? {}).map(([lang, t]) => [lang, t.scripts]));
  const book = new ConversationBook(scripts, Math.random, () => Date.now(), undefined, settings.talk?.scriptWaitSeconds, settings.talk?.talkShare);
  const talkers = controllers.map((c) => c.talker());
  const talkTimer = setInterval(() => {
    try { book.tick(talkers); } catch (error) { log(`conversations: ${(error as Error).message}`); }
  }, 2_000);
  // habit asks with no answer in 5 s are refused
  const habitTimer = habits === undefined ? undefined : setInterval(() => habits.tick(), 1_000);

  let elu = performance.eventLoopUtilization();
  const worker = new BotWorker(bots, post, {
    now: () => Date.now(),
    log,
    every: (ms, fn) => { const t = setInterval(fn, ms); return { stop: () => clearInterval(t) }; },
    busy: () => {
      const since = performance.eventLoopUtilization(elu);
      elu = performance.eventLoopUtilization();
      return Math.round(since.utilization * 100);
    },
  });
  port.on('message', (msg: ToWorker) => {
    if (msg.type === 'habitAnswer') {
      habits?.onAnswer(msg.id, msg.ok);
      return;
    }
    if (msg.type === 'stop') {
      clearInterval(shoutTimer);
      clearInterval(talkTimer);
      clearInterval(habitTimer);
    }
    worker.handle(msg);
  });
  log(`worker ${init.index}: ${bots.length} bots in ${regions.size} regions (${init.regions.join(', ')})`);
  worker.start();
}

run().catch((error: Error) => {
  log(`worker ${init.index}: ${error.stack ?? error.message}`);
  process.exit(1);
});
