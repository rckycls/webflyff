// @vitest-environment jsdom
// The phone's window shortcuts at the top right (2026-11-10, owner): each shows the icon Neuz's Start menu gives the same
// window, alone, with no box; a shortcut with no such icon keeps its text.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { APPLETS, AppId } from '../src/world/hud/applets';
import type { UiArt } from '../src/world/hud/art';
import { ALL_SHORTCUTS, DEFAULT_SHORTCUTS, MOBILE_SHORTCUTS, MobileTools, iconCssSize, shortcutTip, startMenuName } from '../src/world/hud/mobileTools';

const art = (have: (key: string) => boolean = () => true): UiArt => ({
  url: (key) => (have(key) ? `/assets/${key}` : ''),
  sheets: null,
});

afterEach(() => {
  document.body.replaceChildren();
});

function rig(uiArt = art()) {
  const run = { skill: vi.fn(), bag: vi.fn(), character: vi.fn(), stats: vi.fn() };
  const tools = new MobileTools(uiArt, [
    { label: 'Skill', applet: AppId.SKILL3, run: run.skill },
    { label: 'Bag', applet: AppId.INVENTORY, run: run.bag },
    { label: 'Character', applet: AppId.CHARACTER3, run: run.character },
    { label: 'Stats', applet: null, run: run.stats },
  ], document);
  document.body.append(tools.element);
  const button = (label: string) => tools.buttons.find((b) => b.getAttribute('aria-label') === label)!;
  return { run, tools, button };
}

describe('MOBILE_SHORTCUTS (2026-11-10, owner: the important windows of the Start menu)', () => {
  it("lists ten windows in two rows of five (2026-11-20, owner: the Teleport in Auto Play's place, rearranged), each with its applet's icon", () => {
    expect(MOBILE_SHORTCUTS.map(({ label, applet, window }) => [label, applet, window])).toEqual([
      ['Character', AppId.CHARACTER3, 'character'],
      ['Bag', AppId.INVENTORY, 'inventory'],
      ['Skill', AppId.SKILL3, 'skills'],
      ['Dungeons', AppId.DUNGEONS, 'dungeons'], // custom (owner 2026-12-08): in the Quest Diary's place
      ['Teleport', AppId.TELEPORT, 'teleport'],
      ['Item Directory', AppId.ITEM_DIRECTORY, 'itemDirectory'], // 2026-11-28 (owner: rows of six)
      ['World Map', AppId.MAP, 'worldmap'],
      ['Party', AppId.PARTY, 'party'],
      ['Messenger', AppId.MESSENGER_EX, 'messenger'],
      ['Pet Filter', AppId.PETFILTER, 'petFilter'],
      ['Siege Ranking', AppId.SIEGE_RANKING, 'siegeRanking'],
      ['Redeem Code', AppId.REDEEM_CODE, 'redeemCode'],
      ['Duration', AppId.COMM_ITEM, 'itemTime'], // 2026-12-08 (owner): the Item Time window, in the third row
    ]);
  });

  it('ranks them in their order but Character after Bag and Skill', () => {
    const byRank = [...MOBILE_SHORTCUTS].sort((a, b) => a.rank - b.rank).map(({ label }) => label);
    expect(byRank).toEqual(['Bag', 'Skill', 'Character', 'Dungeons', 'Teleport', 'World Map', 'Party', 'Messenger', 'Pet Filter', 'Siege Ranking', 'Item Directory', 'Redeem Code', 'Duration']);
  });

  it("shows the client's own windows' icons without their frame (src/icons/bare, ownIcons.ts)", () => {
    const tools = new MobileTools(art(), MOBILE_SHORTCUTS.map((shortcut) => ({ ...shortcut, run: () => {} })), document);
    const icon = (label: string) => tools.buttons.find((b) => b.getAttribute('aria-label') === label)!
      .querySelector<HTMLElement>('.hud-mobile-tool-icon')!.style.backgroundImage;
    expect(icon('Teleport')).toBe('url("/assets/ui/bare/icon_teleport.png")');
    expect(icon('Pet Filter')).toBe('url("/assets/ui/bare/icon_petfilter.png")');
    expect(icon('Siege Ranking')).toBe('url("/assets/ui/bare/icon_siegeranking.png")');
    expect(icon('Item Directory')).toBe('url("/assets/ui/bare/icon_itemdirectory.png")');
    expect(icon('Redeem Code')).toBe('url("/assets/ui/bare/icon_redeemcode.png")');
    expect(icon('Dungeons')).toBe('url("/assets/ui/bare/icon_dungeons.png")'); // custom (owner 2026-12-08)
    // 2026-12-08 (owner): APP_COMM_ITEM's Start-menu icon, frameless (uiStage BARE_ICONS)
    expect(icon('Duration')).toBe('url("/assets/ui/bare/icon_citemtime.png")');
    tools.dispose();
  });

  it('marks each button with its rank', () => {
    const tools = new MobileTools(art(), MOBILE_SHORTCUTS.map((shortcut) => ({ ...shortcut, run: () => {} })), document);
    expect(tools.buttons.map((b) => [b.getAttribute('aria-label'), b.dataset.rank])).toEqual(
      MOBILE_SHORTCUTS.map(({ label, rank }) => [label, String(rank)]),
    );
    tools.dispose();
  });
});

