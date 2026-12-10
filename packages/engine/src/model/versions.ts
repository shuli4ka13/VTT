import type { System, Sheet, Compendium, Field, FieldValue, Archived, Owned, WornEffect } from './types.ts';
import { withBook } from './book-view.ts';
import { flattenSystem } from './inherit.ts';
import { fieldsOf, fieldOf, misfit, storedWord, valueWord } from './sheet-columns.ts';
import { itemCells, itemTag } from './item-ref.ts';
import { findRecord, keyOf } from './owned.ts';
import { typeColumn } from './inherit.ts';
import { listOf } from './lists.ts';
import { isBlank } from './blank.ts';
import { tr } from '../words/tongue.ts';

export interface FieldNote { tag: string; label: string; was?: string; now?: string }

export interface SystemDiff { added: FieldNote[]; removed: FieldNote[]; retyped: FieldNote[]; computed: FieldNote[] }

export interface Warning { text: string; tag?: string }

export interface Migrated { sheet: Sheet; archived: Archived[]; warnings: Warning[] }

export interface Passage { was: System; next: System; bookWas?: Compendium | null; bookNext?: Compendium | null; from?: number }

const sortOf = (value: FieldValue): string | null => (value.kind !== 'stored' ? null
  : `${value.type === 'note' ? 'text' : value.type}${value.type === 'choice' ? `:${value.from ?? ''}` : ''}${value.many ? '[]' : ''}`);

const wordOf = (value: FieldValue): string => (value.kind !== 'stored' ? tr`считается само`
  : value.many ? tr`${storedWord(value.type)}, список` : storedWord(value.type));

const homeOf = (field: Field): string => field.lives ?? 'sheet';

const sameKind = (old: Field, now: Field): boolean => sortOf(old.value) === sortOf(now.value) && homeOf(old) === homeOf(now);

const picks = (system: System, field: Pick<Field, 'value'>, value: unknown): boolean => {
  if (field.value.kind !== 'stored' || field.value.type !== 'choice' || !field.value.from) return true;
  const options = listOf(system, field.value.from);
  if (!options) return true;
  const known = new Set(options.map(option => String(option.value)));
  return (Array.isArray(value) ? value : [value]).every(item => isBlank(item) || known.has(String(item)));
};

const narrowest = (...seen: (Field['sees'] | undefined)[]): Field['sees'] | undefined =>
  (['none', 'gm', 'owner'] as const).find(circle => seen.includes(circle));

const storedOf = (system: System): Map<string, Field> =>
  new Map(fieldsOf(system).filter(field => field.value.kind === 'stored').map(field => [field.tag, field]));

export function diffSystems(was: System, next: System): SystemDiff {
  const a = flattenSystem(was);
  const b = flattenSystem(next);
  const before = storedOf(a);
  const after = storedOf(b);
  const out: SystemDiff = { added: [], removed: [], retyped: [], computed: [] };
  for (const [tag, field] of after) {
    const old = before.get(tag);
    if (!old) out.added.push({ tag, label: field.label, now: wordOf(field.value) });
    else if (!sameKind(old, field)) out.retyped.push({ tag, label: field.label, was: wordOf(old.value), now: wordOf(field.value) });
  }
  for (const [tag, field] of before) {
    if (after.has(tag)) continue;
    if (fieldOf(b, tag)) out.computed.push({ tag, label: field.label, was: wordOf(field.value) });
    else out.removed.push({ tag, label: field.label, was: wordOf(field.value) });
  }
  return out;
}

const WHY_WORDS = (why: Archived['why'], label: string, value: unknown): string => {
  const said = valueWord(value);
  if (why === 'retyped') return tr`«${label}» сменило тип — прежнее значение «${said}» в архиве листа`;
  if (why === 'computed') return tr`«${label}» теперь считается само — вписанное «${said}» в архиве листа`;
  if (why === 'effect') return tr`эффекта «${label}» в правилах больше нет — он снят с листа`;
  return tr`поля «${label}» больше нет — значение «${said}» в архиве листа`;
};

function mergeArchive(sheet: Sheet, fresh: Archived[]): Sheet {
  if (!fresh.length) return sheet;
  const last = new Map(fresh.map(entry => [entry.tag, entry]));
  return { ...sheet, archive: [...(sheet.archive ?? []).filter(entry => !last.has(entry.tag)), ...last.values()] };
}

const sides = (pass: Passage): { a: System; b: System } => ({
  a: withBook(pass.was, pass.bookWas).system,
  b: withBook(pass.next, pass.bookNext).system,
});

