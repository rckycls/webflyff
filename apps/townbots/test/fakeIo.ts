// A bot's world as the roles see it, made of plain fields a test sets: no server, no rules steps.
import type { InventoryItem, Vec3 } from '@flyffweb/protocol';
import type { HabitKind } from '../src/habits/book';
import { PlaceBook } from '../src/roles/places';
import type { FarmControl, RoleIo } from '../src/roles/types';
import type { Role } from '../src/settings';

export interface FakeIo extends RoleIo {
  t: number;
  pos: Vec3;
  isDead: boolean;
  isCombat: boolean;
  /** The region's held places: this bot is `me` in it. */
  places: PlaceBook;
  dest: Vec3 | null;
  items: Map<number, InventoryItem>;
  calls: string[];
  dropped: Role[];
  playersNear: boolean;
  /** Walks arrive at once unless `stuck`. */
  stuck: boolean;
  /** How often the World put the bot back (SETPOS) so far. */
  putBackCount: number;
  logs: string[];
  /** How often a town walk said the bot is trapped. */
  trappedCount: number;
  /** What `moveInfo` says. */
  moveText: string;
  /** 2026-12-09 (part 2): the habit book's word on an ask (yes unless set), the asks, and the answers held back (`habitLater`). */
  habitOk: (habit: HabitKind, at: Vec3) => boolean;
  habitLater: boolean;
  asks: Array<{ t: number; habit: HabitKind; at: Vec3; holdMs: number }>;
  answers: Array<(ok: boolean) => void>;
  /** Its HP ratio (1 unless set). */
  hp: number;
  /** 2026-12-09 (part 2): a real player's fight near the bot (`fightNear`), none unless set. */
  fight: Vec3 | undefined;
  /** 2026-12-10 (final review): whether it sits, and whether a sit or a stand-up is refused (hurt, attacking). */
  isSitting: boolean;
  sitRefused: boolean;
}

export function fakeIo(random: () => number = () => 0.5): FakeIo {
  const io: FakeIo = {
    t: 0, pos: [0, 0, 0], isDead: false, isCombat: false, places: new PlaceBook(), dest: null, items: new Map(), calls: [], dropped: [],
    playersNear: false, stuck: false, putBackCount: 0, logs: [], trappedCount: 0, moveText: 'run 0.100',
    habitOk: () => true, habitLater: false, asks: [], answers: [], hp: 1, fight: undefined, isSitting: false, sitRefused: false,
    now: () => io.t,
    random,
    position: () => io.pos,
    worldId: () => 1,
    dead: () => io.isDead,
    hpRatio: () => io.hp,
    walkTo: (pos) => {
      io.calls.push(`walk ${pos.join(',')}`);
      io.dest = pos;
      if (!io.stuck) io.pos = [...pos] as Vec3;
    },
    pathTo: (target) => [target],
    pickPlace: (candidates) => { io.calls.push('pick'); return io.places.take('me', candidates, random); },
    combatStance: () => { if (!io.isCombat) { io.calls.push('combat'); io.isCombat = true; } },
    peaceStance: () => { if (io.isCombat) { io.calls.push('peace'); io.isCombat = false; } },
    motion: (id) => io.calls.push(`motion ${id}`),
    sitting: () => io.isSitting,
    sit: (down) => {
      if (io.sitRefused || io.isSitting === down) return false;
      io.calls.push(down ? 'sit' : 'stand');
      io.isSitting = down;
      return true;
    },
    revive: () => io.calls.push('revive'),
    bag: () => io.items,
    sendUpgrade: (item, material) => io.calls.push(`upgrade ${item} ${material}`),
    vendorOpen: (title) => io.calls.push(`open ${title}`),
    vendorRegister: (slot, objectId, count, cost) => io.calls.push(`register ${slot} ${objectId} ${count} ${cost}`),
    vendorClose: () => io.calls.push('close'),
    playersFightingNear: () => io.playersNear,
    onDrop: (role) => io.dropped.push(role),
    putBacks: () => io.putBackCount,
    trapped: () => { io.trappedCount++; },
    moveInfo: () => io.moveText,
    jump: () => { io.calls.push('jump'); },
    react: (kind) => { io.calls.push(`react ${kind}`); },
    log: (line) => io.logs.push(line),
    habit: (habit, at, holdMs, answer) => {
      io.calls.push(`habit ${habit}`);
      io.asks.push({ t: io.t, habit, at, holdMs });
      if (io.habitLater) io.answers.push(answer);
      else answer(io.habitOk(habit, at));
    },
    habitDone: () => { io.calls.push('habitDone'); },
    fightNear: (range) => { io.calls.push(`fightNear ${range}`); return io.fight; },
  };
  return io;
}

export function item(objectId: number, itemId: number, count = 1, upgrade = 0): InventoryItem {
  return { objectId, itemId, count, abilityOption: upgrade } as unknown as InventoryItem;
}

/** Auto Play as the farm role drives it: started with some settings, then running until told to stop. */
export function fakeFarm(): FarmControl & { started: unknown[]; stops: string[]; steps: number; isSeeking: boolean; isFighting: boolean; bigKills: number } {
  const farm = {
    farm: 'off' as 'off' | 'running' | 'stopped',
    started: [] as unknown[], stops: [] as string[], steps: 0, isSeeking: false, isFighting: false, bigKills: 0,
    takeBigKills() { const n = farm.bigKills; farm.bigKills = 0; return n; },
    start(settings: unknown) { farm.started.push(settings); farm.farm = 'running'; return true; },
    step() { farm.steps++; },
    stop(reason: string) { farm.stops.push(reason); farm.farm = 'stopped'; },
    fighting: () => farm.isFighting,
    seeking: () => farm.isSeeking,
  };
  return farm;
}
