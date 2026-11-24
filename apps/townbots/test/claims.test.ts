import { describe, expect, it } from 'vitest';
import { RealPlayerClaims } from '../src/claims';
import type { TargetMover } from '@flyffweb/client/src/world/autoplay/targets';

type M = TargetMover & { name: string };
const mover = (objectId: number, kind: M['kind'], name = '', targetId: number | null = null): M => ({
  objectId, kind, name, hp: 10, maxHp: 10, flying: false, dest: { targetId }, act: { body: { pos: [0, 0, 0] } },
});
const bots = new Set(['robo']);
const isBot = (name: string) => bots.has(name.toLowerCase());

describe('RealPlayerClaims', () => {
  it('real player targeting the giant claims it', () => {
    const giant = mover(10, 'monster');
    const claims = new RealPlayerClaims(isBot, () => 0);
    expect(claims.claimed(giant, [giant, mover(2, 'player', 'Alice', 10)])).toBe(true);
    expect(claims.claimed(giant, [giant, mover(2, 'player', 'Alice', 99)])).toBe(false);
  });

  it('giant targeting a real player is claimed', () => {
    const giant = mover(10, 'monster', '', 2);
    const claims = new RealPlayerClaims(isBot, () => 0);
    expect(claims.claimed(giant, [giant, mover(2, 'player', 'Alice')])).toBe(true);
    expect(claims.claimed(giant, [giant, mover(2, 'monster')])).toBe(false);
  });

  it('a hit 9 s ago claims, 11 s ago does not', () => {
    let now = 1_000;
    const giant = mover(10, 'monster');
    const all = [giant, mover(2, 'player', 'Alice')];
    const claims = new RealPlayerClaims(isBot, () => now);
    claims.hit(2, 10);
    now = 10_000;
    expect(claims.claimed(giant, all)).toBe(true);
    now = 12_000;
    expect(claims.claimed(giant, all)).toBe(false);
  });

  it('a bot (BotNames) never claims', () => {
    const giant = mover(10, 'monster');
    const all = [giant, mover(3, 'player', 'ROBO', 10)];
    const claims = new RealPlayerClaims(isBot, () => 0);
    claims.hit(3, 10);
    expect(claims.claimed(giant, all)).toBe(false);
    expect(claims.claimed(mover(11, 'monster', '', 3), all)).toBe(false);
  });
});
