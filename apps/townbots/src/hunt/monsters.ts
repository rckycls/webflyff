// 2026-12-09 (bot service part 2; owner: "be better at hunting"): which monster each bot of a region is after, so two
// bots never go for the same monster or the same group of monsters (a player sees them share a field, not crowd a pack).
import type { Vec3 } from '@flyffweb/protocol';
import { groundDistance } from '@flyffweb/client/src/world/autoplay/targets';

/** Monsters this close to another bot's monster are its group (m). */
export const GROUP_M = 8;
/** A claim not refreshed for this long holds no more (a bot that froze or left without a word) (ms). */
export const CLAIM_MS = 60_000;

interface Claim { monsterId: number; at: Vec3; time: number }

export class MonsterBook {
  private readonly claims = new Map<string, Claim>();

  /** `bot` goes for `monsterId`, standing at `at` (a new claim replaces its last one; the same one refreshes it). */
  claim(bot: string, monsterId: number, at: Vec3, now: number): void {
    this.claims.set(bot, { monsterId, at, time: now });
  }

  release(bot: string): void {
    this.claims.delete(bot);
  }

  /** Whether another bot holds `monsterId`, or a monster within `GROUP_M` of `at`. */
  taken(bot: string, monsterId: number, at: Vec3, now: number): boolean {
    for (const [other, c] of this.claims) {
      if (other === bot) continue;
      if (now - c.time > CLAIM_MS) {
        this.claims.delete(other);
        continue;
      }
      if (c.monsterId === monsterId || groundDistance(c.at, at) <= GROUP_M) return true;
    }
    return false;
  }
}
