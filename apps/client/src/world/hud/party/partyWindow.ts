// The party window (Piece 7 M4, [R §7.2]): `CWndParty`, APP_PARTY, opened by P and Start → Party.
//
//   resdata.inc APP_PARTY         Resource/resdata.inc:21393-21602   "WndTile07.tga" tiled, 448 x 336, "Party": the group
//                                                                    boxes, the statics and their values, the radios,
//                                                                    WIDC_TABCTRL1 10,118-448,266, the four buttons
//   CWndParty::OnInitialUpdate    _Interface/WndParty.cpp:226-268    the tabs "Information" and "Skill" (TID_APP_INFOMATION,
//                                                                    TID_APP_SKILL), panels in the tab control's area less
//                                                                    its 18 px strip; centred (MoveParentCenter, :267)
//   CWndParty::OnDraw             WndParty.cpp:64-214                every frame: the name ("Party", the party's name or
//                                                                    "Advance Party"), the level, the EXP "%.2f %%", the
//                                                                    points, the modes' radios, the buttons' states
//   CWndPartyInfo                 WndParty.cpp:502-824               the member list (`memberList.ts`)
//
// The tab control ends at x 448, past the 436 px client area: its pages are cut at the client area's edge (ledger ruling).
// On a phone the window is fitted whole on the screen (`fitWhole`), as the Character window is (plan Decisions 10).
//
// 2026-11-30 (party-window, the owner: "compare it to the original v15 party window look"), the controls as Neuz draws
// them, which the window had not:
//
//   CWndStatic::Create / OnDraw   _Interface/WndControl.cpp:44-129   a group box (style 1) keeps DEF_CTRL_GROUP
//                                                                    "WndEditTile200.tga" tiled (ResManager.h:9,
//                                                                    WndNeuz.cpp:588-595), its title white at (4, 4); a
//                                                                    plain static's title blue 0xff2e70a9 at (2, 2); both
//                                                                    drawn twice a pixel apart, in the theme's text font
//                                                                    (Verdana 9: propLang.txt)
//   CWndTabCtrl                   WndControl.cpp:4183-4458           the edit tiles (WndEditTile00 to 08) over the tab
//                                                                    control, 15 px short of its right, the pages on them;
//                                                                    the strip (`tabStrip`) on its last 20 px; the titles
//                                                                    at x + 2, 17 px above its bottom

import type { Texts } from '../../gameData';
import { handOverCheck, leaveTarget, modeChoice, partyExpText } from '../../party/partyRules';
import type { UiArt } from '../art';
import { pictureButton, place } from '../button';
import { radioButton, sixFrameButton } from '../radio';
import type { RadioButton } from '../radio';
import type { ControlRect } from '../button';
import { WindowFrame } from '../frame';
import { EDIT, TAB_TILE_HEIGHT, editTiles, tabStrip } from '../tiles';
import { MemberList, memberRows } from './memberList';
import type { PartyView } from './memberList';
import { PartySkillTab } from './partySkillTab';

