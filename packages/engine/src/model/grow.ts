import type { Compendium, Sheet, System, TableRow } from './types.ts';
import type { Field } from './types.ts';
import { fieldsOf, fieldOf, slugOf } from './sheet-columns.ts';
import { rowsOf } from './tables.ts';
import { findRecord, isUnder, kindOfRecord, recordsOf } from './owned.ts';
import { tr } from '../words/tongue.ts';
import type { Problem } from './lint.ts';

type Step = NonNullable<TableRow['grow']>[number];
type PickSpec = NonNullable<Step['picks']>[number];

export interface Slot { slot: string; row: string; at: number; key: string; label: string; count: number; from?: string; only?: string[]; chosen: string[] }

export interface Growth {
  effects: string[];
  records: string[];
  fields: string[];
  slots: Slot[];
}

const EMPTY: Growth = { effects: [], records: [], fields: [], slots: [] };

interface Grower { tag: string; table: string; level: string }

const GROWERS = new WeakMap<System, Grower[]>();

export function growersOf(system: System): Grower[] {
  const known = GROWERS.get(system);
  if (known) return known;
  const found = fieldsOf(system).flatMap((field: Field): Grower[] => {
    if (!field.grows || field.value.kind !== 'stored' || !field.value.from) return [];
    return [{ tag: field.tag, table: field.value.from, level: field.grows.level }];
  });
  GROWERS.set(system, found);
  return found;
}

const stored = (system: System, sheet: Sheet, tag: string): unknown => {
  const own = (sheet.values as Record<string, unknown> | undefined)?.[tag];
  if (own !== undefined && own !== null && own !== '') return own;
  const field = fieldOf(system, tag);
  return field?.value.kind === 'stored' ? field.value.default : undefined;
};

export const slotOf = (row: string, key: string): string => `${row}:${key}`;

export function rowOf(system: System, table: string, value: unknown): TableRow | undefined {
  const key = slugOf(value);
  return rowsOf(system.tables?.[table]).find(row => slugOf(row.value) === key);
}

export function stepAt(row: TableRow | undefined, at: number): Step | undefined {
  return (row?.grow ?? []).find(step => step.at === at);
}

export function growthOf(system: System, sheet: Sheet): Growth {
  const growers = growersOf(system);
  if (!growers.length) return EMPTY;
  const out: Growth = { effects: [], records: [], fields: [], slots: [] };
  for (const grower of growers) {
    const chosen = stored(system, sheet, grower.tag);
    const row = rowOf(system, grower.table, chosen);
    if (!row?.grow?.length) continue;
    const level = Number(stored(system, sheet, grower.level));
    if (!Number.isFinite(level) || level < 1) continue;
    const rowKey = slugOf(row.value);
    for (const step of row.grow) {
      if (step.at > level) continue;
      for (const give of step.gives ?? []) {
        if ('effect' in give && !out.effects.includes(give.effect)) out.effects.push(give.effect);
        if ('record' in give && !out.records.includes(give.record)) out.records.push(give.record);
        if ('field' in give && !out.fields.includes(give.field)) out.fields.push(give.field);
      }
      for (const pick of step.picks ?? []) out.slots.push(slotFor(rowKey, step.at, pick, sheet));
    }
  }
  return out;
}

const slotFor = (row: string, at: number, pick: PickSpec, sheet: Sheet): Slot => {
  const slot = slotOf(row, pick.key);
  return {
    slot, row, at, key: pick.key, label: pick.label, count: pick.count ?? 1,
    ...(pick.from ? { from: pick.from } : {}), ...(pick.only ? { only: pick.only } : {}),
    chosen: (sheet.has ?? []).filter(entry => entry.pick === slot).map(entry => entry.id ?? entry.of),
  };
};

export function givenRecords(system: System, sheet: Sheet): string[] {
  const have = new Set((sheet.has ?? []).map(entry => entry.of));
  return growthOf(system, sheet).records.filter(id => !have.has(id));
}

export const openSlots = (system: System, sheet: Sheet): Set<string> => new Set(growthOf(system, sheet).slots.map(slot => slot.slot));

export function choices(system: System, compendium: Compendium | null | undefined, slot: Slot): string[] {
  if (slot.only) return slot.only.filter(id => findRecord(compendium, id));
  if (!slot.from) return [];
  return recordsOf(compendium).filter(record => isUnder(system, kindOfRecord(system, record) ? record.table : undefined, slot.from!)).map(record => record.id);
}

