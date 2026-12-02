// @vitest-environment jsdom
// 2026-12-03 (desktop-drag-fix): the mouse's drag made of pointer events (hud/pointerDrag.ts), sending the windows' own
// drag events: jsdom has no layout, so what lies under the cursor is the test's `under`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PointerDrag } from '../src/world/hud/pointerDrag';

const pointer = (type: string, x: number, y: number, extra: Partial<MouseEventInit> & { pointerType?: string } = {}): MouseEvent => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, ...extra });
  if (extra.pointerType !== undefined) Object.defineProperty(event, 'pointerType', { value: extra.pointerType });
  return event;
};

function scene() {
  document.body.replaceChildren();
  const root = document.createElement('div');
  const source = document.createElement('div');
  source.draggable = true;
  const icon = document.createElement('img');
  icon.src = 'http://localhost/icon.png';
  source.append(icon);
  const takes = document.createElement('div');
  const refuses = document.createElement('div');
  root.append(source, takes, refuses);
  document.body.append(root);
  const log: string[] = [];
  let under: Element | null = null;
  source.addEventListener('dragstart', (event) => {
    log.push('dragstart');
    event.dataTransfer!.setData('application/x-test', '42');
  });
  source.addEventListener('dragend', (event) => log.push(`dragend:${event.dataTransfer!.dropEffect}`));
  takes.addEventListener('dragenter', () => log.push('enter takes'));
  takes.addEventListener('dragleave', () => log.push('leave takes'));
  takes.addEventListener('dragover', (event) => { if (event.dataTransfer!.types.includes('application/x-test')) event.preventDefault(); });
  takes.addEventListener('drop', (event) => {
    event.preventDefault();
    log.push(`drop ${event.dataTransfer!.getData('application/x-test')} at ${event.clientX},${event.clientY} shift ${event.shiftKey}`);
  });
  refuses.addEventListener('drop', () => log.push('drop on refuses'));
  const drag = new PointerDrag(document, { root, hit: () => under });
  return { root, source, takes, refuses, log, drag, at: (element: Element | null) => { under = element; } };
}

