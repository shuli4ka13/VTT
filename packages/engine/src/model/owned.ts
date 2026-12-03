import { compile } from '../formula/index.ts';
import { DESK_ID, isDesk } from '../engine/owners.ts';
import { paramsOf, basedOn, typeColumns, flattenSystem } from './inherit.ts';
import { isBlank } from './blank.ts';
import { growthOf } from './grow.ts';
import { NAMES } from '../words/names.ts';
import type { Binding, Compendium, CompendiumRecord, Owned, Sheet, SheetKind, System, Table, TableColumn } from './types.ts';
import { ownColumnsOf } from './tables.ts';

export type RecordKind = Table;

export type AnyKind = Table & SheetKind;

export const isBook = (table: Table | undefined): boolean => table?.shape === 'book';

export const recordKinds = (system: System): [string, RecordKind][] =>
  Object.entries(system.tables ?? {}).filter(([, table]) => isBook(table));

export const recordKindOf = (system: System, id: string | undefined): RecordKind | undefined => {
  const table = id ? system.tables?.[id] : undefined;
  return isBook(table) ? table : undefined;
};

export const recordsOf = (compendium: Compendium | null | undefined): CompendiumRecord[] => compendium?.records ?? [];

export function withLibrary(system: System, compendium: Compendium | null | undefined): Compendium {
  const own = recordsOf(compendium);
  const ids = new Set(own.map(record => record.id));
  return { ...compendium, records: [...(system.library ?? []).filter(record => !ids.has(record.id)), ...own] };
}

export const findRecord = (compendium: Compendium | null | undefined, id: string): CompendiumRecord | undefined =>
  recordsOf(compendium).find(record => record.id === id);

export const kindOfRecord = (system: System, record: CompendiumRecord | undefined): RecordKind | undefined =>
  recordKindOf(system, record?.table);

export const isItem = (system: System, record: CompendiumRecord | undefined): boolean =>
  kindOfRecord(system, record)?.use === 'item';

export const keyOf = (entry: Owned): string => entry.id ?? entry.of;

export const entryOf = (sheet: Sheet, id: string, key?: string): Owned | undefined =>
  (sheet.has ?? []).find(entry => (key ? keyOf(entry) === key : entry.of === id));

export const owns = (sheet: Sheet, id: string): boolean => Boolean(entryOf(sheet, id));

export interface Held { record: CompendiumRecord; entry: Owned; key: string }

const keyMaps = new WeakMap<readonly Owned[], Map<string, Owned>>();

function byKeyOf(sheet: Sheet): Map<string, Owned> {
  const has = sheet.has ?? [];
  let map = keyMaps.get(has);
  if (!map) {
    map = new Map(has.map(one => [keyOf(one), one] as const));
    keyMaps.set(has, map);
  }
  return map;
}

export function working(sheet: Sheet, entry: Owned): boolean {
  const byKey = byKeyOf(sheet);
  const seen = new Set<string>();
  let at: Owned | undefined = entry;
  while (at) {
    if (at.off) return false;
    if (!at.in) return true;
    if (seen.has(keyOf(at))) return false;
    seen.add(keyOf(at));
    at = byKey.get(at.in);
    if (!at) return false;
  }
  return false;
}

export function activeHas(system: System, sheet: Sheet): Owned[] {
  const open = new Set(growthOf(system, sheet).slots.map(slot => slot.slot));
  return (sheet.has ?? []).filter(entry => working(sheet, entry) && (!entry.pick || open.has(entry.pick)));
}

export function grownEntry(system: System, sheet: Sheet, key: string): Owned | undefined {
  if (!growthOf(system, sheet).records.includes(key)) return undefined;
  return activeHas(system, sheet).some(entry => entry.of === key) ? undefined : { of: key };
}

export function heldBy(system: System, sheet: Sheet, compendium: Compendium | null | undefined, { all = false } = {}): Held[] {
  const out: Held[] = [];
  for (const entry of all ? sheet.has ?? [] : activeHas(system, sheet)) {
    const record = findRecord(compendium, entry.of);
    if (record) out.push({ record, entry, key: keyOf(entry) });
  }
  for (const id of growthOf(system, sheet).records) {
    if (out.some(held => held.entry.of === id)) continue;
    const record = findRecord(compendium, id);
    if (record) out.push({ record, entry: { of: id }, key: id });
  }
  return out;
}

export function isUnder(system: System, table: string | undefined, base: string): boolean {
  const seen = new Set<string>();
  let at = table;
  while (at && !seen.has(at)) {
    if (at === base) return true;
    seen.add(at);
    at = basedOn(system.tables?.[at]);
  }
  return false;
}

