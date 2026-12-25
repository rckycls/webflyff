// custom (owner 2026-12-25, Photo Mode): the views' poses and the swing between them.

import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@flyffweb/protocol';
import { chaseCamera, forwardOf } from '@flyffweb/scene';
import { PoseEase, SWING_STEPS, nearestTurn, viewPose } from '../src/world/photo/photoViews';
import type { CameraPose, PhotoView } from '../src/world/photo/photoViews';

const NOW: CameraPose = { heading: 1, rotY: -12, zoom: 6 };
const AT: Vec3 = [0, 0, 0];

/** Where the camera of `view` is from the character at the origin facing FlyFF `angle`, flat on the ground (x, z). */
function sideOf(view: PhotoView, angle: number): [number, number] {
  const pose = viewPose(view, angle, NOW, 7);
  const camera = chaseCamera(AT, pose.heading, ((pose.rotY + pose.zoom * 4) * Math.PI) / 180, undefined, 4 + pose.zoom * 2);
  const x = camera.position[0] - camera.target[0], z = camera.position[2] - camera.target[2];
  const length = Math.hypot(x, z);
  return [x / length, z / length];
}

describe('viewPose', () => {
  for (const angle of [0, 45, 200]) {
    // the way the character faces: the camera behind it looks along it
    const [fx, fz] = forwardOf(Math.PI - (angle * Math.PI) / 180);
    it(`puts the camera round a character at ${angle} degrees`, () => {
      const dot = ([x, z]: [number, number], [a, b]: [number, number]): number => x * a + z * b;
      expect(dot(sideOf('back', angle), [-fx, -fz])).toBeCloseTo(1, 5);
      expect(dot(sideOf('default', angle), [-fx, -fz])).toBeCloseTo(1, 5);
      expect(dot(sideOf('drone', angle), [-fx, -fz])).toBeCloseTo(1, 5);
      expect(dot(sideOf('front', angle), [fx, fz])).toBeCloseTo(1, 5);
      // the character's left: up x forward
      expect(dot(sideOf('left', angle), [fz, -fx])).toBeCloseTo(1, 5);
      expect(dot(sideOf('right', angle), [-fz, fx])).toBeCloseTo(1, 5);
    });
  }

  it('keeps the zoom on the side views, 10 degrees up', () => {
    const pose = viewPose('front', 0, { heading: 0, rotY: 30, zoom: 3 }, 7);
    expect(pose.zoom).toBe(3);
    expect(pose.rotY + pose.zoom * 4).toBe(10);
  });

  it('never leaves the wheel\'s limit', () => {
    expect(viewPose('left', 0, { heading: 0, rotY: 0, zoom: 12 }, 7).zoom).toBe(7);
    expect(viewPose('drone', 0, NOW, 5).zoom).toBe(5);
  });

  it('looks down from 70 degrees for the Drone, and starts as the game does for Default', () => {
    const drone = viewPose('drone', 90, NOW, 7);
    expect(drone.zoom).toBe(7);
    expect(drone.rotY + drone.zoom * 4).toBe(70);
    expect(drone.rotY).toBeLessThanOrEqual(80 - drone.zoom * 4);
    expect(viewPose('default', 0, NOW, 7)).toEqual({ heading: Math.PI, rotY: -12, zoom: 6 });
  });
});

describe('nearestTurn', () => {
  const degrees = (d: number): number => (d * Math.PI) / 180;
  it('goes the short way round', () => {
    expect(nearestTurn(degrees(350), degrees(10))).toBeCloseTo(degrees(370), 10);
    expect(nearestTurn(degrees(10), degrees(350))).toBeCloseTo(degrees(-10), 10);
    expect(nearestTurn(degrees(725), degrees(0))).toBeCloseTo(degrees(720), 10);
    expect(nearestTurn(degrees(90), degrees(100))).toBeCloseTo(degrees(100), 10);
  });
});

describe('PoseEase', () => {
  it('swings to the pose in half a second and ends on it exactly', () => {
    const ease = new PoseEase();
    const to: CameraPose = { heading: 2, rotY: 10, zoom: 3 };
    ease.start(NOW, to);
    expect(ease.running).toBe(true);
    let last: CameraPose | null = null;
    let before = NOW.heading;
    for (let i = 0; i < SWING_STEPS; i++) {
      last = ease.step();
      expect(last).not.toBeNull();
      expect(last!.heading).toBeGreaterThan(before); // always toward it
      before = last!.heading;
    }
    expect(last).toEqual(to);
    expect(ease.running).toBe(false);
    expect(ease.step()).toBeNull();
  });

  it('turns the short way', () => {
    const ease = new PoseEase();
    ease.start({ ...NOW, heading: 0.1 }, { ...NOW, heading: Math.PI * 2 - 0.1 }, 4);
    const first = ease.step()!;
    expect(first.heading).toBeLessThan(0.1);
    expect(first.heading).toBeGreaterThan(-0.1);
  });

  it('gives way to a newer swing, and stops when cancelled', () => {
    const ease = new PoseEase();
    ease.start(NOW, { heading: 2, rotY: 0, zoom: 1 });
    ease.step();
    ease.start(NOW, { heading: 0.5, rotY: -12, zoom: 6 }, 1);
    expect(ease.step()).toEqual({ heading: 0.5, rotY: -12, zoom: 6 });
    ease.start(NOW, { heading: 2, rotY: 0, zoom: 1 });
    ease.cancel();
    expect(ease.running).toBe(false);
    expect(ease.step()).toBeNull();
  });
});
