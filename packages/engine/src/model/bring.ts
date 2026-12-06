import { referencesOf, formulaDeps, LISTEN } from './references.ts';
import type { Reference, Where } from './references.ts';
import { isFormulaCell, fieldsOf, fieldOf, hasField, rowKeyOf } from './sheet-columns.ts';
import type { System, Table } from './types.ts';
import { isBook, kindOf, blockLine } from './owned.ts';
import { tidyLayout } from './layout.ts';
import { tidyPages } from './pages.ts';
import type { SheetPart } from '@vtt/schema';
import { basedOn } from './inherit.ts';
import { cancels } from './cancels.ts';
import { bookView, bookOrigin } from './book-view.ts';
import { columnsOf, tableShell } from './tables.ts';

export type PartKind = 'field' | 'group' | 'block' | 'effect' | 'table' | 'tableForm' | 'constant' | 'rollEdit' | 'recordKind' | 'record' | 'roll' | 'tag';

export interface Part { kind: PartKind; key: string }

export interface Brought {
  system: System;
  added: Part[];
  kept: Part[];
}

const partKey = (part: Part): string => `${part.kind}:${part.key}`;

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const ownerOf = (where: Where): Part | null => {
  if (where.tab === 'sheet' && where.field) return { kind: 'field', key: where.field };
  if (where.tab === 'effects' && where.effect) return { kind: 'effect', key: where.effect };
  if (where.tab === 'records' && where.kind) return { kind: 'recordKind', key: where.kind };
  if (where.tab === 'book' && where.record) return { kind: 'record', key: where.record };
  if (where.tab === 'rules' && where.section === 'roll_edits' && where.key) return { kind: 'rollEdit', key: where.key };
  return null;
};

const REF_PARTS: Partial<Record<Reference['kind'], PartKind>> = {
  field: 'field', effect: 'effect', event: 'effect', constant: 'constant',
  table: 'table', tableForm: 'tableForm', rollEdit: 'rollEdit', recordKind: 'recordKind',
};


function tableDeps(system: System, key: string): Part[] {
  const table = system.tables?.[key];
  if (!table) return [];
  const out: Part[] = [];
  if (table.form) out.push({ kind: 'tableForm', key: table.form });
  for (const column of columnsOf(system, table)) {
    const from = column.from ? String(column.from) : '';
    if (from && system.tables?.[from]) out.push({ kind: isBook(system.tables[from]) ? 'recordKind' : 'table', key: from });
    if (from && column.kind === 'table' && system.tableForms?.[from]) out.push({ kind: 'tableForm', key: from });
    for (const row of table.rows ?? []) {
      const cell = (row.cells ?? {})[column.key];
      if (isFormulaCell(cell)) {
        for (const tag of formulaDeps(cell.expr) ?? []) out.push({ kind: 'field', key: tag });
        continue;
      }
      for (const value of Array.isArray(cell) ? cell : [cell]) {
        if (typeof value !== 'string' || !value) continue;
        if (column.kind === 'effect') out.push({ kind: 'effect', key: value });
        if (column.kind === 'field') out.push({ kind: 'field', key: value });
        if (column.kind === 'table' && system.tables?.[value]) out.push({ kind: 'table', key: value });
      }
    }
  }
  return out;
}

function exprFields(values: unknown[]): Part[] {
  const out: Part[] = [];
  const walk = (value: unknown): void => {
    if (typeof value === 'string' || value === null || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(walk); return; }
    const expr = (value as { expr?: unknown }).expr;
    if (typeof expr === 'string') for (const tag of formulaDeps(expr) ?? []) out.push({ kind: 'field', key: tag });
    Object.values(value).forEach(walk);
  };
  values.forEach(walk);
  return out;
}

function rowTables(system: System): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, table] of Object.entries(system.tables ?? {})) {
    for (const row of table.rows ?? []) {
      if (typeof row.value === 'string' && !out.has(row.value)) out.set(row.value, key);
    }
  }
  return out;
}