describe('the mouse\'s drag (pointer events, the windows\' drag events)', () => {
  // the click a drop swallows is waited for until the next task (PointerDrag.swallowClick)
  afterEach(async () => {
    document.body.replaceChildren();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it('carries after 4 px: the icon at the cursor, the target asked, dropped where let go, then dragend', () => {
    const { root, source, takes, log, drag, at } = scene();
    source.dispatchEvent(pointer('pointerdown', 100, 100));
    at(takes);
    window.dispatchEvent(pointer('pointermove', 102, 101));
    expect(drag.dragging).toBe(false);
    expect(log).toEqual([]);
    window.dispatchEvent(pointer('pointermove', 140, 120));
    expect(drag.dragging).toBe(true);
    const ghost = root.querySelector<HTMLElement>('.hud-carried')!;
    expect(ghost.style.left).toBe('124px');
    expect(ghost.style.top).toBe('104px');
    expect(ghost.style.backgroundImage).toContain('icon.png');
    expect(root.hasAttribute('data-item-drag')).toBe(true);
    expect(root.hasAttribute('data-drag-refused')).toBe(false);
    window.dispatchEvent(pointer('pointermove', 150, 130));
    window.dispatchEvent(pointer('pointerup', 152, 131, { shiftKey: true }));
    expect(log).toEqual(['dragstart', 'enter takes', 'drop 42 at 152,131 shift true', 'dragend:move']);
    expect(root.querySelector('.hud-carried')).toBeNull();
    expect(root.hasAttribute('data-item-drag')).toBe(false);
    expect(drag.dragging).toBe(false);
    drag.dispose();
  });

  it('a place that takes nothing: the no-entry mark, and nothing dropped there', () => {
    const { root, source, takes, refuses, log, drag, at } = scene();
    source.dispatchEvent(pointer('pointerdown', 10, 10));
    at(refuses);
    window.dispatchEvent(pointer('pointermove', 40, 40));
    expect(root.hasAttribute('data-drag-refused')).toBe(true);
    at(takes);
    window.dispatchEvent(pointer('pointermove', 60, 60));
    expect(root.hasAttribute('data-drag-refused')).toBe(false);
    at(refuses);
    window.dispatchEvent(pointer('pointerup', 80, 80));
    expect(log).toEqual(['dragstart', 'enter takes', 'leave takes', 'dragend:none']);
    expect(root.hasAttribute('data-drag-refused')).toBe(false);
    drag.dispose();
  });

  it('the target asked again where the button is let go, not where the cursor was last seen', () => {
    const { source, takes, refuses, log, drag, at } = scene();
    source.dispatchEvent(pointer('pointerdown', 10, 10));
    at(refuses);
    window.dispatchEvent(pointer('pointermove', 40, 40));
    at(takes);
    window.dispatchEvent(pointer('pointerup', 41, 41));
    expect(log).toEqual(['dragstart', 'enter takes', 'drop 42 at 41,41 shift false', 'dragend:move']);
    drag.dispose();
  });

  it('a press never moved is a click; a finger, another button or a refused dragstart carries nothing', () => {
    const { root, source, takes, log, drag, at } = scene();
    at(takes);
    const clicked = vi.fn();
    source.addEventListener('click', clicked);
    source.dispatchEvent(pointer('pointerdown', 10, 10));
    window.dispatchEvent(pointer('pointerup', 11, 10));
    source.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clicked).toHaveBeenCalledTimes(1);
    source.dispatchEvent(pointer('pointerdown', 10, 10, { pointerType: 'touch' }));
    window.dispatchEvent(pointer('pointermove', 60, 60, { pointerType: 'touch' }));
    source.dispatchEvent(pointer('pointerdown', 10, 10, { button: 2 }));
    window.dispatchEvent(pointer('pointermove', 60, 60));
    expect(log).toEqual([]);
    const refuse = (event: Event) => event.preventDefault();
    source.addEventListener('dragstart', refuse);
    source.dispatchEvent(pointer('pointerdown', 10, 10));
    window.dispatchEvent(pointer('pointermove', 60, 60));
    window.dispatchEvent(pointer('pointerup', 60, 60));
    expect(log).toEqual(['dragstart']);
    expect(root.querySelector('.hud-carried')).toBeNull();
    expect(drag.dragging).toBe(false);
    drag.dispose();
  });

  it('the click that follows a drop is swallowed; one later is not', async () => {
    const { source, takes, drag, at } = scene();
    at(takes);
    const clicked = vi.fn();
    document.body.addEventListener('click', clicked);
    source.dispatchEvent(pointer('pointerdown', 10, 10));
    window.dispatchEvent(pointer('pointermove', 60, 60));
    window.dispatchEvent(pointer('pointerup', 60, 60));
    takes.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clicked).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 0));
    takes.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clicked).toHaveBeenCalledTimes(1);
    drag.dispose();
  });

  it('lives through its source drawn again (the cell replaced), and a lost window ends it with nothing dropped', () => {
    const { root, source, takes, log, drag, at } = scene();
    source.dispatchEvent(pointer('pointerdown', 10, 10));
    at(takes);
    window.dispatchEvent(pointer('pointermove', 60, 60));
    const fresh = document.createElement('div');
    source.replaceWith(fresh);
    window.dispatchEvent(pointer('pointerup', 62, 62));
    expect(log).toEqual(['dragstart', 'enter takes', 'drop 42 at 62,62 shift false', 'dragend:move']);
    log.length = 0;
    // replaced between the press and the first move: still carried (the old cell's handlers set the data)
    fresh.replaceWith(source);
    source.dispatchEvent(pointer('pointerdown', 10, 10));
    source.replaceWith(fresh);
    window.dispatchEvent(pointer('pointermove', 60, 60));
    window.dispatchEvent(pointer('pointerup', 60, 60));
    expect(log).toEqual(['dragstart', 'enter takes', 'drop 42 at 60,60 shift false', 'dragend:move']);
    log.length = 0;
    const other = document.createElement('div');
    other.draggable = true;
    other.addEventListener('dragstart', (event) => event.dataTransfer!.setData('application/x-test', '7'));
    other.addEventListener('dragend', () => log.push('other dragend'));
    root.append(other);
    other.dispatchEvent(pointer('pointerdown', 10, 10));
    window.dispatchEvent(pointer('pointermove', 60, 60));
    window.dispatchEvent(new Event('blur'));
    expect(log).toEqual(['enter takes', 'leave takes', 'other dragend']);
    expect(root.querySelector('.hud-carried')).toBeNull();
    drag.dispose();
  });

  it('the picture a dragstart asks for (setDragImage) is the carried icon\'s', () => {
    const { root, source, takes, drag, at } = scene();
    const sack = document.createElement('img');
    sack.src = 'http://localhost/penya.png';
    source.addEventListener('dragstart', (event) => event.dataTransfer!.setDragImage(sack, 16, 16));
    at(takes);
    source.dispatchEvent(pointer('pointerdown', 10, 10));
    window.dispatchEvent(pointer('pointermove', 60, 60));
    expect(root.querySelector<HTMLElement>('.hud-carried')!.style.backgroundImage).toContain('penya.png');
    window.dispatchEvent(pointer('pointerup', 60, 60));
    drag.dispose();
  });
});
