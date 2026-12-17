// @vitest-environment jsdom
// custom (owner 2026-12-16, vendor-stall): the stall figures (world/stall/stallLayer.ts): which model each is drawn with,
// its sign, what a press hits, and the phone's limit of figures.
import { Object3D, PerspectiveCamera, Scene } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import type { StallFigure } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import type { MoverLook } from '../src/world/render/looks';
import { VendorSignLayer } from '../src/world/render/VendorSignLayer';
import { StallLayer } from '../src/world/stall/stallLayer';
import { gameDataOf, webMoverOf } from './helpers/movers';

const AVATAR = 20;
const data = gameDataOf({
  movers: new Map([[AVATAR, webMoverOf({ index: AVATAR, name: 'Aibatt', model: 'models/mvr_aibatt.glb', skeleton: 'skeletons/mvr_aibatt.glb' })]]),
});
const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };

const figure = (stallId: number, extra: Partial<StallFigure> = {}): StallFigure => ({
  stallId, owner: 'Ana', title: 'Cheap potions', pos: [100, 0, 100], angle: 0, avatar: 0,
  look: { sex: 0, hairMesh: 4, headMesh: 2, hairColor: 0, worn: [] }, ...extra,
});

let looks: MoverLook[];
let scene: Scene;
let signs: VendorSignLayer;

beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = () => null; // jsdom has none: the sign measures by the letters
  looks = [];
  scene = new Scene();
  signs = new VendorSignLayer(document, art, () => {});
});

const layerOf = (phone = false, fail = false): StallLayer => new StallLayer({
  data, scene, signs, phone,
  overlay: { error: () => {}, addGpuBytes: () => {} },
  loadModel: (look) => {
    looks.push(look);
    return fail ? Promise.reject(new Error('no model')) : Promise.resolve(new Object3D());
  },
  loadMotion: () => new Promise(() => {}),
  loadHeld: () => Promise.resolve([]),
});

const drawn = (): string[] => scene.children.map((child) => child.name).sort();

describe('the stall figures', () => {
  it("draws an avatar stall with the avatar's model, and another as a copy of its owner", () => {
    layerOf().sync([figure(1, { avatar: AVATAR }), figure(2)], [100, 0, -100]);
    expect(looks[0]!.parts).toEqual(['models/mvr_aibatt.glb']);
    expect(looks[1]!.parts.join(' ')).toContain('part_malehair05');
    expect(drawn()).toEqual(['mover 1', 'mover 2']);
  });

  it("puts the title over the figure and its owner's stall under it", () => {
    layerOf().sync([figure(1)], [100, 0, -100]);
    expect(signs.element.querySelector('.vendor-sign-text')!.textContent).toBe('Cheap potions');
    expect(signs.element.querySelector('.vendor-sign-under')!.textContent).toBe("Ana's stall");
  });

  it('takes a removed stall away, and draws a changed one anew', () => {
    const layer = layerOf();
    const first = figure(1);
    layer.sync([first], [100, 0, -100]);
    layer.sync([first], [100, 0, -100]);
    expect(looks).toHaveLength(1);
    layer.sync([figure(1, { title: 'Dearer', avatar: AVATAR })], [100, 0, -100]);
    expect(looks).toHaveLength(2);
    expect(drawn()).toEqual(['mover 1']);
    expect(signs.element.querySelector('.vendor-sign-text')!.textContent).toBe('Dearer');
    layer.sync([], [100, 0, -100]);
    expect(drawn()).toEqual([]);
    expect(signs.element.children).toHaveLength(0);
  });

  it('draws only the nearest 30 on a phone, and the rest as signs', () => {
    const stalls = Array.from({ length: 35 }, (_, i) => figure(i + 1, { pos: [100 + i * 3, 0, 100] }));
    const layer = layerOf(true);
    layer.sync(stalls, [100, 0, -100]);
    expect(looks).toHaveLength(30);
    expect(drawn()).toContain('mover 30');
    expect(drawn()).not.toContain('mover 31');
    expect(signs.element.children).toHaveLength(35);
    // walked to the other end: the near ones are drawn, the far ones are signs
    layer.sync(stalls, [100 + 34 * 3, 0, -100]);
    expect(drawn()).toContain('mover 35');
    expect(drawn()).not.toContain('mover 1');
    expect(drawn()).toHaveLength(30);
  });

  it('keeps a drawn figure on a phone until another is clearly nearer', () => {
    const stalls = Array.from({ length: 31 }, (_, i) => figure(i + 1, { pos: [100 + i * 3, 0, 100] }));
    const layer = layerOf(true);
    layer.sync(stalls, [100, 0, -100]);
    // to and fro over the middle: the first and the last are nearly as far
    for (const x of [46, 44, 46, 44]) layer.sync(stalls, [100 + x, 0, -100]);
    expect(looks).toHaveLength(30);
    expect(drawn()).not.toContain('mover 31');
    layer.sync(stalls, [100 + 70, 0, -100]);
    expect(drawn()).toContain('mover 31');
    expect(drawn()).not.toContain('mover 1');
  });

  it('draws every figure off a phone', () => {
    layerOf().sync(Array.from({ length: 35 }, (_, i) => figure(i + 1)), [100, 0, -100]);
    expect(drawn()).toHaveLength(35);
  });

  it('gives the stall under a press: on its sign, or on the figure', async () => {
    const layer = layerOf(false, true); // no model: the placeholder, which has a box to press
    const camera = new PerspectiveCamera(60, 800 / 600, 0.1, 1000);
    camera.position.set(100, 1, -92);
    camera.lookAt(100, 1, -100);
    const rect = new DOMRect(0, 0, 800, 600);
    const stalls = [figure(9)]; // the book's own objects: the same one each frame
    layer.sync(stalls, [100, 0, -100]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    layer.frame(stalls, camera, rect, rect, [100, 0, -100], 0.016, 100);
    expect(layer.pick(400, 300)).toBe(9);
    expect(layer.pick(5, 590)).toBeNull();
    const sign = signs.element.firstElementChild as HTMLElement;
    sign.getBoundingClientRect = () => new DOMRect(0, 580, 50, 20);
    expect(layer.pick(5, 590)).toBe(9);
  });
});