export function dependencies(donor: System): (part: Part) => Part[] {
  const byOwner = new Map<string, Part[]>();
  const rows = rowTables(donor);
  const view = bookView(donor, undefined);
  const homeOf = (part: Part | null): Part | null => {
    if (part?.kind !== 'effect') return part;
    const origin = bookOrigin(view, part.key);
    if (!origin) return part;
    return 'record' in origin ? { kind: 'record', key: origin.record } : null;
  };
  for (const ref of referencesOf(view)) {
    const owner = homeOf(ownerOf(ref.from));
    if (!owner || ref.scope === LISTEN) continue;
    const has = (tag: string) => hasField(donor, tag);
    const head = ref.key.split('.')[0]!;
    const dotted = ref.kind === 'step' && has(ref.key);
    const pathed = ref.kind === 'field' && ref.key.includes('.') && !has(ref.key);
    const toTable = (pathed || (ref.kind === 'step' && !dotted)) && Boolean(donor.tables?.[head]);
    const toField = pathed && !toTable && has(head);
    const counter = ref.kind === 'field' && !has(ref.key) && Boolean(view.effects?.[ref.key]);
    const word = ref.kind === 'tag' && !rows.has(ref.key) && Boolean(donor.tags?.[ref.key]);
    const kind = ref.kind === 'roll' || toTable ? 'table' : dotted || toField ? 'field' : counter ? 'effect' : word ? 'tag' : REF_PARTS[ref.kind];
    const key = ref.kind === 'roll' ? rows.get(ref.key) : toTable || toField ? head : ref.key;
    if (!kind || !key) continue;
    if (kind === 'effect' && bookOrigin(view, key)) continue;
    const list = byOwner.get(partKey(owner)) ?? [];
    list.push({ kind, key });
    byOwner.set(partKey(owner), list);
  }

  const rollsOf = (table: string, column?: string): Part[] =>
    Object.entries(donor.rolls ?? {}).flatMap(([key, roll]) => {
      const bound = roll.fields.filter(one => one.table === table && (column === undefined || one.column === column));
      if (!bound.length) return [];
      return [{ kind: 'roll' as const, key }, ...bound.flatMap(one => exprFields([one.threshold, one.keep]))];
    });

  return part => {
    const out = [...byOwner.get(partKey(part)) ?? []];
    if (part.kind === 'field') {
      const field = fieldOf(donor, part.key);
      for (const place of field?.placements ?? []) out.push({ kind: 'block', key: place.group });
      if (field?.cell) out.push({ kind: 'table', key: field.cell.table });
      if (field && !field.cell) out.push(...rollsOf(field.home, part.key));
    }
    if (part.kind === 'roll') {
      const roll = donor.rolls?.[part.key];
      if (roll) {
        const { fields: _fields, ...rule } = roll;
        out.push({ kind: 'constant', key: roll.die }, ...exprFields([rule]));
      }
    }
    if (part.kind === 'table') {
      out.push(...rollsOf(part.key));
      out.push(...tableDeps(donor, part.key));
      for (const field of fieldsOf(donor)) {
        if (field.cell?.table === part.key) out.push(...byOwner.get(partKey({ kind: 'field', key: field.tag })) ?? []);
      }
    }
    if (part.kind === 'effect') {
      for (const tag of donor.effects?.[part.key]?.tags ?? []) if (donor.tags?.[tag]) out.push({ kind: 'tag', key: tag });
    }
    if (part.kind === 'tag') {
      const contract = donor.tags?.[part.key];
      for (const included of contract?.includes ?? []) if (donor.tags?.[included]) out.push({ kind: 'tag', key: included });
      for (const one of [...(contract?.inputs ?? []), ...(contract?.outputs ?? []), ...(contract?.traits ?? [])]) {
        if (one.from && donor.tables?.[one.from]) out.push({ kind: 'table', key: one.from });
      }
    }
    if (part.kind === 'rollEdit') {
      for (const other of Object.keys(donor.roll_edits ?? {})) {
        if (cancels(donor.roll_edits ?? {}, part.key, other)) out.push({ kind: 'rollEdit', key: other });
      }
    }
    if (part.kind === 'recordKind') {
      const base = basedOn(kindOf(donor, part.key));
      out.push(...tableDeps(donor, part.key));
      if (typeof base === 'string') out.push({ kind: 'recordKind', key: base });
    }
    if (part.kind === 'group') {
      const parent = donor.groups?.[part.key]?.parent;
      if (parent) out.push({ kind: 'group', key: parent });
    }
    if (part.kind === 'block') {
      const block = (donor.blocks ?? []).find(b => b.key === part.key);
      if (block?.parent && (donor.blocks ?? []).some(b => b.key === block.parent)) out.push({ kind: 'block', key: block.parent });
    }
    return out;
  };
}

