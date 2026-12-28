// @vitest-environment jsdom
// The own buffs' icons (Piece 7 M2, [R §10]): CWndBuffStatus, `_Interface/WndField.cpp:18467-19106`.

import type { WebSkill } from '@flyffweb/formats';
import { afterEach, describe, expect, it } from 'vitest';
import type { BuffShown } from '../src/world/buffs';
import type { UiArt } from '../src/world/hud/art';
import { BuffStatus } from '../src/world/hud/buffStatus';
import { TargetBuffs } from '../src/world/hud/targetBuffs';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const skill = (id: number, name: string, extra: Partial<WebSkill> = {}): WebSkill => ({
  id, name, description: `${name}'s words.`, icon: `ui/icon/skill_${id}.png`, evildoing: 1,
  levels: [{ destParams: [4, -1], adjParams: [2, -1] }, { destParams: [4, -1], adjParams: [4, -1] }, { destParams: [4, -1], adjParams: [6, -1] }],
  ...extra,
} as unknown as WebSkill);
const SKILLS = new Map([[49, skill(49, 'Heap Up')], [20, skill(20, 'Haste')], [61, skill(61, 'Curse', { evildoing: -1 })]]);
const buff = (id: number, leftMs: number, level = 3): BuffShown => ({ buffType: 1, id, level, leftMs, totalMs: 60000 });

afterEach(() => {
  document.body.replaceChildren();
});

describe('BuffStatus (CWndBuffStatus)', () => {
  it('shown while there is a skill buff, gone with the last', () => {
    const status = new BuffStatus(art, document);
    document.body.append(status.element);
    status.update([buff(49, 50000)], SKILLS, 0);
    expect(status.element.hidden).toBe(false);
    status.update([], SKILLS, 1);
    expect(status.element.hidden).toBe(true);
    status.dispose();
  });

  it('7 a row, icons 34 px and 1 px apart both ways (owner 2026-12-28), in ascending skill id', () => {
    const status = new BuffStatus(art, document);
    const ids = [20, 49, 61, 20, 49, 61, 20, 49];
    status.update(ids.map((id) => buff(id, 50000)), SKILLS, 0);
    const icons = [...status.element.querySelectorAll<HTMLElement>('.hud-buff')];
    expect(icons).toHaveLength(8);
    expect([icons[6]!.style.left, icons[6]!.style.top, icons[7]!.style.left, icons[7]!.style.top]).toEqual(['210px', '0px', '0px', '35px']);
    expect([icons[0]!.style.width, icons[0]!.style.height]).toEqual(['34px', '34px']);
    expect(icons[0]!.querySelector('img')!.getAttribute('src')).toBe('/assets/ui/icon/skill_20.png');
    status.dispose();
  });

  it('under 20 s the alpha moves 6 a frame between 64 and 192', () => {
    const status = new BuffStatus(art, document);
    const alphas: number[] = [];
    for (let frame = 0; frame < 30; frame++) {
      status.update([buff(49, 10000)], SKILLS, frame);
      alphas.push(Math.round(Number(status.element.querySelector<HTMLElement>('.hud-buff')!.style.opacity) * 255));
    }
    expect(alphas.slice(0, 3)).toEqual([186, 180, 174]);
    expect(Math.min(...alphas)).toBeGreaterThanOrEqual(64);
    expect(alphas.slice(21, 24)).toEqual([64, 70, 76]);
    // more than 20 s left: 192, still
    status.update([buff(49, 30000)], SKILLS, 31);
    expect(Math.round(Number(status.element.querySelector<HTMLElement>('.hud-buff')!.style.opacity) * 255)).toBe(192);
    status.dispose();
  });

  it('the time left shows on the icon in one unit, so labels side by side never run together (2026-11-14, the owner)', () => {
    const status = new BuffStatus(art, document);
    status.update([buff(49, 45500)], SKILLS, 0);
    expect(status.element.querySelector('.hud-buff-seconds')!.textContent).toBe('45s');
    status.update([buff(49, 3_233_000)], SKILLS, 1);
    expect(status.element.querySelector('.hud-buff-seconds')!.textContent).toBe('53m');
    status.update([buff(49, 30_000_000)], SKILLS, 2);
    expect(status.element.querySelector('.hud-buff-seconds')!.textContent).toBe('8h');
    // the tooltip keeps its clock
    expect(status.element.querySelector<HTMLElement>('.hud-buff')!.title.split('\n').at(-1)).toBe('08:20:00');
    status.dispose();
  });

  it('the tooltip has the name, "   Lvl 3", the description, a line per param and mm:ss', () => {
    const status = new BuffStatus(art, document);
    status.update([buff(49, 65000)], SKILLS, 0);
    expect(status.element.querySelector<HTMLElement>('.hud-buff')!.title.split('\n')).toEqual([
      'Heap Up   Lvl 3', "Heap Up's words.", 'STA +6', '01:05',
    ]);
    status.dispose();
  });

  it('a harmful buff is tinted (255, 120, 255)', () => {
    const status = new BuffStatus(art, document);
    status.update([buff(61, 50000), buff(49, 50000)], SKILLS, 0);
    const [heap, curse] = [...status.element.querySelectorAll<HTMLElement>('.hud-buff')];
    expect(curse!.dataset.harmful).toBe('');
    expect(heap!.dataset.harmful).toBeUndefined();
    status.dispose();
  });
});

