import { describe, expect, it } from 'vitest';
import { RealPlayerClaims } from '../src/claims';
import { headlessHooks, leaveClaimedFocus } from '../src/hooks';
import type { BotParts } from '../src/hooks';

/** The parts the hooks read, as small fakes: only what each test looks at. */
function fakeParts() {
  const pressed: Array<[number, boolean]> = [];
  const walked: number[][] = [];
  const own = { hp: 30, maxHp: () => 100, mp: 5, maxMp: () => 10, fp: 1, maxFp: () => 2, inventory: new Map(), inventorySlots: [], skills: [], taskBar: undefined };
  const self = { objectId: 1, act: { isDie: () => false, isFlying: () => false, body: { pos: [0, 0, 0] }, clearDest: () => {} }, buffs: { list: () => [] } };
  const movers = new Map<number, unknown>([[1, self], [2, { objectId: 2, kind: 'player' }], [3, { objectId: 3, kind: 'monster', added: { index: 20 } }]]);
  const parts = {
    data: { movers: new Map(), skills: new Map(), itemProps: new Map() },
    worldId: () => 1,
    world: () => ({ self: () => self, movers, nowMs: () => 1234, groundItems: new Map([[9, {}]]), handItem: () => null, moverByPlayerId: () => undefined }),
    own: () => own,
    focus: () => ({ targetId: null, select: () => {} }),
    attack: () => ({ onMoverPressed: (id: number, _now: number, second: boolean) => pressed.push([id, second]), stop: () => {} }),
    ownMover: () => ({ walkTo: (_self: unknown, pos: number[]) => walked.push(pos) }),
    skillUse: () => undefined,
    itemUse: () => undefined,
    ground: () => undefined,
    now: () => 50,
  } as unknown as BotParts;
  return { parts, pressed, walked };
}

describe('headlessHooks', () => {
  it('a party (2026-11-24): its members in view, the partner a support looks after, its Resurrection', () => {
    const partner = { objectId: 2, hp: 1, maxHp: 2, pos: [0, 0, 0] as [number, number, number], dead: false, buffs: [] };
    const hooks = headlessHooks(fakeParts().parts, { partyIds: () => new Set([2]), partner: () => partner, resurrectSkill: () => 4 });
    expect([...hooks.partyIds()]).toEqual([2]);
    expect(hooks.partner(99)).toBe(partner);
    expect(hooks.resurrectSkill()).toBe(4);
    const plain = headlessHooks(fakeParts().parts);
    expect(plain.partyIds().size).toBe(0);
    expect(plain.partner(1)).toBeNull();
    expect(plain.resurrectSkill()).toBeNull();
  });

  it('has no weekly hours: no limit, nothing counted', () => {
    const hooks = headlessHooks(fakeParts().parts);
    expect(hooks.usageLeftMin()).toBeNull();
    expect(() => hooks.usageTick(60_000)).not.toThrow();
  });

  it('never loots: no pick, no item seen there', () => {
    const hooks = headlessHooks(fakeParts().parts);
    expect(hooks.pick(9)).toBe(false);
    expect(hooks.itemThere(9)).toBe(false);
  });

  it('engages a monster as a double click: a press, then the second press', () => {
    const { parts, pressed } = fakeParts();
    headlessHooks(parts).engage(3);
    expect(pressed).toEqual([[3, false], [3, true]]);
  });

  it('reads the gauges, the movers and the world from the parts', () => {
    const { parts, walked } = fakeParts();
    const hooks = headlessHooks(parts);
    expect(hooks.gauges()).toEqual({ hp: 30, maxHp: 100, mp: 5, maxMp: 10, fp: 1, maxFp: 2 });
    expect(hooks.isPlayer(2)).toBe(true);
    expect(hooks.isPlayer(3)).toBe(false);
    expect(hooks.worldId()).toBe(1);
    expect(hooks.now()).toBe(1234);
    expect(hooks.partyIds().size).toBe(0);
    hooks.walkTo([5, 0, 5]);
    expect(walked).toEqual([[5, 0, 5]]);
  });

  describe('a giant a real player fights', () => {
    /** The fakes, with a real player 2 who fights monster 3, and the bot's focus on 3. */
    function claimed() {
      const base = fakeParts();
      const stopped: string[] = [];
      const selected: Array<number | null> = [];
      let cleared = 0;
      const world = base.parts.world() as unknown as { self(): { act: { clearDest(): void } }; movers: Map<number, Record<string, unknown>> };
      world.self().act.clearDest = () => { cleared++; };
      world.movers.set(2, { objectId: 2, kind: 'player', name: 'Alice', dest: { targetId: 3 } });
      world.movers.set(3, { objectId: 3, kind: 'monster', name: '', hp: 1, maxHp: 1, flying: false, added: { index: 20, isPlayer: false, belligerence: 0 }, dest: { targetId: 2 }, act: { body: { pos: [0, 0, 0] }, isDie: () => false }, state: 0 });
      const parts = { ...base.parts, data: { ...base.parts.data, movers: new Map([[20, { killable: 1, rank: 4 }], [21, { killable: 1, rank: 0 }]]) }, world: () => world, attack: () => ({ stop: (why: string) => stopped.push(why) }), focus: () => ({ targetId: 3, select: (id: number | null) => selected.push(id) }) } as unknown as BotParts;
      world.movers.set(4, { ...world.movers.get(3)!, objectId: 4, added: { index: 21, isPlayer: false, belligerence: 0 } });
      return { parts, stopped, selected, cleared: () => cleared, monster: world.movers.get(3)!, normal: world.movers.get(4)! };
    }

    it('attackable false for a claimed giant, a pure predicate', () => {
      const c = claimed();
      const hooks = headlessHooks(c.parts, undefined, new RealPlayerClaims(() => false, () => 0));
      expect(hooks.attackable(c.monster as never)).toBe(false);
      expect(c.stopped).toEqual([]);
      expect(c.selected).toEqual([]);
      expect(headlessHooks(c.parts, undefined, new RealPlayerClaims(() => true, () => 0)).attackable(c.monster as never)).toBe(true);
    });

    it('a claimed normal monster stays attackable', () => {
      const c = claimed();
      const hooks = headlessHooks(c.parts, undefined, new RealPlayerClaims(() => false, () => 0));
      expect(hooks.attackable(c.normal as never)).toBe(true);
    });

    it('after the step, a claimed giant in focus is let go of; a bot-fought one or another focus is not', () => {
      const c = claimed();
      let letGo = 0;
      expect(leaveClaimedFocus(c.parts, new RealPlayerClaims(() => false, () => 0), () => letGo++)).toBe(true);
      expect(letGo).toBe(1);
      expect(leaveClaimedFocus(c.parts, new RealPlayerClaims(() => true, () => 0), () => letGo++)).toBe(false);
      expect(letGo).toBe(1);
    });
  });
});
