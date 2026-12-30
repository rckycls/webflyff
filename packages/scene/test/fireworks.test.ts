// custom (owner 2026-12-30): the New Year's fireworks in the sky (world/fireworks.ts).
import { describe, expect, it } from 'vitest';
import { Scene } from 'three';
import type { InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { FIREWORK_SHELLS, FIREWORK_SPARKS, createFireworks } from '../src/world/fireworks';

const mesh = (scene: Scene): Mesh => scene.getObjectByName('fireworks') as Mesh;
const uniform = (scene: Scene, key: string): unknown => (mesh(scene).material as ShaderMaterial).uniforms[key]!.value;

describe('createFireworks', () => {
  it('one draw of every shell\'s sparks, never culled, added to what is behind it and hidden by the world in front', () => {
    const scene = new Scene();
    createFireworks(scene, 400);

    expect(scene.children).toHaveLength(1);
    const geometry = mesh(scene).geometry as InstancedBufferGeometry;
    expect(geometry.instanceCount).toBe(FIREWORK_SHELLS * FIREWORK_SPARKS);
    expect(geometry.getAttribute('aShell').count).toBe(FIREWORK_SHELLS * FIREWORK_SPARKS);
    expect(mesh(scene).frustumCulled).toBe(false);
    const material = mesh(scene).material as ShaderMaterial;
    expect(material.depthTest).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.fog).toBe(false);
  });

  it('they burst inside the far plane, whatever the world\'s', () => {
    for (const far of [220, 400, 1000]) {
      const scene = new Scene();
      createFireworks(scene, far);
      const radius = uniform(scene, 'uRadius') as number;
      expect(radius, `far ${far}`).toBeGreaterThan(far * 0.4);
      // the furthest spark: the burst's middle at the radius, and a spark a quarter of it further out
      expect(radius * 1.25, `far ${far}`).toBeLessThan(far);
    }
  });

  it('no shell goes up until a share is set; a share is that many of the shells, at least one', () => {
    const scene = new Scene();
    const fireworks = createFireworks(scene, 400);
    expect(uniform(scene, 'uShells')).toBe(0);

    fireworks.setShare(1);
    expect(uniform(scene, 'uShells')).toBe(FIREWORK_SHELLS);
    fireworks.setShare(0.6);
    expect(uniform(scene, 'uShells')).toBe(Math.round(FIREWORK_SHELLS * 0.6));
    fireworks.setShare(0.001);
    expect(uniform(scene, 'uShells')).toBe(1);
    fireworks.setShare(0);
    expect(uniform(scene, 'uShells')).toBe(0);
    fireworks.setShare(7);
    expect(uniform(scene, 'uShells')).toBe(FIREWORK_SHELLS);
    fireworks.setShare(NaN);
    expect(uniform(scene, 'uShells')).toBe(0);
  });

  it('a frame gives the shader the camera and the time', () => {
    const scene = new Scene();
    const fireworks = createFireworks(scene, 400);

    fireworks.update({ x: 10, y: 20, z: -30 }, 12.5);

    expect((uniform(scene, 'uCamera') as Vector3).toArray()).toEqual([10, 20, -30]);
    expect(uniform(scene, 'uTime')).toBe(12.5);
  });

  it('dispose takes it out of the scene', () => {
    const scene = new Scene();
    const fireworks = createFireworks(scene, 400);

    fireworks.dispose();

    expect(scene.children).toEqual([]);
  });
});
