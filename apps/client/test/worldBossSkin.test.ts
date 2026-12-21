// custom (owner 2026-12-21): the World Boss's skin (render/worldBossSkin.ts): it puts copies of the materials on, an aura shell on each mesh,
// and taking it off gives back the very same materials and leaves no shell.
import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { applyWorldBossSkin } from '../src/world/render/worldBossSkin';

describe('the World Boss skin', () => {
  it('wears copies and an aura, and takes them off again', () => {
    const root = new Group();
    const own = new MeshBasicMaterial();
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), own);
    root.add(mesh);
    const undo = applyWorldBossSkin(root, 1);
    expect(mesh.material).not.toBe(own);
    expect((mesh.material as MeshBasicMaterial).customProgramCacheKey()).toContain('worldboss');
    expect(mesh.children.length).toBe(1); // the aura shell
    undo();
    expect(mesh.material).toBe(own);
    expect(mesh.children.length).toBe(0);
    undo(); // a second call changes nothing
    expect(mesh.material).toBe(own);
  });
  it('a minion\'s strength is quieter', () => {
    const root = new Group();
    root.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial()));
    const shell = (strength: number): number => {
      const g = new Group();
      g.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial()));
      const undo = applyWorldBossSkin(g, strength);
      const mesh = g.children[0] as Mesh;
      const opacity = ((mesh.children[0] as Mesh).material as MeshBasicMaterial).opacity;
      undo();
      return opacity;
    };
    expect(shell(0.6)).toBeLessThan(shell(1));
  });
});
