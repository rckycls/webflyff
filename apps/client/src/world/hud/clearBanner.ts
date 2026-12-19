// custom (owner 2026-12-17): the box in the lower middle of the screen when a party clears a dungeon with the grade S, SS or
// SSS: a black, see-through ground and the line "Ann and Bo cleared Dark Ivillis (Hard) with the grade SSS in 12:34" with the
// names, the dungeon and the grade highlighted. It stays 8 s; a notice that comes meanwhile waits its turn.
import { caseMark, clock, itemWords, nameList, placeName, type CaseNotice, type ClearNotice } from './clearNotice';

/** One notice as the box draws it: its colour, its mark, and the line (plain words, or [class, highlighted words]). */
interface Banner { grade: string; mark: string; parts: Array<string | [string, string]> }

/** How long a notice stays (ms). */
export const CLEAR_BANNER_MS = 8000;

export class ClearBanner {
  readonly element: HTMLElement;
  private readonly queue: Banner[] = [];
  private timer: number | undefined;

  constructor(private readonly doc: Document = document) {
    const element = doc.createElement('div');
    element.className = 'hud-clear-banner';
    element.setAttribute('role', 'status');
    element.hidden = true;
    this.element = element;
  }

  get isShown(): boolean {
    return !this.element.hidden;
  }

  /** The notice now, or after those before it. */
  show(notice: ClearNotice): void {
    this.add({ grade: notice.grade, mark: '\u2605', parts: [
      ['names', nameList(notice.names)], ' cleared ', ['place', placeName(notice)], ' with the grade ',
      ['grade', notice.grade.toUpperCase()], ` in ${clock(notice.seconds)}`] });
  }

  /** custom (owner 2026-12-19): a Mythical or Legendary case prize, in the same box. */
  showCase(notice: CaseNotice, itemName: string): void {
    this.add({ grade: notice.tier, mark: caseMark(notice.tier), parts: [
      ['names', notice.player], ' won ', ['grade', notice.tier.toUpperCase()], ' ',
      ['item', itemWords(itemName, notice.count, notice.upgrade)], ' from the ', ['place', notice.caseName]] });
  }

  private add(banner: Banner): void {
    if (this.isShown) { if (this.queue.length < 10) this.queue.push(banner); return; }
    this.draw(banner);
  }

  dispose(): void {
    if (this.timer !== undefined) (this.doc.defaultView ?? window).clearTimeout(this.timer);
    this.timer = undefined;
    this.queue.length = 0;
    this.element.remove();
  }

  private span(className: string, text: string): HTMLElement {
    const span = this.doc.createElement('span');
    span.className = className;
    span.textContent = text;
    return span;
  }

  private draw(banner: Banner): void {
    const line = this.doc.createElement('div');
    line.className = 'hud-clear-banner-line';
    line.append(...banner.parts.map((part) => (typeof part === 'string' ? part : this.span(`hud-clear-banner-${part[0]}`, part[1]))));
    const star = this.span('hud-clear-banner-star', banner.mark);
    this.element.replaceChildren(star, line);
    this.element.dataset.grade = banner.grade;
    this.element.hidden = false;
    this.element.classList.remove('is-entering');
    void this.element.offsetWidth;
    this.element.classList.add('is-entering');
    this.timer = (this.doc.defaultView ?? window).setTimeout(() => {
      this.timer = undefined;
      this.element.hidden = true;
      this.element.classList.remove('is-entering');
      const next = this.queue.shift();
      if (next !== undefined) this.draw(next);
    }, CLEAR_BANNER_MS);
  }
}
