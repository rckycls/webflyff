// custom (owner 2026-12-07): Advance Assist 2 (docs/2026-12-07-advance-assist-2.md). The Assist's task bar entries: the
// client's own applet ids (applets.ts, `AppId.ASSIST_*`), one per quick button of the window.

import type { AssistQuick } from '../../assist/advanceAssist';
import { AppId } from '../applets';

export const ASSIST_APPLET: Readonly<Record<AssistQuick, number>> = {
  skill1: AppId.ASSIST_SKILL1,
  skill2: AppId.ASSIST_SKILL2,
  skill3: AppId.ASSIST_SKILL3,
  rebuff: AppId.ASSIST_REBUFF,
  heal: AppId.ASSIST_HEAL,
  resurrect: AppId.ASSIST_RESURRECT,
  follow: AppId.ASSIST_FOLLOW,
  summon: AppId.ASSIST_SUMMON,
};

const BY_ID: ReadonlyMap<number, AssistQuick> = new Map(
  (Object.entries(ASSIST_APPLET) as Array<[AssistQuick, number]>).map(([quick, id]) => [id, quick]),
);

/** The quick button an applet id stands for, or null for any other applet. */
export function assistQuickOf(id: number): AssistQuick | null {
  return BY_ID.get(id) ?? null;
}
