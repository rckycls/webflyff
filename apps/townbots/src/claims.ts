// A monster a real player fights is theirs (owner, 2026-11-25: giant hunters "leave it"). Auto Play's own "others" check
// counts every player, bots included; this one counts only real players (a name no bot wears).
import type { TargetMover } from '@flyffweb/client/src/world/autoplay/targets';
import { OTHERS_HIT_MS } from '@flyffweb/client/src/world/autoplay/targets';

type Named = TargetMover & { readonly name?: string };

export class RealPlayerClaims {
  /** monster id -> attacker id -> when it hit */
  private readonly hits = new Map<number, Map<number, number>>();

  constructor(private readonly isBot: (name: string) => boolean, private readonly now: () => number) {}

  /** An attacker hit a monster (every hit seen; who is real is read when asked). */
  hit(attackerId: number, monsterId: number): void {
    let by = this.hits.get(monsterId);
    if (by === undefined) this.hits.set(monsterId, by = new Map());
    by.set(attackerId, this.now());
  }

  /** Whether a real player fights the monster: it targets it, the monster follows it, or it hit it in the last 10 s. */
  claimed(monster: TargetMover, movers: Iterable<TargetMover>): boolean {
    const real = new Map<number, Named>();
    for (const m of movers as Iterable<Named>) {
      if (m.kind === 'player' && !this.isBot(m.name ?? '')) real.set(m.objectId, m);
    }
    const followed = monster.dest?.targetId ?? null;
    if (followed !== null && real.has(followed)) return true;
    for (const p of real.values()) if (p.dest?.targetId === monster.objectId) return true;
    const by = this.hits.get(monster.objectId);
    if (by === undefined) return false;
    const now = this.now();
    for (const [attacker, at] of by) if (real.has(attacker) && now - at <= OTHERS_HIT_MS) return true;
    return false;
  }
}
