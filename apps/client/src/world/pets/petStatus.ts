// The raised pet's numbers as its window, its item and the buff bar show them (pets R2,
// docs/superpowers/plans/2026-11-09-pets-rest.md; [R] = docs/superpowers/specs/2026-11-09-pets-research.md §2.3). Pure
// rules; the window is hud/petStatusWindow.ts.
//
//   Function                            File:lines                               what
//   CPetProperty::GetMaxEnergy          _Common/pet.cpp:98-103                   D..S from pet.inc, 1 for the egg
//   CPet::GetMaxExp                     _Common/pet.h:140                        50,000 for the egg, 100,000
//   CPet::GetLife                       _Common/pet.cpp:356-359                  0 for the egg
//   CPet::GetAvailDestParam             _Common/pet.cpp:378-388                  the kind's stat, the steps of each level added
//   CItemBase::SetTexture               _Common/Item.cpp:81-117                  the icon by level: _00, _01, _02
//   CItemElem::GetName                  _Common/Item.cpp:609-625                 "<mover> Cage", or the pet's own name
//   CWndPetStatus::PaintFrame           _Interface/WndPetSys.cpp:324-379         the window's title
//   CWndPetStatus::DrawPetInformation   WndPetSys.cpp:381-518                    the grade and stat texts
//   CWndPetStatus::OnMouseWndSurface    WndPetSys.cpp:838-919                    a step's text
//   CWndWorld::GetSystemPetTextureKey   _Interface/WndWorld.cpp:9160-9182        the buff bar's icon by level
//   CWndWorld::PutPetTooltipInfo        WndWorld.cpp:10118-10227                 the buff bar's tooltip

import type { WebItemProp, WebMover, WebPets } from '@flyffweb/formats';
import type { InventoryItem, PetData } from '@flyffweb/protocol';
import type { Texts } from '../gameData';
import { formatText } from '../hud/format';
import { II_PET_EGG, IK3_EGG, PetLevel, petModelIndex } from './raisedPet';
import { climbStep, isReborn, petGradeLabel, stepsOf } from './rebirth';

const f32 = Math.fround;

/** `MAX_PET_EGG_EXP` and `MAX_PET_EXP` (`_Common/pet.h:86-87`). */
const MAX_PET_EGG_EXP = 50000;
const MAX_PET_EXP = 100000;
/** `PK_MANA_UNICORN` (`Resource/define.h:257`): the owner's eighth kind, which `CWndPetStatus`'s tables never had. */
export const PK_MANA_UNICORN = 7;

/** The `DST_*` of the pets' stats (`Resource/defineAttribute.h:249-333`). */
const DST_STR = 1;
const DST_DEX = 2;
const DST_INT = 3;
const DST_STA = 4;
const DST_ADJDEF = 26;
const DST_HP_MAX = 35;
const DST_HP_MAX_RATE = 52;
const DST_MP_MAX_RATE = 53;
const DST_ATKPOWER_RATE = 66;
const DST_ADJDEF_RATE = 72;
const DST_ATKPOWER = 83;
/** 2026-12-11 (owner): the stats of the new pets' rows and of their second bonuses (pet.inc AvailDestParam2). */
const DST_CHR_CHANCECRITICAL = 9;
const DST_SPEED = 11;
const DST_SPELL_RATE = 75;
const DST_CRITICAL_BONUS = 77;
const DST_STAT_ALLUP = 10003;
/**
 * The stats a pet gives in percent (`"%s +%d%%"` for these four, `DrawPetInformation` :464); 2026-12-11, also the second
 * bonuses' critical chance, speed, casting time and critical damage (`IsDst_Rate`).
 */
const RATE_STATS: ReadonlySet<number> = new Set([
  DST_ATKPOWER_RATE, DST_ADJDEF_RATE, DST_HP_MAX_RATE, DST_MP_MAX_RATE,
  DST_CHR_CHANCECRITICAL, DST_SPEED, DST_SPELL_RATE, DST_CRITICAL_BONUS,
]);

/**
 * The stat's name, by the switch of each place that writes it: the window's line (`DrawPetInformation`, :425-462) names
 * `DST_HP_MAX` `TID_TOOLTIP_HP`; a step's text (`OnMouseWndSurface`, :870-905), the item's tooltip (`PutPetInfo`) and the
 * buff bar's (`PutPetTooltipInfo`) name it `TID_TOOLTIP_DST_HP_MAX`. A stat not in the switch has no name (C++: whatever
 * `dwTooltip` held).
 */
