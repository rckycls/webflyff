// @vitest-environment jsdom
// The skill window (Piece 7 M2, [R §11]): GetSkillPoint's places (_Interface/WndField.cpp:6978-7393), and since 2026-12-07
// (skill tabs) the Vagrant's, the first job's and the second job's trees in tabs, laid out and joined by arrows by code
// (skillTree.ts), the Master and Hero skills in a row under the second job's tree.

import { afterEach, describe, expect, it } from 'vitest';
import type { WebSkill } from '@flyffweb/formats';
import { NULL_ID } from '@flyffweb/protocol';
import type { SkillSlot, WorldMessage } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import { HERO_PICTURES, sectionOf, skillPlaceOf } from '../src/world/hud/skillPlaces';
import { SkillWindow, skillTooltip } from '../src/world/hud/skillWindow';
import type { SkillHand } from '../src/world/hud/skillWindow';
import type { OwnState } from '../src/world/OwnState';
import { MERCENARY, OWN_ID, VAGRANT, newVagrant, ownGameData } from './helpers/ownState';
import { CLEAN_HIT, FLURRY, OVER_CUT } from './helpers/skills';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };

/** `SI_MER_ONE_SPLMASH` and `SI_MER_SHIELD_PROTECTION` (`Resource/defineSkill.h:23`, :26), Mercenary skills. */
const SPLMASH: WebSkill = { ...CLEAN_HIT, id: 4, name: 'Splmash', jobType: 1, job: 1, reqLevel: 15, icon: 'ui/skill_meronesplmash.png' };
const PROTECTION: WebSkill = { ...CLEAN_HIT, id: 9, name: 'Protection', jobType: 1, job: 1, reqLevel: 15, icon: 'ui/skill_mershiprotec.png' };
const SKILLS = new Map([CLEAN_HIT, FLURRY, OVER_CUT, SPLMASH, PROTECTION].map((skill) => [skill.id, skill]));
const DATA = { skills: SKILLS, texts: new Map(), jobs: [VAGRANT, MERCENARY] };

const hand: SkillHand = {
  carrySkill: () => {}, pickSkill: () => {}, pickedSkill: null, dropPick: () => {}, queueSkill: () => {},
};

function layer(width = 800, height = 600): HTMLElement {
  const element = document.createElement('div');
  Object.defineProperty(element, 'clientWidth', { value: width });
  Object.defineProperty(element, 'clientHeight', { value: height });
  document.body.append(element);
  return element;
}

/** The 45 slots after the change: the Vagrant's three, Splmash at 1 and Protection at 0 in slots 3 and 4. */
function mercenarySlots(): SkillSlot[] {
  return Array.from({ length: 45 }, (_, i) => (
    i < 3 ? { skill: i + 1, level: 0 } : i === 3 ? { skill: 4, level: 1 } : i === 4 ? { skill: 9, level: 0 }
      : { skill: NULL_ID, level: 0 }
  ));
}

const jobChange = (): WorldMessage => ({ type: 'setJobSkill', job: 1, skills: mercenarySlots() });

/** A Vagrant at 15 with the Mercenary's job row in its catalog, its skills able to be shown. */
function vagrant15(): OwnState {
  return newVagrant(15, undefined, ownGameData({ skills: new Map(SKILLS), jobs: [VAGRANT, MERCENARY] }));
}

const windows: SkillWindow[] = [];
function windowOn(own: OwnState, data = DATA, on = layer()): SkillWindow {
  const tree = new SkillWindow(art, data, () => {}, hand);
  windows.push(tree);
  on.append(tree.frame.element, tree.warning.element);
  tree.toggle(own);
  return tree;
}

/** The skills of the tab shown: [ id, left, top ]. */
const shown = (tree: SkillWindow) => [...tree.frame.element.querySelectorAll<HTMLElement>('.hud-skill')]
  .filter((element) => !element.hidden).map((element) => [element.dataset.skill, element.style.left, element.style.top]);
/** Every skill laid out, by tab. */
const byTab = (tree: SkillWindow) => [0, 1, 2].map((tab) => [...tree.frame.element
  .querySelectorAll<HTMLElement>(`.hud-skill[data-tab="${tab}"]`)].map((element) => element.dataset.skill));
