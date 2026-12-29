import os from 'node:os';
import path from 'node:path';
import { ClientFs } from './ClientFs';
import { audioStage } from './audio/audioStage';
import { chatStage } from './data/chatCatalog';
import { ultimateStage } from './data/ultimateCatalog';
import { gameDataStage } from './data/gameDataStage';
import { directoryStage } from './directory/directoryStage';
import { awakeningStage } from './awakening/awakeningStage';
import { effectsStage } from './effects/effectsStage';
import { modelsStage } from './models/modelsStage';
import { AssetWriter } from './output/AssetWriter';
import { Report } from './output/Report';
import { skyStage } from './sky/skyStage';
import { texturesStage } from './textures/convertTexture';
import { uiStage } from './ui/uiStage';
import { UserError } from './util';
import { worldsStage } from './world/convertWorld';

/** Everything a stage needs. `only` and `jobs` are for the stage to apply (`matchesOnly`, `runLimited`). */
export interface StageContext {
  client: ClientFs;
  writer: AssetWriter;
  report: Report;
  /** The `--only` glob, if any. */
  only?: string;
  jobs: number;
  /** The `--max-texture-size` cap in pixels, if any. */
  maxTextureSize?: number;
  /** Absolute output folder. */
  outDir: string;
  /** 2026-11-24 (item directory): the server's Resource folder, if one was found (read-only). */
  resource?: string;
}

export interface Stage {
  name: string;
  run(ctx: StageContext): Promise<void>;
}

/**
 * The stages a normal run executes, in this order: textures, then models, then effects, then UI, then worlds, then audio,
 * then data. A model names its textures only if they were written before it, an effect names the textures it converts
 * itself and the models of its mesh parts written before it, a world links the textures and models written before it,
 * and the game-data catalogs name the models, skeletons and motions, the effect files and icons, and the sounds and
 * tracks, written before them.
 */
export const DEFAULT_STAGES: readonly Stage[] = [
  texturesStage,
  modelsStage,
  effectsStage,
  uiStage,
  worldsStage,
  audioStage,
  // 2026-11-09: the chat's catalog, on its own (`--only chat`); it names no other stage's file
  chatStage,
  // 2026-11-10: the jewel windows' catalog, on its own (`--only ultimate`); it names no other stage's file
  ultimateStage,
  gameDataStage,
  // custom (owner 2026-11-24): the Item Directory's catalog, from the server's Resource folder (`--only directory`)
  directoryStage,
  // custom (owner 2026-12-08): the awakening table, from the server's Resource folder (`--only awakening`)
  awakeningStage,
  // custom (owner 2026-12-30): the day and night's sky pictures (`--only sky`); it names no other stage's file
  skyStage,
];

export interface RunOptions {
  /** The client folder (read-only). */
  client: string;
  /** The output folder. Must not be inside the client folder. */
  out: string;
  only?: string;
  allowFailures?: boolean;
  jobs?: number;
  maxTextureSize?: number;
  /** 2026-11-24 (item directory): the server's Resource folder (read-only); the directory and awakening stages need it. */
  resource?: string;
  stages?: readonly Stage[];
  /** Progress and summary lines; defaults to the console. */
  log?: (line: string) => void;
}

export function defaultJobs(): number {
  return Math.max(1, os.availableParallelism() - 1);
}

function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/**
 * Runs the stages one after the other, then writes `index.json` and `report.json`. A stage that throws is recorded as a
 * failure of kind `stage` and the run goes on with the next one. Returns the exit code: 1 if anything failed (unless
 * `allowFailures`), else 0. Throws if the client or output folder is unusable.
 */
export async function run(opts: RunOptions): Promise<number> {
  const log = opts.log ?? ((line: string) => console.log(line));
  const outDir = path.resolve(opts.out);
  if (isInside(path.resolve(opts.client), outDir)) {
    throw new UserError(`the output folder ${outDir} is inside the client folder; the client folder is read-only`);
  }

  const client = await ClientFs.open(opts.client);
  const report = new Report();
  const indexPath = path.join(outDir, 'index.json');
  const writer = new AssetWriter(outDir, undefined, (message) => report.warn('index', indexPath, message));
  const ctx: StageContext = {
    client,
    writer,
    report,
    only: opts.only,
    jobs: opts.jobs ?? defaultJobs(),
    maxTextureSize: opts.maxTextureSize,
    outDir,
    ...(opts.resource !== undefined ? { resource: path.resolve(opts.resource) } : {}),
  };

  log(`Converting ${client.root} to ${outDir}`);
  for (const stage of opts.stages ?? DEFAULT_STAGES) {
    const started = Date.now();
    log(`[${stage.name}] started`);
    try {
      await stage.run(ctx);
    } catch (error) {
      report.fail('stage', stage.name, error);
    }
    log(`[${stage.name}] finished in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  }

  await writer.finish();
  await report.write(outDir);
  log(report.summary());
  if (report.failed > 0) log(`Failures are listed in ${path.join(outDir, 'report.json')}`);
  return report.failed > 0 && !opts.allowFailures ? 1 : 0;
}