export function migrateSheet(pass: Passage, sheet: Sheet): Migrated {
  const { a, b } = sides(pass);
  const archived: Archived[] = [];
  const warnings: Warning[] = [];
  const put = (tag: string, label: string, value: unknown, why: Archived['why'], sees?: Field['sees']): void => {
    if (value === null || value === undefined) return;
    archived.push({ tag, label, value: value as Archived['value'], why, ...(pass.from !== undefined ? { from: pass.from } : {}), ...(sees ? { sees } : {}) });
    if (why !== 'removed') warnings.push({ text: WHY_WORDS(why, label, value), tag });
  };

  const values: Sheet['values'] = {};
  for (const [tag, value] of Object.entries(sheet.values)) {
    const old = fieldOf(a, tag);
    const now = fieldOf(b, tag);
    const wasStored = old?.value.kind === 'stored';
    if (now?.value.kind === 'stored') {
      const same = !wasStored || sameKind(old!, now);
      const stale = wasStored && picks(a, old!, value) && !picks(b, now, value);
      if (same && !stale && !misfit(now, value)) values[tag] = value;
      else put(tag, old?.label ?? now.label, value, 'retyped', narrowest(old?.sees, now.sees));
      continue;
    }
    if (!wasStored) { values[tag] = value; continue; }
    put(tag, old!.label, value, now ? 'computed' : 'removed', old!.sees);
  }

  const has = sheet.has.map((entry): Owned => {
    const record = findRecord(pass.bookNext, entry.of);
    if (!entry.values || !record) return entry;
    const key = keyOf(entry);
    const before = new Map(itemCells(a, pass.bookWas, sheet, key).map(cell => [cell.tag, cell]));
    const after = new Map(itemCells(b, pass.bookNext, sheet, key).map(cell => [cell.tag, cell]));
    const name = record.label ?? entry.of;
    const kept: NonNullable<Owned['values']> = {};
    for (const [column, value] of Object.entries(entry.values)) {
      const tag = itemTag(key, column);
      const old = before.get(tag);
      const now = after.get(tag);
      if (now) {
        const sameSort = !old || sortOf(old.field.value) === sortOf(now.field.value);
        const stale = old !== undefined && picks(a, old.field, value) && !picks(b, now.field, value);
        if (sameSort && !stale && !misfit(now.field, value)) kept[column] = value;
        else put(tag, `${name}: ${now.field.label}`, value, 'retyped');
        continue;
      }
      if (!old) { kept[column] = value; continue; }
      const spec = typeColumn(b, record.table, column);
      if (spec && spec.expr === undefined && spec.onSheet === false) { kept[column] = value; continue; }
      put(tag, `${name}: ${old.field.label}`, value, spec ? 'computed' : 'removed');
    }
    const { values: _values, ...bare } = entry;
    void _values;
    return Object.keys(kept).length ? { ...bare, values: kept } : bare;
  });

  const effects = sheet.effects.filter(entry => {
    if (b.effects[entry.effectId] || !a.effects[entry.effectId]) return true;
    put(effectTag(entry.effectId), a.effects[entry.effectId]!.label ?? entry.effectId, true, 'effect');
    return false;
  });

  const { of, ...rest } = sheet;
  const lostKind = of !== undefined && !b.sheets?.[of] && Boolean(a.sheets?.[of]);
  if (lostKind) warnings.push({ text: tr`типа листа «${a.sheets![of!]!.label ?? of!}» в правилах больше нет — у листа «${sheet.name}» тип снят` });
  const next: Sheet = { ...rest, ...(of !== undefined && !lostKind ? { of } : {}), values, has, effects };
  return { sheet: mergeArchive(next, archived), archived, warnings };
}

export const effectTag = (effectId: string): string => `effect:${effectId}`;

const holds = (bond: NonNullable<WornEffect['bond']>, sheetId: string, entry: WornEffect): boolean =>
  bond.sheet === sheetId && bond.effect === entry.effectId && (bond.inst === undefined || entry.inst === undefined || bond.inst === entry.inst);

export function migrateSheets(pass: Passage, sheets: readonly Sheet[]): Migrated[] {
  const { a } = sides(pass);
  const out = sheets.map(sheet => migrateSheet(pass, sheet));
  for (let round = 0; round < sheets.length + 1; round += 1) {
    let changed = false;
    for (const one of out) {
      const left = one.sheet.effects.filter(entry => {
        if (!entry.bond) return true;
        const holder = out.find(other => other.sheet.id === entry.bond!.sheet);
        const before = sheets.find(other => other.id === entry.bond!.sheet);
        if (!holder || !before?.effects.some(worn => holds(entry.bond!, before.id, worn))) return true;
        if (holder.sheet.effects.some(worn => holds(entry.bond!, holder.sheet.id, worn))) return true;
        const label = a.effects[entry.effectId]?.label ?? entry.effectId;
        const note: Archived = { tag: effectTag(entry.effectId), label, value: true, why: 'effect', ...(pass.from !== undefined ? { from: pass.from } : {}) };
        one.archived.push(note);
        one.warnings.push({ text: WHY_WORDS('effect', label, true), tag: note.tag });
        one.sheet = mergeArchive(one.sheet, [note]);
        return false;
      });
      if (left.length !== one.sheet.effects.length) { one.sheet = { ...one.sheet, effects: left }; changed = true; }
    }
    if (!changed) break;
  }
  return out;
}

export const noArchived = (name: string): string => tr`в архиве листа «${name}» такой записи нет`;

export function withoutArchived(sheet: Sheet, tag: string): Sheet {
  const { archive, ...rest } = sheet;
  const left = (archive ?? []).filter(entry => entry.tag !== tag);
  return left.length ? { ...rest, archive: left } : rest;
}
