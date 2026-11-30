// custom (owner 2026-11-30, "a party finder where people can find public parties and join themselves without getting an
// invite ... still a v15 theme"; docs/superpowers/specs/2026-11-30-party-finder-design.md): the Party Finder window, from
// Start → Community. No window of Neuz's: it is built from V15's controls, as the Teleport window is.
//
//   the list      the public parties the World sends (PARTY_FINDER, at most 50, the highest leader level first) in a V15
//                 list box under a group box's bar of column titles: the party's name ("Party" for a normal party, the
//                 advanced party's name or "Advance Party"), the leader, the leader's level with its -M / -H mark, the
//                 leader's job, the members ("3/8", logged-off members included) and the party level
//   Refresh       V15's ButtGWRefresh.tga: the list again (also asked when the window opens)
//   Join          a V15 button with no picture (CTheme::RenderWndButton, as the party window's 10 px button) with its word:
//                 the chosen party (PARTY_FINDER_JOIN); a double click on a row joins it too. In a party: "Leave your
//                 party first." and nothing is sent. The Core decides; its refusal is a party error (210, 211) that
//                 asks the list again (partyHud.ts); a join that works closes the window (partyHud.ts)
//
// The phone: the window fitted whole, as the party window is, its rows taller for a finger (style.css).

import type { PartyFinderEntry } from '@flyffweb/protocol';
import type { Texts } from '../../gameData';
import { levelMark } from '../../party/partyRules';
import type { UiArt } from '../art';
import { place } from '../button';
import type { ControlRect } from '../button';
import { ResWindow } from '../resWindow';
import type { ResLayout } from '../resWindow';

/** The party cap (`MAX_PTMEMBER_SIZE_SPECIAL`). */
const MAX_MEMBERS = 8;
export const LEAVE_FIRST_LINE = 'Leave your party first.';
export const EMPTY_LINE = 'No public parties right now.';
/** The Join button: no picture, its word drawn on V15's plain button. */
const JOIN: ControlRect = { left: 272, top: 270, width: 72, height: 20 };

/** The columns: their key, their title, their left and width in the list (420 px across). */
const COLUMNS: ReadonlyArray<[string, string, number, number]> = [
  ['party', 'Party', 0, 92], ['leader', 'Leader', 92, 94], ['level', 'Level', 186, 46], ['job', 'Job', 232, 90],
  ['members', 'Members', 322, 60], ['partyLevel', 'P.Lv', 382, 38],
];

function layout(mobile: boolean): ResLayout {
  return {
    title: 'Party Finder',
    width: 448,
    height: 336,
    controls: [
      { kind: 'static', id: 'WIDC_STATIC1', rect: [8, 8, 428, 26], group: 'WndEditTile200.tga' },
      { kind: 'list', id: 'WIDC_LISTBOX1', rect: [8, 30, 428, 238], tile: 'WndEditTile00.tga' },
      { kind: 'static', id: 'WIDC_STATIC2', rect: [8, 244, 428, 262] },
      { kind: 'button', id: 'WIDC_REFRESH', rect: [92, 270, 164, 290], picture: 'ButtGWRefresh.tga', label: 'Refresh', quarter: 72 },
    ],
    frame: mobile ? { mobileScale: 1, fitWhole: true } : undefined,
  };
}

/** What the window asks of the party's HUD. */
export interface PartyFinderHost {
  /** PARTY_FINDER: the list again. */
  ask(): void;
  /** PARTY_FINDER_JOIN. */
  join(partyId: number, leaderId: number): void;
  /** The own player is in a party. */
  inParty(): boolean;
  /** A job's name (the catalog's). */
  jobName(job: number): string;
  /** A line of the window's own in the chat. */
  say(text: string): void;
}

export class PartyFinderWindow {
  readonly window: ResWindow;
  private parties: PartyFinderEntry[] = [];
  private chosen: number | null = null;
  private pending = false;
  /** A press went down on the window since it opened: on a phone the opening tap would otherwise choose a row. */
  private pressed = false;