const WIDTH = 448;
const HEIGHT = 336;
/** The applet's title (IDS_RESDATA_INC_002674). */
const TITLE = 'Party';
/** The client area of a window with a caption: 448 − 4 − 8 wide. */
const CLIENT_WIDTH = WIDTH - 12;
/** WIDC_TABCTRL1 (resdata.inc:21556), 10,118-448,266. */
const TABS: ControlRect = { left: 10, top: 118, width: 438, height: 148 };
/** `rect.right -= 15`: the tab control's tiles and strip stop 15 px short of its right (WndControl.cpp:4326, :4410). */
const DRAWN = TABS.width - 15;
/** The strip of tabs at the tab control's bottom: the pages take the rest (`InsertItem`, :4585-4587). */
const STRIP = 18;
/** A page: the tab control less its strip (438 x 130), shown as far as the client area's right edge. */
const PAGE: ControlRect = { left: TABS.left, top: TABS.top, width: TABS.width, height: TABS.height - STRIP };
/** DEF_CTRL_GROUP, a group box's tiles. */
const GROUP_TILE = 'WndEditTile200.tga';
/** The group boxes, the labels and the values (resdata.inc:21403-21547). */
const GROUPS: ReadonlyArray<[string, ControlRect]> = [
  ['Party Information', { left: 8, top: 8, width: 138, height: 18 }],
  ['EXP Share', { left: 190, top: 8, width: 92, height: 20 }],
  ['Distribute Item', { left: 316, top: 8, width: 114, height: 20 }],
];
const LABELS: ReadonlyArray<[string, ControlRect]> = [
  ['Name', { left: 8, top: 34, width: 64, height: 18 }],
  ['Level', { left: 8, top: 54, width: 64, height: 20 }],
  ['Exp', { left: 8, top: 74, width: 68, height: 20 }],
  ['Points', { left: 8, top: 94, width: 68, height: 16 }],
];
const VALUES: ReadonlyArray<[string, ControlRect]> = [
  ['name', { left: 78, top: 34, width: 72, height: 16 }],
  ['level', { left: 78, top: 54, width: 72, height: 16 }],
  ['exp', { left: 78, top: 74, width: 64, height: 16 }],
  ['point', { left: 78, top: 94, width: 64, height: 16 }],
];
const TAB_TITLES: ReadonlyArray<[string, string]> = [['TID_APP_INFOMATION', 'Information'], ['TID_APP_SKILL', 'Skill']];
/** The buttons (resdata.inc:21565-21600): 288 x 20 pictures of four 72 px states; WIDC_BUTTON2 has none (a 10 x 10 box). */
const BUTTONS: ReadonlyArray<[string, string, string, ControlRect]> = [
  ['leave', 'Leave', 'ButtLeave.bmp', { left: 184, top: 276, width: 72, height: 20 }],
  ['change', 'Change', 'ButtChange.bmp', { left: 306, top: 276, width: 72, height: 20 }],
  ['handOver', 'Hand Over Party Leader', 'ButtTransper.bmp', { left: 54, top: 276, width: 72, height: 20 }],
];
const QUICK: ControlRect = { left: 418, top: 286, width: 10, height: 10 };
/** The mode radios (resdata.inc:21430-21483), item modes 0-3 and EXP modes 0-1. */
const RADIOS: ReadonlyArray<['item' | 'exp', number, string, ControlRect]> = [
  ['item', 0, 'Individually', { left: 316, top: 34, width: 114, height: 16 }],
  ['item', 1, 'Sequentially', { left: 316, top: 54, width: 114, height: 16 }],
  ['item', 2, 'Manually', { left: 316, top: 74, width: 114, height: 16 }],
  ['item', 3, 'Randomly', { left: 316, top: 94, width: 114, height: 16 }],
  ['exp', 0, 'Level', { left: 190, top: 32, width: 118, height: 16 }],
  ['exp', 1, 'Contribution', { left: 190, top: 54, width: 118, height: 16 }],
];
/**
 * custom (owner 2026-11-30): the leader's "Public party" check box (ButtCheck.bmp, six frames of 14, as the Option window's
 * checks), under the EXP Share radios, where the window has room. The party then shows in the Party Finder
 * (`partyFinderWindow.ts`); the Core keeps the flag (outer repo patches/2026-11-30-party-finder.patch).
 */
const PUBLIC_CHECK: ControlRect = { left: 190, top: 94, width: 118, height: 16 };
const PUBLIC_LABEL = 'Public party';
/** The party level the advanced party needs (`WndParty.cpp:90-93`). */
const TROUP_LEVEL = 10;

export class PartyWindow {
  readonly frame: WindowFrame;
  /** The selected member's player id, or null. */
  selected: number | null = null;
  /** True while a press may not select (the auto-attack, the task bar running: `OnLButtonDown`, :785-789). */
  ignoreClicks = false;
  /** A member pressed in view becomes the target (its id), or the target goes (null: the own row, or outside the rows). */
  onTarget: (playerId: number | null) => void = () => {};
  /** The panels of the tabs: 0 the member list, 1 the party skills. */
  readonly panels: HTMLElement[];
  /** The Skill tab's grid (`CWndPartySkill`). */
  readonly skillTab: PartySkillTab;
  /** Leave: the member to remove (`leaveTarget`) and whether that is a kick; the screen opens the leave box. */
  onLeave: (leaveId: number, kick: boolean) => void = () => {};
  onHandOver: (playerId: number) => void = () => {};
  /** 2026-11-15 (post-merge): the own player is in a party duel (`g_pPlayer->m_nDuel == 2`): no leave, no hand-over. */
  partyDuel: () => boolean = () => false;
  /** Change, for a normal party: the screen opens the convert box. */
  onChangeTroup: () => void = () => {};
  /** The small button: the quick view on or off. */
  onQuick: () => void = () => {};
  onItemMode: (mode: number) => void = () => {};
  onExpMode: (mode: number) => void = () => {};
  /** custom (owner 2026-11-30): the leader pressed "Public party": the state asked for. */
  onPublic: (isPublic: boolean) => void = () => {};
  /** A chat line (TID) or a message box (TID) the window's rules give. */
  onLine: (tid: string) => void = () => {};
  onBox: (tid: string) => void = () => {};
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly radios: Array<{ kind: 'item' | 'exp'; value: number; radio: RadioButton }> = [];
  private readonly publicCheck: RadioButton;
  private readonly members: MemberList;
  private readonly values = new Map<string, HTMLElement>();
  private view: PartyView | null = null;
  private tab = 0;
  /** The strip of tabs, made again for each tab chosen. */
  private strip: HTMLElement;