describe('TargetBuffs (RenderMoverBuff, WndWorld.cpp:10836-11140)', () => {
  it('24 px icons from ((W - 200) / 2 - 20 + 24, 44), 8 a row', () => {
    const target = new TargetBuffs(art, document);
    target.update(Array.from({ length: 9 }, (_, i) => buff([20, 49, 61][i % 3]!, 50000)), SKILLS, 0, 1000);
    const icons = [...target.element.querySelectorAll<HTMLElement>('.hud-target-buff')];
    expect(icons).toHaveLength(9);
    const x0 = (1000 - 200) / 2 - 20 + 24;
    expect([icons[0]!.style.left, icons[0]!.style.top, icons[0]!.style.width]).toEqual([`${x0}px`, '44px', '24px']);
    expect([icons[8]!.style.left, icons[8]!.style.top]).toEqual([`${x0}px`, '68px']);
    target.update([], SKILLS, 1, 1000);
    expect(target.element.hidden).toBe(true);
    target.dispose();
  });
});

describe('the buff box and the world under it (final review, Important 2)', () => {
  it('only the icons take the pointer: the box lets a tap through to the world (CWndBuffStatus::GetHitTestResult)', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    // the tests run from the repository's root (jsdom's import.meta.url is no file URL)
    const css = readFileSync(resolve('apps/client/src/style.css'), 'utf8');
    const rule = (selector: string): string =>
      css.split('\n').find((line) => line.startsWith(`${selector} {`))?.slice(selector.length) ?? '';
    expect(rule('.hud-buffs')).toMatch(/pointer-events: none/);
    expect(rule('.hud-buff')).toMatch(/pointer-events: auto/);
  });
});

describe('the icons from frame to frame (final review, Minor 6 graded Important)', () => {
  it('an icon is the same element from frame to frame, its seconds updated in place; a new buff list remakes them', () => {
    const status = new BuffStatus(art, document);
    status.update([buff(49, 45500)], SKILLS, 0);
    const first = status.element.querySelector('.hud-buff');
    status.update([buff(49, 44400)], SKILLS, 1);
    expect(status.element.querySelector('.hud-buff')).toBe(first);
    expect(first!.querySelector('.hud-buff-seconds')!.textContent).toBe('44s');
    status.update([buff(20, 50000), buff(49, 44000)], SKILLS, 2);
    expect(status.element.querySelectorAll('.hud-buff')).toHaveLength(2);
    status.dispose();
    const target = new TargetBuffs(art, document);
    target.update([buff(49, 45500)], SKILLS, 0, 1000);
    const icon = target.element.querySelector('.hud-target-buff');
    target.update([buff(49, 44400)], SKILLS, 1, 1000);
    expect(target.element.querySelector('.hud-target-buff')).toBe(icon);
    target.dispose();
  });
});

