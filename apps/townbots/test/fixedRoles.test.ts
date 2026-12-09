import { describe, expect, it } from 'vitest';
import { FIXED_FALLBACK_MS, FIXED_ROLE, HUNT_FALLBACK_MS, HuntRecovery, StandRole, fallbackMs, VendorRelog, autoPlayWorlds, fixedDuration, homeItem, needsArrival, vendorBreakMs } from '../src/fixedRoles';

const MIN = 60_000;

describe('entry on foot', () => {
  it('controller with entry never uses the arrive Blinkwing', () => {
    const region = { world: 200, arriveItem: 5, entry: { walk: [[0, 0, 0]] as [number, number, number][] } };
    expect(needsArrival(region, 1, new Set([5]))).toBe('entry');
    expect(needsArrival(region, 200, new Set([5]))).toBe('here');
    expect(needsArrival({ world: 200, arriveItem: 5 }, 1, new Set([5]))).toBe('use');
    // in a world that is not the entry walk's: the old way (the Blinkwing if held, else stands still)
    expect(needsArrival(region, 203, new Set([5]))).toBe('use');
    expect(needsArrival(region, 203, new Set())).toBe('stuck');
  });
});

describe('autoPlayWorlds (2026-11-25, final review M2)', () => {
  it('a region reached on foot opens its own world to Auto Play (blocked for players in the mine); the others nothing', () => {
    const entry = { walk: [[0, 0, 0]] as [number, number, number][] };
    expect(autoPlayWorlds({ world: 200, entry })).toEqual([200]);
    expect(autoPlayWorlds({ world: 23, entry })).toEqual([23]);
    expect(autoPlayWorlds({ world: 1 })).toBeUndefined();
    expect(autoPlayWorlds({ world: 203 })).toBeUndefined();
  });
});

describe('fixed roles', () => {
  it('runs each fixed role as the role that does it', () => {
    expect(FIXED_ROLE).toEqual({ idle: 'afk', patrol: 'wandering', hunter: 'farming', vendor: 'shop', giants: 'giants' });
  });

  it('idles 10-25 minutes, patrols 20-60, hunts 1.5-4 hours (2026-12-02), keeps its shop open 20-40, then the same again', () => {
    expect(fixedDuration('idle', () => 0)).toBe(10 * MIN);
    expect(fixedDuration('idle', () => 0.999999)).toBeLessThan(25 * MIN + 1);
  });

  it("a hunter's run lasts runMin with behaviour (2026-12-09, part 2)", () => {
    expect(fixedDuration('hunter', () => 0.5, [30, 60])).toBe(45 * MIN);
    expect(fixedDuration('hunter', () => 0, [30, 60])).toBe(30 * MIN);
    // only a hunter's run
    expect(fixedDuration('idle', () => 0, [30, 60])).toBe(10 * MIN);
    expect(fixedDuration('patrol', () => 0)).toBe(20 * MIN);
    expect(fixedDuration('hunter', () => 0)).toBe(90 * MIN);
    expect(fixedDuration('hunter', () => 0.999999)).toBeLessThan(240 * MIN + 1);
    expect(fixedDuration('vendor', () => 0)).toBe(20 * MIN);
    expect(fixedDuration('vendor', () => 0.999999)).toBeLessThan(40 * MIN + 1);
  });

  it('waits five minutes when its role cannot start (every spot taken); a hunter or giants bot two (2026-12-02)', () => {
    expect(FIXED_FALLBACK_MS).toBe(5 * MIN);
    expect(HUNT_FALLBACK_MS).toBe(2 * MIN);
    expect(fallbackMs('hunter')).toBe(2 * MIN);
    expect(fallbackMs('giants')).toBe(2 * MIN);
    expect(fallbackMs('idle')).toBe(5 * MIN);
    expect(fallbackMs('vendor')).toBe(5 * MIN);
  });
});