  constructor(private readonly art: UiArt, private readonly texts: Texts, private readonly doc: Document = document) {
    const mobile = doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true;
    const frame = new WindowFrame(TITLE, art, mobile
      ? { width: WIDTH, height: HEIGHT, mobileScale: 1, fitWhole: true }
      : { width: WIDTH, height: HEIGHT }, doc);
    frame.element.classList.add('hud-party');
    // 2026-11-20 (mouse-drag-ui): its place kept for the next time (regInfo.dat, frame.ts `rememberAs`)
    frame.rememberAs = 'APP_PARTY';
    const body = frame.body;
    for (const [title, rect] of GROUPS) {
      const group = this.label('hud-party-group', title, rect);
      group.prepend(editTiles(doc, art, Math.trunc(rect.width / EDIT), Math.trunc(rect.height / EDIT), GROUP_TILE));
      body.append(group);
    }
    for (const [title, rect] of LABELS) body.append(this.label('hud-party-label', title, rect));
    for (const [key, rect] of VALUES) {
      const value = this.label('hud-party-value', '', rect);
      const text = value.querySelector<HTMLElement>('.hud-party-static-text')!;
      text.dataset.value = key;
      this.values.set(key, text);
      body.append(value);
    }
    // the tab control's edit tiles, every 8 px over its whole height, under its pages (AdditionalSkinTexture, :4320-4365)
    const tiles = editTiles(doc, art, Math.trunc(DRAWN / EDIT), Math.trunc(TABS.height / EDIT));
    tiles.classList.add('hud-party-tab-tiles');
    place(tiles, { ...TABS, width: Math.trunc(DRAWN / EDIT) * EDIT });
    body.append(tiles);
    // the pages, shown as far as the client area's edge; the skill grid of the whole page (`GetClientRect`, :885-887)
    const shown = { ...PAGE, width: CLIENT_WIDTH - PAGE.left };
    this.members = new MemberList(art, doc);
    this.members.onPress = (playerId) => this.press(playerId);
    const skills = doc.createElement('div');
    skills.className = 'hud-party-skills';
    this.skillTab = new PartySkillTab(art, { width: PAGE.width, height: PAGE.height }, doc);
    skills.append(this.skillTab.element);
    this.panels = [this.members.element, skills];
    for (const panel of this.panels) {
      place(panel, shown);
      body.append(panel);
    }
    this.strip = doc.createElement('div');
    body.append(this.strip);
    for (const [name, label, picture, rect] of BUTTONS) {
      const button = pictureButton(doc, art, picture, rect, rect.width, () => this.pressButton(name));
      button.dataset.button = name;
      button.setAttribute('aria-label', label);
      button.disabled = true;
      this.buttons.set(name, button);
      body.append(button);
    }
    const quick = doc.createElement('button');
    quick.type = 'button';
    quick.className = 'hud-party-quick';
    quick.dataset.button = 'quick';
    quick.title = 'Simple Party Display.';
    quick.disabled = true;
    place(quick, QUICK);
    quick.addEventListener('click', () => this.pressButton('quick'));
    this.buttons.set('quick', quick);
    body.append(quick);
    for (const [kind, value, label, rect] of RADIOS) {
      const radio = radioButton(doc, art, label, rect, () => this.pressRadio(kind, value));
      radio.element.dataset.radio = `${kind}${value}`;
      this.radios.push({ kind, value, radio });
      body.append(radio.element);
    }
    this.publicCheck = sixFrameButton(doc, art, 'ButtCheck.bmp', 14, PUBLIC_CHECK,
      { role: 'checkbox', name: PUBLIC_LABEL, label: PUBLIC_LABEL }, () => this.pressPublic());
    this.publicCheck.element.dataset.check = 'public';
    this.publicCheck.element.classList.add('hud-party-public');
    this.publicCheck.disabled = true;
    body.append(this.publicCheck.element);
    this.frame = frame;
    this.showTab(0);
  }

  /** The buttons' states and the radios' checks, from the party (`OnDraw`, :66-93, :130-213). */
  private drawControls(view: PartyView): void {
    const party = view.party;
    const two = party.size() >= 2;
    this.buttons.get('leave')!.disabled = !(two || party.level > 1);
    this.buttons.get('handOver')!.disabled = !two;
    this.buttons.get('quick')!.disabled = !two;
    this.buttons.get('change')!.disabled = !(party.isLeader(view.ownPlayerId) && party.level >= TROUP_LEVEL);
    for (const { kind, value, radio } of this.radios) radio.checked = (kind === 'item' ? party.itemMode : party.expMode) === value;
    this.publicCheck.checked = party.isPublic;
    this.publicCheck.disabled = party.size() === 0;
  }

