// @vitest-environment jsdom
// custom (owner 2026-12-15, the dungeon grade): who is in the share picture and when it is made (world/dungeon/gradePictures.ts).
// The drawing itself is looked at in e2e/dungeonGrade.spec.ts: jsdom has no canvas.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DungeonGrade, DungeonGradeMember } from '@flyffweb/protocol';
import type { PictureParts } from '../src/world/dungeon/gradePicture';
import type { Hero } from '../src/world/render/heroPicture';

const drawn: PictureParts[] = [];
let write: () => Promise<Blob>;
vi.mock('../src/world/dungeon/gradePicture', () => ({
  loadPictureFonts: async () => undefined,
  drawGradePicture: (parts: PictureParts) => { drawn.push(parts); return {}; },
  pngOf: () => write(),
}));
const { GradePictures } = await import('../src/world/dungeon/gradePictures');

const OWN = 500;
const member = (playerId: number): DungeonGradeMember => ({ playerId, name: `P${playerId}`, job: 7, level: 100 + (playerId % 100) });
const gradeOf = (...ids: number[]): DungeonGrade => ({
  grade: 'S', seconds: 60, deaths: 0, worldId: 245, dungeon: 'Dark Ivillis', difficulty: 0, difficultyName: 'Easy', members: ids.map(member),
});
function make(ids: number[], hero: (one: DungeonGradeMember) => Promise<Hero | null>) {
  const asked: number[] = [], reports: string[] = [];
  const pictures = new GradePictures(gradeOf(...ids), OWN, {
    hero: (one) => { asked.push(one.playerId); return hero(one); }, cave: async () => null,
    jobName: (job) => `job ${job}`, report: (message) => reports.push(message),
  });
  return { pictures, asked, reports };
}
/** A hero that says who it is in `unit`. */
const heroOf = async (one: DungeonGradeMember): Promise<Hero> => ({ canvas: document.createElement('canvas'), footX: 0, footY: 0, unit: one.playerId });
const unitsOf = (parts: PictureParts | undefined) => parts?.heroes.map((hero) => hero.unit);

beforeEach(() => {
  drawn.length = 0;
  write = async () => new Blob(['png']);
});

describe('GradePictures (custom, owner 2026-12-15)', () => {
  it('the party photo has at most four, the own character in front (last); Just me has it alone', async () => {
    const { pictures, asked } = make([501, OWN, 502, 503, 504, 505], heroOf);
    await pictures.picture('party');
    expect(unitsOf(drawn[0])).toEqual([501, 502, 503, OWN]);
    await pictures.picture('solo');
    expect(unitsOf(drawn[1])).toEqual([OWN]);
    expect(drawn[1]!.own).toEqual({ name: 'P500', jobName: 'job 7', level: 100 });
    expect(asked).toEqual([501, 502, 503, OWN]); // each hero is drawn once
  });

  it('a second press gets the picture of the first; one that failed is made again', async () => {
    const { pictures } = make([OWN], heroOf);
    write = async () => { throw new Error('no memory'); };
    await expect(pictures.picture('solo')).rejects.toThrow('no memory');
    write = async () => new Blob(['png']);
    const first = await pictures.picture('solo');
    expect(await pictures.picture('solo')).toBe(first);
    expect(drawn).toHaveLength(2);
  });

  it('a member out of view is left out; one that could not be loaded is too, until the next press', async () => {
    let model = false;
    const { pictures, asked, reports } = make([OWN, 501, 502], async (one) => {
      if (one.playerId === 501) return null;
      if (one.playerId === 502 && !model) throw new Error('no model');
      return heroOf(one);
    });
    await pictures.picture('party');
    expect(unitsOf(drawn[0])).toEqual([OWN]);
    expect(reports).toEqual(['P502: no model']);
    model = true;
    const whole = await pictures.picture('party');
    expect(unitsOf(drawn[1])).toEqual([502, OWN]);
    expect(asked).toEqual([501, 502, OWN, 502]); // the others are not drawn again
    expect(await pictures.picture('party')).toBe(whole);
  });
});
