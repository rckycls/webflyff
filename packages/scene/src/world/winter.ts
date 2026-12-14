// Custom (owner 2026-12-14): Christmas Madrigal. What a winter stage draws differently: the trees' and grass's snowy
// textures (`tools/make_winter.ts`, `textures/snow_<name>`), and snow on the ground (`TerrainLighting.snow`).

/** The snowy copy of a model's texture when there is one, else the texture itself. Terrain and effect textures stay. */
export function winterTexture(has: (key: string) => boolean): (key: string) => string {
  return (key) => {
    const snowy = key.replace(/^textures\/(?!terrain\/|sfx\/)/, 'textures/snow_');
    return snowy !== key && has(snowy) ? snowy : key;
  };
}

/** A thing a winter stage adds to the scene: moved every frame by where the camera is, and let go with the stage. */
export interface StageExtra {
  update(camera: { x: number; y: number; z: number }, seconds: number): void;
  dispose(): void;
}