describe('moving the display (2026-11-05: CWndBuffStatus is dragged by its icons, WndBase.cpp:1251-1276, 1362-1370)', () => {
  /** A layer of `w` x `h` (jsdom lays nothing out) with the display in it. */
  function inLayer(status: BuffStatus, w = 800, h = 600): HTMLElement {
    const layer = document.createElement('div');
    Object.defineProperty(layer, 'clientWidth', { value: w, configurable: true });
    Object.defineProperty(layer, 'clientHeight', { value: h, configurable: true });
    layer.append(status.element);
    document.body.append(layer);
    return layer;
  }
  const press = (target: Element, type: string, x: number, y: number): void => {
    target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }), { pointerId: 1 }));
  };

  it('a press on an icon and a move carry it; it stays where it is let go', () => {
    const placed: Array<{ x: number; y: number }> = [];
    const status = new BuffStatus(art, document, { place: { x: 100, y: 100 }, onPlace: (at) => placed.push(at) });
    inLayer(status);
    status.update([buff(49, 50000)], SKILLS, 0);
    expect([status.element.style.left, status.element.style.top]).toEqual(['100px', '100px']);
    const icon = status.element.querySelector('.hud-buff')!;
    press(icon, 'pointerdown', 110, 110);
    press(window as unknown as Element, 'pointermove', 210, 160);
    expect([status.element.style.left, status.element.style.top]).toEqual(['200px', '150px']);
    press(window as unknown as Element, 'pointerup', 210, 160);
    press(window as unknown as Element, 'pointermove', 400, 400);
    expect([status.element.style.left, status.element.style.top]).toEqual(['200px', '150px']);
    expect(placed).toEqual([{ x: 200, y: 150 }]);
    status.dispose();
  });

  it('it stays on its layer, above the task bar, and goes against an edge within 10 px (m_bCling)', () => {
    const status = new BuffStatus(art, document, { place: { x: 100, y: 100 }, layoutBottom: () => 48 });
    inLayer(status, 800, 600);
    status.update([buff(20, 50000), buff(49, 50000)], SKILLS, 0);
    const icon = status.element.querySelector('.hud-buff')!;
    press(icon, 'pointerdown', 100, 100);
    press(window as unknown as Element, 'pointermove', 5, 7); // within 10 px of the top left: against it
    expect([status.element.style.left, status.element.style.top]).toEqual(['0px', '0px']);
    // the extent is two icons and the fold button on a row (2026-12-28): 2 x 35 + 34 wide, 34 high; the room ends 48 px
    // above the layer's bottom
    press(window as unknown as Element, 'pointermove', 2000, 2000);
    expect([status.element.style.left, status.element.style.top]).toEqual(['696px', '518px']);
    press(window as unknown as Element, 'pointerup', 2000, 2000);
    status.dispose();
  });

  it('a press beside the icons is not taken (the box lets it through), and without a place the CSS one stands', () => {
    const status = new BuffStatus(art, document);
    inLayer(status);
    status.update([buff(49, 50000)], SKILLS, 0);
    expect(status.element.style.left).toBe('');
    press(status.element, 'pointerdown', 10, 10);
    press(window as unknown as Element, 'pointermove', 300, 300);
    expect(status.element.style.left).toBe('');
    status.dispose();
  });

  it('refit keeps a placed display on a layer that got smaller', () => {
    const status = new BuffStatus(art, document, { place: { x: 700, y: 500 } });
    const layer = inLayer(status, 800, 600);
    status.update([buff(49, 50000)], SKILLS, 0);
    Object.defineProperty(layer, 'clientWidth', { value: 400 });
    Object.defineProperty(layer, 'clientHeight', { value: 300 });
    status.refit();
    expect([status.element.style.left, status.element.style.top]).toEqual(['331px', '266px']);
    status.dispose();
  });
});

describe('the vertical layout (2026-12-02: m_BuffIconViewOpt, WndField.cpp:18511-18666)', () => {
  const ids = [20, 49, 61, 20, 49, 61, 20, 49];
  const places = (status: BuffStatus): string[][] =>
    [...status.element.querySelectorAll<HTMLElement>('.hud-buff')].map((icon) => [icon.style.left, icon.style.top]);

  it('a double-click on an icon lays them in columns of 7 down, kept by onLayout; another goes back across', () => {
    let now = 1000;
    const layouts: boolean[] = [];
    const status = new BuffStatus(art, document, { now: () => now, onLayout: (vertical) => layouts.push(vertical) });
    status.update(ids.map((id) => buff(id, 50000)), SKILLS, 0);
    expect(places(status)[7]).toEqual(['0px', '35px']);
    status.element.querySelector('.hud-buff')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    status.update(ids.map((id) => buff(id, 49000)), SKILLS, 1);
    expect(status.isVertical).toBe(true);
    expect(places(status)[6]).toEqual(['0px', '210px']);
    expect(places(status)[7]).toEqual(['35px', '0px']);
    // SetBuffIconInfo's window, 4 by 7
    expect([status.element.style.width, status.element.style.height]).toEqual(['140px', '245px']);
    expect(status.element.hasAttribute('data-vertical')).toBe(true);
    now += 2000;
    status.element.querySelector('.hud-buff')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    status.update(ids.map((id) => buff(id, 48000)), SKILLS, 2);
    expect(places(status)[7]).toEqual(['0px', '35px']);
    expect(layouts).toEqual([true, false]);
    status.dispose();
  });

  it('starts as it was left (vertical), and two taps within 500 ms flip it once, with its dblclick', () => {
    let now = 1000;
    const status = new BuffStatus(art, document, { now: () => now, vertical: true });
    status.update(ids.map((id) => buff(id, 50000)), SKILLS, 0);
    expect(places(status)[1]).toEqual(['0px', '35px']);
    const icon = status.element.querySelector('.hud-buff')!;
    const tap = (): void => void icon.dispatchEvent(Object.assign(new Event('pointerup', { bubbles: true }), { pointerType: 'touch' }));
    tap();
    now += 300;
    tap();
    icon.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); // the browser's own, of the same double tap
    status.update(ids.map((id) => buff(id, 49000)), SKILLS, 1);
    expect(status.isVertical).toBe(false);
    expect(places(status)[1]).toEqual(['35px', '0px']);
    status.dispose();
  });

  it("the Scroll of Return's double-click still goes back and leaves the layout", () => {
    let back = 0;
    const items = new Map([[10469, { name: 'Scroll of Return', icon: 'ui/item/itm_sysscrreturn.png' }]]);
    const status = new BuffStatus(art, document, { items, onReturnScroll: () => back++ });
    status.update([{ buffType: 0, id: 10469, level: 0, leftMs: 3_600_000, totalMs: 14_400_000 }], SKILLS, 0);
    status.element.querySelector('.hud-buff')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect([back, status.isVertical]).toEqual([1, false]);
    status.dispose();
  });

  it('on a phone the icons are 18 px apart both ways', () => {
    const status = new BuffStatus(art, document, { phone: () => true, vertical: true });
    status.update(ids.map((id) => buff(id, 50000)), SKILLS, 0);
    expect(places(status)[1]).toEqual(['0px', '18px']);
    expect(places(status)[7]).toEqual(['18px', '0px']);
    status.dispose();
  });
});

