// The mouse's drag of what a window lets go of (2026-12-03, owner: "Dragging items on desktop is a bit buggy as well", a
// video of the PC with the Backpack and the bag open): V15's own drag, `m_GlobalShortcut`, in place of the browser's.
//
//   CWndItemCtrl::OnMouseMove     _Interface/WndItemCtrl.cpp:1040-1100  a press on an item moved: the item is carried
//   CNeuzApp::Render              Neuz/Neuz.cpp:819-830                 its icon drawn at the cursor, 16 px up and left
//   CWndItemCtrl::OnMouseWndSurface  WndItemCtrl.cpp:735-736            no item tooltip while something is carried
//   CWndBase::WindowProc          _Interface/WndBase.cpp:994-1037       let go: `OnDropIcon` of the window under the cursor
//
// The windows' drags stay as they were written, HTML5 drag events (`dragstart` sets the carried data, a target's `dragover`
// takes it, its `drop` does it), but the browser no longer runs them: its drag is the operating system's (on Windows an
// OLE drag loop), which asks the page about each place the cursor reaches and gets its answer late while the world draws.
// Meanwhile it shows its own no-entry sign, also over a cell that takes the item, and a button let go then drops nothing;
// the item stays put or needs several tries. Here a mouse press on a `draggable` element is followed with pointer events
// (the browser's own drag is cancelled at its `dragstart`) and the same drag events are sent to the windows with a
// DataTransfer of their own, each at once: the place the button is let go is the one asked, and the drop is there.
//
// While it is carried: the icon at the cursor (`.hud-carried`), every item tooltip hidden (`data-item-drag`, style.css), and
// CUR_NO over a place that takes nothing (`data-drag-refused`: its `dragover` was not taken). A finger or a pen drags
// nothing here, as before (the phone has no drag; its windows have taps and cards).

import { byFinger } from './slotGestures';

/** How far the mouse goes with its button down before a press becomes a drag (the browser's own threshold, 4 px). */
const DRAG_START = 4;
/** The carried icon: its middle on the cursor (`point.x - 16, point.y - 16`). */
const PICTURE_OFFSET = 16;

/** The part of `DataTransfer` the windows use; the browser's own where there is one (jsdom has none). */
export interface CarriedData {
  readonly types: readonly string[];
  setData(type: string, data: string): void;
  getData(type: string): string;
  setDragImage(image: Element, x: number, y: number): void;
  dropEffect: string;
  effectAllowed: string;
}

/** A DataTransfer for a page's own drag: jsdom's stand-in, read and written at any time as the browser's is here. */
class OwnData implements CarriedData {
  private readonly data = new Map<string, string>();
  dropEffect = 'none';
  effectAllowed = 'uninitialized';
  get types(): readonly string[] {
    return [...this.data.keys()];
  }
  setData(type: string, data: string): void {
    this.data.set(type.toLowerCase(), String(data));
  }
  getData(type: string): string {
    return this.data.get(type.toLowerCase()) ?? '';
  }
  setDragImage(): void {}
}

/** What a drag needs of the page. */
export interface PointerDragOptions {
  /** Where the carried icon goes and what carries the marks for the style sheet (the world's element). */
  readonly root: HTMLElement;
  /** What lies under a point (`elementFromPoint`; the carried icon and the tooltips take no pointer). */
  readonly hit?: (x: number, y: number) => Element | null;
}

/** A press on a draggable element that becomes a drag once the mouse moves `DRAG_START` px. */
interface Press {
  source: HTMLElement;
  pointerId: number;
  x: number;
  y: number;
}

/** The drag: what it carries, its icon, the element under the cursor and whether it takes what is carried. */
interface Carry {
  source: HTMLElement;
  pointerId: number;
  data: CarriedData;
  ghost: HTMLElement;
  over: Element | null;
  taken: boolean;
}

type DragType = 'dragstart' | 'dragenter' | 'dragleave' | 'dragover' | 'drop' | 'dragend';

/** The mouse's drags of the page's `draggable` elements, made of pointer events. */
export class PointerDrag {
  private readonly view: Window;
  private readonly root: HTMLElement;
  private readonly hit: (x: number, y: number) => Element | null;
  private press: Press | null = null;
  private carry: Carry | null = null;
  /** The picture a `dragstart` asked for (`setDragImage`), the carried icon's. */
  private picture: Element | null = null;

  constructor(private readonly doc: Document, options: PointerDragOptions) {
    this.view = doc.defaultView ?? window;
    this.root = options.root;
    this.hit = options.hit ?? ((x, y) => (typeof doc.elementFromPoint === 'function' ? doc.elementFromPoint(x, y) : null));
    // first, so that a window's own handler that keeps the press from the document does not keep it from the drag
    doc.addEventListener('pointerdown', this.onDown, true);
    // before any other listener of the page's: the browser's own drag of a pressed element does not start
    this.view.addEventListener('dragstart', this.onNativeDragStart, true);
  }

