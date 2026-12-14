// custom (owner 2026-12-15, the dungeon grade): the share pictures of one run: made at the first press that needs one, kept
// while the grade's screen is up, so that a second press is at once. Who the members are and how they look is held from the
// moment the grade came (`GradePictureSource.hero`), so one who left meanwhile is still in the photo.

import type { DungeonGrade, DungeonGradeMember } from '@flyffweb/protocol';
import type { Hero } from '../render/heroPicture';
import { drawGradePicture, loadPictureFonts, pngOf } from './gradePicture';
import type { PictureKind } from './gradePicture';

/** What the world screen gives for the pictures. */
export interface GradePictureSource {
  /** The member drawn as a hero; null for one who was not in view. */
  hero(member: DungeonGradeMember): Promise<Hero | null>;
  /** The cave behind; null when it cannot be had. */
  cave(): Promise<CanvasImageSource | null>;
  /** A job's name. */
  jobName(job: number): string;
  /** For the console. */
  report(message: string): void;
}

/** At most this many stand in the party photo. */
const MOST_HEROES = 4;

export class GradePictures {
  private readonly pictures = new Map<PictureKind, Promise<Blob>>();
  private readonly heroes = new Map<number, Promise<Hero | null>>();
  private readonly date = new Date();

  constructor(readonly grade: DungeonGrade, private readonly ownPlayerId: number, private readonly source: GradePictureSource,
    private readonly doc: Document = document) {}

  /** The picture as a PNG. One that failed, or lacks something that could not be loaded, is made again at the next call. */
  picture(kind: PictureKind): Promise<Blob> {
    let made = this.pictures.get(kind);
    if (made === undefined) {
      made = this.make(kind);
      this.pictures.set(kind, made);
      made.catch(() => this.pictures.delete(kind));
    }
    return made;
  }

  private async make(kind: PictureKind): Promise<Blob> {
    const { members } = this.grade;
    const own = members.find((member) => member.playerId === this.ownPlayerId);
    const others = members.filter((member) => member !== own);
    let whole = true;
    const lacks = (what: string) => (error: unknown): null => {
      whole = false;
      this.source.report(`${what}: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    };
    const [cave] = await Promise.all([this.source.cave().catch(lacks('the cave')), loadPictureFonts(this.doc)]);
    // the own character is drawn last, in front; the heroes one by one: each takes the page's renderer for a moment
    const heroes: Hero[] = [];
    const shown = kind === 'solo' ? [] : others.slice(0, MOST_HEROES - (own === undefined ? 0 : 1));
    for (const member of own === undefined ? shown : [...shown, own]) {
      const hero = await this.hero(member).catch(lacks(member.name));
      if (hero !== null) heroes.push(hero);
    }
    if (!whole) this.pictures.delete(kind); // this one is shared, the next press tries again
    return pngOf(drawGradePicture({
      grade: this.grade, kind, heroes, cave, date: this.date,
      own: own === undefined ? { name: '', jobName: '', level: 0 } : { name: own.name, jobName: this.source.jobName(own.job), level: own.level },
    }, this.doc));
  }

  private hero(member: DungeonGradeMember): Promise<Hero | null> {
    let drawn = this.heroes.get(member.playerId);
    if (drawn === undefined) {
      drawn = this.source.hero(member);
      this.heroes.set(member.playerId, drawn);
      drawn.catch(() => this.heroes.delete(member.playerId));
    }
    return drawn;
  }
}