describe('on a phone (2026-11-05, the owner: half size)', () => {
  it('icons 17 px and 1 px apart both ways (owner 2026-12-28), 7 a row', () => {
    const status = new BuffStatus(art, document, { phone: () => true });
    status.update([20, 49, 61, 20, 49, 61, 20, 49].map((id) => buff(id, 50000)), SKILLS, 0);
    const icons = [...status.element.querySelectorAll<HTMLElement>('.hud-buff')];
    expect([icons[1]!.style.left, icons[7]!.style.top, icons[0]!.style.width]).toEqual(['18px', '18px', '17px']);
    expect(status.element.style.width).toBe('126px');
    expect(status.element.dataset.phone).toBe('');
    status.dispose();
  });

  it('turned into a desktop size again, the icons are full size', () => {
    let phone = true;
    const status = new BuffStatus(art, document, { phone: () => phone });
    status.update([buff(49, 50000)], SKILLS, 0);
    phone = false;
    status.update([buff(49, 49000)], SKILLS, 1);
    expect(status.element.querySelector<HTMLElement>('.hud-buff')!.style.width).toBe('34px');
    expect(status.element.dataset.phone).toBeUndefined();
    status.dispose();
  });
});

describe('the pictures in their cells (custom, owner 2026-12-28: "line it up perfectly")', () => {
  it("a skill's frame, 28 of its 32 px from (0, 2), and an item's whole picture fill the same cell", () => {
    const items = new Map([[10270, { name: 'Grilled Eel', icon: 'ui/item/itm_eel.png' }]]);
    const status = new BuffStatus(art, document, { items });
    status.update([buff(49, 50000), { buffType: 0, id: 10270, level: 0, leftMs: 60_000, totalMs: 60_000 }], SKILLS, 0);
    const [skillIcon, itemIcon] = [...status.element.querySelectorAll<HTMLElement>('.hud-buff')];
    expect([skillIcon!, itemIcon!].map((icon) => [icon.style.width, icon.style.height])).toEqual([['34px', '34px'], ['34px', '34px']]);
    const picture = skillIcon!.querySelector('img')!.style, scale = parseFloat(picture.width) / 32;
    // the frame's left, top, width and height in the cell
    expect([parseFloat(picture.left), parseFloat(picture.top) + 2 * scale, 28 * scale].map((n) => Math.round(n * 1000) / 1000)).toEqual([0, 0, 34]);
    const whole = itemIcon!.querySelector('img')!.style;
    expect([whole.left, whole.top, whole.width, whole.height]).toEqual(['0px', '0px', '34px', '34px']);
    status.dispose();
  });
});

