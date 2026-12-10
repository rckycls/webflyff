// 2026-12-09 (part 2): a valid made-up behaviour for the tests (the real one is private, deploy/townbots/behaviour.json).
import type { Behaviour } from '../src/settings';

export const BEHAVIOUR: Behaviour = {
  hunt: { potionAt: [40, 60], backOffAt: [20, 35], plainHits: [0.1, 0.4], areaSkills: [9001, 9002], gatherFrom: 50, gather: [3, 4], runMin: [20, 40], favourite: 0.5 },
  traits: { hopper: 0.3, hopsPerMin: [1, 6], breaksPerHour: [0.5, 2], social: [0.2, 0.8], pausesPerMin: [0.5, 1.5] },
  moods: [{ name: 'steady', weight: 1, breaks: 0.5, social: 1 }, { name: 'idle', weight: 3, breaks: 2, social: 0.5 }],
  habits: { stand: [1, 4], afk: [4, 12], sitBelow: 55, tripStops: [1, 2], npcSec: [5, 20], browseShops: [2, 3], browseSec: [4, 9], watchSec: [2, 6], emote: [20, 10] },
};

/** A fresh deep copy, to break in a test. */
export function behaviour(): Behaviour {
  return JSON.parse(JSON.stringify(BEHAVIOUR)) as Behaviour;
}