/** The tabs' titles, and whether each can be pressed. */
const tabs = (tree: SkillWindow) => [...tree.frame.element.querySelectorAll<HTMLButtonElement>('.hud-skills-tabs .hud-tab-title')]
  .map((title) => [title.textContent, !title.disabled]);
const tabTitle = (tree: SkillWindow, tab: number) =>
  tree.frame.element.querySelector<HTMLButtonElement>(`.hud-skills-tabs .hud-tab-title[data-tab="${tab}"]`)!;
const skillAt = (tree: SkillWindow, id: number) => {
  const element = tree.frame.element.querySelector<HTMLElement>(`.hud-skill[data-skill="${id}"]`)!;
  return { left: parseFloat(element.style.left), top: parseFloat(element.style.top), hidden: element.hidden };
};
/** The arrows of tab `tab`, `from>to`, sorted. */
const links = (tree: SkillWindow, tab: number) => [...tree.frame.element
  .querySelectorAll(`.hud-skills-tree[data-tab="${tab}"] [data-link]`)].map((link) => link.getAttribute('data-link')).sort();
const panelBox = (tree: SkillWindow) => {
  const panel = tree.frame.element.querySelector<HTMLElement>('.hud-skills-panel')!;
  return {
    left: parseFloat(panel.style.left), top: parseFloat(panel.style.top),
    width: parseFloat(panel.style.width), height: parseFloat(panel.style.height),
  };
};

afterEach(() => {
  for (const tree of windows.splice(0)) tree.dispose();
  document.body.replaceChildren();
});

/** Runs `body` with the phone's media query matched. */
function onPhone(body: () => void): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true, value: (query: string) => ({ matches: query === '(max-width: 1600px) and (pointer: coarse)' }),
  });
  try {
    body();
  } finally {
    delete (window as { matchMedia?: unknown }).matchMedia;
  }
}