describe('the item buffs and the Scroll of Return (CWndWorld::RenderBuffIcon, WndWorld.cpp:9691-9760; Piece 7 M3)', () => {
  const ITEMS = new Map([
    [10469, { name: 'Scroll of Return', icon: 'ui/item/itm_sysscrreturn.png' }],
    [10270, { name: 'Grilled Eel', icon: 'ui/item/itm_eel.png' }],
  ]);
  const itemBuff = (id: number, leftMs: number): BuffShown => ({ buffType: 0, id, level: 0, leftMs, totalMs: 14_400_000 });

  it("an item buff shows the item's icon, after the skill buffs", () => {
    const status = new BuffStatus(art, document, { items: ITEMS });
    status.update([itemBuff(10270, 3_600_000), buff(49, 50000)], SKILLS, 0);
    const icons = [...status.element.querySelectorAll<HTMLElement>('.hud-buff')];
    expect(icons.map((i) => i.querySelector('img')!.getAttribute('src')))
      .toEqual(['/assets/ui/icon/skill_49.png', '/assets/ui/item/itm_eel.png']);
    expect(icons[1]!.title).toContain('Grilled Eel');
    // the second, on the next place of the row
    expect(icons[1]!.style.left).toBe('35px');
  });

  it("the Scroll of Return's icon blinks, with hours left", () => {
    const status = new BuffStatus(art, document, { items: ITEMS });
    status.update([itemBuff(10469, 3_600_000)], SKILLS, 0);
    const icon = status.element.querySelector<HTMLElement>('.hud-buff')!;
    const first = Number(icon.style.opacity);
    status.update([itemBuff(10469, 3_599_000)], SKILLS, 1);
    expect(Number(icon.style.opacity)).toBeLessThan(first); // bFlash = TRUE for II_SYS_SYS_SCR_RETURN (:9725)
  });

  it('a double-click on it goes back', () => {
    let back = 0;
    const status = new BuffStatus(art, document, { items: ITEMS, onReturnScroll: () => back++ });
    status.update([itemBuff(10270, 3_600_000), itemBuff(10469, 3_600_000)], SKILLS, 0);
    const [eel, scroll] = [...status.element.querySelectorAll<HTMLElement>('.hud-buff')];
    eel!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(back).toBe(0);
    scroll!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(back).toBe(1);
  });

  it("the feed pocket's double-click turns it off (SendFeedPocketInactive, WndWorld.cpp:7280-7283; pets R3)", () => {
    let off = 0, back = 0;
    const items = new Map([...ITEMS, [21035, { name: 'Feed Bag', icon: 'ui/item/itm_syssysscrpetfeedpocket.png' }]]);
    const status = new BuffStatus(art, document, { items, onFeedPocket: () => off++, onReturnScroll: () => back++ });
    status.update([itemBuff(10270, 3_600_000), itemBuff(21035, 3_600_000)], SKILLS, 0);
    const [eel, pocket] = [...status.element.querySelectorAll<HTMLElement>('.hud-buff')];
    eel!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(off).toBe(0);
    pocket!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect([off, back]).toEqual([1, 0]);
  });

  it("an item buff's time is under it in one unit (2026-11-14); 999999999 ms shows none (WndWorld.cpp:9315-9330, 11197-11227)", () => {
    const texts = (tid: string): string | undefined =>
      ({ TID_PK_LIMIT_DAY: '%.1dday', TID_PK_LIMIT_HOUR: '%.1dhr', TID_PK_LIMIT_MINUTE: '%.1dmin', TID_PK_LIMIT_SECOND: '%.1dsec' })[tid];
    const status = new BuffStatus(art, document, { items: ITEMS, texts });
    const time = (leftMs: number, totalMs = 14_400_000): string | null | undefined => {
      status.update([{ buffType: 0, id: 10270, level: 0, leftMs, totalMs }], SKILLS, 0);
      return status.element.querySelector('.hud-buff-time')?.textContent;
    };
    expect(time(2 * 86_400_000 + 5000, 3 * 86_400_000)).toBe('2d');
    expect(time(3 * 3_600_000 + 1000)).toBe('3h');
    expect(time(59 * 60_000 + 59_000)).toBe('59m');
    expect(time(45_500)).toBe('45s');
    expect(time(5_000_000, 999_999_999)).toBeUndefined();
    expect(status.element.querySelector('.hud-buff-seconds')).toBeNull();
  });

  it("a BUFF_ITEM2's time is its level, the seconds it had left (CBuffItem2::SerializeLevel, buff.cpp:604-620)", () => {
    const status = new BuffStatus(art, document, { items: ITEMS });
    status.update([{ buffType: 3, id: 10270, level: 7200, leftMs: 7_190_000, totalMs: 7_200_000 }], SKILLS, 0);
    expect(status.element.querySelector<HTMLElement>('.hud-buff')!.title.split('\n')).toEqual(['Grilled Eel', '01:59:50']);
  });

  it('two taps within 500 ms go back, two 600 ms apart do not', () => {
    let back = 0;
    let now = 1000;
    const status = new BuffStatus(art, document, { items: ITEMS, onReturnScroll: () => back++, now: () => now });
    status.update([itemBuff(10469, 3_600_000)], SKILLS, 0);
    const scroll = status.element.querySelector<HTMLElement>('.hud-buff')!;
    const tap = (): void => void scroll.dispatchEvent(Object.assign(new Event('pointerup', { bubbles: true }), { pointerType: 'touch' }));
    tap();
    now += 600;
    tap();
    expect(back).toBe(0);
    now += 400;
    tap();
    expect(back).toBe(1);
  });
});

