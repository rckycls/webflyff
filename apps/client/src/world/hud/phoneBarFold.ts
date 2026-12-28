// custom (owner 2026-11-30): "For mobile view. Can we add a collapse to left button and expand view for chat and taskbar?
// Like an extension to their right side of the window that looks part of their window with a left arrow if open and it
// collapses to the left leaving the button only showing with right arrow to expand". Neuz has no such tab (no touch).
//
// On a phone (and a tablet, which has the phone's layout since 2026-11-29) the chat is docked on the task bar at its width
// (NeuzChat.dock), so one tab folds both: it stands at their right edge, drawn in the bar's frame (style.css,
// `.hud-bar-fold`), from the chat's top to the bar's bottom. ◀ while they are out; a tap slides them off to the left
// (style.css, `[data-bar-fold='folded']`) and the tab alone stays, at the screen's left edge, with ▶; a tap brings them
// back. The choice is kept on the device (localStorage). Folded, they are hidden (no taps, no focus) but stay in the page:
// chat lines still arrive and are there once they come back.
//
// The tab never covers a touch control beside it: on a narrow, short phone (667 x 375) the first quick slot round Attack
// stands at the chat's right, so there the tab is only the bar's height.
// A desktop's bar (no dock) has no tab, and nothing of it changes.

/** The device's choice: '1' while folded. */
export const BAR_FOLD_KEY = 'flyffweb.phoneBarFolded';
/** The tab's width (CSS px of the layer). */
export const FOLD_TAB_WIDTH = 24;
/** Room kept between the tab and a touch control beside it. */
export const FOLD_TAB_GAP = 4;
/** The touch controls the tab must never cover: the quick slots round Attack, Attack, Jump, Walk / Run, the S button, AUTO, flight's. */
export const FOLD_OBSTACLES = '.hud-quick-slot, .hud-attack, .hud-jump, .hud-gait, .hud-action-trigger, .hud-auto-button, .hud-flight-button';

/** The phone's task bar in its layer (CSS px): its left, its top, its width and height (`TaskBar.phoneDock`). */
export interface FoldDock { readonly left: number; readonly top: number; readonly width: number; readonly height: number }
/** A box in the layer (CSS px). */
export interface FoldBox { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
/** The tab's place while the chat and the bar are out (CSS px of the layer). */
export interface FoldTabRect { readonly left: number; readonly top: number; readonly width: number; readonly height: number }

type FoldStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Whether this device folded them away the last time (false when storage cannot be read). */
export function readBarFolded(storage: FoldStorage | null): boolean {
  try {
    return storage?.getItem(BAR_FOLD_KEY) === '1';
  } catch {
    return false;
  }
}

/** Keeps the choice on the device; a storage that refuses (private mode, full) keeps it for this visit only. */
export function writeBarFolded(storage: FoldStorage | null, folded: boolean): void {
  try {
    if (folded) storage?.setItem(BAR_FOLD_KEY, '1');
    else storage?.removeItem(BAR_FOLD_KEY);
  } catch {
    // kept for this visit only
  }
}

/**
 * Where the tab stands while the chat and the bar are out: at the bar's right edge, from the chat's top (`chatTop`; the
 * bar's top while the chat is closed) to the bar's bottom. Where a shown control stands beside the chat (`obstacles`, with
 * `FOLD_TAB_GAP` round them: a narrow, short phone's first quick slot), the tab is only the bar's height.
 */
export function foldTabRect(dock: FoldDock, chatTop: number | null, obstacles: readonly FoldBox[], width = FOLD_TAB_WIDTH): FoldTabRect {
  const left = dock.left + dock.width;
  const bottom = dock.top + dock.height;
  const full = Math.min(chatTop ?? dock.top, dock.top);
  const blocked = obstacles.some((box) =>
    // shown
    box.right > box.left && box.bottom > box.top &&
    // over the tab's column
    box.left < left + width + FOLD_TAB_GAP && box.right > left - FOLD_TAB_GAP &&
    // and its height
    box.top < bottom && box.bottom + FOLD_TAB_GAP > full);
  const top = blocked ? dock.top : full;
  return { left, top, width, height: bottom - top };
}

export interface PhoneBarFoldOptions {
  /** The device's storage (localStorage), or null where it cannot be had. */
  readonly storage: FoldStorage | null;
  /** After a tap folds them (true) or brings them back (false): the chat's line let go, the Start menu closed. */
  readonly onChange?: (folded: boolean) => void;
  readonly doc?: Document;
}

const SVG = 'http://www.w3.org/2000/svg';

export class PhoneBarFold {
  /** The tab (`.hud-bar-fold`), put in the HUD's layer beside the task bar; hidden on a desktop. */
  readonly element: HTMLButtonElement;
  private readonly arrow: SVGPathElement;
  private folded: boolean;
  /** The layer the fold is marked on (`data-bar-fold`), while a phone's bar stands in it. */
  private layer: HTMLElement | null = null;
  private dock: FoldDock | null = null;
  private rect: FoldTabRect | null = null;
  /** The last place worked out, as a string: `place` acts on a change only. */
  private placed = '';