describe('the skill window\'s tabs (2026-12-07, owner: "Vagrant, First Job, Second Job Tabs")', () => {
  it('places every first-job skill where GetSkillPoint puts it: ( nRectX - 3, nRectY + 76 )', () => {
    expect(skillPlaceOf(4)).toEqual({ x: 31, y: 185 }); // Splmash, WndField.cpp:7197
    expect(skillPlaceOf(9)).toEqual({ x: 31, y: 237 }); // Protection, :7198
    expect(skillPlaceOf(44)).toEqual({ x: 15, y: 211 }); // Healing
    expect(skillPlaceOf(121)).toEqual({ x: 31, y: 172 }); // Mental Strike
    expect(skillPlaceOf(206)).toEqual({ x: 31, y: 173 }); // Pulling
    expect(skillPlaceOf(200)).toEqual({ x: 181, y: 276 }); // Arrow Rain
    expect(skillPlaceOf(1)).toEqual({ x: 62, y: 103 }); // the Vagrant's Clean Hit
    expect(skillPlaceOf(50)).toEqual({ x: 199, y: 211 }); // Cannon Ball
    expect(skillPlaceOf(999)).toBeUndefined();
  });

  it("a Vagrant: the first and second job's tabs greyed and not pressable, the window small, the three skills centred", () => {
    const tree = windowOn(vagrant15());
    expect(tabs(tree)).toEqual([['Vagrant', true], ['First Job', false], ['Second Job', false]]);
    expect(tree.currentTab).toBe(0);
    expect(tree.frame.size).toEqual({ width: 256, height: 170 });
    expect(tree.frame.position).toEqual({ x: 800 - 256, y: 600 - 170 });
    // the panel ( 6, 84, 232 x 48 ): the row 139 px wide and 27 tall in its middle
    expect(panelBox(tree)).toEqual({ left: 6, top: 84, width: 232, height: 48 });
    expect(shown(tree)).toEqual([['1', '53px', '95px'], ['2', '109px', '95px'], ['3', '165px', '95px']]);
    expect(links(tree, 0)).toEqual(['1>2', '2>3']);
    // a greyed tab does nothing
    tree.showTab(1);
    tabTitle(tree, 2).click();
    expect(tree.currentTab).toBe(0);
  });

  it("a Mercenary opens on the Mercenary's tab; the Vagrant's skills are a press away; the window fits the taller tree", () => {
    const own = vagrant15();
    own.apply(jobChange(), OWN_ID);
    const tree = windowOn(own);
    expect(tabs(tree)).toEqual([['Vagrant', true], ['Mercenary', true], ['Second Job', false]]);
    expect(tree.currentTab).toBe(1);
    expect(tabTitle(tree, 1).getAttribute('aria-selected')).toBe('true');
    expect(byTab(tree)).toEqual([['1', '2', '3'], ['4', '9'], []]);
    // Splmash two of V15's rows over Protection (a gap for Shield Bash's row), in the middle of the panel ( 6, 84, 232 x 128 )
    expect(panelBox(tree)).toEqual({ left: 6, top: 84, width: 232, height: 128 });
    expect(shown(tree)).toEqual([['4', '109px', '97px'], ['9', '109px', '173px']]);
    expect(tree.frame.size).toEqual({ width: 256, height: 84 + 128 + 6 + 32 });
    tabTitle(tree, 0).click();
    expect(tree.currentTab).toBe(0);
    expect(shown(tree).map(([id]) => id)).toEqual(['1', '2', '3']);
    expect(skillAt(tree, 4).hidden).toBe(true);
    // the other tabs' arrows are hidden
    const svg = (tab: number) => tree.frame.element.querySelector<SVGElement>(`.hud-skills-tree[data-tab="${tab}"]`)!;
    expect([svg(0).style.display, svg(1).style.display, svg(2).style.display]).toEqual(['', 'none', 'none']);
  });

  it('points placed, then a tab change: the plan and the chosen skill stay', () => {
    const own = vagrant15();
    own.apply(jobChange(), OWN_ID);
    own.skillPoint = 10;
    const tree = windowOn(own);
    const splmash = tree.frame.element.querySelector<HTMLElement>('.hud-skill[data-skill="4"]')!;
    splmash.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(tree.chosenSkill).toBe(4);
    tree.frame.element.querySelector<HTMLButtonElement>('[data-button="plus"]')!.click();
    const plan = tree.skillPlan!;
    const level = plan.result()[3]!.level;
    expect(plan.changed).toBe(true);
    tabTitle(tree, 0).click();
    tabTitle(tree, 1).click();
    expect(tree.skillPlan).toBe(plan);
    expect(plan.result()[3]!.level).toBe(level);
    expect(tree.chosenSkill).toBe(4);
  });

  it('an open window reloads on SET_JOB_SKILL: the new tab shown, the window grown and at the bottom right again', () => {
    const own = vagrant15();
    const tree = windowOn(own);
    expect(tree.currentTab).toBe(0);
    const message = jobChange();
    own.apply(message, OWN_ID);
    tree.onMessage(OWN_ID, message, own);
    tree.update(own);
    expect(tree.currentTab).toBe(1);
    expect(tabs(tree)[1]).toEqual(['Mercenary', true]);
    expect(byTab(tree)).toEqual([['1', '2', '3'], ['4', '9'], []]);
    expect(tree.frame.size).toEqual({ width: 256, height: 250 });
    expect(tree.frame.position).toEqual({ x: 800 - 256, y: 600 - 250 });
  });

  it("on a phone: the header in a column on the left, the strip and the panel on the right, the window under 800 px", () => {
    onPhone(() => {
      const own = vagrant15();
      own.apply(jobChange(), OWN_ID);
      const tree = windowOn(own);
      // the panel 304 px wide at ( 184, 38 ) (300 in 8 px tiles), as tall as the Mercenary's tree (40 px icons, rows 54 apart) and its padding
      expect(panelBox(tree)).toEqual({ left: 184, top: 38, width: 304, height: 176 });
      expect(tree.frame.size.width).toBe(184 + 304 + 8 + 12);
      expect(tree.frame.size.width).toBeLessThan(800);
      expect(shown(tree)).toEqual([['4', '316px', '52px'], ['9', '316px', '160px']]);
      const strip = tree.frame.element.querySelector<HTMLElement>('.hud-skills-tabs')!;
      expect([strip.style.left, strip.style.top, strip.style.width, strip.style.transform]).toEqual(['184px', '8px', '200px', 'scale(1.5)']);
      // the Vagrant's three spread to the phone's widest step, 84 px
      tabTitle(tree, 0).click();
      expect(shown(tree)).toEqual([['1', '232px', '106px'], ['2', '316px', '106px'], ['3', '400px', '106px']]);
      // + and - , Reset and Finish left of the panel
      for (const name of ['plus', 'minus', 'reset', 'finish']) {
        const button = tree.frame.element.querySelector<HTMLElement>(`[data-button="${name}"]`)!;
        expect(parseFloat(button.style.left)).toBeLessThan(184);
      }
    });
  });
});

