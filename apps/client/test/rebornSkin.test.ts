// @vitest-environment jsdom
// Pet Rebirth (owner 2026-12-16): the reborn skins' colour rule, which the shader mirrors (render/rebornSkin.ts), and what
// is put on a pet's model and taken off again. Looks: docs/superpowers/specs/2026-12-16-pet-rebirth-images/ (outer repo).

import { describe, expect, it } from 'vitest';
import { Bone, BoxGeometry, BufferAttribute, Group, MeshBasicMaterial, MeshStandardMaterial, Points, ShaderMaterial, Skeleton, SkinnedMesh, Texture } from 'three';
import { applyRebornSkin, recolorTexel } from '../src/world/render/rebornSkin';

const near = (got: readonly number[], want: readonly number[]): void => {
  want.forEach((value, i) => expect(Math.abs(got[i]! - value), `${got.join()} vs ${want.join()}`).toBeLessThanOrEqual(2));
};

describe('the reborn tiger\'s colours', () => {
  it('D to A: the gold stripes take the rank\'s colour, the black fur and red mouth stay', () => {
    near(recolorTexel([200, 170, 80], [0.7, 0.7], 0, 1), [184, 244, 215]);
    expect(recolorTexel([45, 35, 35], [0.7, 0.7], 0, 1)).toEqual([45, 35, 35]);
    expect(recolorTexel([190, 60, 45], [0.7, 0.7], 0, 1)).toEqual([190, 60, 45]);
  });

  it('D to A: the blue eyes take the rank\'s colour, only in their corner of the skin', () => {
    const eye = recolorTexel([60, 130, 220], [0.2, 0.2], 0, 4);
    expect(eye[0]).toBeGreaterThan(eye[2]);
    expect(recolorTexel([60, 130, 220], [0.7, 0.7], 0, 4)).toEqual([60, 130, 220]);
  });

  it('S: the black body turns royal gold and the gold stripes turn dark', () => {
    near(recolorTexel([45, 35, 35], [0.7, 0.7], 0, 5), [232, 184, 63]);
    near(recolorTexel([200, 170, 80], [0.7, 0.7], 0, 5), [30, 26, 28]);
  });

  it('S: a dim, barely gold texel of the dark body turns gold too, as in the approved preview', () => {
    near(recolorTexel([60, 52, 40], [0.7, 0.7], 0, 5), [235, 194, 89]);
  });

  it('leaves a kind with no rule as it is', () => {
    expect(recolorTexel([200, 170, 80], [0.7, 0.7], 7, 5)).toEqual([200, 170, 80]);
  });
});

// The numbers are the approved sheets' script's (other-pets-rules.ts, beside the sheets), not this rule's own.
describe('the other reborn pets\' colours, as on the sheets the owner approved', () => {
  type Texel = [string, readonly number[], { d?: readonly number[]; a?: readonly number[]; s?: readonly number[] }];
  const PETS: ReadonlyArray<[string, number, Texel[]]> = [
    ['lion', 1, [
      ['the mane', [200, 90, 40], { d: [184, 244, 215], a: [255, 184, 191], s: [32, 28, 30] }],
      ['the dark body', [50, 45, 45], { s: [233, 188, 72] }],
      ['yellow is not its mane', [200, 190, 60], {}],
    ]],
    ['rabbit', 2, [
      ['the pink patches', [230, 90, 120], { d: [92, 230, 163], a: [255, 92, 108], s: [60, 34, 20] }],
      ['the white fur', [235, 232, 230], { s: [237, 198, 101] }],
      ['the dark eye', [60, 55, 55], {}],
    ]],
    ['nine-tail fox', 3, [
      ['the white fur', [235, 235, 240], { d: [135, 224, 180], a: [240, 135, 145], s: [238, 201, 108] }],
      ['the grey paws and tail marks', [110, 110, 150], { d: [54, 224, 141], a: [255, 54, 74], s: [81, 51, 19] }],
      ['the red eye', [200, 30, 30], {}],
    ]],
    ['dragon', 4, [
      ['the red scales', [200, 90, 40], { d: [184, 244, 215], a: [255, 184, 191], s: [32, 28, 30] }],
      ['the dark body', [50, 45, 45], { s: [233, 188, 72] }],
    ]],
    ['griffin', 5, [
      ['its yellow too', [200, 190, 60], { d: [184, 244, 215], a: [255, 184, 191], s: [32, 28, 30] }],
      ['the dark body', [50, 45, 45], { s: [233, 188, 72] }],
    ]],
    ['unicorn', 6, [
      ['the brown coat', [190, 110, 70], { d: [105, 232, 170], a: [255, 105, 119], s: [241, 213, 140] }],
      ['the white mane', [235, 235, 240], {}],
      ['the blue eye', [60, 110, 200], {}],
    ]],
  ];
  for (const [name, kind, texels] of PETS) {
    it(name, () => {
      for (const [, rgb, { d, a, s }] of texels) {
        near(recolorTexel(rgb, [0.2, 0.2], kind, 1), d ?? rgb);
        near(recolorTexel(rgb, [0.2, 0.2], kind, 4), a ?? rgb);
        near(recolorTexel(rgb, [0.2, 0.2], kind, 5), s ?? rgb);
      }
    });
  }

  it('wears the recoloured skin on every kind, told which pet it is', () => {
    for (let kind = 0; kind <= 6; kind++) {
      const { root, mesh, material } = model();
      applyRebornSkin(root, { kind, level: 1 });
      expect(mesh.material, `kind ${kind}`).not.toBe(material);
      const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '', fragmentShader: '' };
      (mesh.material as MeshStandardMaterial).onBeforeCompile(shader as never, undefined as never);
      expect(shader.uniforms.uRebornKind?.value).toBe(kind);
    }
  });
});