  /** custom (owner 2026-11-30): the leader's press asks for the other state; a member's gets the radios' box (TID_DIAG_0008). */
  private pressPublic(): void {
    const view = this.view;
    if (view === null || view.party.size() === 0) return;
    if (view.party.isLeader(view.ownPlayerId)) this.onPublic(!view.party.isPublic);
    else this.onBox('TID_DIAG_0008');
  }

  private pressButton(name: string): void {
    const view = this.view;
    if (view === null) return;
    const party = view.party;
    const own = view.ownPlayerId;
    if (name === 'leave') {
      // 2026-11-15 (post-merge): not during a party duel (WndParty.cpp:309-313); the selection stays
      if (this.partyDuel()) { this.onLine('TID_GAME_PPVP_LEAVE'); return; }
      const leaveId = leaveTarget(party, own, this.selected);
      this.selected = null;
      this.onLeave(leaveId, leaveId !== own);
      this.update(view);
    } else if (name === 'handOver') {
      const result = handOverCheck(party, own, this.selected, this.partyDuel());
      if (result !== null && 'line' in result) this.onLine(result.line);
      else if (result !== null) this.onHandOver(result.send);
    } else if (name === 'change') {
      if (party.kind === 0) this.onChangeTroup();
    } else if (name === 'quick') {
      if (party.size() >= 2) this.onQuick();
    }
  }

  private pressRadio(kind: 'item' | 'exp', value: number): void {
    const view = this.view;
    if (view === null) return;
    const result = modeChoice(view.party, view.ownPlayerId, kind, value);
    if (result === null) return;
    if ('box' in result) this.onBox(result.box);
    else if (kind === 'item') this.onItemMode(value);
    else this.onExpMode(value);
  }

  /** Every frame while open: the upper half and the rows from the party (`OnDraw`). */
  update(view: PartyView): void {
    this.view = view;
    const party = view.party;
    if (this.selected !== null && !party.isMember(this.selected)) this.selected = null;
    const name = party.kind === 0
      ? this.text('TID_GAME_PARTY1', 'Party')
      : party.name !== '' ? party.name : this.text('TID_GAME_PARTY2', 'Advance Party');
    this.set('name', name);
    this.set('level', String(party.level));
    this.set('exp', view.exp.length > 0 || party.level >= 10 ? partyExpText(party.exp, party.level, view.exp) : '');
    this.set('point', String(party.point));
    this.members.update(memberRows(view, this.selected, this.texts));
    if (this.tab === 1) this.skillTab.update(party, view.catalog ?? null);
    this.drawControls(view);
  }

  /** The chosen tab: 0 "Information", 1 "Skill". */
  showTab(tab: number): void {
    this.tab = tab;
    this.panels.forEach((panel, i) => { panel.hidden = i !== tab; });
    // the strip on the tab control's last 20 px, 15 px short of its right; the chosen title black, the other white
    const titles = TAB_TITLES.map(([id, english]) => this.text(id, english));
    const strip = tabStrip(this.doc, this.art, DRAWN, titles, tab, (chosen) => this.showTab(chosen));
    strip.classList.add('hud-party-tabs');
    place(strip, { left: TABS.left, top: TABS.top + TABS.height - TAB_TILE_HEIGHT, width: DRAWN, height: TAB_TILE_HEIGHT });
    for (const title of strip.querySelectorAll('.hud-tab-title')) title.classList.add('hud-party-tab');
    this.strip.replaceWith(strip);
    this.strip = strip;
  }

  get currentTab(): number {
    return this.tab;
  }

  private press(playerId: number | null): void {
    if (this.ignoreClicks) return;
    const view = this.view;
    this.selected = playerId;
    if (playerId === null) {
      this.onTarget(null);
    } else if (playerId === view?.ownPlayerId) {
      this.onTarget(null);
    } else if (view?.members.find((member) => member.playerId === playerId)?.inView === true) {
      this.onTarget(playerId);
    }
    if (view !== null) this.update(view);
  }

  /** A static at `rect`: its title in a span the style sheet places (2, 2) in, a group box's (4, 4). */
  private label(cls: string, text: string, rect: ControlRect): HTMLElement {
    const element = this.doc.createElement('div');
    element.className = cls;
    const title = this.doc.createElement('span');
    title.className = 'hud-party-static-text';
    title.textContent = text;
    element.append(title);
    place(element, rect);
    return element;
  }

  private set(key: string, value: string): void {
    const element = this.values.get(key)!;
    if (element.textContent !== value) element.textContent = value;
  }

  private text(id: string, english: string): string {
    return this.texts.get(id)?.text ?? english;
  }
}
