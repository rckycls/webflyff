// custom (owner 2026-12-15, the dungeon grade): the end of a graded run, over the game with no window behind it: "Dungeon
// cleared", the grade's letters slamming in with rays and sparkles, the run's line, the four chests (chestBoard.ts, as in the
// chest window) and the icons to share the run's picture (gradeShare.ts).
//
//   show(grade)   DUNGEON_GRADE; the chest offer comes right behind it
//   offer/result  DUNGEON_CHEST, shown here while the screen is up
//   the icons     Facebook, X, Download; with a party, Party (first) and Just me choose the picture
//   close()       the X, or the run left. It does not close by itself. A pick not made yet goes to the chest window (`onWaiting`)
//
// Only the chests, the icons and the X take presses: everything else lets them through to the game. A phone held sideways has
// the letters on the left half and the rest on the right one (style.css).

import type { DungeonChestPeekState, DungeonChestResult, DungeonGrade } from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { ChestBoard } from './chestBoard';
import { drawGradeGlow, drawGradeLetter, drawRays, drawSparkles, gradeLayout, GRADE_STYLE } from './gradeArt';
import { pictureFileName, postText, runTime } from './gradePicture';
import type { PictureKind } from './gradePicture';
import { SHARE_LINE, browserShareEnv, shareGrade } from './gradeShare';
import type { ShareEnv, ShareTarget } from './gradeShare';

/** The letters' em on their canvases, in pixels, and the room around them for the glow, in ems. */
const EM = 480;
const ROOM = 0.34;
const RAYS = 560;

export interface GradeScreenHost {
  /** custom (owner 2026-12-16, chest peek): DUNGEON_CHEST_PEEK. */
  peek(slot: number): void;
  /** DUNGEON_CHEST_PICK. */
  pick(slot: number): void;
  itemName(itemId: number): string;
  /** A line in the chat. */
  say(text: string): void;
  /** Closed with a pick still open: its seconds left. */
  onWaiting(secondsLeft: number): void;
  /** The run's pictures; asked once per grade, as it comes. */
  pictures(grade: DungeonGrade): { picture(kind: PictureKind): Promise<Blob> };
  /** What the browser can do for sharing; the page's own when left out. */
  share?: ShareEnv;
}