function model(width = 1): { root: Group; mesh: SkinnedMesh; material: MeshStandardMaterial } {
  const material = new MeshStandardMaterial({ map: new Texture() });
  const geometry = new BoxGeometry(width, width, width * 2); // 1: about the tiger's size, 2.4 across
  // bound to the one bone, as a glb skin's vertices are
  const count = geometry.getAttribute('position').count;
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(count * 4), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array(count * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4));
  const mesh = new SkinnedMesh(geometry, material);
  const root = new Group(), bone = new Bone();
  root.add(bone, mesh);
  mesh.bind(new Skeleton([bone]));
  return { root, mesh, material };
}
/** Every skinned mesh under `root`; only those that are drawn with `drawn`. */
function meshes(root: Group, drawn = false): SkinnedMesh[] {
  const found: SkinnedMesh[] = [];
  const keep = (object: unknown): void => { if (object instanceof SkinnedMesh) found.push(object); };
  if (drawn) root.traverseVisible(keep);
  else root.traverse(keep);
  return found;
}

describe('putting the look on a pet\'s model', () => {
  it('gives a small pet a thinner glow and smaller sparkles, and no pet more than the tiger\'s', () => {
    const measured = (width: number): number[] => {
      const { root, mesh } = model(width);
      applyRebornSkin(root, { kind: 1, level: 5 });
      const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '' };
      (meshes(root).find((m) => m !== mesh)!.material as MeshStandardMaterial).onBeforeCompile(shader as never, undefined as never);
      const points = root.children.find((c): c is Points => c instanceof Points)!;
      const size = (points.material as ShaderMaterial).uniforms.uSize!.value as number;
      return [Number(/normal \) \* ([\d.]+)/.exec(shader.vertexShader)![1]), size];
    };
    const [small, tiger, big] = [measured(0.4), measured(1), measured(1.8)];
    expect(tiger).toEqual(big);
    expect(small[0]! / tiger[0]!).toBeCloseTo(0.49, 1);
    expect(small[1]! / tiger[1]!).toBeCloseTo(0.49, 1);
  });

  it('recolours a copy of the material, keeping what the material compiled before, and undoes it', () => {
    const { root, mesh, material } = model();
    let before = 0;
    material.onBeforeCompile = () => { before++; };
    const undo = applyRebornSkin(root, { kind: 0, level: 2 });
    const worn = mesh.material as MeshStandardMaterial;
    expect(worn).not.toBe(material);
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '#include <common>\n#include <map_fragment>' };
    worn.onBeforeCompile(shader as never, undefined as never);
    expect(before).toBe(1);
    expect(shader.fragmentShader).toContain('rebornRecolor');
    expect(meshes(root)).toHaveLength(1); // C: no aura yet
    undo();
    expect(mesh.material).toBe(material);
  });

  it('adds the aura from B up, with 12 gold sparkles at S, and takes them away', () => {
    for (const [level, shells, sparkles] of [[1, 0, 0], [3, 1, 0], [4, 1, 0], [5, 1, 12]] as const) {
      const { root, mesh } = model();
      const bare = [...root.children];
      const undo = applyRebornSkin(root, { kind: 0, level });
      expect(meshes(root), `rank ${level}`).toHaveLength(1 + shells);
      for (const shell of meshes(root).filter((m) => m !== mesh)) expect(shell.skeleton).toBe(mesh.skeleton);
      const points = root.children.filter((c): c is Points => c instanceof Points);
      expect(points.reduce((n, p) => n + p.geometry.getAttribute('position').count, 0), `rank ${level}`).toBe(sparkles);
      undo();
      expect(root.children).toEqual(bare);
      expect(meshes(root)).toEqual([mesh]);
    }
  });

  it('draws one aura for a model whose detail levels are single meshes (the nine-tail fox), not one a level', () => {
    const { root, mesh } = model();
    const lower = model().mesh; // its lod1: hidden, beside the lod0 mesh, until the first `setLevel` takes it off
    lower.visible = false;
    root.add(lower);
    const undo = applyRebornSkin(root, { kind: 3, level: 5 });
    expect(meshes(root, true)).toHaveLength(2);
    // the far level shown in its place (`setLevel`): its own aura comes with it, the near one's goes
    mesh.removeFromParent();
    lower.visible = true;
    const far = meshes(root, true);
    expect(far).toHaveLength(2);
    expect(far.find((m) => m !== lower)!.skeleton).toBe(lower.skeleton);
    undo();
    expect(meshes(root)).toEqual([lower]);
    expect(meshes(mesh as never)).toEqual([mesh]);
  });

  it('sizes the glow the same whichever way the pet faces, and compiles one aura shader for it', () => {
    const worn = (turn: number): unknown => {
      const { root, mesh } = model(0.4);
      const holder = new Group();
      holder.position.set(6900, 100, 3300);
      holder.rotation.y = turn;
      holder.add(root);
      applyRebornSkin(root, { kind: 1, level: 5 });
      const points = root.children.find((c): c is Points => c instanceof Points)!;
      const aura = meshes(root).find((m) => m !== mesh)!.material as unknown as MeshBasicMaterial;
      return {
        size: ((points.material as ShaderMaterial).uniforms.uSize!.value as number).toFixed(3),
        at: Array.from(points.geometry.getAttribute('position').array).map((n) => Math.round(n * 100) + 0), // + 0: no -0
        shader: aura.customProgramCacheKey(),
      };
    };
    for (const turn of [0.4, Math.PI / 4, 2]) expect(worn(turn)).toEqual(worn(0));
  });
});