export function pickProblem(system: System, compendium: Compendium | null | undefined, sheet: Sheet, slot: string, record: string): 'closed' | 'foreign' | 'full' | 'same' | null {
  const found = growthOf(system, sheet).slots.find(one => one.slot === slot);
  if (!found) return 'closed';
  if (!choices(system, compendium, found).includes(record)) return 'foreign';
  if ((sheet.has ?? []).some(entry => entry.pick === slot && entry.of === record)) return 'same';
  if (found.chosen.length >= found.count) return 'full';
  return null;
}

export function fieldShown(system: System, sheet: Sheet, field: Pick<Field, 'tag' | 'grown'>): boolean {
  if (!field.grown) return true;
  return growthOf(system, sheet).fields.includes(field.tag);
}

export function growProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const fields = new Map(fieldsOf(system).map(field => [field.tag, field] as const));
  const given = new Set<string>();
  for (const field of fields.values()) {
    if (!field.grows) continue;
    const where = { tab: 'rules' as const, section: 'tables', key: field.home };
    const level = fields.get(field.grows.level);
    if (field.value.kind !== 'stored' || field.value.type !== 'choice' || !field.value.from) { out.push({ where, level: 'error', text: tr`поле «${field.label}»: развитие бывает только у выбора строки таблицы` }); continue; }
    if (!level || level.value.kind !== 'stored' || level.value.type !== 'number') out.push({ where, level: 'error', text: tr`поле «${field.label}»: уровень развития — введённое число, а «${field.grows.level}» не такое` });
    const table = system.tables?.[field.value.from];
    for (const row of rowsOf(table)) {
      const name = row.label ?? String(row.value);
      const seen = new Set<number>();
      const keys = new Set<string>();
      for (const step of row.grow ?? []) {
        const at = { tab: 'rules' as const, section: 'tables', key: field.value.from };
        if (seen.has(step.at)) out.push({ where: at, level: 'error', text: tr`«${name}»: ступень ${step.at} задана дважды` });
        seen.add(step.at);
        for (const give of step.gives ?? []) {
          if ('effect' in give && !system.effects?.[give.effect]) out.push({ where: at, level: 'error', text: tr`«${name}», ступень ${step.at}: эффекта «${give.effect}» нет` });
          if ('field' in give) { given.add(give.field); if (!fields.has(give.field)) out.push({ where: at, level: 'error', text: tr`«${name}», ступень ${step.at}: поля «${give.field}» нет` }); }
        }
        for (const pick of step.picks ?? []) {
          if (keys.has(pick.key)) out.push({ where: at, level: 'error', text: tr`«${name}»: выбор «${pick.label}» задан дважды` });
          keys.add(pick.key);
          if (!pick.from && !pick.only) out.push({ where: at, level: 'error', text: tr`«${name}», выбор «${pick.label}»: не сказано, из чего выбирать` });
          if (pick.from && system.tables?.[pick.from]?.shape !== 'book') out.push({ where: at, level: 'error', text: tr`«${name}», выбор «${pick.label}»: «${pick.from}» — не таблица книги` });
        }
      }
    }
  }
  for (const field of fields.values()) {
    if (field.grown && !given.has(field.tag)) out.push({ where: { tab: 'rules', section: 'tables', key: field.home }, level: 'warn', text: tr`поле «${field.label}» — поле класса, но ни один класс его не выдаёт: его не видно ни на одном листе` });
  }
  const growing = new Set([...fields.values()].flatMap(field => (field.grows ? [field.tag, field.grows.level] : [])));
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    for (const modifier of effect.modifiers ?? []) {
      const target = (modifier as { target?: unknown }).target;
      if (typeof target === 'string' && growing.has(target)) out.push({ where: { tab: 'effects', effect: id }, level: 'error', text: tr`правка «пока висит» меняет «${fields.get(target)!.label}» — по нему растёт класс, его вводят, а не считают` });
    }
  }
  return out;
}

export function growRecordProblems(system: System, compendium: Compendium | null | undefined): Problem[] {
  const out: Problem[] = [];
  for (const field of fieldsOf(system)) {
    if (!field.grows || field.value.kind !== 'stored' || !field.value.from) continue;
    for (const row of rowsOf(system.tables?.[field.value.from])) {
      const name = row.label ?? String(row.value);
      for (const step of row.grow ?? []) {
        const at = { tab: 'rules' as const, section: 'tables', key: field.value.from };
        for (const give of step.gives ?? []) if ('record' in give && !findRecord(compendium, give.record)) out.push({ where: at, level: 'warn', text: tr`«${name}», ступень ${step.at}: записи «${give.record}» нет в книге` });
        for (const pick of step.picks ?? []) for (const id of pick.only ?? []) if (!findRecord(compendium, id)) out.push({ where: at, level: 'warn', text: tr`«${name}», выбор «${pick.label}»: записи «${id}» нет в книге` });
      }
    }
  }
  return out;
}