const svg = (body: string): string => `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
const person = (x: number, y: number, scale: number, fill: string): string =>
  `<g transform="translate(${x} ${y}) scale(${scale})" fill="${fill}"><circle cy="-7" r="5.5"/><path d="M-10 11v-3.5a8 8 0 0 1 8-8h4a8 8 0 0 1 8 8V11z"/></g>`;
const ICONS: Readonly<Record<ShareTarget | PictureKind, readonly [name: string, svg: string]>> = {
  party: ['Party', svg(`<circle cx="24" cy="24" r="24" fill="#6a4cc0"/>${person(14.5, 23.5, 0.86, '#cbbcf5')}${person(33.5, 23.5, 0.86, '#cbbcf5')}${person(24, 27, 1.1, '#ffffff')}`)],
  solo: ['Just me', svg(`<circle cx="24" cy="24" r="24" fill="#2f8f8a"/>${person(24, 25, 1.35, '#ffffff')}`)],
  facebook: ['Facebook', svg('<circle cx="24" cy="24" r="24" fill="#1877f2"/><path d="M26.6 41V26h5l.8-6h-5.8v-3.8c0-1.7.5-2.9 3-2.9h3.1V8c-.5-.1-2.4-.2-4.5-.2-4.5 0-7.5 2.7-7.5 7.7V20h-5v6h5v15z" fill="#fff"/>')],
  x: ['X', svg('<circle cx="24" cy="24" r="24" fill="#0b0b0f"/><circle cx="24" cy="24" r="23" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/><path d="M13 13h6.4l5.6 7.9L31.8 13H35l-8.5 9.9L36 36h-6.4l-6-8.5L16.2 36H13l9.1-10.6z M17.3 15.3l13.4 18.5h1.9L19.2 15.3z" fill="#fff" fill-rule="evenodd"/>')],
  download: ['Download', svg('<circle cx="24" cy="24" r="24" fill="#ffb52e"/><path d="M24 11v17m-7.5-7L24 28.5 31.5 21M13.5 35h21" fill="none" stroke="#3a1c00" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>')],
};

export class GradeScreen {
  readonly element: HTMLElement;
  private readonly board: ChestBoard;
  private readonly stage: HTMLElement;
  private readonly info: HTMLElement;
  private readonly chests: HTMLElement;
  private readonly seconds: HTMLElement;
  private readonly reward: HTMLElement;
  private readonly status: HTMLElement;
  private readonly kinds: HTMLElement;
  private readonly kindButtons = new Map<PictureKind, HTMLButtonElement>();
  private readonly icons: HTMLButtonElement[] = [];
  private grade: DungeonGrade | null = null;
  private pictures: ReturnType<GradeScreenHost['pictures']> | null = null;
  private kind: PictureKind = 'party';
  /** The press that is shared and whose line is told; another grade or the closing lets it go. */
  private press = 0;
  private busy = false;

  constructor(art: UiArt, private readonly host: GradeScreenHost, private readonly doc: Document = document) {
    const part = (className: string, ...children: HTMLElement[]): HTMLElement => {
      const element = doc.createElement('div');
      element.className = `hud-dungeon-grade-${className}`;
      element.append(...children);
      return element;
    };
    const title = part('title');
    title.textContent = 'Dungeon cleared';
    const close = this.button('close', 'Close', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>');
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => this.close());
    this.stage = part('stage');
    this.stage.setAttribute('role', 'img');
    this.info = part('info');
    this.chests = part('chests');
    this.seconds = part('seconds');
    this.reward = part('reward');
    this.reward.setAttribute('role', 'status');
    this.status = part('status');
    this.status.setAttribute('role', 'status');
    this.kinds = part('kinds');
    this.kinds.setAttribute('role', 'radiogroup');
    this.kinds.setAttribute('aria-label', 'Picture');
    for (const kind of ['party', 'solo'] as const) {
      const button = this.icon(kind);
      button.dataset.picture = kind;
      button.setAttribute('role', 'radio');
      button.addEventListener('click', () => { this.choose(kind); this.tell(''); });
      this.kindButtons.set(kind, button);
      this.kinds.append(button);
    }
    const targets = part('targets');
    for (const target of ['facebook', 'x', 'download'] as const) {
      const button = this.icon(target);
      button.dataset.share = target;
      button.addEventListener('click', () => void this.share(target));
      targets.append(button);
    }
    this.element = doc.createElement('section');
    this.element.className = 'hud-dungeon-grade';
    this.element.setAttribute('aria-label', 'Dungeon grade');
    this.element.hidden = true;
    this.element.append(
      part('scrim'),
      part('run', part('head', title, close), this.stage, this.info),
      part('rest', this.chests, this.seconds, this.reward, part('icons', this.kinds, targets), this.status),
    );
    this.board = new ChestBoard(art, {
      place: (i, button, word) => {
        button.addEventListener('mousedown', (event) => event.preventDefault()); // the keys stay the game's
        const chest = part('chest', button, word);
        chest.dataset.place = String(i);
        this.chests.append(chest);
      },
      seconds: (text) => { this.seconds.textContent = text; this.waitingChanged(); },
      reward: (text) => { this.reward.textContent = text; },
      countdown: (seconds) => `Choose a chest: ${seconds} s`,
      open: () => { this.chests.hidden = false; this.waitingChanged(); },
      done: () => undefined, // it stays: the picture may still be shared
    }, (slot) => host.pick(slot), (id) => host.itemName(id), (text) => host.say(text), doc, (slot) => host.peek(slot));
  }

  get isOpen(): boolean {
    return !this.element.hidden;
  }

  show(grade: DungeonGrade): void {
    this.board.stop();
    this.grade = grade;
    this.pictures = this.host.pictures(grade);
    this.press++;
    this.setBusy(false);
    const style = GRADE_STYLE[grade.grade];
    this.element.dataset.grade = grade.grade;
    this.element.style.setProperty('--grade-light', style.light);
    this.element.style.setProperty('--grade-mid', style.mid);
    this.element.style.setProperty('--grade-glow', style.glow);
    this.draw(grade);
    const strong = (text: string): HTMLElement => {
      const element = this.doc.createElement('b');
      element.textContent = text;
      return element;
    };
    const items = [
      [grade.difficultyName === '' ? grade.dungeon : `${grade.dungeon}, ${grade.difficultyName}`],
      ['Time ', strong(runTime(grade.seconds))], ['Deaths ', strong(String(grade.deaths))],
    ];
    this.info.replaceChildren(...items.map((item) => {
      const span = this.doc.createElement('span');
      span.append(...item);
      return span;
    }));
    this.chests.hidden = true;
    this.seconds.textContent = '';
    this.reward.textContent = '';
    this.tell('');
    const party = grade.members.length > 1;
    this.kinds.hidden = !party;
    this.choose(party ? 'party' : 'solo');
    this.element.hidden = false;
    this.waitingChanged();
  }

  offer(secondsLeft: number): void {
    this.board.offer(secondsLeft);
  }

  /** custom (owner 2026-12-16, chest peek). */
  peeks(state: DungeonChestPeekState): void {
    this.board.peeks(state);
  }

  result(result: DungeonChestResult): void {
    this.board.result(result);
  }

  /** `run` once the picked chest has opened; at once when none is opening. */
  whenRevealed(run: () => void): void {
    this.board.whenRevealed(run);
  }

  close(): void {
    if (!this.isOpen) return;
    const waiting = this.board.waiting;
    this.dispose();
    if (waiting !== null) this.host.onWaiting(waiting);
  }

  dispose(): void {
    this.element.hidden = true;
    this.press++;
    this.grade = null;
    this.pictures = null;
    this.board.stop();
    this.stage.replaceChildren();
  }

  /** While the chests wait for the pick the screen is over everything that could hide them (style.css). */
  private waitingChanged(): void {
    this.element.toggleAttribute('data-choosing', !this.chests.hidden && this.board.waiting !== null);
  }

  private tell(line: string): void {
    this.status.textContent = line;
  }

  private choose(kind: PictureKind): void {
    this.kind = kind;
    for (const [of, button] of this.kindButtons) button.setAttribute('aria-checked', String(of === kind));
  }

  /** While a picture is made or shared the icons wait, so that the line always speaks of the picture that is ringed. */
  private setBusy(busy: boolean): void {
    this.busy = busy;
    for (const button of this.icons) button.disabled = busy;
  }

  private async share(target: ShareTarget): Promise<void> {
    const { grade, pictures } = this;
    if (grade === null || pictures === null || this.busy) return;
    const press = ++this.press;
    this.setBusy(true);
    this.tell(SHARE_LINE.making);
    const env = this.host.share ?? browserShareEnv((this.doc.defaultView ?? window) as Window & typeof globalThis);
    const line = await shareGrade(target, { picture: pictures.picture(this.kind), name: pictureFileName(grade), text: postText(grade) }, env, () => press === this.press);
    if (press !== this.press) return;
    this.setBusy(false);
    this.tell(line);
  }

  private button(className: string, label: string, body: string): HTMLButtonElement {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = `hud-dungeon-grade-${className}`;
    button.title = label;
    button.innerHTML = body;
    button.addEventListener('mousedown', (event) => event.preventDefault()); // the keys stay the game's
    return button;
  }

  private icon(of: ShareTarget | PictureKind): HTMLButtonElement {
    const [name, body] = ICONS[of];
    const button = this.button('icon', name, body);
    button.removeAttribute('title');
    const label = this.doc.createElement('span');
    label.textContent = name;
    button.append(label);
    this.icons.push(button);
    return button;
  }

  /** The stage: the rays, the glow, one canvas a letter (they come in one after the other) and the sparkles. */
  private draw(grade: DungeonGrade): void {
    const letters = grade.grade;
    this.stage.setAttribute('aria-label', `Grade ${letters}`);
    const layout = gradeLayout(letters);
    const width = Math.round((layout.right - layout.left + 2 * ROOM) * EM), height = Math.round((layout.cap + 2 * ROOM) * EM);
    const cx = width / 2, baseline = (ROOM + layout.cap) * EM;
    this.stage.style.setProperty('--grade-ratio', String(width / height));
    const layer = (className: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement => {
      const canvas = this.doc.createElement('canvas');
      canvas.className = `hud-dungeon-grade-${className}`;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx !== null) draw(ctx);
      return canvas;
    };
    const sparkles = (seed: number): HTMLCanvasElement => layer('sparkles', 900, 560, (ctx) =>
      drawSparkles(ctx, letters, { x: 20, y: 20, width: 860, height: 520 }, 34, seed, 0.75));
    this.stage.replaceChildren(
      layer('rays', RAYS, RAYS, (ctx) => drawRays(ctx, letters, RAYS / 2, RAYS / 2, RAYS / 2)),
      layer('glow', width, height, (ctx) => drawGradeGlow(ctx, letters, cx, baseline, EM)),
      ...[...letters].map((_, i) => {
        const canvas = layer('letter', width, height, (ctx) => drawGradeLetter(ctx, letters, i, cx, baseline, EM));
        canvas.style.setProperty('--grade-turn', String(i));
        // it comes in around its own middle
        canvas.style.transformOrigin = `${((((layout.starts[i]! - layout.left) + 0.33 + ROOM) * EM) / width) * 100}% 50%`;
        return canvas;
      }),
      sparkles(77), sparkles(311),
    );
  }
}
