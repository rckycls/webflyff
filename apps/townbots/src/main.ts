// The town bots' program.
//   --config <settings.json>             run every bot until stopped (Ctrl+C, or the service's stop)
//   --config <settings.json> --setup     make each bot's character and give it its level and job (accounts GM for it)
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { WorldManifest } from '@flyffweb/formats';
import type { CollisionShapes } from '@flyffweb/scene';
import { parseConfig } from '@flyffweb/gateway/src/config';
import type { GatewayConfig } from '@flyffweb/gateway/src/config';
import { startGateway } from '@flyffweb/gateway/src/server';
import { DiskAssets, Terrain, placedObjectsAround } from '@flyffweb/client/src/headless/diskAssets';
import { Link } from '@flyffweb/client/src/headless/link';
import { loadGameData } from '@flyffweb/client/src/world/gameData';
import { BotBody } from './body';
import type { Shared } from './body';
import { BotController } from './controller';
import type { BotWorld } from './controller';
import { fileLog } from './log';
import type { Log } from './log';
import { BotNames } from './names';
import { RolePlanner } from './roles';
import { SpotBook } from './roles/farm';
import { PlaceBook } from './roles/places';
import { ASIDE_APART_M } from './roles/entry';
import { PartyBook } from './party';
import { ConversationBook } from './conversations';
import { LinePicker, ShoutClock } from './talk';
import { Runner } from './runner';
import type { BotHandle } from './runner';
import { loadSettings } from './settings';
import { writeStock } from './stock';
import type { TownBotsSettings } from './settings';
import { runSetup } from './setupRun';
import { TownGraph } from './townGraph';
import { OBJECTS_RADIUS, objectCenters } from './worlds';
import { processPart } from './process';

/** The bots' gateway takes only this origin, and listens on 127.0.0.1 alone. */
const ORIGIN = 'http://townbots.localhost';
/** 2026-12-09: a stop ends the program after this long at the most (deploy\Common.ps1's NSSM wait is 8 s). */
const STOP_DEADLINE_MS = 5_000;

/** The bots' own gateway: the public one's routes, on loopback only, for one origin, with room for every bot. */
function botGatewayConfig(settings: TownBotsSettings): { config: GatewayConfig; certifierAddress: string } {
  const pub = parseConfig(JSON.parse(readFileSync(settings.gatewayConfig, 'utf8')) as unknown);
  const certifierAddress = Object.entries(pub.routes).find(([, route]) => route.role === 'certifier')?.[0];
  if (certifierAddress === undefined) throw new Error(`${settings.gatewayConfig} has no certifier route`);
  return {
    certifierAddress,
    config: {
      ...pub,
      listen: { host: '127.0.0.1', port: settings.listenPort },
      allowedOrigins: [ORIGIN],
      trustedProxies: [],
      limits: { ...pub.limits, maxConnectionsPerAddress: 4 * settings.bots.length + 8, maxNewConnectionsPerAddressPerMinute: 200 },
    },
  };
}