export const hasPart = (system: System, part: Part): boolean => exists(system, part);

const exists = (system: System, part: Part): boolean => {
  switch (part.kind) {
    case 'field': return hasField(system, part.key);
    case 'group': return Boolean(system.groups?.[part.key]);
    case 'block': return (system.blocks ?? []).some(block => block.key === part.key);
    case 'effect': return Boolean(system.effects?.[part.key]);
    case 'table':
    case 'tableForm': return Boolean(system.tables?.[part.key] || system.tableForms?.[part.key]);
    case 'constant': return Boolean(system.constants?.[part.key]);
    case 'rollEdit': return Boolean(system.roll_edits?.[part.key]);
    case 'roll': return Boolean(system.rolls?.[part.key]);
    case 'tag': return Boolean(system.tags?.[part.key]);
    case 'recordKind': return Boolean(kindOf(system, part.key));
    case 'record': return (system.library ?? []).some(record => record.id === part.key);
  }
};

export function closure(donor: System, roots: Part[]): Part[] {
  const depsOf = dependencies(donor);
  const seen = new Set<string>();
  const out: Part[] = [];
  const queue = [...roots];
  while (queue.length) {
    const part = queue.shift()!;
    if (seen.has(partKey(part)) || !exists(donor, part)) continue;
    seen.add(partKey(part));
    out.push(part);
    queue.push(...depsOf(part));
  }
  return out;
}

export const blockParts = (donor: System, block: string): Part[] =>
  fieldsOf(donor)
    .filter(field => (field.placements ?? []).some(place => blockLine(donor, place.group).includes(block)))
    .map(field => ({ kind: 'field' as const, key: field.tag }));

function copyColumn(target: System, donor: System, tag: string): void {
  const field = fieldOf(donor, tag);
  if (!field || field.cell) return;
  const from = donor.tables![field.home]!;
  const column = clone(columnsOf(donor, from).find(c => c.key === tag)!);
  const home: Table = target.tables?.[field.home] ?? clone(tableShell(from));
  target.tables = { ...target.tables, [field.home]: { ...home, columns: [...columnsOf(target, home), column] } };
}

function copyPart(target: System, donor: System, part: Part): void {
  switch (part.kind) {
    case 'field': copyColumn(target, donor, part.key); return;
    case 'group': (target.groups ??= {})[part.key] = clone(donor.groups![part.key]!); return;
    case 'block': return;
    case 'effect': target.effects[part.key] = clone(donor.effects[part.key]!); return;
    case 'table': target.tables = { ...target.tables, [part.key]: clone(donor.tables![part.key]!) }; return;
    case 'tableForm': target.tableForms = { ...target.tableForms, [part.key]: clone(donor.tableForms![part.key]!) }; return;
    case 'constant': (target.constants ??= {})[part.key] = clone(donor.constants![part.key]!); return;
    case 'rollEdit': (target.roll_edits ??= {})[part.key] = clone(donor.roll_edits![part.key]!); return;
    case 'recordKind':
      if (donor.sheets?.[part.key]) (target.sheets ??= {})[part.key] = clone(donor.sheets[part.key]!);
      else target.tables = { ...target.tables, [part.key]: clone(donor.tables![part.key]!) };
      return;
    case 'record': (target.library ??= []).push(clone(donor.library!.find(record => record.id === part.key)!)); return;
    case 'roll': return;
    case 'tag': (target.tags ??= {})[part.key] = clone(donor.tags![part.key]!); return;
  }
}

