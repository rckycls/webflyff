// The element glow's drawing (custom, owner 2026-12-26, render/elementGlow.ts): the sheen and each element's effects on
// the held weapons, within the per-weapon caps, leaving the weapons' own meshes alone.

import { describe, expect, it } from 'vitest';
import type { Object3D } from 'three';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three';
import { ElementGlows, MAX_POINTS_PER_WEAPON, MAX_RIBBONS_PER_WEAPON } from '../src/world/render/elementGlow';
import type { ElementLook } from '../src/world/render/elementGlowRules';

const FRAME = 1 / 60;
const look = (element: number, step: 1 | 2 | 3 | 4 = 4): ElementLook => ({ element, step, sheen: 1, pulse: step === 4 });

function stage(): { scene: Scene; camera: PerspectiveCamera; glows: ElementGlows } {
  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 1, 3);
  camera.updateMatrixWorld(true);
  return { scene, camera, glows: new ElementGlows(scene) };
}

/** A held weapon: a blade box in a group in the scene, its glow line in the model's extras (the tip, then the hilt). */
function weapon(scene: Scene, forces: number[][] | null = [[0.9, 0, 0], [0.1, 0, 0]]): { object: Group; mesh: Mesh } {
  const object = new Group();
  if (forces !== null) object.userData.forces = forces;
  const mesh = new Mesh(new BoxGeometry(0.8, 0.02, 0.1), new MeshBasicMaterial());
  mesh.position.x = 0.5;
  object.add(mesh);
  object.position.set(0, 1, 0);
  scene.add(object);
  return { object, mesh };
}

/** Runs `seconds` of frames; returns the most points and ribbons the weapon had in any frame. */
function run(glows: ElementGlows, camera: PerspectiveCamera, weapons: Array<{ object: Object3D; look: ElementLook }>, seconds: number, of?: Object3D) {
  let points = 0, ribbons = 0;
  for (let t = 0; t < seconds; t += FRAME) {
    glows.update(weapons, FRAME, camera);
    if (of !== undefined) {
      points = Math.max(points, glows.pointsOf(of));
      ribbons = Math.max(ribbons, glows.ribbonsOf(of));
    }
  }
  return { points, ribbons };
}