describe('the ES scrolls (CWndWorld::RenderExpBuffIcon, WndWorld.cpp:10236-10517)', () => {
  const ES = new Map([
    [26205, { name: 'Scroll of Amplification ES20', icon: 'ui/item/itm_sysscrampesa.png' }],
    [26206, { name: 'Scroll of Amplification ES1', icon: 'ui/item/itm_sysscrampesa1.png' }],
    [26207, { name: 'Scroll of Amplification ES2', icon: 'ui/item/itm_sysscrampesa2.png' }],
    [30148, { name: 'Scroll of Amplification ES (S)', icon: 'ui/item/itm_sysscrampess.png' }],
    [30149, { name: 'Scroll of Amplification ES (S1)', icon: 'ui/item/itm_sysscrampess.png' }],
    [30150, { name: 'Scroll of Amplification ES (S2)', icon: 'ui/item/itm_sysscrampess.png' }],
  ]);
  const TEXTS: Record<string, string> = {
    TID_GAME_EXPITEM_TOOLTIP: 'Acquired EXP', TID_GAME_EXPITEM_TOOLTIP1: 'Increases', TID_GAME_EXP_COUTMSG0: 'The time left',
    TID_GAME_EXP_COUTMSG1: 'First:', TID_GAME_EXP_COUTMSG2: 'Second:', TID_GAME_EXP_COUTMSG3: 'Third:',
  };
  const es = (id: number, leftMs: number): BuffShown => ({ buffType: 0, id, level: 0, leftMs, totalMs: 3_600_000 });

  it('A, A1 and A2 share one icon of A, the second and third at half size under it', () => {
    const status = new BuffStatus(art, document, { items: ES, texts: (tid) => TEXTS[tid] });
    status.update([es(26205, 3_000_000), es(26206, 1_500_000), es(26207, 65_000)], SKILLS, 0, { level: 30 });
    const icons = [...status.element.querySelectorAll<HTMLElement>('.hud-buff')];
    expect(icons).toHaveLength(1);
    const imgs = [...icons[0]!.querySelectorAll('img')];
    expect(imgs.map((img) => img.getAttribute('src'))).toEqual(Array(3).fill('/assets/ui/item/itm_sysscrampesa.png'));
    expect([imgs[1]!.style.left, imgs[1]!.style.top, imgs[1]!.style.width]).toEqual(['5.3125px', '31.875px', '17px']);
    expect(imgs[2]!.style.left).toBe('23.375px');
    expect(icons[0]!.title.split('\n')).toEqual([
      'Scroll of Amplification ES20', 'Acquired EXP 150% Increases', 'The time left', '  First: 50:00 ', '  Second: 25:00 ',
      '  Third: 01:05 ',
    ]);
    // no blinking, and no time under it
    expect(icons[0]!.style.opacity).toBe(String(192 / 255));
    expect(icons[0]!.querySelector('.hud-buff-time')).toBeNull();
    status.dispose();
  });

  it('the bonus by count and level: 1 is 50%, 2 is 100% under 61, 3 is 100% from 41 (the S scroll as under 41)', () => {
    const status = new BuffStatus(art, document, { items: ES, texts: (tid) => TEXTS[tid] });
    const bonus = (ids: number[], level: number): string => {
      status.update(ids.map((id) => es(id, 600_000)), SKILLS, 0, { level });
      return status.element.querySelector<HTMLElement>('.hud-buff')!.title.split('\n')[1]!;
    };
    expect(bonus([26205], 70)).toBe('Acquired EXP 50% Increases');
    expect(bonus([26205, 26206], 60)).toBe('Acquired EXP 100% Increases');
    expect(bonus([26205, 26206], 61)).toBe('Acquired EXP 50% Increases');
    expect(bonus([26205, 26206, 26207], 50)).toBe('Acquired EXP 100% Increases');
    expect(bonus([30148, 30149, 30150], 90)).toBe('Acquired EXP 150% Increases');
    status.dispose();
  });
});