describe('the arrows in each tab, on the PC and the phone (2026-12-07: drawn by code on both)', () => {
  const skill = (id: number, job: number, reqs: number[] = []): WebSkill => ({
    ...CLEAN_HIT, id, name: `Skill ${id}`, jobType: job < 6 ? 1 : 2, job, reqLevel: 15,
    reqSkills: reqs.map((req) => ({ skill: req, level: 1 })), icon: `ui/skill_${id}.png`,
  });
  // the Magician's (job 4): Mental Strike, Blinkpool and Swordwind need it, Flame Ball needs it, Flame Geyser needs Flame Ball,
  // Fire Strike needs Flame Geyser; the Elementor's (13): Firebird needs Fire Strike (the tab before), Burningfield needs
  // Firebird, Earthquake needs Stone Spear (not in the set), Meteo Shower needs Burningfield and Earthquake
  const magic = [skill(121, 4), skill(107, 4, [121]), skill(64, 4, [121]), skill(69, 4, [121]), skill(65, 4, [64]), skill(30, 4, [65])];
  const elementor = [skill(168, 13, [30]), skill(170, 13, [168]), skill(176, 13, [174]), skill(183, 13, [170, 176])];
  const catalog = new Map([CLEAN_HIT, FLURRY, OVER_CUT, ...magic, ...elementor].map((s) => [s.id, s]));
  const jobs = Array.from({ length: 32 }, (_, i) => ({ ...MERCENARY, title: `Job ${i}` }));

  function elementorWindow(): SkillWindow {
    const own = newVagrant(70, undefined, ownGameData({ skills: catalog, jobs }));
    const ids = [1, 2, 3, ...magic.map((s) => s.id), ...elementor.map((s) => s.id)];
    const slots: SkillSlot[] = Array.from({ length: 45 }, (_, i) => ({ skill: ids[i] ?? NULL_ID, level: 0 }));
    own.apply({ type: 'setJobSkill', job: 13, skills: slots }, OWN_ID);
    return windowOn(own, { skills: catalog, texts: new Map(), jobs });
  }

  for (const device of ['PC', 'phone'] as const) {
    it(`on the ${device}: an arrow from each skill to the skills of its own tab that need it, none across tabs`, () => {
      const run = device === 'phone' ? onPhone : (body: () => void) => body();
      run(() => {
        const tree = elementorWindow();
        expect(tree.currentTab).toBe(2);
        expect(tabs(tree)).toEqual([['Job 0', true], ['Job 4', true], ['Job 13', true]]);
        expect(links(tree, 0)).toEqual(['1>2', '2>3']);
        expect(links(tree, 1)).toEqual(['121>107', '121>64', '121>69', '64>65', '65>30']);
        // Fire Strike > Firebird crosses into the tab before, Stone Spear is not shown: neither has an arrow
        expect(links(tree, 2)).toEqual(['168>170', '170>183', '176>183']);
        // the arrows are under the icons, and take no presses
        const svg = tree.frame.element.querySelector<SVGElement>('.hud-skills-tree[data-tab="1"]')!;
        const first = tree.frame.element.querySelector('.hud-skill')!;
        expect(svg.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(svg.getAttribute('aria-hidden')).toBe('true');
      });
    });
  }

  it("on the phone each tree keeps its shape (a skill's column and row), 40 px icons, centred in the panel", () => {
    onPhone(() => {
      const tree = elementorWindow();
      const at = (id: number) => skillAt(tree, id);
      // the first job's: Blinkpool under Mental Strike, Flame Ball beside it, Swordwind under Flame Ball, Flame Geyser next
      expect(at(107).left).toBe(at(121).left);
      expect(at(107).top).toBeGreaterThan(at(121).top + 40);
      expect(at(64).top).toBe(at(121).top);
      expect(at(64).left).toBeGreaterThan(at(121).left + 40);
      expect(at(69).left).toBe(at(64).left);
      expect(at(69).top).toBeGreaterThan(at(64).top + 40);
      expect(at(65).left).toBeGreaterThan(at(64).left + 40);
      // Meteo Shower ( 134, 246 ) sits between Burningfield's row ( 234 ) and Earthquake's ( 260 )
      expect(at(183).top).toBeGreaterThan(at(170).top);
      expect(at(183).top).toBeLessThan(at(176).top);
      // every tab's skills inside the panel, as far from its left as from its right (a pixel either way)
      const panel = panelBox(tree);
      for (const ids of [[1, 2, 3], magic.map((s) => s.id), elementor.map((s) => s.id)]) {
        const lefts = ids.map((id) => at(id).left), tops = ids.map((id) => at(id).top);
        const [left, right] = [Math.min(...lefts), Math.max(...lefts) + 40];
        expect(left).toBeGreaterThanOrEqual(panel.left);
        expect(right).toBeLessThanOrEqual(panel.left + panel.width);
        expect(Math.abs((left - panel.left) - (panel.left + panel.width - right))).toBeLessThanOrEqual(1);
        expect(Math.max(...tops) + 40).toBeLessThanOrEqual(panel.top + panel.height);
      }
    });
  });
});

describe('the second jobs (2026-11-05: their skills were never drawn)', () => {
  /** `SI_PSY_NLG_DEMONOLGY` and `SI_MAG_MAG_MENTALSTRIKE`: a Psykeeper's own skill and its Magician skill. */
  const DEMONOLOGY: WebSkill = { ...CLEAN_HIT, id: 160, name: 'Demonology', jobType: 2, job: 12, reqLevel: 60, icon: 'ui/skill_psynlgdemonolgy.png' };
  const MENTAL: WebSkill = { ...CLEAN_HIT, id: 121, name: 'Mental Strike', jobType: 1, job: 4, reqLevel: 15, icon: 'ui/skill_magmagmentalstr.png' };
  const jobs = Array.from({ length: 32 }, (_, i) => ({ ...MERCENARY, title: i === 0 ? 'Vagrant' : i === 4 ? 'Magician' : i === 12 ? 'Psykeeper' : `Job ${i}` }));

  it('places a second job\'s skills in the lower section ( nRectX - 8 + 6, nRectY - 228 + 346 ), 2 px up', () => {
    // GetSkillPoint, WndField.cpp:7307: Demonology at ( 34, 260 ) of MAX_PROFESSIONAL; WIDC_STATIC7's top left ( 6, 346 )
    expect(skillPlaceOf(160)).toEqual({ x: 32, y: 376 });
    // SI_KNT_TWOSW_CHARGE ( 34, 260 ), :7213; SI_RAG_BOW_SILENTARROW ( 134, 312 ), :7350
    expect(skillPlaceOf(133)).toEqual({ x: 32, y: 376 });
    expect(skillPlaceOf(220)).toEqual({ x: 132, y: 428 });
  });

  it('a Psykeeper, a Psykeeper Master and Hero: the tabs Vagrant, Magician and Psykeeper, on the Psykeeper\'s, every skill', () => {
    const skills = new Map([...SKILLS, [121, MENTAL], [160, DEMONOLOGY]]);
    for (const job of [12, 22, 30]) {
      const own = newVagrant(60, undefined, ownGameData({ skills, jobs }));
      const slots: SkillSlot[] = Array.from({ length: 45 }, (_, i) => (
        i < 3 ? { skill: i + 1, level: 1 } : i === 3 ? { skill: 121, level: 0 } : i === 4 ? { skill: 160, level: 0 } : { skill: NULL_ID, level: 0 }
      ));
      own.apply({ type: 'setJobSkill', job, skills: slots }, OWN_ID);
      const tree = windowOn(own, { skills, texts: new Map(), jobs });
      expect(tabs(tree)).toEqual([['Vagrant', true], ['Magician', true], ['Psykeeper', true]]);
      expect(tree.currentTab).toBe(2);
      expect(byTab(tree)).toEqual([['1', '2', '3'], ['121'], ['160']]);
      expect(tree.frame.element.querySelectorAll('.hud-skills-job-panel, .hud-skills-pro-panel, .hud-skills-heading')).toHaveLength(0);
      tree.dispose();
    }
  });
});

describe('the Master and Hero skills in the second job\'s tab (2026-11-30; 2026-12-07 a row under the tree)', () => {
  /** `SI_BLD_MASTER_ONEHANDMASTER` (309, job 17), `SI_BLD_HERO_DEFFENCE` (237, job 25), `SI_BLD_SUP_BERSERK` (143, level 65). */
  const MASTERY: WebSkill = {
    ...CLEAN_HIT, id: 309, name: 'Special One-handed Mastery', jobType: 5, job: 17, reqLevel: 60, maxLevel: 5, icon: 'ui/skill_bldonehandmaster.png',
  };
  const DEFENSE: WebSkill = {
    ...CLEAN_HIT, id: 237, name: 'Ultimate Defense', jobType: 6, job: 25, reqLevel: 120, maxLevel: 5, icon: 'ui/skill_ragdefence.png',
  };
  const BERSERK: WebSkill = { ...CLEAN_HIT, id: 143, name: 'Berserk', jobType: 2, job: 7, reqLevel: 65, icon: 'ui/skill_bldsupberserk.png' };
  const skills = new Map([...SKILLS, ...[MASTERY, DEFENSE, BERSERK].map((skill): [number, WebSkill] => [skill.id, skill])]);
  const jobs = Array.from({ length: 32 }, (_, i) => ({ ...MERCENARY, title: `Job ${i}` }));

  /** A Blade line's slots (CMover::AddChangeJob): Berserk in slot 23, the Master skill in 43, the Hero skill in 44. */
  function bladeSlots(master: number | null, hero: number | null): SkillSlot[] {
    return Array.from({ length: 45 }, (_, i) => (
      i < 3 ? { skill: i + 1, level: 1 } : i === 23 ? { skill: 143, level: 1 }
        : i === 43 && master !== null ? { skill: 309, level: master } : i === 44 && hero !== null ? { skill: 237, level: hero }
          : { skill: NULL_ID, level: 0 }
    ));
  }
  function bladeOwn(job: number, level: number, master: number | null, hero: number | null): OwnState {
    const own = newVagrant(level, undefined, ownGameData({ skills, jobs }));
    own.apply({ type: 'setJobSkill', job, skills: bladeSlots(master, hero) }, OWN_ID);
    return own;
  }
  const openOn = (own: OwnState) => windowOn(own, { skills, texts: new Map(), jobs }, layer(1280, 700));
  const picture = (tree: SkillWindow) => tree.frame.element.querySelector<HTMLImageElement>('.hud-skills-hero-picture')!;
  const skill = (tree: SkillWindow, id: number) => tree.frame.element.querySelector<HTMLElement>(`.hud-skill[data-skill="${id}"]`)!;

  it('places the eight Master skills at WIDC_CUSTOM5 ( 74, 540 ) and the eight Hero skills at WIDC_CUSTOM6 ( 142, 540 ), 2 px up', () => {
    for (const id of [309, 310, 311, 312, 313, 314, 315, 316]) expect([skillPlaceOf(id), sectionOf(id)]).toEqual([{ x: 74, y: 538 }, 3]);
    for (const id of [237, 238, 239, 240, 241, 242, 243, 244]) expect([skillPlaceOf(id), sectionOf(id)]).toEqual([{ x: 142, y: 538 }, 3]);
    // InitItem's m_strHeroSkilBg, a Hero job's only
    expect(HERO_PICTURES).toEqual({
      24: 'Back_Hero_KntDrawing.tga', 25: 'Back_Hero_BldDefence.tga', 26: 'Back_Hero_JstSilence.tga', 27: 'Back_Hero_RagHawkeye.tga',
      28: 'Back_Hero_RigReturn.tga', 29: 'Back_Hero_BilDisEnchant.tga', 30: 'Back_Hero_PsyStone.tga', 31: 'Back_Hero_EleCursemind.tga',
    });
  });

  it('a Blade Master at 60: the Master skill alone under the tree, centred, no arrow, no Hero picture, Berserk open', () => {
    const tree = openOn(bladeOwn(17, 60, 1, null));
    expect(tree.currentTab).toBe(2);
    expect(byTab(tree)[2]).toEqual(['143', '309']);
    // Berserk ( 109, 96 ), the Master skill a row and 8 px under it ( 109, 142 ): the tab 73 px tall in a 96 px panel
    expect(shown(tree)).toEqual([['143', '109px', '96px'], ['309', '109px', '142px']]);
    expect(links(tree, 2)).toEqual([]);
    expect(skill(tree, 309).dataset.level).toBe('1');
    expect(skill(tree, 309).hasAttribute('data-active')).toBe(true);
    expect(picture(tree).hidden).toBe(true);
    // a Master skips the level test: Berserk (65) is open at 60
    expect(skill(tree, 143).hasAttribute('data-active')).toBe(true);
    // at the bottom right of the layer, as tall as it is
    expect(tree.frame.size).toEqual({ width: 256, height: 84 + 96 + 6 + 32 });
    expect(tree.frame.position).toEqual({ x: 1280 - 256, y: 700 - 218 });
  });

  it('a Blade Hero at 121: the Master and Hero skills side by side, an arrow between, the Hero skill on its picture', () => {
    const tree = openOn(bladeOwn(25, 121, 5, 0));
    const [master, hero] = [skillAt(tree, 309), skillAt(tree, 237)];
    expect(hero.top).toBe(master.top);
    expect(hero.left).toBeGreaterThan(master.left + 27);
    // the row in the middle of the panel ( 6, 232 wide ), a pixel either way
    expect(Math.abs((master.left + hero.left + 27) / 2 - (6 + 232 / 2))).toBeLessThanOrEqual(1);
    expect(links(tree, 2)).toEqual(['309>237']);
    expect(picture(tree).hidden).toBe(false);
    expect([picture(tree).getAttribute('src'), picture(tree).style.left, picture(tree).style.top, picture(tree).style.width])
      .toEqual(['/assets/ui/back_hero_blddefence.png', `${hero.left}px`, `${hero.top}px`, '27px']);
    // under the skill: before it in the window
    expect(picture(tree).compareDocumentPosition(skill(tree, 237)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // the other tabs hide it
    tabTitle(tree, 0).click();
    expect(picture(tree).hidden).toBe(true);
    tabTitle(tree, 2).click();
    expect(picture(tree).hidden).toBe(false);
  });

  it('a Blade has no row; the job change to Master grows the window and puts it at the bottom right again', () => {
    const own = bladeOwn(7, 60, null, null);
    const tree = openOn(own);
    expect(tabs(tree)).toEqual([['Job 0', true], ['Job 1', true], ['Job 7', true]]);
    expect(byTab(tree)[2]).toEqual(['143']);
    const before = tree.frame.size.height;
    expect(skill(tree, 143).hasAttribute('data-active')).toBe(false); // a Blade at 60 has not Berserk's 65
    const message: WorldMessage = { type: 'setJobSkill', job: 17, skills: bladeSlots(1, null) };
    own.apply(message, OWN_ID);
    tree.onMessage(OWN_ID, message, own);
    const after = tree.frame.size.height;
    expect(after).toBeGreaterThan(before);
    expect(tree.frame.position).toEqual({ x: 1280 - 256, y: 700 - after });
    expect(byTab(tree)[2]).toEqual(['143', '309']);
  });

  it('on a phone: the two skills side by side under the tree, the picture 40 px at the Hero skill', () => {
    onPhone(() => {
      const tree = openOn(bladeOwn(25, 121, 5, 0));
      const [berserk, master, hero] = [skillAt(tree, 143), skillAt(tree, 309), skillAt(tree, 237)];
      expect(hero.top).toBe(master.top);
      expect(master.top).toBeGreaterThan(berserk.top + 40);
      expect(hero.left).toBeGreaterThan(master.left + 40);
      expect([picture(tree).style.left, picture(tree).style.top, picture(tree).style.width])
        .toEqual([`${hero.left}px`, `${hero.top}px`, '40px']);
      expect(links(tree, 2)).toEqual(['309>237']);
      expect(tree.frame.size.width).toBeLessThan(800);
    });
  });

  it("the tooltip's level line is not red for a Master or a Hero (PutToolTip_Skill, __LEGEND)", () => {
    const texts = new Map([['TID_GAME_BASESKILLLEVEL', { text: 'Character Level: %d' }]]);
    const line = (job: number) => skillTooltip(BERSERK, 1, true, { level: 60, skills: [], job }, skills, texts)
      .find((l) => l.text === 'Character Level: 65')!.color;
    expect(line(7)).toBe(0xffff0000);
    expect(line(17)).toBe(0xffffffff);
    expect(line(25)).toBe(0xffffffff);
  });
});
