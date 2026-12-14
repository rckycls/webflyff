import { QS_END, type OwnQuest } from '@flyffweb/protocol';
import type { WebQuest, WebQuestItem } from '@flyffweb/formats';
import { isEndQuestCondition, petTermsMet, type QuestCatalog, type QuestOwner } from './questRules';

export type QuestMarker = 'available' | 'future' | 'inProgress' | 'ready';
interface QuestLink { quest: WebQuest; item: number }

/** A kept marker is worked out again after this long at the latest (what the stamp does not see: a skill's level). */
export const MARKER_MAX_AGE_MS = 2000;

/**
 * 2026-12-12 (lag batch 1): the NPCs' markers kept between frames. Working them out walks every quest of the NPC and the
 * character's lists and items; each frame did that for every NPC. Now only when the stamp changes (what the markers are
 * worked out from: the own state's object, its bag, quest and pet revisions, level, job, penya and EXP, and the index).
 */
export class QuestMarkerCache {
  private readonly markers = new Map<string, QuestMarker | null>();
  private stamp: readonly unknown[] = [];
  private since = 0;

  /** Starts a frame: forgets the markers when `stamp` differs from the last frame's, or they are old. */
  frame(now: number, ...stamp: unknown[]): void {
    if (now - this.since < MARKER_MAX_AGE_MS && stamp.length === this.stamp.length && stamp.every((value, i) => value === this.stamp[i])) return;
    this.stamp = stamp;
    this.since = now;
    this.markers.clear();
  }

  get(characterKey: string, work: (characterKey: string) => QuestMarker | null): QuestMarker | null {
    let marker = this.markers.get(characterKey);
    if (marker === undefined) {
      marker = work(characterKey);
      this.markers.set(characterKey, marker);
    }
    return marker;
  }
}

/** Indexes quest giver and hand-in NPCs once, then derives the v15 head marker for the current character. */
export class QuestMarkerIndex {
  private readonly sources = new Map<string, QuestLink[]>();
  private readonly destinations = new Map<string, QuestLink[]>();

  constructor(catalog: QuestCatalog) {
    for (const quest of catalog.values()) {
      if (quest.npc) this.add(this.sources, quest.npc, quest, 0);
      for (const giver of quest.givers ?? []) this.add(this.sources, giver.npc, quest, giver.item);
      if (quest.endNpc) this.add(this.destinations, quest.endNpc, quest, 0);
      for (const receiver of quest.endNpcs ?? []) this.add(this.destinations, receiver.npc, quest, receiver.item);
    }
  }

  forNpc(
    characterKey: string,
    current: ReadonlyMap<number, OwnQuest>,
    completed: readonly number[],
    owner: QuestOwner | undefined,
  ): QuestMarker | null {
    if (!characterKey || owner === undefined) return null;
    const key = characterKey.toLowerCase();
    const sources = this.sources.get(key) ?? [];
    const destinations = this.destinations.get(key) ?? [];
    let result: QuestMarker | null = null;
    for (const { quest: prop, item } of sources) {
      const active = current.get(prop.id);
      const done = completed.includes(prop.id);
      if (item !== 0 && owner.itemCount(item) === 0) continue;
      if (active === undefined && !done) {
        if (beginAllowed(prop, owner, current, completed, false)) result = 'available';
        else if (result !== 'available' && beginAllowed(prop, owner, current, completed, true)) result = 'future';
      } else if (active !== undefined && !done && active.state !== QS_END && result !== 'available') {
        result = 'inProgress';
      }
    }
    for (const { quest: prop, item } of destinations) {
      const active = current.get(prop.id);
      if (active === undefined || completed.includes(prop.id) || active.state === QS_END || (item !== 0 && owner.itemCount(item) === 0)) continue;
      if (isEndQuestCondition(active, prop, owner)) result = 'ready';
      else if (result !== 'ready' && result !== 'available') result = 'inProgress';
    }
    return result;
  }

  private add(index: Map<string, QuestLink[]>, key: string, quest: WebQuest, item: number): void {
    const name = key.toLowerCase();
    const list = index.get(name) ?? [];
    list.push({ quest, item });
    index.set(name, list);
  }
}

function beginAllowed(
  quest: WebQuest,
  owner: QuestOwner,
  current: ReadonlyMap<number, OwnQuest>,
  completed: readonly number[],
  future: boolean,
): boolean {
  if (quest.beginUnsupported || (quest.jobs?.length && !quest.jobs.includes(owner.job))) return false;
  if (quest.beginSex !== undefined && quest.beginSex !== -1 && quest.beginSex !== owner.sex) return false;
  if ((quest.beginGold ?? 0) > owner.gold) return false;
  if (quest.beginSkill !== undefined && owner.skillLevel(quest.beginSkill[0]) < quest.beginSkill[1]) return false;
  // 2026-11-09 (pets R3): the summoned raised pet's EXP percent and level (Mover.cpp:9956-9970, :10323-10337)
  if (!petTermsMet(owner.pet, quest.beginPetExp, quest.beginPetLevel)) return false;
  if (quest.beginPrevious !== undefined && !quest.beginPrevious.quests.every((id) => {
    const active = current.has(id), done = completed.includes(id);
    switch (quest.beginPrevious!.type) {
      case 0: return active || done;
      case 1: return !active && done;
      case 2: return active && !done;
      default: return false;
    }
  })) return false;
  for (const item of quest.beginItems ?? []) if (applies(item, owner) && owner.itemCount(item.item) < item.count) return false;
  for (const item of quest.beginNotItems ?? []) if (applies(item, owner) && owner.itemCount(item.item) >= item.count) return false;

  const min = quest.levelMin ?? 0;
  const max = quest.levelMax ?? 0;
  if (future) return min > owner.level && owner.level + 5 >= min;
  return min === 0 || (owner.level >= min && owner.level <= max);
}

function applies(item: WebQuestItem, owner: QuestOwner): boolean {
  if (item.sex !== -1 && item.sex !== owner.sex) return false;
  if (item.jobOrItem === -1) return true;
  if (item.type === 0) return item.jobOrItem === owner.job;
  return owner.itemCount(item.jobOrItem) > 0;
}