describe('needsArrival', () => {
  it('a bot in another world than its region uses the region\'s Blinkwing when it holds one', () => {
    expect(needsArrival({ world: 203, arriveItem: 4811 }, 1, new Set([4811]))).toBe('use');
    expect(needsArrival({ world: 203, arriveItem: 4811 }, 1, new Set())).toBe('stuck');
    expect(needsArrival({ world: 203 }, 1, new Set([4811]))).toBe('stuck');
  });

  it('a bot in its region\'s world goes on', () => {
    expect(needsArrival({ world: 1, arriveItem: 4808 }, 1, new Set([4808]))).toBe('here');
  });
});

describe('TrapEscape (2026-11-24: a bot no walk gets out from)', () => {
  it("uses its town's Blinkwing at once, then at most every 10 minutes; without one it says so as often", async () => {
    const { TrapEscape } = await import('../src/fixedRoles');
    const escape = new TrapEscape();
    expect(escape.ask(0, true)).toBe('use');
    expect(escape.ask(5 * MIN, true)).toBe('wait');
    expect(escape.ask(10 * MIN, true)).toBe('use');
    expect(escape.ask(11 * MIN, false)).toBe('wait');
    expect(escape.ask(20 * MIN, false)).toBe('none');
    expect(escape.ask(21 * MIN, false)).toBe('wait');
  });
});

describe('HuntRecovery (2026-11-24)', () => {
  it('after two hunts in a row that farmed under a minute, the hunter goes home, and counts afresh', () => {
    const r = new HuntRecovery();
    expect(r.ended(10_000, false)).toBe('again');
    expect(r.ended(5_000, false)).toBe('home');
    expect(r.ended(5_000, false)).toBe('again');
    expect(r.ended(0, false)).toBe('home');
  });

  it('a good hunt or a death in between starts the count again', () => {
    const r = new HuntRecovery();
    expect(r.ended(0, false)).toBe('again');
    expect(r.ended(20 * MIN, false)).toBe('again');
    expect(r.ended(0, false)).toBe('again');
    expect(r.ended(0, true)).toBe('again');
    expect(r.ended(0, false)).toBe('again');
  });
});

describe('homeItem', () => {
  it("is the region's own town Blinkwing, else the one that brings it there", () => {
    expect(homeItem({ homeItem: 4806, arriveItem: undefined })).toBe(4806);
    expect(homeItem({ homeItem: undefined, arriveItem: 4811 })).toBe(4811);
    expect(homeItem({ homeItem: undefined, arriveItem: undefined })).toBeUndefined();
  });
});

describe('vendors (2026-11-24)', () => {
  it('closes its shop for a 30-90 s break ("brb") between two runs', () => {
    expect(vendorBreakMs(() => 0)).toBe(30_000);
    expect(vendorBreakMs(() => 0.999999)).toBeLessThan(90_001);
  });

  it('a sold-out vendor relogs for its restock, at most every 30 minutes (none in its first 30: it just logged in)', () => {
    const r = new VendorRelog(0);
    expect(r.soldOut(10 * MIN)).toBe('wait');
    expect(r.soldOut(31 * MIN)).toBe('relog');
    expect(r.soldOut(40 * MIN)).toBe('wait');
    expect(r.soldOut(62 * MIN)).toBe('relog');
  });

  it('a vendor that still sells relogs at a break once 6 hours passed since its last login (2026-11-24 review)', () => {
    const r = new VendorRelog(0);
    expect(r.atBreak(5 * 60 * MIN)).toBe(false);
    expect(r.atBreak(6 * 60 * MIN)).toBe(true);
    expect(r.atBreak(6 * 60 * MIN + 1)).toBe(false);
    expect(r.soldOut(6 * 60 * MIN + 10 * MIN)).toBe('wait');
  });

  it('StandRole: stands where it is for its time, then is done', () => {
    let t = 0;
    const role = new StandRole(() => t, 5_000);
    expect(role.tick()).toBe('running');
    t = 5_000;
    expect(role.tick()).toBe('done');
    expect(role.busy()).toBe(false);
  });
});

describe('fixedDuration giants', () => {
  it('hunts giants 1-3 hours', () => {
    expect(fixedDuration('giants', () => 0)).toBe(60 * MIN);
    expect(fixedDuration('giants', () => 0.999999)).toBeLessThan(180 * MIN + 1);
  });
});