export function partValue(system: System, part: Part): unknown {
  switch (part.kind) {
    case 'field': {
      const field = fieldOf(system, part.key);
      return field && !field.cell ? columnsOf(system, system.tables?.[field.home]).find(column => column.key === part.key) : undefined;
    }
    case 'group': return system.groups?.[part.key];
    case 'effect': return system.effects?.[part.key];
    case 'table': return system.tables?.[part.key];
    case 'tableForm': return system.tableForms?.[part.key];
    case 'constant': return system.constants?.[part.key];
    case 'rollEdit': return system.roll_edits?.[part.key];
    case 'recordKind': return system.sheets?.[part.key] ?? system.tables?.[part.key];
    case 'record': return (system.library ?? []).find(record => record.id === part.key);
    case 'tag': return system.tags?.[part.key];
    case 'block':
    case 'roll': return undefined;
  }
}

const without = <T>(map: Record<string, T> | undefined, key: string): Record<string, T> | undefined => {
  if (!map || !(key in map)) return map;
  const { [key]: _gone, ...rest } = map;
  return rest;
};

export function dropPart(system: System, part: Part): void {
  switch (part.kind) {
    case 'field': {
      const field = fieldOf(system, part.key);
      if (!field || field.cell) return;
      const home = system.tables?.[field.home];
      if (!home) return;
      const columns = columnsOf(system, home).filter(column => column.key !== part.key);
      system.tables = columns.length || (home.rows ?? []).length
        ? { ...system.tables, [field.home]: { ...home, columns } }
        : without(system.tables, field.home);
      return;
    }
    case 'group': if (system.groups) delete system.groups[part.key]; return;
    case 'effect': delete system.effects[part.key]; return;
    case 'table': system.tables = without(system.tables, part.key); return;
    case 'tableForm': system.tableForms = without(system.tableForms, part.key); return;
    case 'constant': if (system.constants) delete system.constants[part.key]; return;
    case 'rollEdit': if (system.roll_edits) delete system.roll_edits[part.key]; return;
    case 'recordKind':
      if (system.sheets?.[part.key]) delete system.sheets[part.key];
      else system.tables = without(system.tables, part.key);
      return;
    case 'record': if (system.library) system.library = system.library.filter(record => record.id !== part.key); return;
    case 'tag': if (system.tags) delete system.tags[part.key]; return;
    case 'block':
    case 'roll': return;
  }
}

export function resetPart(system: System, donor: System, part: Part, roots: Part[]): void {
  if (partValue(donor, part) === undefined) return;
  putBack(system, donor, part);
  withoutGrowth(system, part, growthKept(donor, roots));
}

function putBack(system: System, donor: System, part: Part): void {
  const original = partValue(donor, part);
  if (original === undefined) return;
  if (part.kind === 'field') {
    const field = fieldOf(system, part.key);
    const home = field && !field.cell ? system.tables?.[field.home] : undefined;
    if (home) {
      system.tables = { ...system.tables, [field!.home]: { ...home, columns: columnsOf(system, home).map(column => (column.key === part.key ? clone(original) as typeof column : column)) } };
      return;
    }
  }
  if (part.kind === 'record' && system.library?.some(record => record.id === part.key)) {
    system.library = system.library.map(record => (record.id === part.key ? clone(original) as typeof record : record));
    return;
  }
  if (part.kind === 'table' && system.tables?.[part.key]) {
    system.tables = { ...system.tables, [part.key]: clone(original) as Table };
    return;
  }
  copyPart(system, donor, part);
}

type Column = { table: string; column: string };