describe('ElementGlows', () => {
  it.each([1, 2, 3, 4, 5])('element %i at the top step: effects within the caps, one sheen', (element) => {
    const { scene, camera, glows } = stage();
    const { object } = weapon(scene);
    const most = run(glows, camera, [{ object, look: look(element) }], 3, object);
    expect(glows.glowing).toBe(1);
    expect(glows.sheens).toBe(1);
    expect(most.points).toBeGreaterThan(0);
    expect(most.points).toBeLessThanOrEqual(MAX_POINTS_PER_WEAPON);
    expect(most.ribbons).toBeLessThanOrEqual(MAX_RIBBONS_PER_WEAPON);
  });

  it('electricity and wind draw ribbons, the others none', () => {
    for (const element of [1, 2, 3, 4, 5]) {
      const { scene, camera, glows } = stage();
      const { object } = weapon(scene);
      const most = run(glows, camera, [{ object, look: look(element) }], 3, object);
      if (element === 3 || element === 4) expect(most.ribbons).toBeGreaterThan(0);
      else expect(most.ribbons).toBe(0);
    }
  });

  it('a higher step shows more: fire at step 4 keeps more points than at step 1', () => {
    const low = stage(), high = stage();
    const a = weapon(low.scene).object, b = weapon(high.scene).object;
    run(low.glows, low.camera, [{ object: a, look: look(1, 1) }], 3);
    run(high.glows, high.camera, [{ object: b, look: look(1, 4) }], 3);
    expect(high.glows.pointsOf(b)).toBeGreaterThan(low.glows.pointsOf(a));
  });

  it('a weapon with no glow line: a sheen, no effects, no error', () => {
    for (const forces of [null, [[0.9, 0, 0]]]) {
      const { scene, camera, glows } = stage();
      const { object } = weapon(scene, forces);
      const most = run(glows, camera, [{ object, look: look(1) }], 1, object);
      expect(glows.sheens).toBe(1);
      expect(most.points).toBe(0);
      expect(most.ribbons).toBe(0);
    }
  });

  it('put away: the sheen goes at once, the flames left in the world fade within 2 s', () => {
    const { scene, camera, glows } = stage();
    const { object } = weapon(scene);
    run(glows, camera, [{ object, look: look(1) }], 2);
    expect(glows.pointsOf(object)).toBeGreaterThan(0);
    glows.update([], FRAME, camera);
    expect(glows.sheens).toBe(0);
    expect(glows.glowing).toBe(0);
    run(glows, camera, [], 2);
    expect(glows.pointsOf(object)).toBe(0);
  });

  it('a weapon out of the scene (its parent gone) is not drawn', () => {
    const { scene, camera, glows } = stage();
    const { object } = weapon(scene);
    run(glows, camera, [{ object, look: look(4) }], 1);
    object.removeFromParent();
    glows.update([{ object, look: look(4) }], FRAME, camera);
    expect(glows.sheens).toBe(0);
    expect(glows.ribbonsOf(object)).toBe(0);
  });

  it('a hidden weapon (a player the frame does not draw) is not drawn', () => {
    const { scene, camera, glows } = stage();
    const { object } = weapon(scene);
    run(glows, camera, [{ object, look: look(5) }], 1);
    object.visible = false;
    glows.update([{ object, look: look(5) }], FRAME, camera);
    expect(glows.glowing).toBe(0);
    expect(glows.sheens).toBe(0);
  });

  it('a weapon whose player the frame took out of the scene (culled) is not drawn', () => {
    const { scene, camera, glows } = stage();
    const { object } = weapon(scene);
    const holder = new Group();
    scene.add(holder);
    holder.add(object);
    run(glows, camera, [{ object, look: look(5) }], 1);
    expect(glows.sheens).toBe(1);
    holder.removeFromParent(); // the weapon keeps its parent, and nothing is hidden
    glows.update([{ object, look: look(5) }], FRAME, camera);
    expect(glows.glowing).toBe(0);
    expect(glows.sheens).toBe(0);
  });

  it('a sheen\'s material is kept for the next weapon: no new shader each time one comes back', () => {
    const { scene, camera, glows } = stage();
    const { object } = weapon(scene);
    const shellOf = (): Mesh | undefined => {
      let found: Mesh | undefined;
      scene.traverse((o) => { if (o.name === 'element sheen') found = o as Mesh; });
      return found;
    };
    glows.update([{ object, look: look(1) }], FRAME, camera);
    const first = shellOf()!.material;
    glows.update([], FRAME, camera);
    expect(shellOf()).toBeUndefined();
    glows.update([{ object, look: look(2) }], FRAME, camera);
    expect(shellOf()!.material).toBe(first);
    expect(shellOf()!.renderOrder).toBeGreaterThan(0.25); // after the water (0.25), as the old glow
  });

  it('a new element on the same object: nothing of the old one\'s attached effects', () => {
    const { scene, camera, glows } = stage();
    const { object } = weapon(scene);
    const wind = run(glows, camera, [{ object, look: look(4) }], 2, object);
    expect(wind.ribbons).toBeGreaterThan(0);
    glows.update([{ object, look: look(1) }], FRAME, camera);
    expect(glows.ribbonsOf(object)).toBe(0);
    expect(glows.sheens).toBe(1);
  });

  it('a 5 s frame makes no burst', () => {
    for (const element of [1, 2, 3, 4, 5]) {
      const { scene, camera, glows } = stage();
      const { object } = weapon(scene);
      run(glows, camera, [{ object, look: look(element) }], 1);
      glows.update([{ object, look: look(element) }], 5, camera);
      expect(glows.pointsOf(object)).toBeLessThanOrEqual(MAX_POINTS_PER_WEAPON);
      expect(glows.ribbonsOf(object)).toBeLessThanOrEqual(MAX_RIBBONS_PER_WEAPON);
    }
  });

  it('two weapons of one model: each its own sheen, the model\'s material and geometry left alone', () => {
    const { scene, camera, glows } = stage();
    const first = weapon(scene), second = weapon(scene);
    second.mesh.geometry.dispose();
    second.mesh.geometry = first.mesh.geometry;
    second.mesh.material = first.mesh.material;
    const material = first.mesh.material as MeshBasicMaterial, geometry = first.mesh.geometry;
    const version = material.version;
    run(glows, camera, [{ object: first.object, look: look(1) }, { object: second.object, look: look(2) }], 1);
    expect(glows.glowing).toBe(2);
    expect(glows.sheens).toBe(2);
    expect(first.mesh.material).toBe(material);
    expect(second.mesh.material).toBe(material);
    expect(first.mesh.geometry).toBe(geometry);
    expect(material.version).toBe(version);
    expect(material.color.getHex()).toBe(0xffffff);
    // nothing was added under the weapons
    expect(first.object.children).toEqual([first.mesh]);
    expect(first.mesh.children).toHaveLength(0);
  });

  it('dispose takes everything out of the scene', () => {
    const { scene, camera, glows } = stage();
    const { object } = weapon(scene);
    run(glows, camera, [{ object, look: look(3) }], 1);
    glows.dispose();
    expect(scene.children).toEqual([object]);
    expect(glows.glowing).toBe(0);
  });
});