describe('MobileTools.arrange (custom, owner 2026-12-14: which icons show, at most 12, and their order)', () => {
  const make = () => {
    const tools = new MobileTools(art(), [
      ...ALL_SHORTCUTS.map((shortcut) => ({ ...shortcut, id: shortcut.window, run: () => {} })),
      { label: 'Stats', applet: null, run: () => {} },
    ], document);
    const extra = document.createElement('button');
    extra.setAttribute('aria-label', 'Full Screen');
    tools.element.append(extra);
    document.body.append(tools.element);
    const shown = () => [...tools.element.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
    const columns = () => tools.element.style.getPropertyValue('--hud-shortcut-columns');
    return { tools, shown, columns };
  };

  it('offers the other windows too, and shows the first 12 of the old row unless chosen otherwise', () => {
    expect(ALL_SHORTCUTS.slice(0, 13)).toEqual(MOBILE_SHORTCUTS);
    expect(ALL_SHORTCUTS.slice(13).map((s) => s.label)).toEqual([
      'Status', 'Backpack', 'Quest Diary', 'Motion', 'Navigator', 'Chatting', 'Couple', 'Party Finder', 'Guild', 'Guild Finder',
      'Cases', 'Quiz Event', 'Arena 6v6', 'Vote', 'VIP Drops', 'Invite Friends', 'Auto Play', 'Advance Assist', 'Awaken', 'Job Change', 'Private Shop', 'My Stall', 'Housing', 'Quick Sell', 'Option',
    ]);
    expect(new Set(ALL_SHORTCUTS.map((s) => s.window)).size).toBe(ALL_SHORTCUTS.length);
    expect(DEFAULT_SHORTCUTS).toEqual(MOBILE_SHORTCUTS.slice(0, 12).map((s) => s.window));
  });

  it('gives every offered window an icon', () => {
    for (const { label, applet } of ALL_SHORTCUTS) expect(APPLETS.get(applet)?.icon, label).toBeTruthy();
  });

  it('holds only the chosen ones, in their order, Stats and Full Screen after them, six to a row', () => {
    const { tools, shown, columns } = make();
    tools.arrange(DEFAULT_SHORTCUTS);
    expect(shown()).toEqual([...MOBILE_SHORTCUTS.slice(0, 12).map((s) => s.label), 'Stats', 'Full Screen']);
    expect(columns()).toBe('6');
    tools.arrange(['awaken', 'partyFinder', 'inventory']);
    expect(shown()).toEqual(['Awaken', 'Party Finder', 'Bag', 'Stats', 'Full Screen']);
    expect(columns()).toBe('3');
    tools.arrange([]);
    expect(shown()).toEqual(['Stats', 'Full Screen']);
    expect(columns()).toBe('1');
    // the list of the buttons keeps every one, in the order made (Stats last)
    expect(tools.buttons).toHaveLength(ALL_SHORTCUTS.length + 1);
    expect(tools.buttons.at(-1)!.getAttribute('aria-label')).toBe('Stats');
    tools.dispose();
  });
});

describe('MobileTools', () => {
  it('is a toolbar named Window shortcuts', () => {
    const { tools } = rig();
    expect(tools.element.getAttribute('role')).toBe('toolbar');
    expect(tools.element.getAttribute('aria-label')).toBe('Window shortcuts');
    expect(tools.element.classList.contains('hud-mobile-tools')).toBe(true);
    tools.dispose();
  });

  it("shows each applet's Start-menu icon and no text, its name as label (no browser tooltip: the task bar's, below)", () => {
    const { tools, button } = rig();
    for (const [label, key] of [
      ['Skill', 'ui/bare/icon_skill.png'], ['Bag', 'ui/bare/icon_inventory.png'], ['Character', 'ui/bare/icon_character.png'],
    ] as const) {
      const b = button(label);
      expect(b.title).toBe('');
      expect(b.textContent).toBe('');
      expect(b.dataset.icon).toBe('');
      const icon = b.querySelector<HTMLElement>('.hud-mobile-tool-icon')!;
      expect(icon.style.backgroundImage).toBe(`url("/assets/${key}")`);
      expect(icon.getAttribute('aria-hidden')).toBe('true');
    }
    tools.dispose();
  });

  it('keeps the text of a shortcut with no Start-menu icon', () => {
    const { tools, button } = rig();
    const stats = button('Stats');
    expect(stats.textContent).toBe('Stats');
    expect(stats.title).toBe('Stats');
    expect(stats.dataset.icon).toBeUndefined();
    expect(stats.querySelector('.hud-mobile-tool-icon')).toBeNull();
    tools.dispose();
  });

  it('shows the framed icon when its frameless copy was not converted', () => {
    const { tools, button } = rig(art((key) => !key.startsWith('ui/bare/')));
    expect(button('Skill').querySelector<HTMLElement>('.hud-mobile-tool-icon')!.style.backgroundImage)
      .toBe('url("/assets/ui/icon_skill.png")');
    tools.dispose();
  });

  it('keeps the text when the icon picture is missing', () => {
    const { tools, button } = rig(art((key) => !key.endsWith('icon_skill.png')));
    expect(button('Skill').textContent).toBe('Skill');
    expect(button('Skill').dataset.icon).toBeUndefined();
    expect(button('Bag').dataset.icon).toBe('');
    tools.dispose();
  });

  it('runs the action of the shortcut pressed', () => {
    const { run, tools, button } = rig();
    button('Bag').click();
    button('Stats').click();
    expect(run.bag).toHaveBeenCalledOnce();
    expect(run.stats).toHaveBeenCalledOnce();
    expect(run.skill).not.toHaveBeenCalled();
    tools.dispose();
  });

  it('sizes the icons to a whole multiple of their 32 px in device pixels, for the whole page (the target bar steps aside)', () => {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2.625 });
    const { tools, button } = rig();
    const root = document.documentElement.style;
    expect(root.getPropertyValue('--hud-mobile-icon')).toBe(`${(32 * 3) / 2.625}px`);
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 });
    window.dispatchEvent(new Event('resize'));
    expect(root.getPropertyValue('--hud-mobile-icon')).toBe('32px');
    expect(button('Skill')).toBeDefined();
    tools.dispose();
    expect(root.getPropertyValue('--hud-mobile-icon')).toBe('');
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 1 });
  });
});