describe('the premium timers (SM modes, CWndWorld::RenderSMBuff, WndWorld.cpp:10519-10624)', () => {
  const ITEMS = new Map([
    [10212, { name: 'Full Shout 15', icon: 'ui/item/itm_shout.png' }],
    [10430, { name: 'Scroll of Blessing', icon: 'ui/item/itm_blessing.png', circleTime: 1 }],
    [10209, { name: 'Bull Hamstern', icon: 'ui/item/itm_ham.png', circleTime: 900 }],
    [10366, { name: 'STR Penalty', icon: 'ui/item/itm_penstr.png' }],
  ]);
  const TEXTS: Record<string, string> = { TID_GAME_COND_USE: 'Takes effect when player dies.', TID_PK_LIMIT_MINUTE: '%.1dmin', TID_PK_LIMIT_SECOND: '%.1dsec' };
  const make = () => new BuffStatus(art, document, { items: ITEMS, texts: (tid) => TEXTS[tid] });

  it("shown only in its last 30 minutes (to 30:59), with its item's icon and the time left", () => {
    const status = make();
    status.update([], SKILLS, 0, { sm: [{ type: 4, seconds: 31 * 60 }] });
    expect(status.element.hidden).toBe(true);
    status.update([], SKILLS, 1, { sm: [{ type: 4, seconds: 30 * 60 + 59 }] });
    const icon = status.element.querySelector<HTMLElement>('.hud-buff')!;
    expect(icon.querySelector('img')!.getAttribute('src')).toBe('/assets/ui/item/itm_shout.png');
    expect(icon.title.split('\n')).toEqual(['Full Shout 15', '30:59']);
    expect(icon.querySelector('.hud-buff-time')!.textContent).toBe('30m');
    status.dispose();
  });

  it('the stat penalties always show; Blessing says when it works, with no time and no blinking', () => {
    const status = make();
    status.update([], SKILLS, 0, { sm: [{ type: 11, seconds: 7200 }, { type: 20, seconds: 30 }] });
    const [penalty, blessing] = [...status.element.querySelectorAll<HTMLElement>('.hud-buff')];
    expect(penalty!.title.split('\n')).toEqual(['STR Penalty', '02:00:00']);
    expect(blessing!.title.split('\n')).toEqual(['Scroll of Blessing', 'Takes effect when player dies.']);
    expect(blessing!.querySelector('.hud-buff-time')).toBeNull();
    status.update([], SKILLS, 1, { sm: [{ type: 11, seconds: 7199 }, { type: 20, seconds: 30 }] });
    expect(blessing!.style.opacity).toBe(String(192 / 255));
    status.dispose();
  });

  it('under 60 s it blinks; a resist mode with no element known is left out', () => {
    const status = make();
    status.update([], SKILLS, 0, { sm: [{ type: 8, seconds: 59 }, { type: 16, seconds: 50 }] });
    const icons = status.element.querySelectorAll<HTMLElement>('.hud-buff');
    expect(icons).toHaveLength(1);
    expect(Number(icons[0]!.style.opacity)).toBeLessThan(192 / 255);
    status.dispose();
  });

  it("the element stones (16-18) show their element's stone (OnResistSMMode, DPClient.cpp:6070-6125)", () => {
    const stones = new Map([
      [10277, { name: 'Fire Stone', icon: 'ui/item/itm_fire.png' }], [10280, { name: 'Lightning Stone', icon: 'ui/item/itm_elec.png' }],
      [10284, { name: 'Wind Defense Stone', icon: 'ui/item/itm_dewind.png' }],
    ]);
    const status = new BuffStatus(art, document, { items: stones, texts: (tid) => TEXTS[tid] });
    status.update([], SKILLS, 0, {
      sm: [{ type: 16, seconds: 600 }, { type: 17, seconds: 600 }, { type: 18, seconds: 600 }],
      resist: { left: 1, right: 3, defense: 4 }, // FIRE, ELECTRICITY, WIND
    });
    const names = [...status.element.querySelectorAll<HTMLElement>('.hud-buff')].map((icon) => icon.title.split('\n')[0]);
    expect(names).toEqual(['Fire Stone', 'Lightning Stone', 'Wind Defense Stone']);
    status.update([], SKILLS, 1, { sm: [{ type: 16, seconds: 600 }], resist: { left: 0xff, right: 0xff, defense: 0xff } });
    expect(status.element.hidden).toBe(true);
    status.dispose();
  });
});

describe('the angel\'s buff icon (2026-11-10, Summon Angel; CWndWorld::RenderBuffIcon, WndWorld.cpp:9247-9370)', () => {
  const ITEMS = new Map([[30036, { name: 'Blue Angel', icon: 'ui/item/itm_sys_sys_que_angelblue.png', kind3: 95 }]]);
  const angelBuff: BuffShown = { buffType: 0, id: 30036, level: 0, leftMs: 999_000_000, totalMs: 999_999_999 };

  it('its tooltip has the percent after the name; it blinks only at 100; a press asks for the full angel', () => {
    let percent = 42, presses = 0;
    const status = new BuffStatus(art, document, {
      items: ITEMS, angelPercent: (id) => (id === 30036 ? percent : null), onAngelPress: () => presses++,
    });
    status.update([angelBuff], SKILLS, 0);
    const icon = status.element.querySelector<HTMLElement>('.hud-buff')!;
    expect(icon.title.split('\n')[0]).toBe('Blue Angel   42%');
    const steady = Number(icon.style.opacity);
    status.update([angelBuff], SKILLS, 1);
    expect(Number(icon.style.opacity)).toBe(steady);
    percent = 100;
    status.update([angelBuff], SKILLS, 2);
    status.update([angelBuff], SKILLS, 3);
    expect(Number(icon.style.opacity)).toBeLessThan(steady);
    expect(icon.title.split('\n')[0]).toBe('Blue Angel   100%');
    icon.click();
    expect(presses).toBe(1);
    status.dispose();
  });
});

