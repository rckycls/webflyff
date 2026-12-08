// custom (owner 2026-12-09, "instead of saying "5 uses a day" just saying "Uses left: 5""): the bag's Sort and Penya -> Perin
// buttons name the uses left today, as the World counts them (protocol world/vipBag.ts `vipBagUses`, sent at the join and
// after each press). Until the World has said (a World without the patch), the buttons name no count. When the World's day
// turns (its `resetSec`), a counted button has the VIP level's uses a day again; a button with no limit keeps none.
import { vipBagDailyUses } from '@flyffweb/protocol';
import type { VipBagUsesMessage } from '@flyffweb/protocol';

export type VipBagButton = 'sort' | 'perin';

export class VipBagUsesLeft {
  private told: { sort: number | null; perin: number | null } | null = null;
  private newDayAt = Infinity;

  set(message: VipBagUsesMessage, nowMs: number): void {
    this.told = { sort: message.sort, perin: message.perin };
    this.newDayAt = message.resetSec > 0 ? nowMs + message.resetSec * 1000 : Infinity;
  }

  /** The button's uses left today: a count, null for no limit, undefined while the World has not said. */
  left(button: VipBagButton, vipLevel: number, nowMs: number): number | null | undefined {
    if (this.told === null) return undefined;
    const told = this.told[button];
    if (told !== null && nowMs >= this.newDayAt) return vipBagDailyUses(vipLevel);
    return told;
  }
}

/** "Sort the bag (Uses left: 3)", "(Uses left: unlimited)" with no limit, the name alone while the count is not known. */
export function vipToolLabel(name: string, left: number | null | undefined): string {
  if (left === undefined) return name;
  return `${name} (Uses left: ${left === null ? 'unlimited' : left})`;
}
