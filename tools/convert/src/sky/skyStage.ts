// custom (owner 2026-12-30, day and night): the `sky` stage. The eight pictures Neuz's sky is drawn with, from
// Client/Weather (DIR_WEATHER), as CSkyBox::InitDeviceObjects loads them (Source/_Common/SkyBox.cpp:1285-1440):
//
//   skybox01.dds, skybox02.dds, skybox03.dds   the side band's pictures: day, sunset, night (:1430-1434)
//   cloud01.dds, cloud02.dds, cloud03.dds      the top's clouds for the same three (:1436-1440)
//   Moon.dds (:1285), sundisk.bmp (:1293)      the moon and the sun
//
// each under `textures/sky/<web name>.ktx2`. They are the full-size files: the `_low` ones Neuz takes at low and middle
// texture detail (:1399-1425) are never read; the web package's own texture cap (`--max-texture-size`) does that job.
// The lens flares, the snow, the leaves and the cherry petals of the same folder are not the sky's and are left out.
//
// Every one is loaded by the short `LoadTextureFromRes` (vutil.cpp:177-190), whose colour key is 0, "none": the
// pixels go in as they are in the file, and the sun's black surround stays black (it is drawn added to the picture,
// SkyBox.cpp:701-702, so black adds nothing). That is what `convertTexture` does with any file.
//
// A picture the client lacks is one warning that names it and the others are still written: the web client's sky is
// only drawn when all eight are in the package, and stays the flat colour otherwise (packages/scene sky.ts).
//
// `--only sky` runs the stage (all eight; there is no filter by file), any other `--only` skips it.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Stage } from '../run';
import { MISSING_KTX_MESSAGE, convertTexture, loadUastcOverrides, textureKey } from '../textures/convertTexture';
import type { TextureContext } from '../textures/convertTexture';
import { ktxAvailable } from '../textures/ktx';
import type { KtxTool } from '../textures/ktx';
import { matchesOnly, runLimited } from '../util';

const STAGE = 'sky';
/** The report kind. */
const KIND = 'sky';
/** DIR_WEATHER (path.h). */
const WEATHER_DIR = 'Weather';

/** The file names as Neuz's code spells them, in the order of the top of this file. */
export const SKY_FILES: readonly string[] = [
  'skybox01.dds',
  'skybox02.dds',
  'skybox03.dds',
  'cloud01.dds',
  'cloud02.dds',
  'cloud03.dds',
  'Moon.dds',
  'sundisk.bmp',
];

export interface SkyStageOptions {
  /** For tests: where `ktx` is, `ktxAvailable` by default. */
  findKtx?: () => Promise<KtxTool | null>;
  /** For tests: the texture converter, `convertTexture` by default. */
  convert?: (src: string, logicalKey: string, ctx: TextureContext) => Promise<void>;
}

export function createSkyStage(options: SkyStageOptions = {}): Stage {
  const findKtx = options.findKtx ?? (() => ktxAvailable());
  const convert = options.convert ?? convertTexture;
  return {
    name: STAGE,
    async run(ctx) {
      if (!matchesOnly(STAGE, ctx.only)) return;

      const todo: { src: string; logicalKey: string }[] = [];
      for (const name of SKY_FILES) {
        const src = ctx.client.find(WEATHER_DIR, name);
        if (src === null) {
          ctx.report.warn(KIND, `${WEATHER_DIR}/${name}`, `${name} is not in the client's Weather folder: the sky is not drawn without it`);
        } else {
          todo.push({ src, logicalKey: textureKey('sky', name) });
        }
      }
      if (todo.length === 0) return;

      const tool = await findKtx();
      if (tool === null) {
        ctx.report.fail(KIND, 'KTX-Software', new Error(MISSING_KTX_MESSAGE));
        return;
      }

      const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'flyffweb-ktx-'));
      try {
        const textureCtx: TextureContext = {
          writer: ctx.writer,
          report: ctx.report,
          reportKind: KIND,
          ktxPath: tool.path,
          tempDir,
          maxTextureSize: ctx.maxTextureSize,
          uastcOverrides: await loadUastcOverrides(),
        };
        await runLimited(todo, ctx.jobs, async ({ src, logicalKey }) => {
          try {
            await convert(src, logicalKey, textureCtx);
          } catch (error) {
            ctx.report.fail(KIND, src, error);
          }
        });
      } finally {
        await fs.rm(tempDir, { recursive: true, force: true });
      }
    },
  };
}

export const skyStage: Stage = createSkyStage();
