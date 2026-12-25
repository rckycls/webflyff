// Every panel action by the name the page posts to (`POST /api/<name>`).

import type { ActionHandler } from '../adminServer';
import { ACCOUNT_ACTIONS } from './accounts';
import { BOT_ACTIONS } from './bots';
import { CHARACTER_ACTIONS } from './characters';
import { CODE_ACTIONS } from './codes';
import { EVENT_GM_ACTIONS } from './eventGm';
import { INVITE_ACTIONS } from './invites';
import { LOG_ACTIONS } from './log';
import { QUIZ_ACTIONS } from './quiz';
import { HEALTH_ACTIONS } from './health';
import { INSIGHT_ACTIONS } from './insights';
import { SEND_ACTIONS } from './sends';
import { TRAIL_ACTIONS } from './trail';
import { SERVER_ACTIONS } from './servers';
import { STATUS_ACTIONS } from './status';
import { VIP_ACTIONS } from './vip';

export const ADMIN_ACTIONS: Record<string, ActionHandler> = {
  ...ACCOUNT_ACTIONS,
  ...BOT_ACTIONS,
  ...CHARACTER_ACTIONS,
  ...CODE_ACTIONS,
  ...EVENT_GM_ACTIONS,
  ...INVITE_ACTIONS,
  ...LOG_ACTIONS,
  ...QUIZ_ACTIONS,
  ...SEND_ACTIONS,
  ...INSIGHT_ACTIONS,
  ...HEALTH_ACTIONS,
  ...TRAIL_ACTIONS,
  ...SERVER_ACTIONS,
  ...STATUS_ACTIONS,
  ...VIP_ACTIONS,
};
