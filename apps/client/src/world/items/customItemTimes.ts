// custom (owner 2026-12-19): item times the server's Resource changed and the client packs don't have, so the tooltip and
// the item time window show the server's. The Scroll of Velocity lasts 30 minutes (Resource/propItem.txt dwCircleTime
// 1800, V15: 180 s).

import type { WebItemProp } from '@flyffweb/formats';

/** Item id (`Resource/defineItem.h`) to its `dwCircleTime` in seconds: II_SYS_SYS_SCR_VELOCIJUMP. */
const CIRCLE_TIMES: ReadonlyMap<number, number> = new Map([[10432, 1800]]);

export function withCustomItemTime(prop: WebItemProp): WebItemProp {
  const circleTime = CIRCLE_TIMES.get(prop.id);
  return circleTime === undefined ? prop : { ...prop, circleTime };
}
