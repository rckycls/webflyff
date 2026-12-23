// custom (owner 2026-12-23): Arena 6v6's own skills: usable in a match only, by any job, one use for the whole team, which
// then waits for the cooldown together. The World has the rules (the outer repo's _Common/ArenaRules.h ARENA_SKILL and
// WORLDSERVER/ArenaMatch.h UseSkill; the times in Resource/Arena.lua); this draws a round button for each, by the AUTO
// button (style.css `.hud-arena-skills`): bright while it can be used, dim before the exit opens and while dead, with the
// sweep and the time left while the team waits. A press or its key uses it.
//
//   Scout (V)   every enemy on the team's Navigator for 3 seconds, wherever they are (hud/minimap.ts `setPings`)

import type { UiArt } from '../hud/art';
import { drawCooldown } from '../hud/cooldown';

/** ARENA_SKILL_SCOUT. */
export const SCOUT = 1;

interface SkillInfo {
  id: number;
  name: string;
  /** V15's own picture. */
  picture: string;
  /** Its key (`KeyboardEvent.code`), one V15 leaves free, and the letter shown. */
  code: string;
  letter: string;
  does: string;
  /** The line in the chat after the user's name. */
  said: string;
  /** Arena.lua's own cooldown, until the World says. */
  coolMs: number;
}

const SKILLS: readonly SkillInfo[] = [
  {
    id: SCOUT, name: 'Scout', picture: 'ui/skill_raghawkeye.png', code: 'KeyV', letter: 'V',
    does: 'shows your team every enemy on the map for a few seconds', said: 'every enemy is on the map.', coolMs: 180_000,
  },
];

export interface ArenaSkillsHost {
  /** Ask the World to use it. */
  use(skill: number): void;
  /** The task bar carries a shortcut: the keys wait, as its own do. */
  carrying(): boolean;
}

interface Drawn {
  info: SkillInfo;
  button: HTMLButtonElement;
  left: HTMLElement;
  coolMs: number;
  /** When the team may use it again, on the page's clock. */
  readyAt: number;
}

/** 2:59 from a minute up, 59 below it. */
function timeLeft(ms: number): string {
  const sec = Math.ceil(ms / 1000);
  return sec < 60 ? String(sec) : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

export class ArenaSkills {
  readonly element: HTMLElement;
  private readonly skills: Drawn[];

  constructor(art: UiArt, private readonly host: ArenaSkillsHost, private readonly doc: Document = document) {
    this.element = doc.createElement('div');
    this.element.className = 'hud-arena-skills';
    this.element.hidden = true;
    this.skills = SKILLS.map((info) => {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'arena-skill';
      button.dataset.skill = String(info.id);
      button.setAttribute('aria-label', info.name);
      const part = (className: string, text = ''): HTMLElement => {
        const span = doc.createElement('span');
        span.className = className;
        span.textContent = text;
        button.append(span);
        return span;
      };
      part('arena-skill-picture').style.backgroundImage = `url(${JSON.stringify(art.url(info.picture))})`;
      const left = part('arena-skill-left');
      part('arena-skill-key', info.letter).setAttribute('aria-hidden', 'true');
      const skill: Drawn = { info, button, left, coolMs: info.coolMs, readyAt: -Infinity };
      button.addEventListener('click', () => {
        this.use(skill);
        button.blur(); // Space jumps, not the button again
      });
      button.addEventListener('contextmenu', (event) => event.preventDefault());
      this.element.append(button);
      return skill;
    });
    this.view().addEventListener('keydown', this.onKeyDown);
  }

  /** The World's word on the team's cooldown. */
  set(id: number, leftMs: number, coolMs: number, now: number): void {
    const skill = this.skills.find((s) => s.info.id === id);
    if (skill === undefined) return;
    skill.coolMs = coolMs;
    skill.readyAt = now + leftMs;
  }

  /** What the chat says after the name of who used it; null for a skill this page does not know. */
  line(id: number): string | null {
    const info = SKILLS.find((s) => s.id === id);
    return info === undefined ? null : `used ${info.name}: ${info.said}`;
  }

  /** The match is over: the next one starts without a cooldown. */
  reset(): void {
    for (const skill of this.skills) skill.readyAt = -Infinity;
  }

  /** Each frame: `shown` in a match, `ready` while it is live and the player alive. */
  frame(now: number, shown: boolean, ready: boolean): void {
    if (this.element.hidden === shown) this.element.hidden = !shown;
    if (!shown) return;
    for (const { info, button, left, coolMs, readyAt } of this.skills) {
      const wait = Math.max(0, readyAt - now);
      const state = wait > 0 ? 'cooling' : ready ? 'ready' : 'waiting';
      const text = wait > 0 ? timeLeft(wait) : '';
      const title = `${info.name} (${info.letter}): ${info.does}. The whole team shares it: one use every ${timeLeft(coolMs)}.`;
      if (button.dataset.state !== state) button.dataset.state = state;
      if (left.textContent !== text) left.textContent = text;
      if (button.title !== title) button.title = title;
      drawCooldown(button, wait > 0 && coolMs > 0 ? 1 - Math.min(1, wait / coolMs) : null);
    }
  }

  dispose(): void {
    this.view().removeEventListener('keydown', this.onKeyDown);
    this.element.remove();
  }

  private use(skill: Drawn): void {
    if (!this.element.hidden && skill.button.dataset.state === 'ready') this.host.use(skill.info.id);
  }

  private view(): Window {
    return this.doc.defaultView ?? window;
  }

  /** The skills' keys, once a press; as the task bar's own, not with Ctrl, Alt or Meta, while typing or carrying. */
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || this.element.hidden) return;
    const target = event.target as { tagName?: string } | null;
    if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || this.host.carrying()) return;
    const skill = this.skills.find((s) => s.info.code === event.code);
    if (skill !== undefined) this.use(skill);
  };
}
