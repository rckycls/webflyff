// custom (owner 2026-11-16, round 2 2026-11-29): the Pet Filter window, in the look of the Wakazaki pet filter it started
// from (RaGEZONE's APP_PETFILTER: WndTile00 tiles, group bars on WndEditTile200, ButtCheck.bmp checks, Apply on
// ButtCharApply.tga, the line "Choose the items you DO NOT want to pick up"). Round 2 has a box for every kind of item that
// drops (items/petFilter.ts): 36 in seven groups, five columns, with Check All and Clear All.
//
//   open           the checks from the kept filter, the window centred
//   a check        flips its box in the window's own copy
//   Check All / Clear All   every box, in the copy
//   Apply          keeps the copy, sends it to the World server and closes; closing any other way drops the changes
//
// 660 x 250: five columns 128 px apart, rows 20 px apart, as the round 1 window's.

import type { UiArt } from './art';
import { ResWindow } from './resWindow';
import type { ResControl, ResLayout, ResRect } from './resWindow';
import { sixFrameButton } from './radio';
import type { RadioButton } from './radio';
import { textButton } from './numpad';
import { PET_FILTER_BOXES, PET_FILTER_LABELS, PET_FILTER_TIPS } from '../items/petFilter';
import type { PetFilter, PetFilterBox } from '../items/petFilter';

const GROUP = 'WndEditTile200.tga';
/** The columns' left edges, and a row's top. */
const COLUMN = [8, 136, 264, 392, 520] as const;
const row = (r: number): number => 8 + 20 * r;
/** A group bar over one column, or (`span` 2) over two. */
const bar = (id: string, column: number, r: number, text: string, span = 1): ResControl => ({
  kind: 'static', id, rect: [COLUMN[column]!, row(r), COLUMN[column]! + 120 + (span - 1) * 128, row(r) + 16], group: GROUP, text,
});

/** The group bars, and the line along the bottom. */
const STATICS: readonly ResControl[] = [
  bar('WIDC_PF_FOOD', 0, 0, 'Food'),
  bar('WIDC_PF_JEWELLERY', 0, 5, 'Jewellery'),
  bar('WIDC_PF_WEAPONS', 1, 0, 'Weapons'),
  bar('WIDC_PF_ARMOUR', 1, 4, 'Armour'),
  bar('WIDC_PF_CARDS', 2, 0, 'Cards', 2),
  bar('WIDC_PF_MATERIALS', 2, 6, 'Materials', 2),
  bar('WIDC_PF_MISC', 4, 0, 'Misc.'),
  { kind: 'static', id: 'WIDC_PF_LINE', rect: [8, 190, 384, 206], group: GROUP, text: 'Choose the items you DO NOT want to pick up' },
];

/** Each box's place: column, row. */
const PLACES: Readonly<Record<PetFilterBox, readonly [column: number, row: number]>> = {
  hpFood: [0, 1], mpFood: [0, 2], fpFood: [0, 3], buff: [0, 4],
  necklace: [0, 6], earring: [0, 7], ring: [0, 8],
  weaponNormal: [1, 1], weaponGreen: [1, 2], weaponUltimate: [1, 3],
  armourNormal: [1, 5], armourGreen: [1, 6], shield: [1, 7], fashion: [1, 8],
  eleCard: [2, 1], card2: [2, 2], card3: [2, 3], card4: [2, 4], card7: [2, 5],
  cardD: [3, 1], cardC: [3, 2], cardB: [3, 3], cardA: [3, 4], wingCard: [3, 5],
  sunstone: [2, 7], moonstone: [2, 8], gems: [3, 7], craftStone: [3, 8],
  quest: [4, 1], scroll: [4, 2], boxes: [4, 3], keys: [4, 4], egg: [4, 5], events: [4, 6], beads: [4, 7], else: [4, 8],
};