  /** Something is carried (the mouse moved with it). */
  get dragging(): boolean {
    return this.carry !== null;
  }

  dispose(): void {
    this.cancel();
    this.doc.removeEventListener('pointerdown', this.onDown, true);
    this.view.removeEventListener('dragstart', this.onNativeDragStart, true);
  }

  /** A mouse's left button on a `draggable` element: it may be carried. */
  private readonly onDown = (event: PointerEvent): void => {
    if (byFinger(event) || event.button !== 0) return;
    const target = event.target as Element | null;
    const source = typeof target?.closest === 'function' ? target.closest<HTMLElement>('[draggable="true"]') : null;
    if (source === null) return;
    this.cancel();
    this.press = { source, pointerId: event.pointerId ?? 0, x: event.clientX, y: event.clientY };
    this.listen(true);
  };

  /** The browser's own drag of a pressed element: not started (this drag is the page's). */
  private readonly onNativeDragStart = (event: DragEvent): void => {
    if (!event.isTrusted || (this.press === null && this.carry === null)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private readonly onMove = (event: PointerEvent): void => {
    if ((event.pointerId ?? 0) !== (this.carry?.pointerId ?? this.press?.pointerId)) return;
    if (this.carry === null) {
      const press = this.press!;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_START) return;
      if (!this.start(press, event)) return;
    }
    this.moveTo(event);
  };

  /** The button let go: dropped where the cursor is, if that takes it (`OnDropIcon`); a press never moved is a click. */
  private readonly onUp = (event: PointerEvent): void => {
    if ((event.pointerId ?? 0) !== (this.carry?.pointerId ?? this.press?.pointerId)) return;
    const carry = this.carry;
    if (carry === null) {
      this.end();
      return;
    }
    this.moveTo(event);
    const target = carry.over;
    if (target !== null && carry.taken) {
      carry.data.dropEffect = 'move';
      this.send(target, 'drop', carry.data, event);
    } else {
      carry.data.dropEffect = 'none';
      if (target !== null) this.send(target, 'dragleave', carry.data, event);
    }
    this.send(carry.source, 'dragend', carry.data, event);
    this.end();
    // the click of the button let go (on the element both ends share) is not a press: a drop makes none
    this.swallowClick();
  };

  private readonly onCancel = (event: Event): void => {
    const id = (event as PointerEvent).pointerId ?? 0;
    if (event.type === 'pointercancel' && id !== (this.carry?.pointerId ?? this.press?.pointerId)) return;
    this.cancel();
  };

  /** The carry starts: the window's `dragstart` with the data, its icon at the cursor; false when the window refused it. */
  private start(press: Press, event: PointerEvent): boolean {
    const data = this.newData();
    this.picture = null;
    const start = this.send(press.source, 'dragstart', data, { ...pointOf(event), clientX: press.x, clientY: press.y });
    // a source drawn again since the press (its window's grid made anew) still carries: its handlers set the data
    if (start.defaultPrevented) {
      this.end();
      return false;
    }
    const ghost = this.doc.createElement('div');
    ghost.className = 'hud-carried';
    ghost.setAttribute('aria-hidden', 'true');
    const picture = pictureOf(this.picture, press.source, this.view);
    if (picture !== null) ghost.style.backgroundImage = `url(${JSON.stringify(picture)})`;
    this.root.append(ghost);
    this.carry = { source: press.source, pointerId: press.pointerId, data, ghost, over: null, taken: false };
    this.press = null;
    this.root.toggleAttribute('data-item-drag', true);
    return true;
  }

  /** The icon at the cursor, and the element under it asked whether it takes what is carried (`dragenter`, `dragover`). */
  private moveTo(event: PointerEvent): void {
    const carry = this.carry;
    if (carry === null) return;
    carry.ghost.style.left = `${event.clientX - PICTURE_OFFSET}px`;
    carry.ghost.style.top = `${event.clientY - PICTURE_OFFSET}px`;
    const under = this.hit(event.clientX, event.clientY);
    const target = under !== null && under !== carry.ghost ? under : null;
    if (target !== carry.over) {
      if (carry.over !== null && carry.over.isConnected) this.send(carry.over, 'dragleave', carry.data, event);
      carry.over = target;
      if (target !== null) this.send(target, 'dragenter', carry.data, event);
    }
    carry.taken = target !== null && this.send(target, 'dragover', carry.data, event).defaultPrevented;
    this.root.toggleAttribute('data-drag-refused', !carry.taken);
  }

  /** A press or a drag given up (the window lost the mouse): nothing dropped. */
  private cancel(): void {
    const carry = this.carry;
    if (carry !== null) {
      carry.data.dropEffect = 'none';
      const at = { clientX: Number.parseFloat(carry.ghost.style.left) + PICTURE_OFFSET || 0,
        clientY: Number.parseFloat(carry.ghost.style.top) + PICTURE_OFFSET || 0 };
      if (carry.over !== null && carry.over.isConnected) this.send(carry.over, 'dragleave', carry.data, at);
      this.send(carry.source, 'dragend', carry.data, at);
    }
    this.end();
  }

  private end(): void {
    this.carry?.ghost.remove();
    this.carry = null;
    this.press = null;
    this.picture = null;
    this.root.removeAttribute('data-item-drag');
    this.root.removeAttribute('data-drag-refused');
    this.listen(false);
  }

  private listen(on: boolean): void {
    const view = this.view;
    if (on) {
      view.addEventListener('pointermove', this.onMove);
      view.addEventListener('pointerup', this.onUp);
      view.addEventListener('pointercancel', this.onCancel);
      view.addEventListener('blur', this.onCancel);
    } else {
      view.removeEventListener('pointermove', this.onMove);
      view.removeEventListener('pointerup', this.onUp);
      view.removeEventListener('pointercancel', this.onCancel);
      view.removeEventListener('blur', this.onCancel);
    }
  }

  /** The next click, in this task, is the drag's: not a press on what lies under the cursor. */
  private swallowClick(): void {
    const swallow = (event: Event): void => {
      event.stopPropagation();
      event.preventDefault();
    };
    this.view.addEventListener('click', swallow, { capture: true, once: true });
    this.view.setTimeout(() => this.view.removeEventListener('click', swallow, { capture: true }), 0);
  }

  /** The browser's DataTransfer, its `setDragImage` noting the picture asked for; jsdom's stand-in without one. */
  private newData(): CarriedData {
    const Data = (this.view as unknown as { DataTransfer?: new () => DataTransfer }).DataTransfer;
    let data: CarriedData;
    try {
      data = typeof Data === 'function' ? new Data() : new OwnData();
    } catch {
      data = new OwnData();
    }
    Object.defineProperty(data, 'setDragImage', {
      configurable: true,
      value: (image: Element) => { this.picture = image; },
    });
    return data;
  }

  /** A drag event of `type` at `target`, as the browser's would be (`dataTransfer`, the cursor, the keys); returned sent. */
  private send(target: Element, type: DragType, data: CarriedData, at: Partial<MouseEventInit>): Event {
    const init: MouseEventInit = {
      bubbles: true, cancelable: type !== 'dragleave' && type !== 'dragend', composed: true,
      clientX: at.clientX ?? 0, clientY: at.clientY ?? 0, screenX: at.screenX ?? 0, screenY: at.screenY ?? 0,
      shiftKey: at.shiftKey ?? false, ctrlKey: at.ctrlKey ?? false, altKey: at.altKey ?? false, metaKey: at.metaKey ?? false,
      button: 0, buttons: type === 'drop' || type === 'dragend' ? 0 : 1,
    };
    const Drag = (this.view as unknown as { DragEvent?: new (type: string, init: DragEventInit) => DragEvent }).DragEvent;
    const Data = (this.view as unknown as { DataTransfer?: typeof DataTransfer }).DataTransfer;
    let event: Event;
    if (typeof Drag === 'function' && typeof Data === 'function' && data instanceof Data) {
      event = new Drag(type, { ...init, dataTransfer: data });
    } else {
      const Mouse = (this.view as unknown as { MouseEvent?: typeof MouseEvent }).MouseEvent ?? MouseEvent;
      event = new Mouse(type, init);
      Object.defineProperty(event, 'dataTransfer', { value: data });
    }
    target.dispatchEvent(event);
    return event;
  }
}

/** The cursor and the keys of a pointer event, for the drag events it makes. */
function pointOf(event: PointerEvent): Partial<MouseEventInit> {
  return {
    clientX: event.clientX, clientY: event.clientY, screenX: event.screenX, screenY: event.screenY,
    shiftKey: event.shiftKey, ctrlKey: event.ctrlKey, altKey: event.altKey, metaKey: event.metaKey,
  };
}

/**
 * The carried icon's picture: the one the window's `dragstart` asked for (`setDragImage`: the item's icon), else the
 * source's own picture (its `img`, or its background: a coin), or none.
 */
function pictureOf(asked: Element | null, source: HTMLElement, view: Window): string | null {
  const src = (element: Element | null): string | null =>
    element !== null && element.tagName === 'IMG' && (element as HTMLImageElement).src !== '' ? (element as HTMLImageElement).src : null;
  const own = src(asked) ?? src(source.querySelector('img'));
  if (own !== null) return own;
  const background = view.getComputedStyle?.(source).backgroundImage ?? '';
  const url = /url\((['"]?)(.*?)\1\)/.exec(background);
  return url?.[2] ?? null;
}
