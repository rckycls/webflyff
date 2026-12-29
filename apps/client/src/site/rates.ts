// The Rates & Drops page (owner 2026-12-22, "rates. Drops and items and possible options like awakes piercings etc."): the
// server's rates, what drops where, the upgrade and piercing chances (facts.ts) and every awakening option per kind of item
// (awakeningData.json, scripts/genAwakening.ts). No game code (`npm run check:public-build`).
import awakening from './awakeningData.json';
import { closingCall, footer, pageHead, playBar, section, topBar } from './chrome';
import { RATES, SUIT_PIERCING, UPGRADE_CHANCES, WEAPON_PIERCING } from './facts';
import { el, showLobbyArt, siteRoot } from './page';
import './site.css';

const root = siteRoot('rates-page');
const head = pageHead('Rates & Drops', 'What you earn, where it drops and what your gear can become.');

const rates = el('ul', { class: 'rates', 'aria-label': 'Server rates' },
  ...RATES.map((rate) => el('li', {}, el('strong', {}, rate.value), el('span', {}, rate.label))));

const card = (title: string, text: string): HTMLElement => el('li', { class: 'card' }, el('h3', {}, title), el('p', {}, text));

const drops = section('drops', 'Drops', 'Where the good things fall', 'One kill never drops the same item twice.',
  el('ul', { class: 'cards' },
    card('Giants', 'Every giant can drop a mini copy of itself as a looter pet: 1 in 300 a kill, 84 to collect. Craft Stones and upgrade scrolls drop more from giants too.'),
    card('Azria', 'Tough monsters with 5 times the HP and valuables only, with Sacred Beads in every colour, among them Arcane, Gale, Titan, Assassin, Phantom and Hunter.'),
    card('Bosses', 'Bosses drop the same whatever your level. Razgul and Kheldor drop up to 30 items a kill.'),
    card('Dark Ivillis', 'This daily dungeon ends with a chest where every item comes already upgraded.'),
    card('Coral Isle', 'A daily dungeon from level 100: Gold chests can hold level 129 set parts or an Obsidian Stone; Platinum (grade A or better) an Iced Vampire weapon or a raised pet and, on Hard, a Transfer Stone or a Combine Stone.'),
    card('Weekly dungeons', 'Frozen Kebaras and Saint Morning Circus: Gold chests give level 129 set parts; Platinum (grade A or better) an Iced Vampire weapon or a raised pet.'),
    card('Monsters everywhere', 'Craft Stones, Scrolls of Triple Awakening and Scrolls of Greater Smelting drop from monsters.')));

/** A table of chances: one row a step. */
function chances(caption: string, first: string, label: (i: number) => string, values: readonly number[]): HTMLElement {
  return el('table', { class: 'odds' },
    el('caption', {}, caption),
    el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, first), el('th', { scope: 'col' }, 'Chance'))),
    el('tbody', {}, ...values.map((value, i) => el('tr', {}, el('th', { scope: 'row' }, label(i)), el('td', {}, `${value}%`)))));
}

const upgrades = section('upgrades', 'Gear', 'Upgrade and piercing chances', 'The chances the server rolls, per try.',
  el('div', { class: 'odds-row' },
    chances('Upgrade', 'To', (i) => `+${i + 1}`, UPGRADE_CHANCES),
    chances('Piercing: weapon and shield', 'Slot', (i) => String(i + 1), WEAPON_PIERCING),
    chances('Piercing: suit', 'Slot', (i) => String(i + 1), SUIT_PIERCING)),
  el('p', { class: 'note' }, 'From +3 up, a failed upgrade destroys the item unless a protection scroll guards it. A Scroll of Greater Smelting adds 20 points to one try.'));

// --- awakening ---------------------------------------------------------------------------------------------------------

const percent = (value: number): string => `${Math.round(value * 100)}%`;
const oneIn = (n: number): string => `1 in ${n.toLocaleString('en-US')}`;

const table = el('div', { class: 'awake-list', role: 'region', 'aria-live': 'polite', 'aria-label': 'Awakening options' });
const tabs = awakening.parts.map((part, i) => {
  const tab = el('button', { type: 'button', class: 'chip', 'aria-pressed': 'false' }, part.label);
  tab.addEventListener('click', () => show(i));
  return tab;
});

function show(index: number): void {
  tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === index)));
  table.replaceChildren(el('table', { class: 'odds odds-awake' },
    el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Option'), el('th', { scope: 'col' }, 'Range'),
      el('th', { scope: 'col' }, 'Per line'), el('th', { scope: 'col' }, 'Top value'))),
    el('tbody', {}, ...awakening.parts[index]!.stats.map((stat) => el('tr', {},
      el('th', { scope: 'row' }, stat.name),
      el('td', {}, `${stat.low} to ${stat.high}`),
      el('td', {}, oneIn(stat.oneIn)),
      el('td', {}, oneIn(stat.topOneIn)))))));
}
show(0);

const [one, two, three] = awakening.lines as [number, number, number];
const awake = section('awakening', 'Awakening', 'Every option you can roll',
  `An awakening gives 1 line (${percent(one)}), 2 lines (${percent(two)}) or 3 lines (${percent(three)}). A Scroll of Triple Awakening always gives 3.`,
  el('div', { class: 'chips', role: 'group', 'aria-label': 'Item kind' }, ...tabs),
  table);

root.replaceChildren(topBar('rates'), head, el('div', { class: 'wrap' }, rates, drops, upgrades, awake, closingCall()), footer(), playBar(head));
showLobbyArt();