function makeShared(settings: TownBotsSettings, assets: DiskAssets, data: Shared['data'], port: number, certifierAddress: string, log: Log): Shared {
  const worlds = new Map<number, { manifest: WorldManifest; terrain: Terrain }>();
  const objects = new Map<number, CollisionShapes | 'loading' | 'failed'>();
  const world = (worldId: number): { manifest: WorldManifest; terrain: Terrain } => {
    let w = worlds.get(worldId);
    if (w === undefined) {
      const folder = data.worlds.get(worldId);
      const key = `worlds/${folder}/manifest.json`;
      if (folder === undefined || !assets.has(key)) throw new Error(`world ${worldId} is not in ${settings.assetsDir}`);
      const manifest = assets.readJson<WorldManifest>(key);
      w = { manifest, terrain: new Terrain(assets, manifest) };
      worlds.set(worldId, w);
    }
    return w;
  };
  return {
    assets, data, certifierAddress, world,
    objects: (worldId) => {
      const got = objects.get(worldId);
      if (got !== undefined) return got === 'loading' || got === 'failed' ? undefined : got;
      objects.set(worldId, 'loading');
      // every place the bots of this world go: towns, routes, fields (objectCenters)
      const centers = objectCenters(settings.regions, worldId);
      // how long it took (2026-11-24): the tiles are read in one go, and the bots stand still meanwhile
      const from = Date.now();
      placedObjectsAround(assets, world(worldId).manifest, centers, OBJECTS_RADIUS).then(
        (shapes) => { objects.set(worldId, shapes); log(`placed objects of world ${worldId} loaded (${centers.length} places, ${((Date.now() - from) / 1000).toFixed(1)} s)`); },
        (error: Error) => { objects.set(worldId, 'failed'); log(`placed objects of world ${worldId}: ${error.message}`); },
      );
      return undefined;
    },
    link: () => new Link(port, ORIGIN),
  };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      config: { type: 'string' }, setup: { type: 'boolean' },
      // 2026-11-24: one program's share of the bots (`processPart`): its regions, gateway port, log and stock file
      regions: { type: 'string' }, port: { type: 'string' }, log: { type: 'string' }, stock: { type: 'string' },
    },
  });
  if (values.config === undefined) throw new Error('usage: townbots --config <settings.json> [--setup] [--regions a,b --port n --log file --stock file]');
  const all = loadSettings(values.config);
  const part = processPart(all, { regions: values.regions, port: values.port, log: values.log, stock: values.stock });
  // this program's bots and regions; the names of every bot are known all the same (bots never count bots as players)
  const settings: TownBotsSettings = { ...all, listenPort: part.listenPort, logFile: part.logFile, regions: part.regions, bots: part.bots,
    ...(part.stockFile === undefined ? {} : { stockFile: part.stockFile }) };
  const log = fileLog(settings.logFile);
  const assets = DiskAssets.open(settings.assetsDir);
  const data = await loadGameData(assets);
  const { config, certifierAddress } = botGatewayConfig(settings);
  const gateway = await startGateway(config, { info: (line) => { if (!/^(open|close) /.test(line)) log(`gateway: ${line}`); } });
  const shared = makeShared(settings, assets, data, gateway.port, certifierAddress, log);
  const botNames = new BotNames();
  for (const bot of all.bots) botNames.set(bot.account, bot.name);

  if (values.setup === true) {
    log(`setup of ${settings.bots.length} bots`);
    const jobTitle = (job: number): string => data.jobs[job]?.title ?? '';
    const failed = await runSetup(settings, (i) => new BotBody(settings.bots[i]!, shared, log), jobTitle, log);
    await gateway.close();
    log(failed.length === 0 ? 'setup done' : `setup failed for ${failed.join(', ')}`);
    process.exitCode = failed.length === 0 ? 0 : 1;
    return;
  }

  // one planner, spot book, town graph and place book per region; the names and the fighting switch are every bot's
  const fighting = { allowed: true };
  // the parties of this program's bots (a party's members are all of one region, so all in this program)
  const parties = new PartyBook(settings.bots);
  // 2026-11-26: every tower floor's walk ends at one NPC: one book of waiting spots there for the program's bots
  const entrySpots = new PlaceBook(ASIDE_APART_M);
  const regions = new Map<string, BotWorld>(Object.entries(settings.regions).map(([name, region]) => [name, {
    settings, region, botNames, fighting, parties, random: Math.random, log,
    planner: new RolePlanner(region.roleTargets, Math.random, () => Date.now()),
    spots: new SpotBook(region.places.spots),
    places: new PlaceBook(),
    entrySpots,
    town: new TownGraph(region.places),
  }]));
  const controllers = settings.bots.map((spec) => new BotController(new BotBody(spec, shared, log), regions.get(spec.home)!));
  const handles: BotHandle[] = controllers.map((c) => ({
    name: c.name,
    enter: () => c.body.enter(),
    leave: async () => { c.end(); await c.body.leave(); },
    playing: () => c.body.playing,
    frame: () => c.body.frame(),
    step: () => c.step(),
    onEnded: undefined,
  }));
  controllers.forEach((c, i) => {
    c.body.onEnded = (message) => {
      c.end(true);
      handles[i]!.onEnded?.(message);
    };
    // 2026-11-24: a relog (a sold-out vendor's restock): it leaves, and the runner logs it in again as after a session end
    c.relog = () => {
      c.end(true);
      void c.body.leave().then(() => handles[i]!.onEnded?.('relogs for its restock'));
    };
  });
  const runner = new Runner(handles, { now: () => Date.now(), log });
  runner.start();
  // 2026-11-24: a shout every 3-5 minutes from one shouter in the game; each program shouts its share of them
  const shouters = controllers.filter((c) => c.body.spec.shout);
  const allShouters = all.bots.filter((b) => b.shout).length;
  const clock = new ShoutClock(Math.random, () => Date.now(), settings.talk === undefined || allShouters === 0 ? 0 : shouters.length / allShouters,
    settings.talk?.shoutEverySeconds);
  const shoutLines = new LinePicker(Math.random), viShoutLines = new LinePicker(Math.random);
  const shoutTimer = setInterval(() => {
    if (!clock.due()) return;
    const online = shouters.filter((c) => c.body.playing);
    online[Math.floor(Math.random() * online.length)]?.shout(shoutLines, viShoutLines);
  }, 5_000);
  // 2026-11-25: scripted conversations between bots of one language (this program's bots only); 2026-12-02: the wait
  // after a talk from the settings, and bots with no language of their own talk in one of `chatLangs` (`BotController.talker`)
  const scripts = Object.fromEntries(Object.entries(settings.talk?.langs ?? {}).map(([lang, t]) => [lang, t.scripts]));
  const book = new ConversationBook(scripts, Math.random, () => Date.now(), undefined, settings.talk?.scriptWaitSeconds);
  const talkers = controllers.map((c) => c.talker());
  const talkTimer = setInterval(() => {
    try { book.tick(talkers); } catch (error) { log(`conversations: ${(error as Error).message}`); }
  }, 2_000);
  log(`town bots: ${handles.length} bots in ${regions.size} regions, their gateway on 127.0.0.1:${gateway.port}`);
  // what the bots cost the server, every 10 minutes
  let cpu = process.cpuUsage();
  let at = Date.now();
  const usage = setInterval(() => {
    const used = process.cpuUsage(cpu), now = Date.now();
    const percent = ((used.user + used.system) / 1000 / (now - at)) * 100;
    log(`load: ${percent.toFixed(1)} % of one core, ${Math.round(process.memoryUsage().rss / 1048576)} MB, ${handles.filter((h) => h.playing()).length} bots in the world`);
    cpu = process.cpuUsage();
    at = now;
  }, 600_000);
  // what each bot holds of its supplies, for a refill (every 5 minutes, and at the stop)
  const items = settings.items;
  const supplyIds = [...new Set([...items.potions, ...items.mpPotions, ...items.fpPotions, ...items.upgrade.materials, ...items.upgrade.spares, ...items.shop.map((s) => s.itemId),
    ...(items.renameScroll === undefined ? [] : [items.renameScroll]),
    // 2026-11-24: the shouters' Full Shout, and the vendors' own stock lists
    ...(settings.talk?.fullShout === undefined ? [] : [settings.talk.fullShout]),
    ...Object.values(items.vendorStock).flatMap((list) => list.map((s) => s.itemId)),
    // 2026-11-24: the regions' Blinkwings (arrival and home), so a refill tops them up rather than sending them again
    ...Object.values(settings.regions).flatMap((r) => [r.arriveItem, r.homeItem].filter((id): id is number => id !== undefined))])];
  const stock = new Map<string, Record<number, number>>();
  const saveStock = (): void => {
    if (settings.stockFile === undefined) return;
    for (const c of controllers) {
      const counts = c.supplies(supplyIds);
      if (counts !== undefined) stock.set(c.body.spec.account, counts);
    }
    try { writeStock(settings.stockFile, stock); } catch (error) { log(`the stock file could not be written: ${(error as Error).message}`); }
  };
  const stockTimer = setInterval(saveStock, 300_000);
  let stopping = false;
  const stop = (): void => {
    if (stopping) return;
    stopping = true;
    clearInterval(usage);
    clearInterval(stockTimer);
    clearInterval(shoutTimer);
    clearInterval(talkTimer);
    saveStock();
    log('stopping: every bot leaves');
    // 2026-12-09 (owner: the services took minutes to stop): a leave waits for the server to close the connection, so
    // the program ends itself after 5 s whatever is still open (the stock file is written above; a bot still in the
    // game drops out as a closed game would). NSSM waits 8 s before ending it (deploy\Common.ps1 $TownBotsStopMs).
    setTimeout(() => {
      log('stopping: 5 s up, ending now');
      process.exit(0);
    }, STOP_DEADLINE_MS).unref();
    void runner.stop().then(() => gateway.close()).finally(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((error: Error) => {
  process.stderr.write(`town bots: ${error.stack ?? error.message}\n`);
  process.exit(1);
});
