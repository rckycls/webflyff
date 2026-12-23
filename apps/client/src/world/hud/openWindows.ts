// 2026-11-27 (owner: "a lot of players are experiencing lags, glitchings and total fps drops"): what the style sheet asks
// of the open windows, as attributes of the world's element. It asked `.world:has(.hud-inventory:not([hidden])) ...` (a
// phone's sticks hide while a window is open, the nearby items under the bag, ...): 40 rules, 31 questions, each a search
// of the world's ~6,600 elements, and Chromium asked them again at every style pass of the world, many a frame. In a town
// crowd with a phone's CPU (4x slower) that was 90 ms of a 130 ms frame; without them 3 ms. Here each question is asked
// only when a window it is about changes (shown, hidden, put in or taken out, turned compact or a phone's window), and its
// answer is `data-has-<name>` on the world's element, which the rules now ask instead (`.world[data-has-inventory] ...`).
// The selectors are the rules' own (an `:is()` written out as a list, the same elements), so the answers are the ones
// `:has()` gave.

/** A question of the style sheet: `data-has-<name>` is on the world's element while one of its elements matches `selector`. */
export interface OpenWindowMark {
  name: string;
  selector: string;
}

export const OPEN_WINDOW_MARKS: readonly OpenWindowMark[] = [
  { name: 'status', selector: '.hud-status:not([hidden])' },
  { name: 'navigator', selector: '.hud-navigator:not([hidden])' },
  { name: 'inventory', selector: '.hud-inventory:not([hidden])' },
  { name: 'quests', selector: '.hud-quests:not([hidden])' },
  { name: 'inventory-mobile', selector: '.hud-inventory[data-mobile-window]:not([hidden])' },
  { name: 'landscape-panels', selector: '.hud-character-landscape:not([hidden]), .hud-skills-landscape:not([hidden])' },
  // custom (owner 2026-12-01): and the Dungeons window
  // custom (owner 2026-11-30): the Party Finder too, so a phone's action buttons stand aside for it as for the party window
  { name: 'party', selector: '.hud-party:not([hidden]), .hud-party-finder:not([hidden]), .hud-dungeons:not([hidden])' },
  { name: 'select-village', selector: '.hud-select-village:not([hidden])' },
  { name: 'teleporter', selector: '.hud-teleporter:not([hidden])' },
  { name: 'worldmap', selector: '.hud-worldmap:not([hidden])' },
  { name: 'flight', selector: '.hud-flight:not([hidden])' },
  {
    name: 'quests-inventory-mobile',
    selector: '.hud-quests[data-mobile-window]:not([hidden]), .hud-inventory[data-mobile-window]:not([hidden])',
  },
  {
    name: 'landscape-panels-or-travel',
    selector: '.hud-character-landscape:not([hidden]), .hud-skills-landscape:not([hidden]), .hud-select-village:not([hidden]), '
      + '.hud-teleporter:not([hidden])',
  },
  { name: 'messenger', selector: '.hud-messenger:not([hidden])' },
  { name: 'trade', selector: '.hud-trade:not([hidden])' },
  // custom (owner 2026-11-30): the Guild Finder too, so a phone's action buttons stand aside for it as for the guild window
  { name: 'guild', selector: '.hud-guild:not([hidden]), .hud-guild-finder:not([hidden])' },
  { name: 'heaven-tower', selector: '.hud-heaven-tower:not([hidden])' },
  { name: 'bank', selector: '.hud-bank:not([hidden])' },
  { name: 'guild-bank', selector: '.hud-guild-bank:not([hidden])' },
  { name: 'summon-angel', selector: '.hud-summon-angel:not([hidden])' },
  { name: 'lord', selector: '.hud-lord:not([hidden])' },
  {
    name: 'item-windows',
    selector: '.hud-jewel:not(.hud-resist-item):not([hidden]), .hud-smelt-safety:not([hidden]), .hud-post:not([hidden]), '
      + '.hud-post-read:not([hidden]), .hud-vendor:not([hidden])',
  },
  { name: 'housing', selector: '.hud-housing:not([hidden])' },
  { name: 'gh-storage', selector: '.hud-gh-storage:not([hidden])' },
  { name: 'gh-showone', selector: '.hud-gh-showone:not([hidden])' },
  { name: 'beauty', selector: '.hud-beauty:not([hidden])' },
  { name: 'gc', selector: '.hud-gc:not([hidden])' },
  { name: 'siege-guild-compact', selector: '.hud-siege[data-compact] .hud-siege-guild:not([hidden])' },
  {
    name: 'quests-inventory-auto-play-mobile',
    selector: '.hud-quests[data-mobile-window]:not([hidden]), .hud-inventory[data-mobile-window]:not([hidden]), '
      + '.hud-auto-play[data-mobile-window]:not([hidden])',
  },
  { name: 'bagex', selector: '.hud-bagex:not([hidden])' },
  { name: 'item-dir', selector: '.hud-item-dir:not([hidden])' },
  // custom (owner 2026-12-02): the daily dungeon's goal list shown (the phone's quest tracker makes way for it)
  { name: 'dungeon-goals', selector: '.hud-dungeon-goals:not([hidden])' },
  // custom (owner 2026-12-23): the Arena's team, in the same place
  { name: 'arena-team', selector: '.hud-arena-team:not([hidden])' },
  // custom (owner 2026-12-15): the grade's screen: a phone's Jump and quick slots, under its icons, stand aside
  { name: 'dungeon-grade', selector: '.hud-dungeon-grade:not([hidden])' },
];

/** The attributes a mark's answer can change with: the window's own (`hidden`, a phone's `data-mobile-window`, ...). */
const WATCHED_ATTRIBUTES = ['hidden', 'class', 'data-mobile-window', 'data-compact'];

/**
 * Keeps `data-has-<name>` on `world` for each mark, from now until the returned stop: set now, and again whenever an
 * element with one of the marks' classes is changed, added or taken out under it (a mutation of anything else, such as a
 * gauge or a list in a window, asks nothing).
 */
export function watchOpenWindows(world: HTMLElement, marks: readonly OpenWindowMark[] = OPEN_WINDOW_MARKS): () => void {
  const classes = new Set(marks.flatMap((mark) => [...mark.selector.matchAll(/\.([\w-]+)/g)].map((m) => m[1]!)));
  const anyClass = [...classes].map((name) => `.${name}`).join(', ');
  const ofAMark = (node: Node): boolean => {
    if (node.nodeType !== 1) return false;
    const element = node as Element;
    for (const name of element.classList) if (classes.has(name)) return true;
    // a layer put in or taken out with windows in it (the HUD's own, a modal's)
    return element.childElementCount > 0 && element.querySelector(anyClass) !== null;
  };
  const apply = (): void => {
    for (const { name, selector } of marks) {
      const on = world.querySelector(selector) !== null;
      const attribute = `data-has-${name}`;
      if (world.hasAttribute(attribute) !== on) world.toggleAttribute(attribute, on);
    }
  };
  const observer = new (world.ownerDocument.defaultView?.MutationObserver ?? MutationObserver)((records) => {
    for (const record of records) {
      if (record.type === 'attributes' ? ofAMark(record.target)
        : [...record.addedNodes].some(ofAMark) || [...record.removedNodes].some(ofAMark)) {
        apply();
        return;
      }
    }
  });
  observer.observe(world, { subtree: true, childList: true, attributes: true, attributeFilter: WATCHED_ATTRIBUTES });
  apply();
  return () => observer.disconnect();
}