describe('the fold button (custom, owner 2026-12-28: "Make Buff Section collapsible", − and + like one more icon at their end)', () => {
  const ids = [20, 49, 61, 20, 49, 61, 20, 49];
  const some = (n: number, leftMs = 50000): BuffShown[] => ids.slice(0, n).map((id) => buff(id, leftMs));
  const buttonOf = (status: BuffStatus): HTMLButtonElement => status.element.querySelector<HTMLButtonElement>('.hud-buff-fold')!;
  /** Its box: left, top, width and height, as the numbers of its style. */
  const boxOf = (status: BuffStatus): number[] => {
    const { left, top, width, height } = buttonOf(status).style;
    return [left, top, width, height].map((px) => Math.round(parseFloat(px) * 10) / 10);
  };
  const places = (status: BuffStatus): string[][] =>
    [...status.element.querySelectorAll<HTMLElement>('.hud-buff')].map((icon) => [icon.style.left, icon.style.top]);

  it('stands in the slot after the last icon, as big as an icon; the icons keep theirs', () => {
    const status = new BuffStatus(art, document);
    status.update(some(2), SKILLS, 0);
    const button = buttonOf(status);
    expect([button.getAttribute('aria-expanded'), button.title]).toEqual(['true', 'Hide buffs']);
    expect(boxOf(status)).toEqual([70, 0, 34, 34]);
    expect(places(status)).toEqual([['0px', '0px'], ['35px', '0px']]);
    expect(status.element.hasAttribute('data-folded')).toBe(false);
    // a full row: the next one's first slot, as an eighth buff would; then after the eighth
    status.update(some(7), SKILLS, 1);
    expect(boxOf(status)).toEqual([0, 35, 34, 34]);
    status.update(some(8), SKILLS, 2);
    expect(boxOf(status)).toEqual([35, 35, 34, 34]);
    // the same element throughout: a press on it survives a buff that comes
    expect(buttonOf(status)).toBe(button);
    status.dispose();
  });

  it("a press folds the icons away at once, the button alone in the first one's slot; another brings them back; each is told", () => {
    const folds: boolean[] = [];
    const status = new BuffStatus(art, document, { onFold: (folded) => folds.push(folded) });
    status.update(some(2), SKILLS, 0);
    const button = buttonOf(status);
    button.click();
    expect([status.isFolded, status.element.hasAttribute('data-folded')]).toEqual([true, true]);
    expect(boxOf(status)).toEqual([0, 0, 34, 34]);
    expect([button.getAttribute('aria-expanded'), button.title]).toEqual(['false', 'Show buffs']);
    button.click();
    expect([status.isFolded, status.element.hasAttribute('data-folded')]).toEqual([false, false]);
    expect(boxOf(status)).toEqual([70, 0, 34, 34]);
    expect(folds).toEqual([true, false]);
    status.dispose();
  });

  it('starts as it was left (folded), and only hides: the times go on, a new buff joins, nothing is told', () => {
    const folds: boolean[] = [];
    const status = new BuffStatus(art, document, { folded: true, onFold: (folded) => folds.push(folded) });
    status.update(some(1, 45500), SKILLS, 0);
    expect(status.element.hidden).toBe(false);
    expect(status.element.hasAttribute('data-folded')).toBe(true);
    expect(status.element.querySelector('.hud-buff-seconds')!.textContent).toBe('45s');
    status.update(some(2, 30000), SKILLS, 1);
    expect([...status.element.querySelectorAll('.hud-buff-seconds')].map((label) => label.textContent)).toEqual(['30s', '30s']);
    expect(status.element.hasAttribute('data-folded')).toBe(true);
    expect(boxOf(status)).toEqual([0, 0, 34, 34]);
    expect(folds).toEqual([]);
    status.dispose();
  });

  it('with no buff there is no button either, folded or not', () => {
    const status = new BuffStatus(art, document, { folded: true });
    status.update(some(1), SKILLS, 0);
    status.update([], SKILLS, 1);
    expect(status.element.hidden).toBe(true);
    status.dispose();
  });

  it('a press on it neither moves the display nor flips its layout', () => {
    const layouts: boolean[] = [];
    const status = new BuffStatus(art, document, { place: { x: 100, y: 100 }, onLayout: (vertical) => layouts.push(vertical) });
    document.body.append(status.element);
    status.update(some(2), SKILLS, 0);
    const button = buttonOf(status);
    const press = (target: EventTarget, type: string, x: number): void => {
      target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: 110, button: 0 }), { pointerId: 1 }));
    };
    press(button, 'pointerdown', 180);
    press(window, 'pointermove', 300);
    press(window, 'pointerup', 300);
    button.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(status.element.style.left).toBe('100px');
    expect([status.isVertical, layouts]).toEqual([false, []]);
    status.dispose();
  });

  it('under the last icon of the vertical layout, and as small as the icons on a phone', () => {
    const status = new BuffStatus(art, document, { phone: () => true, vertical: true });
    status.update(some(8), SKILLS, 0);
    // the second column's second slot
    expect(boxOf(status)).toEqual([18, 18, 17, 17]);
    status.dispose();
  });

  it("the style sheet hides the folded icons, shows + then, and gives a finger more than the phone's small button", async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const css = readFileSync(resolve('apps/client/src/style.css'), 'utf8');
    expect(css).toMatch(/\.hud-buffs\[data-folded\] > \.hud-buff \{ display: none; \}/);
    expect(css).toMatch(/\.hud-buff-fold-bar \{ transform: scaleY\(0\);/);
    expect(css).toMatch(/\.hud-buffs\[data-folded\] \.hud-buff-fold-bar \{ transform: none; \}/);
    expect(css).toMatch(/\.hud-buffs\[data-phone\] > \.hud-buff-fold::before \{[^}]*inset: -1px -20px -20px -1px;/);
  });
});