function bringRoll(target: System, donor: System, key: string, arrived: Set<string>): 'added' | 'kept' | 'none' {
  const from = donor.rolls![key]!;
  const have = target.rolls?.[key];
  if (have && (have.die !== from.die || (have.number ?? 'bonus') !== (from.number ?? 'bonus'))) return 'none';
  const free = (one: Column) => arrived.has(`${one.table}.${one.column}`)
    && !Object.values(target.rolls ?? {}).some(roll => roll.fields.some(own => own.table === one.table && own.column === one.column));
  const fields = clone(from.fields.filter(free));
  if (!fields.length) return 'none';
  if (have) { have.fields.push(...fields); return 'kept'; }
  target.rolls = { ...target.rolls, [key]: { ...clone(from), fields } };
  return 'added';
}

function arrivedColumns(donor: System, parts: Part[]): Set<string> {
  const out = new Set<string>();
  for (const part of parts) {
    if (part.kind === 'table' || part.kind === 'recordKind') {
      for (const column of columnsOf(donor, donor.tables?.[part.key])) out.add(`${part.key}.${column.key}`);
    }
    if (part.kind === 'field') {
      const field = fieldOf(donor, part.key);
      if (field && !field.cell) out.add(`${field.home}.${part.key}`);
    }
  }
  return out;
}

export function growParts(donor: System, table: string): Part[] {
  const out: Part[] = [];
  for (const row of donor.tables?.[table]?.rows ?? []) {
    for (const step of row.grow ?? []) {
      for (const give of step.gives ?? []) {
        if ('effect' in give) out.push({ kind: 'effect', key: give.effect });
        if ('record' in give) out.push({ kind: 'record', key: give.record });
        if ('field' in give) out.push({ kind: 'field', key: give.field });
      }
      for (const pick of step.picks ?? []) {
        if (pick.from) out.push({ kind: 'recordKind', key: pick.from });
        for (const id of pick.only ?? []) out.push({ kind: 'record', key: id });
      }
    }
  }
  return out;
}

function levelOf(donor: System, tag: string): string | undefined {
  const field = fieldOf(donor, tag);
  return field && !field.cell ? columnsOf(donor, donor.tables?.[field.home]).find(column => column.key === tag)?.grows?.level : undefined;
}

function growthRoots(donor: System, roots: Part[]): Part[] {
  return roots.flatMap((root): Part[] => {
    if (root.kind === 'table') return growParts(donor, root.key);
    const level = root.kind === 'field' ? levelOf(donor, root.key) : undefined;
    return level ? [{ kind: 'field', key: level }] : [];
  });
}

const growthKept = (donor: System, roots: Part[]): Set<string> =>
  new Set([...roots, ...growthRoots(donor, roots)].map(partKey));

function withoutGrowth(system: System, part: Part, rooted: ReadonlySet<string>): void {
  if (rooted.has(partKey(part))) return;
  if (part.kind === 'table' || part.kind === 'recordKind') {
    const table = system.tables?.[part.key];
    for (const row of table?.rows ?? []) delete row.grow;
    for (const column of table?.form ? [] : columnsOf(system, table)) { delete column.grows; delete column.grown; }
  }
  if (part.kind === 'field') {
    const field = fieldOf(system, part.key);
    const column = field ? columnsOf(system, system.tables?.[field.home]).find(one => one.key === part.key) : undefined;
    if (column) { delete column.grows; delete column.grown; }
  }
}