  constructor(private readonly options: PhoneBarFoldOptions) {
    const doc = options.doc ?? document;
    this.folded = readBarFolded(options.storage);
    const button = this.element = doc.createElement('button');
    button.type = 'button';
    button.className = 'hud-bar-fold';
    button.hidden = true;
    const svg = doc.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 10 14');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('hud-bar-fold-arrow');
    this.arrow = doc.createElementNS(SVG, 'path');
    svg.append(this.arrow);
    button.append(svg);
    button.addEventListener('click', () => { this.toggle(); button.blur(); });
    // no browser menu on a long press
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    this.draw();
  }

  /** Whether the chat and the bar are folded away. */
  get isFolded(): boolean {
    return this.folded;
  }

  /** The tab's place while they are out, or null while no phone's bar stands (a desktop). */
  get tabRect(): FoldTabRect | null {
    return this.rect;
  }

  /** A tap: folds them away, or brings them back; the choice kept on the device. */
  toggle(): void {
    this.setFolded(!this.folded);
  }

  /** Brings them back (a chat opened by Enter or by a window's button while they were folded). */
  unfold(): void {
    if (this.folded) this.setFolded(false);
  }

  /**
   * Each frame: the phone's bar (`TaskBar.phoneDock` with its height, null on a desktop), the docked chat's top (null while
   * it is closed or not docked) and the touch controls the tab must not cover (read only when the rest changed).
   */
  place(dock: FoldDock | null, chatTop: number | null, obstacles: () => readonly FoldBox[]): void {
    const layer = this.element.parentElement;
    const key = dock === null || layer === null ? ''
      : `${dock.left}|${dock.top}|${dock.width}|${dock.height}|${chatTop ?? ''}|${layer.clientWidth}x${layer.clientHeight}`;
    if (key === this.placed && layer === this.layer) return;
    this.placed = key;
    if (this.layer !== null && this.layer !== layer) delete this.layer.dataset.barFold;
    if (dock === null || layer === null || dock.width <= 0) {
      this.layer = null;
      this.dock = null;
      this.rect = null;
      if (layer !== null) delete layer.dataset.barFold;
      this.element.hidden = true;
      return;
    }
    this.layer = layer;
    this.dock = dock;
    this.rect = foldTabRect(dock, chatTop, obstacles());
    this.element.hidden = false;
    this.element.style.top = `${this.rect.top}px`;
    this.element.style.width = `${this.rect.width}px`;
    this.element.style.height = `${this.rect.height}px`;
    this.draw();
  }

  private setFolded(folded: boolean): void {
    this.folded = folded;
    writeBarFolded(this.options.storage, folded);
    this.draw();
    this.options.onChange?.(folded);
  }

  /** The tab's arrow, its name and place, and the layer's mark the style sheet slides the chat and the bar by. */
  private draw(): void {
    const folded = this.folded;
    // ◀ while they are out (fold them to the left), ▶ once folded (bring them back)
    this.arrow.setAttribute('d', folded ? 'M1 0 L9 7 L1 14 Z' : 'M9 0 L1 7 L9 14 Z');
    this.element.dataset.arrow = folded ? 'right' : 'left';
    this.element.setAttribute('aria-label', folded ? 'Show chat and task bar' : 'Hide chat and task bar');
    this.element.setAttribute('aria-expanded', String(!folded));
    this.element.title = folded ? 'Show chat and task bar' : 'Hide chat and task bar';
    const dock = this.dock;
    if (dock === null || this.rect === null) return;
    this.element.style.left = `${folded ? dock.left : this.rect.left}px`;
    if (this.layer !== null) this.layer.dataset.barFold = folded ? 'folded' : 'open';
  }
}

/**
 * The shown touch controls of `layer` (`FOLD_OBSTACLES`), as boxes in the layer's CSS px. Read from the layout's offsets,
 * not the screen's boxes: an upright tablet's game is drawn turned (turnedFrame.ts). A hidden one is an empty box.
 */
export function foldObstacles(layer: HTMLElement | null): FoldBox[] {
  if (layer === null) return [];
  return Array.from(layer.querySelectorAll<HTMLElement>(FOLD_OBSTACLES), (element) => {
    if (element.offsetParent === null) return { left: 0, top: 0, right: 0, bottom: 0 };
    // the layer (`.world-hud`) is positioned: the offsets add up to it
    let left = 0;
    let top = 0;
    for (let at: HTMLElement | null = element; at !== null && at !== layer; at = at.offsetParent as HTMLElement | null) {
      left += at.offsetLeft;
      top += at.offsetTop;
    }
    return { left, top, right: left + element.offsetWidth, bottom: top + element.offsetHeight };
  });
}
