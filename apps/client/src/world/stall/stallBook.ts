// custom (owner 2026-12-16, vendor-stall): what the World has said about stalls: the figures of the map the player is on
// and the own stall's state. The World sends a map's figures once, soon after a player comes to it, then each change.

import type { MyStall, StallFigure, StallMessage, WorldMessage } from '@flyffweb/protocol';

const TYPES: ReadonlySet<WorldMessage['type']> = new Set<StallMessage['type']>([
  'stallAdd', 'stallRemove', 'stallItems', 'stallMine', 'stallMessage', 'stallNews',
]);

export const isStallMessage = (message: WorldMessage): message is StallMessage => TYPES.has(message.type);

export class StallBook {
  private readonly figures = new Map<number, StallFigure>();
  private own: MyStall | null = null;
  /** An offer or a sale not yet looked at: the dot on My Stall. */
  news = false;

  apply(message: StallMessage): void {
    switch (message.type) {
      case 'stallAdd': this.figures.set(message.stall.stallId, message.stall); break;
      case 'stallRemove': this.figures.delete(message.stallId); break;
      case 'stallMine': this.own = message.mine; break;
      case 'stallNews': this.news = true; break;
    }
  }

  /** How many figures there are. */
  get count(): number {
    return this.figures.size;
  }

  stalls(): StallFigure[] {
    return [...this.figures.values()];
  }

  mine(): MyStall | null {
    return this.own;
  }

  /** My Stall was opened. */
  seen(): void {
    this.news = false;
  }

  /** A change of map: its figures go. The own state is not the map's. */
  clear(): void {
    this.figures.clear();
  }
}
