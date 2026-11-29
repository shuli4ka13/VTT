import { choices, fieldOf, fieldsOf, findRecord, growthOf, rowOf, stepAt } from '@vtt/engine';
import type { Compendium, Field, Sheet, Slot, System } from '@vtt/engine';
import type { Table } from '@vtt/schema';
import { t } from '../i18n/index.ts';

type Row = NonNullable<Table['rows']>[number];
type Step = NonNullable<Row['grow']>[number];

export interface Course { field: Field; level: Field | undefined; table: string; row: Row; levelNow: number }

const stored = (system: System, sheet: Sheet, tag: string): unknown => {
  const own = (sheet.values as Record<string, unknown> | undefined)?.[tag];
  if (own !== undefined && own !== null && own !== '') return own;
  const field = fieldOf(system, tag);
  return field?.value.kind === 'stored' ? field.value.default : undefined;
};

export const growers = (system: System): Field[] =>
  fieldsOf(system).filter(field => field.grows && field.value.kind === 'stored' && field.value.from);

export function courseOf(system: System, sheet: Sheet): Course | null {
  for (const field of growers(system)) {
    if (field.value.kind !== 'stored' || !field.value.from) continue;
    const row = rowOf(system, field.value.from, stored(system, sheet, field.tag));
    if (!row?.grow?.length) continue;
    const level = fieldOf(system, field.grows!.level);
    const levelNow = Number(stored(system, sheet, field.grows!.level));
    return { field, level, table: field.value.from, row, levelNow: Number.isFinite(levelNow) ? levelNow : 0 };
  }
  return null;
}

export const levelBounds = (course: Course): { min: number; max: number } => {
  const value = course.level?.value;
  const min = value?.kind === 'stored' && typeof value.min === 'number' ? value.min : 1;
  const max = value?.kind === 'stored' && typeof value.max === 'number' ? value.max : 20;
  return { min, max };
};

export const projected = (sheet: Sheet, course: Course, at: number): Sheet =>
  (course.levelNow >= at || !course.level ? sheet : { ...sheet, values: { ...sheet.values, [course.level.tag]: at } });

export interface Given { kind: 'effect' | 'record' | 'field'; id: string; label: string }

export interface StepWords { at: number; gives: Given[]; picks: { key: string; label: string; count: number }[] }

export function wordsOf(system: System, compendium: Compendium | null | undefined, step: Step | undefined, at: number): StepWords {
  const gives = (step?.gives ?? []).map((give): Given => {
    if ('effect' in give) return { kind: 'effect', id: give.effect, label: system.effects?.[give.effect]?.label ?? give.effect };
    if ('record' in give) return { kind: 'record', id: give.record, label: findRecord(compendium, give.record)?.label ?? give.record };
    return { kind: 'field', id: give.field, label: fieldOf(system, give.field)?.label ?? give.field };
  });
  return { at, gives, picks: (step?.picks ?? []).map(pick => ({ key: pick.key, label: pick.label, count: pick.count ?? 1 })) };
}

export const stepWords = (system: System, compendium: Compendium | null | undefined, row: Row, at: number): StepWords =>
  wordsOf(system, compendium, stepAt(row, at), at);

export const openChoices = (system: System, sheet: Sheet): Slot[] =>
  growthOf(system, sheet).slots.filter(slot => slot.chosen.length < slot.count);

export const givenRecords = (system: System, sheet: Sheet): Set<string> => {
  const have = new Set((sheet.has ?? []).map(entry => entry.of));
  return new Set(growthOf(system, sheet).records.filter(id => !have.has(id)));
};

export interface Option { id: string; label: string; chosen: boolean }

export const optionsOf = (system: System, compendium: Compendium | null | undefined, slot: Slot): Option[] =>
  choices(system, compendium, slot).map(id => ({ id, label: findRecord(compendium, id)?.label ?? id, chosen: slot.chosen.includes(id) }));

export const kindWord = (kind: Given['kind']): string => t(`sheet:grow.kind.${kind}`);
