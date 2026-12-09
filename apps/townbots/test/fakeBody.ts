// A whole bot for the real controller (`BotController`), without a server: its body a few plain fields (where it
// stands, its world, its bag) and a world made of `clear` straight walks (a walk that is not clear does not move it).
// The clock is the test's (`vi.useFakeTimers`): the controller reads `Date.now()`.
import { vi } from 'vitest';
import type { InventoryItem, Vec3 } from '@flyffweb/protocol';
import { BotController } from '../src/controller';
import type { BotWorld } from '../src/controller';
import type { BotBody } from '../src/body';
import { BotNames } from '../src/names';
import { PlaceBook } from '../src/roles/places';
import { SpotBook } from '../src/roles/farm';
import type { Behaviour, BotSpec, ItemPlan, Region } from '../src/settings';

export interface RigOptions {
  at: Vec3;
  worldId: number;
  region: Region;
  /** Whether a straight walk from `a` to `b` gets there. */
  clear: (a: Vec3, b: Vec3) => boolean;
  spec?: Partial<BotSpec>;
  bag?: InventoryItem[];
  /** The shop list (`items.shop`) at its prices. */
  shop?: Array<{ itemId: number; price: number }>;
  /** 2026-12-09: more of the item settings (a vendor's stock lists, its play). */
  items?: Partial<ItemPlan>;
  /** 2026-12-09 (part 2): the behaviour settings (hunting with the Hunter). */
  behaviour?: Behaviour;
  /**
   * 2026-12-09 (part 2): a world the hunt sees (the bot alone, no monsters) and walks in, as the body's own mover; without
   * it the bot has no world (`world()` undefined), as before.
   */
  world?: boolean;
  /** 2026-12-09 (part 2): the region's parties (`BotWorld.parties`). */
  parties?: unknown;
}

export function controllerRig(o: RigOptions) {
  const pos: Vec3 = [...o.at] as Vec3;
  const walks: string[] = [];
  const floors: number[] = [];
  const used: number[] = [];
  const logs: string[] = [];
  /** 2026-12-09 (bot service): what the controller reported to the manager (`BotWorld.report`). */
  const reports: string[] = [];
  /** 2026-12-09: the shop packets the bot sent (open, register, close), as sent. */
  const vendor: Uint8Array[] = [];
  /** 2026-12-09 (part 2): its jumps. */
  let jumps = 0;
  /** 2026-12-10 (final review): its walks the World was not told of (`OwnMover.walkTo` with `send` false). */
  const unsent: string[] = [];
  const self = {
    objectId: 1, kind: 'player', isSelf: true, flying: false,
    act: { body: { pos, speed: 0.1, angle: 0 }, isDie: () => false, isFlying: () => false, state: 0, stateFlag: 0, motion: 0, clearDest: () => {}, report: () => ({}) },
    hp: 100, dest: null, name: 'Tester', buffs: { list: () => [] }, added: { player: { mode: 0, playerId: 1 } },
  };
  const world = o.world !== true ? undefined : {
    self: () => self, movers: new Map([[1, self]]), nowMs: () => Date.now(), handItem: () => null, moverByPlayerId: () => undefined,
  };
  const session = {
    sendHeavenTowerTeleport: (floor: number) => { floors.push(floor); },
    sendRevivalToLodestar: () => {},
    sendUseItem: (objectId: number) => { used.push(objectId); },
    sendChat: () => {},
    sendMotion: () => {},
    sendBehavior: () => {},
    sendVendor: (bytes: Uint8Array) => { vendor.push(bytes); },
  };
  const spec: BotSpec = {
    account: 'tester', password: '-', bankPin: '0000', name: 'Tester', home: 'home', group: 'veteran', level: 100, job: 7,
    look: { sex: 0, hair: 0, face: 0 }, renameSoon: false, rename: false, role: 'hunter', support: false, shout: false, ...o.spec,
  } as BotSpec;
  const inventory = new Map((o.bag ?? []).map((it) => [it.objectId, it]));
  const body = {
    spec, playing: true, session, putBacks: 0, data: { skills: new Map(), itemProps: new Map(), movers: new Map() },
    worldId: () => o.worldId,
    self: () => self,
    own: () => ({ gold: 1_000_000, inventory, equipmentObjectIds: [], level: spec.level, exp: 0, job: spec.job, skills: [], hp: 100, maxHp: () => 100,
      mp: 100, maxMp: () => 100, fp: 100, maxFp: () => 100 }),
    world: () => world,
    ownMover: () => (world === undefined ? undefined : {
      walkTo: (_self: unknown, to: Vec3, send = true) => { if (!send) unsent.push(to.join(',')); body.walkTo(to); },
    }),
    attack: () => undefined,
    skillUse: () => undefined,
    itemUse: () => undefined,
    ground: () => undefined,
    now: () => Date.now(),
    focus: () => undefined,
    step: (role?: () => void) => role?.(),
    walkTo: (to: Vec3) => {
      walks.push(to.join(','));
      if (o.clear(pos, to)) { pos[0] = to[0]; pos[1] = to[1]; pos[2] = to[2]; }
    },
    jump: () => { jumps++; },
    clockTick: () => 0n,
    nameOf: () => undefined,
    nameOfPlayer: () => undefined,
  } as unknown as BotBody;
  const places = new PlaceBook();
  const botWorld = {
    settings: { replies: ['-'], items: { gear: [], shop: o.shop ?? [], vendorStock: {}, potions: [], mpPotions: [], fpPotions: [], ...o.items },
      ...(o.behaviour === undefined ? {} : { behaviour: o.behaviour }) },
    region: o.region, botNames: new BotNames(), fighting: { allowed: true }, random: () => 0.5, log: (line: string) => logs.push(line),
    report: (account: string, kind: string, detail: string) => reports.push(`${account} ${kind}: ${detail}`),
    spots: new SpotBook(o.region.places?.spots ?? [], () => 0.5), places,
    town: { path: (_at: Vec3, target: Vec3) => [target] },
    parties: o.parties ?? { release: () => {} },
  } as unknown as BotWorld;
  const controller = new BotController(body, botWorld);
  /** Steps the controller every 200 ms for `ms`, or until `until` holds. */
  const run = (ms: number, until?: () => boolean): void => {
    for (let t = 0; t < ms && until?.() !== true; t += 200) {
      vi.advanceTimersByTime(200);
      controller.step();
    }
  };
  return { controller, self, pos, walks, unsent, floors, used, logs, reports, vendor, places, run, jumps: () => jumps };
}