function statTid(dst: number, place: 'window' | 'step'): string {
  switch (dst) {
    case DST_STR: return 'TID_TOOLTIP_STR';
    case DST_DEX: return 'TID_TOOLTIP_DEX';
    case DST_INT: return 'TID_TOOLTIP_INT';
    case DST_STA: return 'TID_TOOLTIP_STA';
    case DST_ATKPOWER: return 'TID_TOOLTIP_ATKPOWER_VALUE';
    case DST_ATKPOWER_RATE: return 'TID_TOOLTIP_ATKPOWER';
    case DST_ADJDEF: return 'TID_TOOLTIP_DEFENCE';
    case DST_ADJDEF_RATE: return 'TID_TOOLTIP_DST_ADJDEF_RATE';
    case DST_HP_MAX: return place === 'window' ? 'TID_TOOLTIP_HP' : 'TID_TOOLTIP_DST_HP_MAX';
    case DST_HP_MAX_RATE: return 'TID_TOOLTIP_DST_HP_MAX_RATE';
    case DST_MP_MAX_RATE: return 'TID_TOOLTIP_DST_MP_MAX_RATE';
    // 2026-12-11 (owner): Griffin's and Unicorn's all stats, and the second bonuses, by the item tooltips' names
    case DST_STAT_ALLUP: return 'TID_GAME_TOOLTIPALLSTAT';
    case DST_CHR_CHANCECRITICAL: return 'TID_TOOLTIP_DST_CRITICAL_RATE';
    case DST_SPEED: return 'TID_TOOLTIP_SPEED';
    case DST_SPELL_RATE: return 'TID_TOOLTIP_DST_SPELL_RATE';
    case DST_CRITICAL_BONUS: return 'TID_TOOLTIP_DST_CRITICAL_BONUS';
    default: return '';
  }
}

/** `"%s +%d"`, or `"%s +%d%%"` for a stat in percent: the stat `dst` at `param`, named as `place` names it. */
export function petStatText(texts: Texts, dst: number, param: number, place: 'window' | 'step'): string {
  const name = texts.get(statTid(dst, place))?.text ?? '';
  return RATE_STATS.has(dst) ? `${name} +${param}%` : `${name} +${param}`;
}

/**
 * 2026-12-11 (owner): the second bonus as the pet window's one line under the face writes it (158 px, Verdana 12 px):
 * "Additional Damage of Critical Hits" (245 px) and "Decreased Casting Time" (188 px) as the owner names them, ADOCH and
 * DCT; the others by their names (`petStatText`). The tooltips keep the full names.
 */
export function petBonus2WindowText(texts: Texts, dst: number, param: number): string {
  if (dst === DST_CRITICAL_BONUS) return `ADOCH +${param}%`;
  if (dst === DST_SPELL_RATE) return `DCT +${param}%`;
  return petStatText(texts, dst, param, 'step');
}

/** The grade's text by level (`TID_GAME_PETGRADE_E` for the egg, then D, C, B, A, S). */
export function petGradeTid(level: number): string {
  return ['TID_GAME_PETGRADE_E', 'TID_GAME_PETGRADE_D', 'TID_GAME_PETGRADE_C', 'TID_GAME_PETGRADE_B',
    'TID_GAME_PETGRADE_A', 'TID_GAME_PETGRADE_S'][level] ?? '';
}

/** `CPetProperty::GetMaxEnergy` (`pet.cpp:98-103`): D to S from the table; 1 for the egg (and without the table). */
export function petMaxEnergy(level: number, pets: WebPets | undefined): number {
  return level >= PetLevel.D && level <= PetLevel.S ? pets?.maxEnergy[level - 1] ?? 1 : 1;
}

/** `CPet::GetMaxExp` (`pet.h:140`): 50,000 for the egg, 100,000 for a pet. */
export function petMaxExp(level: number): number {
  return level === PetLevel.EGG ? MAX_PET_EGG_EXP : MAX_PET_EXP;
}

/**
 * 2026-11-09 (pets R3): `CPet::GetExpPercent` (`pet.h:139`): `GetExp() * 100 / GetMaxExp()` in whole numbers, which the
 * quests' pet terms read (`Mover.cpp:9365-9381`).
 */
export function petWholeExpPercent(pet: Pick<PetData, 'level' | 'exp'>): number {
  return Math.trunc((pet.exp * 100) / petMaxExp(pet.level));
}

/** `CPet::GetLife` (`pet.cpp:356-359`): an egg has none. */
export function petLife(pet: Pick<PetData, 'level' | 'life'>): number {
  return pet.level === PetLevel.EGG ? 0 : pet.life;
}

/**
 * `CPet::GetAvailDestParam` (`pet.cpp:378-388`): the kind's stat and the sum of the steps rolled at D up to the pet's
 * level (`m_anParam[ m_anAvailLevel[ i - 1 ] - 1 ]`); 0 and 0 for a kind the table lacks. A level whose step is 0 adds
 * nothing (the C++ reads `m_anParam[-1]`, the field before the table).
 */