// 2026-11-20 (owner, "add the 10 icons like mobile in desktop as well"): under the mouse, the task bar's applet tooltip
// (PutTooTip, WndTaskBar.cpp:548-569): the Start menu's name, and "[Hotkey H]" in blue for one with a hotkey
describe('the shortcuts\' tooltips (desktop)', () => {
  const hover = (button: HTMLElement, pointerType: string, type = 'pointerenter') => {
    const event = new Event(type);
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    button.dispatchEvent(event);
  };
  const tip = () => document.querySelector<HTMLElement>('.hud-shortcut-tooltip');

  it("names each of the thirteen as the Start menu's line does, with the Start menu's hotkey", () => {
    expect(MOBILE_SHORTCUTS.map(({ applet, label }) => shortcutTip(applet, label).map((line) => line.map((run) => run.text).join(''))))
      .toEqual([
        ['Character', '[Hotkey H]'], ['Inventory', '[Hotkey I]'], ['Skills', '[Hotkey K]'], ['Dungeons'],
        ['Teleport'], ['Item Directory'], ['World Map', '[Hotkey M]'], ['Party', '[Hotkey P]'], ['Messenger', '[Hotkey E]'], ['Pet Filter', '[Hotkey U]'],
        ['Siege Ranking'], ['Redeem Code'],
        ['Duration', '[Hotkey J]'], // 2026-12-08 (owner): the Item Time window (APP_COMM_ITEM, FuncApplet.cpp:225)
      ]);
    expect(startMenuName(AppId.PARTY)).toBe('Party'); // in the Social folder (2026-12-08; Community before)
    expect(startMenuName(1)).toBeNull();
  });

  it('the name in black, the hotkey line in blue, in the texts catalog\'s word', () => {
    expect(shortcutTip(AppId.INVENTORY, 'Bag', 'Raccourci')).toEqual([
      [{ text: 'Inventory', color: 0x000000 }], [{ text: '[Raccourci I]', color: 0x0000ff }],
    ]);
  });

  it('shows the tooltip while the mouse is over an icon, not for a finger; a press or leaving takes it away', () => {
    const { tools, button } = rig();
    hover(button('Bag'), 'touch');
    expect(tip()).toBeNull();
    hover(button('Bag'), 'mouse');
    expect(tip()!.textContent).toBe('Inventory[Hotkey I]');
    expect(tip()!.classList.contains('hud-taskbar-tooltip')).toBe(true);
    hover(button('Bag'), 'mouse', 'pointerleave');
    expect(tip()).toBeNull();
    hover(button('Skill'), 'mouse');
    expect(tip()!.textContent).toBe('Skills[Hotkey K]');
    button('Skill').click();
    expect(tip()).toBeNull();
    hover(button('Skill'), 'mouse');
    tools.dispose();
    expect(tip()).toBeNull();
  });
});

