// custom (owner 2026-12-19): item times and effects the server's Resource changed and the client packs don't have, so the
// tooltip, the item time window and the client's own figures show the server's. The Scroll of Velocity lasts 30 minutes
// (Resource/propItem.txt dwCircleTime 1800, V15: 180 s). The FLY, FOR and FUN letter-card buffs last 1 hour: +30 speed,
// +500 defense, +600 attack (V15: +15, +150, +200).

import type { WebItemProp } from '@flyffweb/formats';

/** Item id (`Resource/defineItem.h`) to what the server's row says instead. */
const CHANGED: ReadonlyMap<number, { circleTime?: number; skillTime?: number; adj?: number; description?: string }> = new Map([
  [10432, { circleTime: 1800 }], // II_SYS_SYS_SCR_VELOCIJUMP
  [26666, { skillTime: 3_600_000, adj: 30, description: 'Increases your movement speed by 30% for 1 hour.' }], // FLY
  [26667, { skillTime: 3_600_000, adj: 500, description: 'Increases your Defense Power by 500 for 1 hour.' }], // FOR
  [26668, { skillTime: 3_600_000, adj: 600, description: 'Increases your Attack Power by 600 for 1 hour.' }], // FUN
]);

export function withCustomItemTime(prop: WebItemProp): WebItemProp {
  const changed = CHANGED.get(prop.id);
  if (changed === undefined) return prop;
  const { adj, ...fields } = changed;
  return { ...prop, ...fields, ...(adj === undefined ? {} : { adjParams: [adj, ...prop.adjParams.slice(1)] as WebItemProp['adjParams'] }) };
}
