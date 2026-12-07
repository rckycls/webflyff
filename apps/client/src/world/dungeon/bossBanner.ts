// custom (owner 2026-12-06, Dark Ivillis: "if the boss spawns, make a system message exclusive to you"): the big line in the
// middle of the screen when a boss of the run appears (DUNGEON_BOSS, 0x9A0C, sent only to the run's members inside it):
// "Dark Ivillis Guardian has appeared!" in the timer's look (style.css), for 3 s; a second boss's line takes the place of
// the first and its 3 s start again. The chat's line is the dungeon HUD's (dungeonHud.ts).

/** How long the line stays (ms). */
export const BOSS_BANNER_MS = 3000;

/** "Dark Ivillis Guardian has appeared!" */
export const bossLine = (name: string): string => `${name} has appeared!`;

export class BossBanner {
  readonly element: HTMLElement;
  private timer: number | undefined;

  constructor(private readonly doc: Document = document) {
    const element = doc.createElement('div');
    element.className = 'hud-dungeon-boss';
    element.setAttribute('role', 'status');
    element.hidden = true;
    this.element = element;
  }

  get isShown(): boolean {
    return !this.element.hidden;
  }

  /** The line, for 3 s (again from now when one is already shown). */
  show(text: string): void {
    this.stop();
    this.element.textContent = text;
    this.element.hidden = false;
    // the entrance plays again for a second boss (the class taken off and put back after a layout)
    this.element.classList.remove('is-entering');
    void this.element.offsetWidth;
    this.element.classList.add('is-entering');
    this.timer = (this.doc.defaultView ?? window).setTimeout(() => {
      this.timer = undefined;
      this.element.hidden = true;
      this.element.classList.remove('is-entering');
    }, BOSS_BANNER_MS);
  }

  dispose(): void {
    this.stop();
    this.element.remove();
  }

  private stop(): void {
    if (this.timer !== undefined) (this.doc.defaultView ?? window).clearTimeout(this.timer);
    this.timer = undefined;
  }
}
