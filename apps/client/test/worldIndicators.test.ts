import { describe, expect, it } from 'vitest';
import { Scene, Sprite, SpriteMaterial } from 'three';
import type { WebUiSheets } from '@flyffweb/formats';
import type { Mover } from '../src/world/WorldState';
import { WorldIndicatorLayer, stunMarked } from '../src/world/render/WorldIndicatorLayer';
import { Chs } from '../src/world/sim/chrState';
import type { QuestMarker } from '../src/world/quests/questMarkers';

describe('original FlyFF world indicator artwork', () => {
  it('uses client frames 1/2/3/4 for quest states and frame 0 for queued attack reactions', async () => {
    const scene = new Scene();
    const doc = { createElement(tag: string) {
      if (tag === 'img') return { src: '', naturalWidth: 256, naturalHeight: 32, decode: async () => {} };
      const canvas = { width: 0, height: 0, crop: [] as number[], getContext: () => ({
        drawImage: (_image: unknown, ...args: number[]) => { canvas.crop = args; },
      }) };
      return canvas;
    } } as unknown as Document;
    const frames = Array.from({ length: 5 }, (_, i) => ({ x: i * 32, y: 0, w: 32, h: 32 }));
    const sheets = { questEmoticons: { image: 'quest.png', frames }, dialogEmoticons: { image: 'dialog.png', frames } } as WebUiSheets;
    const layer = new WorldIndicatorLayer(scene, doc);
    layer.attack(2, 0); // server event can arrive before artwork decoding finishes
    await layer.loadArtwork(sheets, (key) => key);
    const movers = new Map([[1, { objectId: 1, kind: 'npc' } as Mover], [2, { objectId: 2, kind: 'monster' } as Mover]]);
    const crop = (name: string): number[] => {
      const sprite = scene.children.find((child) => child.name === name) as Sprite;
      return ((sprite.material as SpriteMaterial).map!.image as { crop: number[] }).crop;
    };
    for (const [state, frame] of [['available', 1], ['inProgress', 2], ['ready', 3], ['future', 4]] as const) {
      layer.sync(movers, () => state as QuestMarker, 1000);
      expect(crop('quest marker 1')).toEqual([frame * 32, 0, 32, 32, 0, 0, 32, 32]);
    }
    expect(crop('attack emote 2')).toEqual([0, 0, 32, 32, 0, 0, 32, 32]);
    layer.sync(movers, () => null, 5000);
    expect(scene.children).toHaveLength(0);
    layer.dispose();
  });
});

// 2026-12-03 (skill-states): CMover::RenderChrState (MoverRender.cpp:1151-1206): a stunned player (CHS_STUN) has the
// dialog sheet's DLGEMOT_STUN (frame 6) over its head while the stun lasts.
describe('the stun mark over a stunned player', () => {
  it('shows frame 6 of the dialog emoticons while the mover is stunned, and takes it off after', async () => {
    const scene = new Scene();
    const doc = { createElement(tag: string) {
      if (tag === 'img') return { src: '', naturalWidth: 256, naturalHeight: 32, decode: async () => {} };
      const canvas = { width: 0, height: 0, crop: [] as number[], getContext: () => ({
        drawImage: (_image: unknown, ...args: number[]) => { canvas.crop = args; },
      }) };
      return canvas;
    } } as unknown as Document;
    const frames = Array.from({ length: 7 }, (_, i) => ({ x: i * 32, y: 0, w: 32, h: 32 }));
    const sheets = { questEmoticons: { image: 'quest.png', frames }, dialogEmoticons: { image: 'dialog.png', frames } } as WebUiSheets;
    const layer = new WorldIndicatorLayer(scene, doc);
    await layer.loadArtwork(sheets, (key) => key);
    const movers = new Map([[3, { objectId: 3, kind: 'player' } as Mover]]);
    let stunned = true;
    layer.sync(movers, () => null, 1000, () => stunned);
    const mark = scene.children.find((child) => child.name === 'stun mark 3') as Sprite;
    expect(((mark.material as SpriteMaterial).map!.image as { crop: number[] }).crop).toEqual([192, 0, 32, 32, 0, 0, 32, 32]);
    stunned = false;
    layer.sync(movers, () => null, 2000, () => stunned);
    expect(scene.children).toHaveLength(0);
    layer.dispose();
  });

  it('a dialog sheet without the stun frame still loads (no mark)', async () => {
    const scene = new Scene();
    const doc = { createElement(tag: string) {
      if (tag === 'img') return { src: '', naturalWidth: 256, naturalHeight: 32, decode: async () => {} };
      return { width: 0, height: 0, getContext: () => ({ drawImage: () => {} }) };
    } } as unknown as Document;
    const frames = Array.from({ length: 5 }, (_, i) => ({ x: i * 32, y: 0, w: 32, h: 32 }));
    const layer = new WorldIndicatorLayer(scene, doc);
    await layer.loadArtwork({ questEmoticons: { image: 'q.png', frames }, dialogEmoticons: { image: 'd.png', frames } } as WebUiSheets, (k) => k);
    layer.sync(new Map([[3, { objectId: 3, kind: 'player' } as Mover]]), () => null, 1000, () => true);
    expect(scene.children).toHaveLength(0);
    layer.dispose();
  });
});

// 2026-12-15 (owner): a stunned monster has the mark too (Neuz draws it on players only), so a Stone Hand stun shows.
describe('who has the stun mark', () => {
  const mover = (kind: string, chrState: number, hp: number | null = 10) =>
    ({ kind, hp, added: {}, act: { chrState, isDie: () => false } }) as unknown as Mover;

  it('a stunned monster or player, not an NPC, a dead mover, one not stunned or an invisible one', () => {
    expect(stunMarked(mover('monster', Chs.STUN))).toBe(true);
    expect(stunMarked(mover('player', Chs.STUN))).toBe(true);
    expect(stunMarked(mover('player', Chs.STUN, null))).toBe(true);
    expect(stunMarked(mover('npc', Chs.STUN))).toBe(false);
    expect(stunMarked(mover('monster', Chs.STUN, 0))).toBe(false);
    expect(stunMarked(mover('monster', 0))).toBe(false);
    const hidden = mover('player', Chs.STUN);
    Object.assign(hidden.added, { player: { mode: 0xffffffff } });
    expect(stunMarked(hidden)).toBe(false);
  });
});