export function propsOf(record: CompendiumRecord, system: System, entry?: Owned): Record<string, unknown> | null {
  const columns = kindOfRecord(system, record) ? typeColumns(system, record.table) : [];
  if (!columns.length) return null;
  const props: Record<string, unknown> = {};
  for (const p of columns) {
    const own = entry?.values?.[p.key];
    if (!isBlank(own)) props[p.key] = own;
    else if (record.cells && !isBlank(record.cells[p.key])) props[p.key] = record.cells[p.key];
    else if (p.expr) props[p.key] = p.expr;
    else if (!isBlank(p.default)) props[p.key] = p.default;
  }
  return props;
}

export const sheetKindOf = (system: System, sheet: Sheet | null | undefined): SheetKind | undefined =>
  (sheet?.of ? system.sheets?.[sheet.of] : sheet && isDesk(sheet) ? system.sheets?.[DESK_ID] : undefined);

export const sheetKinds = (system: System): [string, SheetKind][] =>
  Object.entries(system.sheets ?? {}).filter(([key]) => key !== DESK_ID);

export const makerOf = (system: System, of: string): 'gm' | 'all' =>
  (flattenSystem(system, true).sheets?.[of]?.makes === 'gm' ? 'gm' : 'all');

export const makeable = (system: System, gm: boolean): [string, SheetKind][] =>
  sheetKinds(system).filter(([key]) => gm || makerOf(system, key) === 'all');

export const kindsOf = (system: System): [string, AnyKind][] =>
  [...recordKinds(system), ...Object.entries(system.sheets ?? {})] as [string, AnyKind][];

export const kindOf = (system: System, id: string | undefined): AnyKind | undefined =>
  (recordKindOf(system, id) ?? (id ? system.sheets?.[id] : undefined)) as AnyKind | undefined;

export function blockLine(system: System, block: string | undefined): string[] {
  const out: string[] = [];
  let at = block;
  while (at && !out.includes(at)) {
    out.push(at);
    const name: string = at;
    at = (system.blocks ?? []).find(block => block.key === name)?.parent ?? system.groups?.[name]?.parent;
  }
  return out;
}

export function shownOn(system: System, sheet: Sheet | null | undefined): (field: { group?: string; placements?: { group: string }[] }) => boolean {
  const blocks = sheetKindOf(system, sheet)?.blocks;
  if (!blocks?.length) return () => true;
  const visible = blockShown(system, sheet);
  return field => (field.placements?.length ? field.placements.some(place => visible(place.group)) : visible(field.group));
}

export function blockShown(system: System, sheet: Sheet | null | undefined): (block: string | undefined) => boolean {
  const blocks = sheetKindOf(system, sheet)?.blocks;
  if (!blocks?.length) return () => true;
  return block => blockLine(system, block).some(name => blocks.includes(name));
}

export const propKeysOf = (kind: RecordKind | undefined): Set<string> => new Set(ownColumnsOf(kind).map(prop => prop.key));

export const argsWithProps = (_system: System, binding: Binding, _props: ReadonlySet<string>): Binding['args'] => binding.args;

const exprOf = (arg: unknown): string =>
  (arg && typeof arg === 'object' && 'expr' in arg ? String((arg as { expr: unknown }).expr) : '');

const ownColumn = (system: System, table: string | undefined, expr: string): TableColumn | undefined => {
  const lone = /^\s*@([\p{L}\p{N}_]+)\s*$/u.exec(expr)?.[1];
  return lone ? ownColumnsOf(recordKindOf(system, table)).find(column => column.key === lone) : undefined;
};

export function itemArgs<T extends Record<string, unknown>>(system: System, table: string | undefined, effectId: string, args: T | undefined): T | undefined {
  const effect = system.effects?.[effectId];
  if (!args || !effect) return args;
  let out: Record<string, unknown> = args;
  for (const param of paramsOf(system, effect)) {
    if (param.kind !== 'field') continue;
    const column = ownColumn(system, table, exprOf(args[param.key]));
    if (column) out = { ...out, [param.key]: { expr: `@${NAMES.item}.${column.key}` } };
  }
  return out as T;
}

export function notACell(arg: unknown): boolean {
  if (isBlank(arg)) return false;
  const expr = exprOf(arg).trim();
  if (!expr) return true;
  let kind: string;
  try { kind = compile(expr).ast.kind; } catch { return false; }
  return kind !== 'Ref' && kind !== 'Pick';
}

export function propsNeeded(system: System, kind: RecordKind | undefined, bindings: readonly Binding[]): Set<string> {
  const props = propKeysOf(kind);
  const out = new Set<string>();
  for (const binding of bindings) {
    const args = argsWithProps(system, binding, props) ?? {};
    const effect = system.effects[binding.effect];
    for (const param of effect ? paramsOf(system, effect) : []) {
      const text = (args[param.key] as { expr?: string } | undefined)?.expr;
      if (param.optional || param.default !== undefined || isBlank(text)) continue;
      let deps: readonly string[];
      try { deps = compile(text as string).deps; } catch { continue; }
      for (const dep of deps) if (props.has(dep)) out.add(dep);
    }
  }
  return out;
}
