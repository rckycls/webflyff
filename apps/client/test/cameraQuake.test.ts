// custom (owner 2026-12-15): Frozen Kebaras. The camera's shake (world/fx/cameraQuake.ts; CCamera::SetQuake and Transform,
// Camera.cpp:21-38, :71-78).

import { describe, expect, it } from 'vitest';
import { CameraQuake } from '../src/world/fx/cameraQuake';

describe('CameraQuake', () => {
  it('is still until it is started', () => {
    expect(new CameraQuake().next(() => 0.9)).toBeNull();
  });

  it('shakes for its 60 frames, each by up to half its size either way on x, y and z, then is over', () => {
    const quake = new CameraQuake();
    quake.start(60, 1.5);
    const seen: number[] = [];
    let seed = 7;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 60; i++) {
      const offset = quake.next(random);
      expect(offset).toHaveLength(3);
      seen.push(...offset!);
    }
    expect(quake.next(random)).toBeNull();
    expect(Math.max(...seen)).toBeLessThanOrEqual(0.75);
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(-0.75);
    expect(Math.max(...seen)).toBeGreaterThan(0.6); // and it is a real shake, both ways
    expect(Math.min(...seen)).toBeLessThan(-0.6);
    quake.start(60, 1.5);
    expect(quake.next(() => 0)).toEqual([0.75, 0.75, 0.75]); // ( fSize / 2 ) - xRandomF( fSize )
  });

  it('a start while one runs is ignored; after it is over the next one counts', () => {
    const quake = new CameraQuake();
    quake.start(3, 1.5);
    quake.next(() => 0);
    quake.start(60, 9);
    expect(quake.next(() => 0)).toEqual([0.75, 0.75, 0.75]);
    expect(quake.next(() => 0)).not.toBeNull();
    expect(quake.next(() => 0)).toBeNull();
    quake.start(1, 1);
    expect(quake.next(() => 0)).toEqual([0.5, 0.5, 0.5]);
  });
});
