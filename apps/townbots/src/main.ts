// The town bots' program.
//   --config <settings.json>             run the bots until stopped (Ctrl+C, or the service's stop)
//   --config <settings.json> --setup     make each bot's character and give it its level and job (accounts GM for it)
// 2026-12-09 (bot service): one program for every bot. The main thread is the manager (who logs in when, the schedule,
// the control API, the state file); the bots play in worker threads, one per group of regions (`workerGroups`).
import { parseArgs } from 'node:util';
import { startGateway } from '@flyffweb/gateway/src/server';
import { DiskAssets } from '@flyffweb/client/src/headless/diskAssets';
import { loadGameData } from '@flyffweb/client/src/world/gameData';
import { BotBody } from './body';
import { startControl } from './control/api';
import { fileLog } from './log';
import { Manager } from './manager/manager';
import { WorkerPool, threadSpawner, workerGroups } from './manager/pool';
import { loadState, saveState } from './manager/state';
import { botGatewayConfig, makeShared } from './program/shared';
import { loadSettings } from './settings';
import { runSetup } from './setupRun';
import { writeStock } from './stock';

/** 2026-12-09: a stop ends the program after this long at the most (deploy\Common.ps1's NSSM wait is 8 s). */
const STOP_DEADLINE_MS = 5_000;
/** The workers get this long to log their bots out and say `stopped`. */
const WORKERS_STOP_MS = 4_000;

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { config: { type: 'string' }, setup: { type: 'boolean' } } });
  if (values.config === undefined) throw new Error('usage: townbots --config <settings.json> [--setup]');
  const configPath = values.config;
  const settings = loadSettings(configPath);
  const log = fileLog(settings.logFile);
  const { config, certifierAddress } = botGatewayConfig(settings);
  const gateway = await startGateway(config, { info: (line) => { if (!/^(open|close) /.test(line)) log(`gateway: ${line}`); } });

  if (values.setup === true) {
    const assets = DiskAssets.open(settings.assetsDir);
    const data = await loadGameData(assets);
    const shared = makeShared(settings, assets, data, gateway.port, certifierAddress, log);
    log(`setup of ${settings.bots.length} bots`);
    const jobTitle = (job: number): string => data.jobs[job]?.title ?? '';
    const failed = await runSetup(settings, (i) => new BotBody(settings.bots[i]!, shared, log), jobTitle, log);
    await gateway.close();
    log(failed.length === 0 ? 'setup done' : `setup failed for ${failed.join(', ')}`);
    process.exitCode = failed.length === 0 ? 0 : 1;
    return;
  }

  const groups = workerGroups(settings);
  // the manager is made after the pool (it asks the pool which worker has which region); the pool reaches it through these
  let manager: Manager | undefined;
  const pool = new WorkerPool(groups, { configPath, gatewayPort: gateway.port, certifierAddress },
    { spawn: threadSpawner(), log, setTimer: (fn, ms) => { setTimeout(fn, ms).unref(); } },
    (index, m) => manager?.onWorker(index, m),
    (index) => manager?.workerLost(index));
  const saved = settings.stateFile === undefined ? undefined : loadState(settings.stateFile, log);
  const mgr = new Manager(settings, saved, { now: () => Date.now(), random: Math.random, log, pool });
  manager = mgr;
  pool.start();
  log(`town bots: ${settings.bots.length} bots in ${Object.keys(settings.regions).length} regions, ${groups.length} workers, their gateway on 127.0.0.1:${gateway.port}`);

  // what the program costs the server: every 10 s for the status, and a log line every 10 minutes
  let load = { cpuPercent: 0, mb: 0 };
  let sampleCpu = process.cpuUsage(), sampleAt = Date.now();
  const sampleTimer = setInterval(() => {
    const used = process.cpuUsage(sampleCpu), now = Date.now();
    load = { cpuPercent: Math.round(((used.user + used.system) / 1000 / Math.max(1, now - sampleAt)) * 1000) / 10, mb: Math.round(process.memoryUsage().rss / 1048576) };
    sampleCpu = process.cpuUsage();
    sampleAt = now;
  }, 10_000);
  let logCpu = process.cpuUsage(), logAt = Date.now();
  const loadTimer = setInterval(() => {
    const used = process.cpuUsage(logCpu), now = Date.now();
    const percent = ((used.user + used.system) / 1000 / Math.max(1, now - logAt)) * 100;
    const status = mgr.status(load);
    log(`load: ${percent.toFixed(1)} % of one core, ${Math.round(process.memoryUsage().rss / 1048576)} MB, ${status.online} bots in the world (target ${status.targetNow})`);
    logCpu = process.cpuUsage();
    logAt = now;
  }, 600_000);

  const tickTimer = setInterval(() => {
    try { mgr.tick(); } catch (error) { log(`manager: ${(error as Error).stack ?? (error as Error).message}`); }
  }, 1_000);
  const writeState = (): void => {
    if (settings.stateFile === undefined) return;
    try { saveState(settings.stateFile, mgr.saved()); } catch (error) { log(`the state file could not be written: ${(error as Error).message}`); }
  };
  const stateTimer = setInterval(writeState, 60_000);
  // what each bot holds of its supplies, for a refill (every 5 minutes, and at the stop)
  const saveStock = (): void => {
    if (settings.stockFile === undefined) return;
    try { writeStock(settings.stockFile, mgr.stockOf()); } catch (error) { log(`the stock file could not be written: ${(error as Error).message}`); }
  };
  const stockTimer = setInterval(saveStock, 300_000);

  const control = settings.control === undefined
    ? undefined
    : await startControl(settings.control.port, settings.control.secret, settings, { status: () => mgr.status(load), command: (c) => mgr.command(c) }, log)
      .catch((error: Error) => { log(`control API off: ${error.message}`); return undefined; });
  if (settings.control === undefined) log('control API off: no control in the settings');
  else if (control !== undefined) log(`control API on 127.0.0.1:${control.port}`);

  let stopping = false;
  const stop = (): void => {
    if (stopping) return;
    stopping = true;
    for (const timer of [sampleTimer, loadTimer, tickTimer, stateTimer, stockTimer]) clearInterval(timer);
    writeState();
    saveStock();
    log('stopping: every bot leaves');
    // 2026-12-09 (owner: the services took minutes to stop): a leave waits for the server to close the connection, so
    // the program ends itself after 5 s whatever is still open (the state and stock files are written above; a bot
    // still in the game drops out as a closed game would). NSSM waits 8 s before ending it ($TownBotsStopMs).
    setTimeout(() => {
      log('stopping: 5 s up, ending now');
      process.exit(0);
    }, STOP_DEADLINE_MS).unref();
    void pool.stop(WORKERS_STOP_MS)
      .then(async () => {
        // the workers' last stock reports came in while they stopped
        saveStock();
        await Promise.all([gateway.close(), control?.close()]);
      })
      .catch((error: Error) => log(`stopping: ${error.message}`))
      .finally(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((error: Error) => {
  process.stderr.write(`town bots: ${error.stack ?? error.message}\n`);
  process.exit(1);
});