describe('iconCssSize', () => {
  it('is 32 CSS px at a whole pixel ratio', () => {
    expect(iconCssSize(1)).toBe(32);
    expect(iconCssSize(2)).toBe(32);
    expect(iconCssSize(3)).toBe(32);
  });

  it('is the nearest whole multiple of 32 device px, never under 32, at any other ratio', () => {
    expect(iconCssSize(2.625) * 2.625).toBeCloseTo(96);
    expect(iconCssSize(1.5) * 1.5).toBeCloseTo(64);
    expect(iconCssSize(1.25) * 1.25).toBeCloseTo(32);
    expect(iconCssSize(0.8) * 0.8).toBeCloseTo(32);
  });

  it('is 32 for a ratio it cannot read', () => {
    expect(iconCssSize(Number.NaN)).toBe(32);
    expect(iconCssSize(0)).toBe(32);
  });
});

describe('MobileTools.setAlerts (custom, owner 2026-11-30: a red dot when something waits in the window)', () => {
  it('marks the named shortcuts and unmarks the others', () => {
    const { tools, button } = rig();
    tools.setAlerts(new Set(['Character', 'Skill']));
    expect(button('Character').hasAttribute('data-alert')).toBe(true);
    expect(button('Skill').hasAttribute('data-alert')).toBe(true);
    expect(button('Bag').hasAttribute('data-alert')).toBe(false);
    tools.setAlerts(new Set(['Skill']));
    expect(button('Character').hasAttribute('data-alert')).toBe(false);
    expect(button('Skill').hasAttribute('data-alert')).toBe(true);
    tools.setAlerts(new Set());
    expect(tools.buttons.some((b) => b.hasAttribute('data-alert'))).toBe(false);
    tools.dispose();
  });
});
