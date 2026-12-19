// custom (owner 2026-12-19): the Cases window's spinning reel. Only for show: the World has rolled the prize already.

import type { CaseDetail, CasePrize } from '@flyffweb/protocol';

/** The strip's cells, the one it stops on, and how long it spins. */
export const REEL_LENGTH = 40;
export const REEL_AT = 34;
export const REEL_MS = 5000;

/** A strip of prizes with `won` where it stops; the others drawn by their tier's chance. */
export function reelStrip(detail: CaseDetail, won: CasePrize, rnd: () => number): CasePrize[] {
  const tiers = detail.weights.map((_, tier) => detail.prizes.filter((prize) => prize.tier === tier));
  const total = detail.weights.reduce((sum, weight, tier) => sum + (tiers[tier]!.length > 0 ? weight : 0), 0);
  const draw = (): CasePrize => {
    let at = rnd() * total;
    for (let tier = 0; tier < tiers.length; tier++) {
      const prizes = tiers[tier]!;
      if (prizes.length === 0) continue;
      at -= detail.weights[tier]!;
      if (at < 0) return prizes[Math.min(prizes.length - 1, Math.floor(rnd() * prizes.length))]!;
    }
    return won;
  };
  return Array.from({ length: REEL_LENGTH }, (_, i) => (i === REEL_AT ? won : draw()));
}