/**
 * `PetStepSum` (`PetRebirthRules.h`): the values of the steps up to the pet's level; a reborn pet: all five first
 * steps, and the second climb's up to its level. A step 0 adds nothing.
 */
function stepSum(pet: Pick<PetData, 'level' | 'availLevels'>, table: readonly number[]): number {
  const value = (step: number): number => table[step - 1] ?? 0;
  return [...stepsOf(pet, 1), ...stepsOf(pet, 2)].reduce((total, step) => total + value(step), 0);
}

export function availDestParam(pet: Pick<PetData, 'kind' | 'level' | 'availLevels'>, pets: WebPets | undefined): { dst: number; param: number } {
  const kind = pets?.kinds[pet.kind];
  if (kind === undefined) return { dst: 0, param: 0 };
  return { dst: kind.dst, param: stepSum(pet, kind.steps) };
}

/**
 * 2026-12-11 (owner, "add another bonus"): `CPet::GetAvailDestParam2` (pet.cpp), the second bonus: the kind's `dst2` and
 * the sum of its `steps2` for the steps rolled at D up to the pet's level; 0 and 0 for a kind without one (or a sum of 0,
 * which the World does not put on).
 */
export function availDestParam2(pet: Pick<PetData, 'kind' | 'level' | 'availLevels'>, pets: WebPets | undefined): { dst: number; param: number } {
  const kind = pets?.kinds[pet.kind];
  if (kind?.dst2 === undefined || kind.dst2 === 0) return { dst: 0, param: 0 };
  const param = stepSum(pet, kind.steps2 ?? []);
  return param > 0 ? { dst: kind.dst2, param } : { dst: 0, param: 0 };
}

/** 2026-12-11: the second bonus's value of the step rolled at `level` (`m_anParam2`), or null for none. */
export function stepValue2(pet: Pick<PetData, 'kind' | 'availLevels'>, level: number, pets: WebPets | undefined): number | null {
  const step = climbStep(pet, level);
  if (step < 1 || step > 9) return null;
  return pets?.kinds[pet.kind]?.steps2?.[step - 1] ?? null;
}

/**
 * The value of the step rolled at `level` (`m_anParam[ GetAvailLevel( level ) - 1 ]`, `OnMouseWndSurface` :866-868), or
 * null for none rolled (0) or a kind the table lacks.
 */
export function stepValue(pet: Pick<PetData, 'kind' | 'availLevels'>, level: number, pets: WebPets | undefined): number | null {
  const step = climbStep(pet, level);
  if (step === 0) return null;
  return pets?.kinds[pet.kind]?.steps[step - 1] ?? null;
}

/**
 * The EXP in percent as the window and the item's tooltip write it (`OnDraw` :601-608, `PutPetInfo`): `exp * 10000 /
 * max` in whole numbers, over 100 as a C float; "99.99%" from 99.99 on (`sprintf` would round 99.995 to 100.00).
 */
export function petExpText(exp: number, max: number): string {
  const percent = f32(Math.trunc((exp * 10000) / max) / 100);
  return percent >= f32(99.99) ? '99.99%' : `${percent.toFixed(2)}%`;
}

/** The EXP in percent as a C float (`fExp`), for the tooltip's own texts. */
export function petExpPercent(exp: number, max: number): number {
  return f32(Math.trunc((exp * 10000) / max) / 100);
}

/**
 * `CItemBase::SetTexture` (`Item.cpp:81-117`): an `IK3_EGG` item's icon by its pet's level, `_00` for D and C, `_01` for
 * B and A, `_02` for S (the `.` of the file's name replaced); the egg's (or one with no pet) as it is. `icon` is the
 * prop's key (`ui/item/<name>.png`), so the suffix goes before `.png`.
 */
export function petIconKey(icon: string | null, level: number): string | null {
  if (icon === null) return null;
  const suffix = level === PetLevel.D || level === PetLevel.C ? '_00'
    : level === PetLevel.B || level === PetLevel.A ? '_01' : level === PetLevel.S ? '_02' : '';
  return suffix === '' ? icon : icon.replace(/\.png$/, `${suffix}.png`);
}

/**
 * custom (owner 2026-12-17, Pet Rebirth): a raised pet's icon: a reborn one's is its S picture in the rank's shade, FlyffWeb's
 * own (src/icons/items/, scripts/drawRebornPetIcons.ts); any other's `petIconKey`.
 */
function raisedPetIcon(icon: string | null, pet: Pick<PetData, 'level' | 'availLevels'>): string | null {
  if (icon === null || !isReborn(pet) || pet.level < PetLevel.D || pet.level > PetLevel.S) return petIconKey(icon, pet.level);
  return icon.replace(/^ui\/item\/(.*)\.png$/, `ui/ownitem/$1_r${pet.level}.png`);
}