  constructor(private readonly art: UiArt, private readonly texts: Texts, private readonly host: PartyFinderHost,
    private readonly doc: Document = document) {
    const mobile = doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true;
    const window = new ResWindow(layout(mobile), art, doc);
    window.frame.element.classList.add('hud-party-finder');
    window.frame.element.toggleAttribute('data-phone', mobile);
    window.frame.overBag = true;
    window.frame.rememberAs = 'APP_PARTY_FINDER';
    window.frame.element.addEventListener('pointerdown', () => { this.pressed = true; }, true);
    const header = doc.createElement('span');
    header.className = 'hud-party-finder-head';
    for (const [key, title, left, width] of COLUMNS) header.append(this.cell(key, title, left, width));
    window.setContent('WIDC_STATIC1', header);
    window.button('WIDC_REFRESH').addEventListener('click', () => this.host.ask());
    const join = doc.createElement('button');
    join.type = 'button';
    join.className = 'hud-party-finder-join';
    join.dataset.control = 'WIDC_JOIN';
    join.textContent = 'Join';
    join.title = 'Join the chosen party.';
    place(join, JOIN);
    join.addEventListener('click', () => this.join());
    window.frame.body.append(join);
    this.window = window;
    this.setList([]);
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  /** A Party Finder join is on its way (the window closes when it makes the own party). */
  get joinPending(): boolean {
    return this.pending;
  }

  toggle(): void {
    if (this.window.isOpen) this.close();
    else this.open();
  }

  open(): void {
    this.pressed = false;
    this.pending = false;
    this.window.open();
    this.host.ask();
  }

  close(): void {
    this.pending = false;
    this.window.close();
  }

  /** The Core refused the join: nothing on its way any more, and the list again. */
  refused(): void {
    this.pending = false;
    if (this.window.isOpen) this.host.ask();
  }

  /** The World's list. The chosen party stays chosen while it is in the list. */
  setList(parties: readonly PartyFinderEntry[]): void {
    const chosenId = this.chosen === null ? null : this.parties[this.chosen]?.partyId ?? null;
    this.parties = [...parties];
    const found = chosenId === null ? -1 : this.parties.findIndex((p) => p.partyId === chosenId);
    this.chosen = found >= 0 ? found : null;
    const rows = this.parties.map((party, index) => this.row(party, index));
    this.window.setContent('WIDC_LISTBOX1', ...rows);
    const count = this.parties.length;
    this.window.setText('WIDC_STATIC2', count === 0 ? EMPTY_LINE : `${count} public ${count === 1 ? 'party' : 'parties'}`);
  }

  private row(party: PartyFinderEntry, index: number): HTMLElement {
    const row = this.doc.createElement('div');
    row.setAttribute('role', 'option');
    row.dataset.party = String(party.partyId);
    row.setAttribute('aria-selected', String(index === this.chosen));
    const name = party.kind === 0
      ? this.text('TID_GAME_PARTY1', 'Party')
      : party.name !== '' ? party.name : this.text('TID_GAME_PARTY2', 'Advance Party');
    const values: Readonly<Record<string, string>> = {
      party: name,
      leader: party.leaderName,
      level: `${party.leaderLevel}${levelMark(party.leaderJob)}`,
      job: this.host.jobName(party.leaderJob),
      members: `${party.members}/${MAX_MEMBERS}`,
      partyLevel: String(party.partyLevel),
    };
    for (const [key, , left, width] of COLUMNS) row.append(this.cell(key, values[key] ?? '', left, width));
    row.title = `${name}: ${party.leaderName}`;
    row.addEventListener('click', () => {
      if (!this.pressed) return;
      this.choose(index);
    });
    row.addEventListener('dblclick', () => {
      this.choose(index);
      this.join();
    });
    return row;
  }

  private cell(key: string, text: string, left: number, width: number): HTMLElement {
    const cell = this.doc.createElement('span');
    cell.className = 'hud-party-finder-cell';
    cell.dataset.cell = key;
    cell.textContent = text;
    cell.style.left = `${left}px`;
    cell.style.width = `${width}px`;
    return cell;
  }

  private choose(index: number): void {
    this.chosen = index;
    this.window.control('WIDC_LISTBOX1').querySelectorAll('[role="option"]').forEach((row, i) => {
      row.setAttribute('aria-selected', String(i === index));
    });
  }

  private join(): void {
    const party = this.chosen === null ? undefined : this.parties[this.chosen];
    if (party === undefined) return;
    if (this.host.inParty()) {
      this.host.say(LEAVE_FIRST_LINE);
      return;
    }
    this.pending = true;
    this.host.join(party.partyId, party.leaderId);
  }

  private text(id: string, english: string): string {
    return this.texts.get(id)?.text ?? english;
  }
}