/** The entry: 660 x 250, tiled; its bars, the place of Check All and Clear All, and Apply (the checks are added beside). */
export const PET_FILTER_LAYOUT: ResLayout = {
  title: 'Pet Filter',
  width: 660,
  height: 250,
  controls: [
    ...STATICS,
    { kind: 'custom', id: 'WIDC_PF_ALL', rect: [392, 188, 584, 210] },
    // ButtCharApply.tga is 200 x 20, four states of 50
    { kind: 'button', id: 'WIDC_BUTTON1', rect: [592, 189, 642, 209], picture: 'ButtCharApply.tga', label: 'Apply', quarter: 50 },
  ],
};

/** The Pet Filter window. */
export class PetFilterWindow {
  readonly window: ResWindow;
  /** Apply: the checked boxes, to keep and send. The window then closes. */
  onApply: (filter: PetFilter) => void = () => {};
  /** The window's own copy, kept only by Apply. */
  private draft = new Set<PetFilterBox>();
  private readonly checks = new Map<PetFilterBox, RadioButton>();
  private readonly checkAll: HTMLButtonElement;
  private readonly clearAll: HTMLButtonElement;

  constructor(art: UiArt, doc: Document = document) {
    const window = new ResWindow(PET_FILTER_LAYOUT, art, doc);
    window.frame.element.classList.add('hud-pet-filter');
    // 2026-11-16 (owner): above the phone's open bag, as the other windows a Start menu line opens
    window.frame.overBag = true;
    for (const control of STATICS) window.control(control.id).classList.add('is-centred');
    for (const box of PET_FILTER_BOXES) {
      const [column, r] = PLACES[box];
      const rect: ResRect = [COLUMN[column]!, row(r), COLUMN[column]! + 124, row(r) + 16];
      const label = PET_FILTER_LABELS[box];
      const check = sixFrameButton(doc, art, 'ButtCheck.bmp', 14, { left: rect[0], top: rect[1], width: rect[2] - rect[0], height: 16 },
        { role: 'checkbox', name: label, label, tooltip: PET_FILTER_TIPS[box] }, () => {
          if (this.draft.has(box)) this.draft.delete(box);
          else this.draft.add(box);
          this.draw();
        });
      check.element.dataset.control = `WIDC_PF_${box.toUpperCase()}`;
      this.checks.set(box, check);
      window.frame.body.append(check.element);
    }
    const word = (label: string, name: string, press: () => void): HTMLButtonElement => {
      const button = textButton(doc, label, press, name, 'petFilter');
      button.classList.add('auto-word');
      return button;
    };
    this.checkAll = word('Check All', 'all', () => { this.draft = new Set(PET_FILTER_BOXES); this.draw(); });
    this.clearAll = word('Clear All', 'none', () => { this.draft = new Set(); this.draw(); });
    window.control('WIDC_PF_ALL').append(this.checkAll, this.clearAll);
    const apply = window.button('WIDC_BUTTON1');
    apply.title = 'Save the Pet Filter settings and close the window.';
    // the phone's silver button's word (style.css)
    apply.dataset.word = 'Apply';
    apply.addEventListener('click', () => {
      this.onApply(new Set(this.draft));
      window.close();
    });
    this.window = window;
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  /** What goes in the windows' layer. */
  get element(): HTMLElement {
    return this.window.element;
  }

  /** The checks from the kept filter, centred. */
  open(filter: PetFilter): void {
    this.draft = new Set(filter);
    this.draw();
    this.window.open();
  }

  /** The Start menu line and U: open it, or close it (dropping any change) when it is open. */
  toggle(filter: PetFilter): void {
    if (this.window.isOpen) this.window.close();
    else this.open(filter);
  }

  close(): void {
    this.window.close();
  }

  dispose(): void {
    this.window.dispose();
  }

  /** Each check as the window's copy has it; Check All and Clear All greyed when there is nothing for them to do. */
  private draw(): void {
    for (const [box, check] of this.checks) check.checked = this.draft.has(box);
    this.checkAll.disabled = this.draft.size === PET_FILTER_BOXES.length;
    this.clearAll.disabled = this.draft.size === 0;
  }
}
