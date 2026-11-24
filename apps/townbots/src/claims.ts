// A monster a real player fights is theirs (owner, 2026-11-25: giant hunters "leave it"). Auto Play's own "others" check
// counts every player, bots included; this one counts only real players (a name no bot wears).
import type { TargetMover } from '@flyffweb/client/src/world/autoplay/targets';
import { OTHERS_HIT_MS } from '@flyffweb/client/src/world/autoplay/targets';

type Named = TargetMover & { readonly name?: string };

export class RealPlayerClaims {
  /** monster id -> attacker id -> when it hit; entries older than the window go */
  private readonly hits = new Map<number, Map<number, number>>();
  private sweptAt = 0;

  constructor(private readonly isBot: (name: string) => boolean, private readonly now: () => number) {}

  /** An attacker hit a monster (every hit seen; who is real is read when asked). */
  hit(attackerId: number, monsterId: number): void {
    const now = this.now();
    if (now - this.sweptAt > OTHERS_HIT_MS) this.sweep(now);
    let by = this.hits.get(monsterId);
    if (by === undefined) this.hits.set(monsterId, by = new Map());
    by.set(attackerId, now);
  }

  private sweep(now: number): void {
    this.sweptAt = now;
    for (const [monster, by] of this.hits) {
      for (const [attacker, at] of by) if (now - at > OTHERS_HIT_MS) by.delete(attacker);
      if (by.size === 0) this.hits.delete(monster);
    }
  }

  /**
   * Whether a real player fights the monster: it targets it, the monster follows it, or it hit it in the last 10 s.
   * One pass over the movers, no allocation: the cheap tests first, the name test only for a player that passes one.
   */
  claimed(monster: TargetMover, movers: Iterable<TargetMover>): boolean {
    const followed = monster.dest?.targetId ?? null;
    const by = this.hits.get(monster.objectId);
    const now = this.now();
    for (const m of movers as Iterable<Named>) {
      if (m.kind !== 'player') continue;
      const hitRecently = by !== undefined && now - (by.get(m.objectId) ?? -Infinity) <= OTHERS_HIT_MS;
      if ((m.dest?.targetId === monster.objectId || m.objectId === followed || hitRecently) && !this.isBot(m.name ?? '')) return true;
    }
    return false;
  }
}
