// custom (owner 2026-12-30): the sky stage on a small hand-made client: the eight pictures of Client/Weather that the
// day and night's sky draws.

import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ClientFs } from '../src/ClientFs';
import { AssetWriter } from '../src/output/AssetWriter';
import { Report } from '../src/output/Report';
import { DEFAULT_STAGES } from '../src/run';
import type { StageContext } from '../src/run';
import { SKY_FILES, createSkyStage } from '../src/sky/skyStage';
import { MISSING_KTX_MESSAGE, textureKey } from '../src/textures/convertTexture';
import type { TextureContext } from '../src/textures/convertTexture';
import { makeTempDir, writeFakeClient } from './helpers/fakeClient';
import { bmp24, solidDds } from './helpers/images';
import { bytesOf } from './helpers/worldRun';
import type { ReportJson } from './helpers/worldRun';

const KEYS = [
  'textures/sky/skybox01.dds.ktx2',
  'textures/sky/skybox02.dds.ktx2',
  'textures/sky/skybox03.dds.ktx2',
  'textures/sky/cloud01.dds.ktx2',
  'textures/sky/cloud02.dds.ktx2',
  'textures/sky/cloud03.dds.ktx2',
  'textures/sky/moon.dds.ktx2',
  'textures/sky/sundisk.bmp.ktx2',
];

const picture = (name: string): Uint8Array =>
  name.endsWith('.bmp') ? bmp24(2, 2, Array.from({ length: 4 }, () => [9, 9, 9, 255])) : solidDds(4, 4, [1, 2, 3, 255]);

/** The eight pictures and the six small ones Neuz uses at low detail, less the names in `without`. */
function weather(without: string[] = []): Record<string, Uint8Array> {
  const low = SKY_FILES.filter((name) => /^(skybox|cloud)/i.test(name)).map((name) => name.replace('.dds', '_low.dds'));
  const files: Record<string, Uint8Array> = {};
  for (const name of [...SKY_FILES, ...low]) if (!without.includes(name)) files[`Weather/${name}`] = picture(name);
  return files;
}

describe('sky stage', () => {
  it('is the Weather folder\'s eight pictures, keyed under textures/sky/', () => {
    expect(textureKey('sky', 'Moon.dds')).toBe('textures/sky/moon.dds.ktx2');
    expect(SKY_FILES.map((name) => textureKey('sky', name))).toEqual(KEYS);
  });

  it('runs last: it names no other stage\'s file and none names its', () => {
    expect(DEFAULT_STAGES.map((s) => s.name).at(-1)).toBe('sky');
  });
});

describe('the sky stage on a small hand-made client', () => {
  let root: string;
  let out: string;
  let conversions: { src: string; key: string }[];
  const fakeConvert = async (src: string, logicalKey: string, ctx: TextureContext): Promise<void> => {
    conversions.push({ src: path.relative(root, src).replaceAll('\\', '/'), key: logicalKey });
    await ctx.writer.write(logicalKey, bytesOf(conversions.length), src);
    ctx.report.ok(ctx.reportKind ?? 'textures', src, 1, 1);
  };

  beforeEach(async () => {
    root = await makeTempDir('flyffweb-sky-client-');
    out = await makeTempDir('flyffweb-sky-out-');
    conversions = [];
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
    await fs.rm(out, { recursive: true, force: true });
  });

  async function runSky(
    opts: { only?: string; without?: string[]; findKtx?: () => Promise<{ path: string; version: string } | null> } = {},
  ): Promise<{ writer: AssetWriter; report: ReportJson }> {
    await writeFakeClient(root, { loose: weather(opts.without) });
    const writer = new AssetWriter(out);
    const report = new Report();
    const ctx: StageContext = { client: await ClientFs.open(root), writer, report, only: opts.only, jobs: 2, outDir: out };
    await createSkyStage({
      convert: fakeConvert,
      findKtx: opts.findKtx ?? (async () => ({ path: 'ktx', version: '4.4.2' })),
    }).run(ctx);
    await report.write(out);
    return { writer, report: JSON.parse(await fs.readFile(path.join(out, 'report.json'), 'utf8')) as ReportJson };
  }

  const written = (writer: AssetWriter): string[] => KEYS.filter((key) => writer.pathOf(key) !== undefined);

  it('writes the eight pictures, and never reads the small ones', async () => {
    const { writer, report } = await runSky();

    expect(written(writer)).toEqual(KEYS);
    expect(conversions.map((c) => c.key).sort()).toEqual([...KEYS].sort());
    expect(conversions.some((c) => c.src.toLowerCase().includes('_low'))).toBe(false);
    expect(report.warnings).toEqual([]);
    expect(report.failures).toEqual([]);
    expect(report.kinds.sky).toMatchObject({ ok: 8, warn: 0, failed: 0 });
  });

  it('a picture the client lacks is a warning that names it; the other seven are written', async () => {
    const { writer, report } = await runSky({ without: ['cloud02.dds'] });

    expect(written(writer)).toEqual(KEYS.filter((key) => !key.includes('cloud02')));
    expect(report.failures).toEqual([]);
    expect(report.warnings).toHaveLength(1);
    expect(report.warnings[0]).toMatchObject({ kind: 'sky' });
    expect(report.warnings[0]!.message).toContain('cloud02.dds');
  });

  it('--only another stage writes nothing; --only sky writes all eight', async () => {
    expect(written((await runSky({ only: 'audio' })).writer)).toEqual([]);
    expect(conversions).toEqual([]);
    expect(written((await runSky({ only: 'effects,sky' })).writer)).toEqual(KEYS);
  });

  it('without ktx: one failure, nothing written', async () => {
    const { writer, report } = await runSky({ findKtx: async () => null });

    expect(written(writer)).toEqual([]);
    expect(report.failures).toHaveLength(1);
    expect(report.failures[0]).toMatchObject({ kind: 'sky', source: 'KTX-Software', message: MISSING_KTX_MESSAGE });
  });
});