export function bringIn(target: System, donor: System, roots: Part[], grants: string[] = []): Brought {
  const system = clone(target);
  const added: Part[] = [];
  const kept: Part[] = [];
  const rooted = growthKept(donor, roots);
  const grown = growthRoots(donor, roots);
  const parts = closure(donor, [...roots, ...grown, ...grants.map(key => ({ kind: 'effect' as const, key }))]);
  const order = new Map(fieldsOf(donor).map((field, at) => [field.tag, at]));
  const had = new Set(parts.filter(part => exists(system, part)).map(partKey));
  const fields = parts.filter(p => p.kind === 'field').sort((a, b) => (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0));
  const blocks = parts.filter(p => p.kind === 'block');
  const rolls = parts.filter(p => p.kind === 'roll');
  const depsOf = dependencies(donor);
  const needed = new Set(parts.filter(p => p.kind !== 'roll').flatMap(depsOf).map(partKey));
  const dice = new Set(rolls.map(part => donor.rolls![part.key]!.die).filter(die => !needed.has(partKey({ kind: 'constant', key: die }))));
  const later = (part: Part) => part.kind === 'constant' && dice.has(part.key);
  const copied: Part[] = [];
  for (const part of [...parts.filter(p => p.kind !== 'field' && p.kind !== 'block' && p.kind !== 'roll' && !later(p)), ...fields]) {
    if (had.has(partKey(part))) { kept.push(part); continue; }
    copyPart(system, donor, part);
    withoutGrowth(system, part, rooted);
    added.push(part);
    copied.push(part);
  }
  const landed = arrivedColumns(donor, copied);
  for (const part of rolls) {
    const result = bringRoll(system, donor, part.key, landed);
    if (result === 'added') added.push(part);
    if (result === 'kept') kept.push(part);
  }
  for (const part of parts.filter(later)) {
    if (!Object.values(system.rolls ?? {}).some(roll => roll.die === part.key)) continue;
    if (had.has(partKey(part))) { kept.push(part); continue; }
    copyPart(system, donor, part);
    added.push(part);
  }
  const fresh = new Set<SheetPart>();
  const arrived = new Set<string>();
  for (const part of blocks) {
    const from = clone((donor.blocks ?? []).find(block => block.key === part.key)!);
    const list = (system.blocks ??= []);
    const have = list.find(block => block.key === from.key);
    const pieces = have ? from.parts.filter(piece => !have.parts.some(p => JSON.stringify(p) === JSON.stringify(piece))) : from.parts;
    for (const piece of pieces) fresh.add(piece);
    if (have) { have.parts.push(...pieces); kept.push(part); } else { list.push(from); added.push(part); arrived.add(from.key); }
  }
  for (const key of grants) {
    if (!(system.grants ?? []).includes(key)) system.grants = [...system.grants ?? [], key];
  }
  pruneBlocks(system, donor, fresh, arrived);
  tidyPages(system);
  return { system, added, kept };
}

function pruneBlocks(system: System, donor: System, fresh: Set<SheetPart>, arrived: Set<string>): void {
  if (!system.blocks || !fresh.size) return;
  for (const block of system.blocks) {
    block.parts = block.parts.flatMap(part => {
      if (!fresh.has(part)) return [part];
      const table = system.tables?.[part.table];
      if (!table) return [];
      const keys = new Set(columnsOf(system, table).map(c => c.key));
      const rows = new Set((table.rows ?? []).map(r => rowKeyOf(r)));
      const missing = columnsOf(donor, donor.tables?.[part.table]).some(c => !keys.has(c.key));
      const columns = part.columns
        ? part.columns.filter(key => keys.has(key))
        : missing ? columnsOf(system, table).map(c => c.key) : undefined;
      if (columns && !columns.length) return [];
      const kept = part.rows?.filter(row => rows.has(row));
      if (kept && !kept.length) return [];
      const next: SheetPart = { table: part.table };
      if (columns) next.columns = columns;
      if (kept) next.rows = kept;
      if (part.by && keys.has(part.by)) next.by = part.by;
      const shown = columns ?? [...keys];
      const minor = (part.minor ?? []).filter(key => shown.includes(key));
      if (minor.length) next.minor = minor;
      const pin = (part.pin ?? []).filter(key => shown.includes(key));
      if (pin.length) next.pin = pin;
      return [next];
    });
  }
  const blocks = system.blocks;
  system.blocks = blocks.filter(block => !arrived.has(block.key) || block.parts.length > 0 || block.list || blocks.some(other => other.parent === block.key));
  tidyLayout(system);
}