/** The icon a bag item draws with (`m_pTexture`, `SetTexture`): its prop's, by its pet's level for an `IK3_EGG` one. */
export function itemIconOf(item: Pick<InventoryItem, 'pet'>, prop: Pick<WebItemProp, 'icon' | 'kind3'> | undefined): string | null {
  if (prop === undefined) return null;
  return prop.kind3 === IK3_EGG && item.pet !== undefined ? raisedPetIcon(prop.icon, item.pet) : prop.icon;
}

/** What `cageName` and the window's title read. */
export interface PetNameData {
  texts: Texts;
  movers: ReadonlyMap<number, Pick<WebMover, 'name'>>;
  pets?: WebPets;
}

/**
 * `CItemElem::GetName` (`Item.cpp:609-625`): an `IK3_EGG` item with a pet whose mover (`CPet::GetIndex`) the catalog
 * has is `TID_GAME_CAGE_STRING` ("%s Cage") of the pet's own name, or of the mover's; the egg too (the level test is
 * commented out). Any other item, its prop's name.
 */
export function itemName(item: Pick<InventoryItem, 'pet'>, prop: Pick<WebItemProp, 'name' | 'kind3'>, data: PetNameData): string {
  const pet = item.pet;
  if (prop.kind3 !== IK3_EGG || pet === undefined) return prop.name;
  const mover = data.movers.get(petModelIndex(pet, data.pets));
  if (mover === undefined) return prop.name;
  return formatText(data.texts.get('TID_GAME_CAGE_STRING')?.text ?? '%s', [pet.name !== '' ? pet.name : mover.name]);
}

/**
 * The window's title (`PaintFrame`, :349-361): the pet item's prop name, a hatched pet's mover's name (`GetIndex`), or
 * the pet's own name.
 */
export function petTitle(pet: PetData, prop: Pick<WebItemProp, 'name'>, data: PetNameData): string {
  if (pet.name !== '') return pet.name;
  if (pet.level > PetLevel.EGG) return data.movers.get(petModelIndex(pet, data.pets))?.name ?? prop.name;
  return prop.name;
}

/**
 * `CWndWorld::GetSystemPetTextureKey` (`WndWorld.cpp:9160-9182`) with the textures the world loads for the buff bar
 * (`:3600-3626`): a `BUFF_PET`'s icon. An `IK3_EGG` item other than the egg has three, `_00`, `_01`, `_02`, picked by the
 * own pet's level (`own`, null with none; a reborn one's as in the bag); its plain key has no texture, so at the egg's level or with no pet nothing is
 * drawn (null). The egg's item, and any other item, has its plain icon.
 */
export function petBuffIcon(prop: Pick<WebItemProp, 'id' | 'icon' | 'kind3'>, own: Pick<PetData, 'level' | 'availLevels'> | null): string | null {
  if (prop.kind3 !== IK3_EGG || prop.id === II_PET_EGG) return prop.icon;
  if (own === null || own.level < PetLevel.D || own.level > PetLevel.S) return null;
  return raisedPetIcon(prop.icon, own);
}

/**
 * `CWndWorld::PutPetTooltipInfo` (`WndWorld.cpp:10118-10227`), the buff bar's tooltip of the own pet's item: its name
 * (`GetName`), `"Level : <grade>"`, a hatched pet's `"Bonus : <stat> +N"`, and its steps `"(Lv1/Lv2...)"` (the literal
 * "Lv%d" here, not the TID the item's tooltip uses). Lines of text, colours left out as the buff bar's tooltips leave them.
 */
export function petBuffTooltip(item: InventoryItem, prop: Pick<WebItemProp, 'name' | 'kind3'>, data: PetNameData): string[] {
  const lines = [itemName(item, prop, data)];
  const pet = item.pet;
  if (pet === undefined) return lines;
  const text = (tid: string): string => data.texts.get(tid)?.text ?? '';
  lines.push(`${text('TID_GAME_CHARACTER_02')} : ${petGradeLabel(pet, data.texts)}`);
  if (pet.level !== PetLevel.EGG) {
    const { dst, param } = availDestParam(pet, data.pets);
    lines.push(`${text('TID_GAME_ABILITY')} : ${petStatText(data.texts, dst, param, 'step')}`);
    // 2026-12-11 (owner): the second bonus under the first
    const second = availDestParam2(pet, data.pets);
    if (second.dst !== 0) lines.push(`${text('TID_GAME_ABILITY')} : ${petStatText(data.texts, second.dst, second.param, 'step')}`);
    // Pet Rebirth: a reborn pet's two climbs, a line each
    for (const climb of isReborn(pet) ? [1, 2] as const : [1] as const) {
      lines.push(`(${stepsOf(pet, climb).map((step) => `Lv${step}`).join('/')})`);
    }
  }
  return lines;
}
