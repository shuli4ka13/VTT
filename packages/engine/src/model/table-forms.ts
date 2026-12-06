import type { Node } from '../formula/index.ts';
import { lex } from '../formula/index.ts';
import type { System, Table, TableRow, Column, Effect, Compendium } from './types.ts';
import type { NameAt } from './names-at.ts';
import { namesAt } from './names-at.ts';
import type { Where } from './references.ts';
import { columnsOf, columnOf, isRange, keyOf, formOf, linkOf, saidColumns, VALUE_COLUMN } from './tables.ts';
import { chains, sitesOf, exprsOf, astOf } from './variants.ts';
import { isBlank } from './blank.ts';
import { basedOn, typeColumn, typeColumns } from './inherit.ts';
import { renameLayoutColumn, retagFields } from './layout.ts';
import { fieldOf, fieldLinkOf, hasField, forgetFields, ROW } from './sheet-columns.ts';
import { tr } from '../words/tongue.ts';

export type TableRead =
  | { kind: 'table'; key: string }
  | { kind: 'form'; key: string }
  | { kind: 'any'; column: string };

export interface ColumnRead { table: string; column: string }

const lastWord = (label: string): string => label.split(' → ').pop() ?? label;

function pathOf(system: System, name: NameAt, rest: readonly string[]): ColumnRead | null {
  if (!name.from || name.many || !rest.length) return null;
  let table = name.from;
  for (const key of rest.slice(0, -1)) {
    const link = linkOf(columnOf(system, system.tables?.[table], key));
    if (!link) return null;
    table = link;
  }
  return { table, column: rest[rest.length - 1]! };
}

function readOfNode(system: System, node: Node | null | undefined, names: readonly NameAt[]): { read: TableRead | null; via?: ColumnRead } {
  if (!node) return { read: null };
  if (node.kind === 'Text') return { read: system.tables?.[node.value] ? { kind: 'table', key: node.value } : null };
  if (node.kind !== 'Ref') return { read: null };
  const [head, ...rest] = node.tag.split('.');
  const name = names.find(one => one.name === head);
  if (!name || !rest.length) return { read: null };
  const child = name.children?.find(one => one.path === `.${rest.join('.')}`);
  if (child?.kind !== 'table') return { read: null };
  const via = pathOf(system, name, rest) ?? undefined;
  const read: TableRead = child.from ? { kind: 'form', key: child.from } : { kind: 'any', column: lastWord(child.label) };
  return via ? { read, via } : { read };
}

const sourceNode = (source: unknown): Node | null => {
  if (typeof source === 'string') return source ? { kind: 'Text', value: source } : null;
  if (source && typeof source === 'object' && 'kind' in source) return source as Node;
  if (source && typeof source === 'object' && typeof (source as { expr?: unknown }).expr === 'string') return astOf((source as { expr: string }).expr);
  return null;
};

export const formOfRef = (system: System, source: unknown, names: readonly NameAt[]): TableRead | null =>
  readOfNode(system, sourceNode(source), names).read;

export const readWithVia = (system: System, source: unknown, names: readonly NameAt[]): { read: TableRead | null; via?: ColumnRead } =>
  readOfNode(system, sourceNode(source), names);

export function columnsOfRead(system: System, read: TableRead | null): Column[] | null {
  if (!read || read.kind === 'any') return null;
  if (read.kind === 'form') return system.tableForms?.[read.key]?.columns ?? null;
  const table = system.tables?.[read.key];
  return table ? columnsOf(system, table) : null;
}

export function readLabel(system: System, read: TableRead): string {
  if (read.kind === 'form') return system.tableForms?.[read.key]?.label || read.key;
  if (read.kind === 'table') return system.tables?.[read.key]?.label || read.key;
  return read.column;
}

export const rowSaid = (row: TableRow): string =>
  (row.label ? String(row.label) : row.value !== undefined ? String(row.value) : `${row.from ?? ''}–${row.to ?? ''}`);

export const formTables = (system: System, form: string): [string, Table][] =>
  Object.entries(system.tables ?? {}).filter(([, table]) => table.form === form);

interface Problem { where: Where; level: 'error' | 'warn'; text: string }

const tableWhere = (key: string): Where => ({ tab: 'rules', section: 'tables', key });

function gapProblems(system: System): Problem[] {
  const out: Problem[] = [];
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    if (!isRange(system, table) || table.otherwise !== undefined) continue;
    const label = table.label || id;
    const rows = [...table.rows ?? []].sort((a, b) => (a.from ?? -Infinity) - (b.from ?? -Infinity));
    rows.slice(1).forEach((row, at) => {
      const before = rows[at]!;
      const to = before.to;
      const from = row.from;
      if (to === undefined || from === undefined) {
        out.push({ where: tableWhere(id), level: 'warn', text: tr`в «${label}» промежутки «${rowSaid(before)}» и «${rowSaid(row)}» накладываются` });
        return;
      }
      const whole = Number.isInteger(to) && Number.isInteger(from);
      const next = whole ? to + 1 : to;
      if (from > next || (!whole && from > to)) {
        const gap = whole ? (from - 1 === next ? `${next}` : `${next}–${from - 1}`) : `${to}–${from}`;
        out.push({ where: tableWhere(id), level: 'warn', text: tr`в «${label}» не покрыто ${gap}: значение ${whole ? next : gap} не найдёт строку` });
      } else if (from < next || (!whole && from <= to)) {
        out.push({ where: tableWhere(id), level: 'warn', text: tr`в «${label}» промежутки «${rowSaid(before)}» и «${rowSaid(row)}» накладываются` });
      }
    });
  }
  return out;
}

const notOfForm = (system: System, column: Column, cell: unknown): Table | undefined => {
  if (column.kind !== 'table' || !column.from || !system.tableForms?.[column.from] || typeof cell !== 'string' || !cell) return undefined;
  const other = system.tables?.[cell];
  return other && other.form !== column.from ? other : undefined;
};

const notOfFormText = (system: System, where: string, column: Column, cell: string, other: Table): string =>
  tr`в строке «${where}» колонка «${column.label || column.key}» указывает на «${other.label || cell}» — это не таблица набора «${system.tableForms?.[column.from!]?.label || column.from}»`;

function cellProblems(system: System, compendium?: Compendium): Problem[] {
  const out: Problem[] = [];
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    const label = table.label || id;
    for (const column of columnsOf(system, table)) {
      if (column.kind !== 'table' || !column.from) continue;
      const form = system.tableForms?.[column.from];
      if (!form) continue;
      for (const row of table.rows ?? []) {
        const cell = (row.cells ?? {})[column.key];
        const other = notOfForm(system, column, cell);
        if (other) out.push({ where: tableWhere(id), level: 'error', text: notOfFormText(system, rowSaid(row), column, String(cell), other) });
      }
    }
    const form = formOf(system, table);
    if (!form) continue;
    const known = new Set(form.columns.map(column => column.key));
    const stray = [...new Set((table.rows ?? []).flatMap(row => Object.keys(row.cells ?? {})).filter(key => !known.has(key)))];
    for (const key of stray) {
      out.push({ where: tableWhere(id), level: 'error', text: tr`в «${label}» есть значение колонки «${key}», которой в наборе «${form.label || table.form}» нет` });
    }
  }
  for (const record of compendium?.records ?? []) {
    for (const column of typeColumns(system, record.table)) {
      const cell = (record.cells ?? {})[column.key];
      const other = notOfForm(system, column as Column, cell);
      if (other) out.push({ where: { tab: 'book', record: record.id }, level: 'error', text: notOfFormText(system, record.label || record.id, column as Column, String(cell), other) });
    }
  }
  return out;
}

interface Read { read: TableRead; column?: string; via?: ColumnRead; where: Where; effect?: string }

function readsOf(system: System, compendium?: Compendium): Read[] {
  const out: Read[] = [];
  const fromNode = (node: Node, names: readonly NameAt[], where: Where, effect?: string): void => {
    if (node.kind === 'Call') {
      if (node.name === 'table') {
        const found = readOfNode(system, node.args[0], names);
        const third = node.args[2];
        const column = third?.kind === 'Text' ? third.value : undefined;
        if (found.read && (!third || column !== undefined)) out.push({ read: found.read, ...(column !== undefined ? { column } : {}), ...(found.via ? { via: found.via } : {}), where, ...(effect ? { effect } : {}) });
      }
      node.args.forEach(arg => fromNode(arg, names, where, effect));
    } else if (node.kind === 'Unary') fromNode(node.operand, names, where, effect);
    else if (node.kind === 'Binary') { fromNode(node.left, names, where, effect); fromNode(node.right, names, where, effect); }
    else if (node.kind === 'Conditional') { fromNode(node.test, names, where, effect); fromNode(node.then, names, where, effect); fromNode(node.otherwise, names, where, effect); }
    else if (node.kind === 'Pick') fromNode(node.key, names, where, effect);
  };
  const fromExprs = (exprs: readonly string[], names: () => readonly NameAt[], where: Where, effect?: string): void => {
    const asts = exprs.filter(expr => /\btable\s*\(/u.test(expr)).map(astOf).filter((ast): ast is Node => Boolean(ast));
    if (!asts.length) return;
    const known = names();
    for (const ast of asts) fromNode(ast, known, where, effect);
  };
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    for (const site of sitesOf(id, effect as Effect)) fromExprs(site.exprs, () => namesAt(system, id, site.place), site.where, id);
    for (const chain of chains(id, effect as Effect)) {
      chain.steps.forEach((step, index) => {
        if (step.type !== 'table') return;
        const it = step as unknown as { table?: unknown; column?: unknown };
        const found = readOfNode(system, sourceNode(it.table), namesAt(system, id, chain.place(index)));
        if (!found.read) return;
        const column = typeof it.column === 'string' && it.column ? it.column : undefined;
        out.push({ read: found.read, ...(column ? { column } : {}), ...(found.via ? { via: found.via } : {}), where: chain.where(index), effect: id });
      });
    }
  }
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    const exprs = [...(table.form ? [] : columnsOf(system, table).flatMap(column => exprsOf(column.expr))), ...exprsOf(beyondColumns(table))];
    fromExprs(exprs, () => [], tableWhere(id));
  }
  for (const [key, form] of Object.entries(system.tableForms ?? {})) {
    fromExprs(form.columns.flatMap(column => exprsOf(column.expr)), () => [], tableWhere(formTables(system, key)[0]?.[0] ?? key));
  }
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    fromExprs(exprsOf(outsideChains(effect as Effect)), () => [], { tab: 'effects', effect: id }, id);
  }
  fromExprs(exprsOf(restOf(system)), () => [], { tab: 'rules' });
  for (const record of compendium?.records ?? []) fromExprs(exprsOf(record), () => [], { tab: 'book', record: record.id });
  return out;
}

const beyondColumns = (table: Table): Partial<Table> => {
  const { columns: _columns, ...rest } = table;
  return rest;
};

const outsideChains = (effect: Effect): unknown[] => [effect.modifiers, effect.params];

const restOf = (system: System): Record<string, unknown> => {
  const { effects: _effects, tables: _tables, tableForms: _forms, ...rest } = system;
  return rest;
};

function readProblems(system: System, compendium?: Compendium): Problem[] {
  const out: Problem[] = [];
  const reads = readsOf(system, compendium);
  for (const one of reads) {
    if (one.read.kind === 'any') {
      if (one.column !== undefined) out.push({ where: one.where, level: 'warn', text: tr`таблица берётся из «${one.read.column}» — это любая таблица, и колонку «${one.column}» не проверить: выберите у «${one.read.column}» набор таблиц, тогда колонка проверится` });
      continue;
    }
    const columns = columnsOfRead(system, one.read);
    if (!columns) continue;
    const label = readLabel(system, one.read);
    if (one.column !== undefined) {
      if (one.column !== VALUE_COLUMN || columns.length) {
        if (!columns.some(column => column.key === one.column)) out.push({ where: one.where, level: 'error', text: tr`у «${label}» нет колонки «${one.column}» — есть: ${saidColumns(columns)}` });
      }
    } else if (columns.length > 1) {
      out.push({ where: one.where, level: 'error', text: tr`у «${label}» несколько колонок — не сказано, какую взять: ${saidColumns(columns)}` });
    }
  }
  const empty = new Set<string>();
  for (const one of reads) {
    if (!one.via) continue;
    const key = `${one.via.table}.${one.via.column}`;
    if (empty.has(key)) continue;
    empty.add(key);
    const table = system.tables?.[one.via.table];
    const column = columnOf(system, table, one.via.column);
    if (!table || !column || column.kind !== 'table' || column.default !== undefined) continue;
    const reader = one.effect ? system.effects?.[one.effect]?.label || one.effect : undefined;
    for (const row of table.rows ?? []) {
      if (!isBlank((row.cells ?? {})[column.key])) continue;
      out.push({
        where: tableWhere(one.via.table), level: 'warn',
        text: reader
          ? tr`у «${rowSaid(row)}» не выбрана «${column.label || column.key}» — «${reader}» не найдёт, какую таблицу читать`
          : tr`у «${rowSaid(row)}» не выбрана «${column.label || column.key}» — её читают, а таблицы нет`,
      });
    }
  }
  return out;
}

export const tableFormProblems = (system: System, compendium?: Compendium): Problem[] =>
  [...gapProblems(system), ...cellProblems(system, compendium), ...readProblems(system, compendium)];

export type ColumnOwner = { table: string } | { form: string };

const owns = (system: System, owner: ColumnOwner, read: TableRead | null): boolean => {
  if (!read || read.kind === 'any') return false;
  if ('table' in owner) return read.kind === 'table' && read.key === owner.table;
  return read.kind === 'form' ? read.key === owner.form : system.tables?.[read.key]?.form === owner.form;
};

const ownsTable = (system: System, owner: ColumnOwner, table: string): boolean =>
  ('table' in owner ? table === owner.table : system.tables?.[table]?.form === owner.form);

function retag(system: System, tag: string, names: readonly NameAt[], owner: ColumnOwner, map: ReadonlyMap<string, string>): string {
  const parts = tag.split('.');
  const out = [...parts];
  const walk = (table: string | undefined, from: number): void => {
    let current = table;
    for (let at = from; at < parts.length && current; at += 1) {
      const key = parts[at]!;
      if (ownsTable(system, owner, current) && map.has(key)) out[at] = map.get(key)!;
      const column = typeColumn(system, current, key);
      current = column && !column.many ? linkOf(column) : undefined;
    }
  };
  const viaField = (tagOf: string | undefined, from: number): void => {
    const field = tagOf ? fieldOf(system, tagOf) : undefined;
    walk(field ? fieldLinkOf(system, field) : undefined, from);
  };
  const onSheet = (): void => {
    const inner = second ? names.find(one => one.name === second) : undefined;
    if (inner?.from && !inner.many && inner.kind !== 'sheet') walk(inner.from, 2);
    else if (second && system.tables?.[second] && !hasField(system, second)) walk(second, 3);
    else viaField(second, 2);
  };
  const [head, second] = parts as [string, string | undefined];
  const name = names.find(one => one.name === head);
  if (name && name.kind !== 'sheet') {
    if (name.from && !name.many) walk(name.from, 1);
    else {
      for (let upTo = parts.length - 2; upTo >= 1; upTo -= 1) {
        const child = name.children?.find(one => one.path === `.${parts.slice(1, upTo + 1).join('.')}`);
        if (child?.kind === 'choice' && child.from) { walk(child.from, upTo + 1); break; }
      }
    }
  } else if (name) onSheet();
  else if (system.tables?.[head] && !hasField(system, head)) walk(head, 2);
  else if (fieldOf(system, head)) viaField(head, 1);
  else onSheet();
  return out.join('.');
}

const READS = /\b(?:table|rows)\s*\(|[@#]/u;
const HOLE = '\u0000';

const rowOf = (table: string): NameAt[] => [{ name: ROW, label: ROW, kind: 'choice', group: 'loop', from: table }];

function renameInExpr(system: System, source: string, names: () => readonly NameAt[], owner: ColumnOwner, map: ReadonlyMap<string, string>): string {
  if (!READS.test(source)) return source;
  const ast = astOf(source);
  if (!ast) return source;
  const known = names();
  const spots: { at: number; raw: string; to: string }[] = [];
  const named = (text: Node | undefined, table: Node | undefined): void => {
    if (text?.kind !== 'Text' || text.at === undefined || !text.raw || !map.has(text.value)) return;
    if (owns(system, owner, readOfNode(system, table, known).read)) spots.push({ at: text.at, raw: text.raw, to: JSON.stringify(map.get(text.value)!) });
  };
  const visit = (node: Node): void => {
    if (node.kind === 'Call') {
      if (node.name === 'table') named(node.args[2], node.args[0]);
      if (node.name === 'rows') named(node.args[1], node.args[0]);
      node.args.forEach(visit);
    } else if (node.kind === 'Unary') visit(node.operand);
    else if (node.kind === 'Binary') { visit(node.left); visit(node.right); }
    else if (node.kind === 'Conditional') { visit(node.test); visit(node.then); visit(node.otherwise); }
    else if (node.kind === 'Pick') visit(node.key);
  };
  visit(ast);
  const tokens = lex(source);
  const open: string[] = [];
  tokens.forEach((token, at) => {
    if (token.type === 'ref') {
      const tag = String(token.value);
      const next = retag(system, tag, known, owner, map);
      if (next !== tag) spots.push({ at: token.pos + 1, raw: tag, to: next });
      if (tokens[at + 1]?.type === 'lbracket') open.push(tag);
    } else if (token.type === 'rbracket') {
      const tag = open.pop();
      const tail = tokens[at + 1];
      if (!tag || tail?.type !== 'tail') return;
      const rest = String(tail.value);
      const next = retag(system, `${tag}.${HOLE}.${rest}`, known, owner, map).split('.').slice(tag.split('.').length + 1).join('.');
      if (next !== rest) spots.push({ at: tail.pos + 1, raw: rest, to: next });
    }
  });
  let out = source;
  for (const spot of spots.sort((a, b) => b.at - a.at)) out = `${out.slice(0, spot.at)}${spot.to}${out.slice(spot.at + spot.raw.length)}`;
  return out;
}

function renameDeep(system: System, value: unknown, names: () => readonly NameAt[], owner: ColumnOwner, map: ReadonlyMap<string, string>): void {
  if (Array.isArray(value)) { value.forEach(item => renameDeep(system, item, names, owner, map)); return; }
  if (!value || typeof value !== 'object') return;
  const node = value as Record<string, unknown>;
  for (const [key, item] of Object.entries(node)) {
    if (key === 'expr' && typeof item === 'string') node[key] = renameInExpr(system, item, names, owner, map);
    else renameDeep(system, item, names, owner, map);
  }
}

export function renameColumnReads(system: System, owner: ColumnOwner, map: ReadonlyMap<string, string>): void {
  if (!map.size) return;
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    for (const chain of chains(id, effect as Effect)) {
      chain.steps.forEach((step, index) => {
        let known: readonly NameAt[] | undefined;
        const names = () => (known ??= namesAt(system, id, chain.place(index)));
        const it = step as unknown as { table?: unknown; column?: unknown };
        if (step.type === 'table' && typeof it.column === 'string' && map.has(it.column) && owns(system, owner, formOfRef(system, it.table, names()))) it.column = map.get(it.column);
        renameDeep(system, step, names, owner, map);
      });
    }
    for (const site of sitesOf(id, effect as Effect)) {
      if (site.where.part !== 'returns' && site.where.part !== 'on') continue;
      const holder = site.where.part === 'returns' ? (effect.returns ?? []).find(column => column.key === site.where.key) : effect.on?.[site.where.handler ?? -1];
      const target = site.where.part === 'returns' ? holder : (holder as { if?: unknown } | undefined)?.if;
      renameDeep(system, target, () => namesAt(system, id, site.place), owner, map);
    }
  }
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    ((effect as Effect).modifiers ?? []).forEach((modifier, index) => renameDeep(system, modifier, () => namesAt(system, id, { part: 'modifier', modifier: index }), owner, map));
    renameDeep(system, (effect as Effect).params, () => [], owner, map);
  }
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    if (!table.form) for (const column of columnsOf(system, table)) renameDeep(system, column.expr, () => rowOf(id), owner, map);
    renameDeep(system, beyondColumns(table), () => rowOf(id), owner, map);
  }
  for (const [key, form] of Object.entries(system.tableForms ?? {})) {
    const first = formTables(system, key)[0]?.[0];
    for (const column of form.columns) renameDeep(system, column.expr, () => (first ? rowOf(first) : []), owner, map);
  }
  const named = (column: Column): boolean => column.kind === 'column' && Boolean(column.from) && ownsTable(system, owner, column.from!);
  const renamed = (value: unknown): unknown => (typeof value === 'string' && map.has(value) ? map.get(value) : value);
  for (const table of Object.values(system.tables ?? {})) {
    for (const column of columnsOf(system, table).filter(named)) {
      for (const row of table.rows ?? []) if (row.cells && column.key in row.cells) row.cells[column.key] = renamed(row.cells[column.key]) as never;
    }
  }
  for (const column of [...Object.values(system.tables ?? {}).flatMap(table => table.columns ?? []), ...Object.values(system.tableForms ?? {}).flatMap(form => form.columns)].filter(named)) {
    if (column.default !== undefined) column.default = renamed(column.default) as never;
  }
  renameDeep(system, restOf(system), () => [], owner, map);
  forgetFields(system);
}

export function renameColumnReadsInBook(system: System, book: Compendium, owner: ColumnOwner, map: ReadonlyMap<string, string>): void {
  if (!map.size) return;
  for (const record of book.records ?? []) {
    renameDeep(system, record, () => [], owner, map);
    if (!record.table || !record.cells) continue;
    for (const column of typeColumns(system, record.table)) {
      if (column.kind !== 'column' || !column.from || !ownsTable(system, owner, column.from)) continue;
      const cell = record.cells[column.key];
      if (typeof cell === 'string' && map.has(cell)) record.cells[column.key] = map.get(cell)! as never;
    }
  }
}

const rekey = <T>(record: Record<string, T>, map: ReadonlyMap<string, string>): Record<string, T> =>
  Object.fromEntries(Object.entries(record).map(([key, value]) => [map.get(key) ?? key, value]));

function rekeyTable(system: System, id: string, map: ReadonlyMap<string, string>): void {
  if (!map.size) return;
  const table = system.tables?.[id];
  for (const row of table?.rows ?? []) {
    if (row.cells) row.cells = rekey(row.cells, map);
    if (row.view) row.view = rekey(row.view, map);
  }
  for (const [from, to] of map) renameLayoutColumn(system, id, from, to);
  retagFields(system, tag => {
    const [head, row, own, ...rest] = tag.split('.');
    return head === id && row && own && map.has(own) && !rest.length ? `${head}.${row}.${map.get(own)}` : tag;
  });
}

export function renameFormColumn(system: System, form: string, from: string, to: string): boolean {
  const columns = system.tableForms?.[form]?.columns ?? [];
  const spec = columns.find(column => column.key === from);
  if (!spec || from === to || !to || columns.some(column => column.key === to)) return false;
  const map = new Map([[from, to]]);
  renameColumnReads(system, { form }, map);
  for (const [id] of formTables(system, form)) rekeyTable(system, id, map);
  spec.key = to;
  forgetFields(system);
  return true;
}

const KEY_WORDS = (): Record<string, string> => ({ word: tr`слова`, number: tr`числа`, range: tr`промежутки от – до` });

const sameLabel = (a: Column, b: Column): boolean =>
  (a.label || a.key).trim().toLowerCase() === (b.label || b.key).trim().toLowerCase();

const sameKind = (a: Column, b: Column): boolean => (a.kind ?? 'number') === (b.kind ?? 'number');

const LOOKS = new Set(['key', 'label', 'hint', 'i18n']);

const meaning = (column: Column): string =>
  JSON.stringify(Object.entries({ ...column, kind: column.kind ?? 'number' }).filter(([key]) => !LOOKS.has(key)).sort(([a], [b]) => a.localeCompare(b)));

export const isPlainRows = (table: Table | undefined): boolean =>
  Boolean(table) && !table!.owner && table!.shape !== 'single' && table!.shape !== 'book' && !basedOn(table);

export type FormFit = { ok: true; map: Map<string, string> } | { ok: false; why: string };

export function formFit(system: System, tableId: string, form: string): FormFit {
  const table = system.tables?.[tableId];
  const target = system.tableForms?.[form];
  if (!table || !target || !isPlainRows(table) || table.form) return { ok: false, why: tr`в набор переносится только справочная таблица вне набора` };
  if (table.otherwise !== undefined) return { ok: false, why: tr`у таблиц набора нет «во всех остальных случаях» — уберите его или покройте строками` };
  const own = keyOf(system, table);
  const theirs = target.key ?? 'word';
  if (own !== theirs) return { ok: false, why: tr`строки — ${KEY_WORDS()[own]}, а в наборе — ${KEY_WORDS()[theirs]}` };
  const map = new Map<string, string>();
  for (const column of columnsOf(system, table)) {
    const found = target.columns.find(one => sameLabel(one, column) && sameKind(one, column));
    if (!found) return { ok: false, why: tr`в наборе нет колонки «${column.label || column.key}»` };
    if (meaning(found) !== meaning(column)) return { ok: false, why: tr`колонка «${column.label || column.key}» в наборе устроена иначе — сверьте формулу, выбор, границы и умолчание` };
    if (found.key !== column.key) map.set(column.key, found.key);
  }
  return { ok: true, map };
}

export function moveIntoForm(system: System, tableId: string, form: string): FormFit {
  const fit = formFit(system, tableId, form);
  if (!fit.ok) return fit;
  const table = system.tables![tableId]!;
  renameColumnReads(system, { table: tableId }, fit.map);
  rekeyTable(system, tableId, fit.map);
  delete table.columns;
  delete table.key;
  delete table.group;
  table.form = form;
  forgetFields(system);
  return fit;
}

export function makeForm(system: System, tableId: string, form: string, label?: string): boolean {
  const table = system.tables?.[tableId];
  if (!table || !isPlainRows(table) || table.form || table.otherwise !== undefined || system.tables?.[form] || system.tableForms?.[form]) return false;
  system.tableForms = { ...system.tableForms, [form]: { ...(label || table.label ? { label: label || table.label } : {}), ...(table.key && table.key !== 'word' ? { key: table.key } : {}), columns: table.columns ?? [] } };
  delete table.columns;
  delete table.key;
  delete table.group;
  table.form = form;
  return true;
}

export function takeOutOfForm(system: System, tableId: string): void {
  const table = system.tables?.[tableId];
  const form = formOf(system, table);
  if (!table || !form) { if (table) delete table.form; return; }
  delete table.form;
  table.columns = JSON.parse(JSON.stringify(form.columns)) as Column[];
  if (form.key && form.key !== 'word') table.key = form.key;
}

export function addFormTable(system: System, form: string, key: string, label: string): boolean {
  if (!system.tableForms?.[form] || system.tables?.[key] || system.tableForms?.[key]) return false;
  system.tables = { ...system.tables, [key]: { ...(label ? { label } : {}), form } };
  return true;
}

export function dropForm(system: System, form: string): boolean {
  if (!system.tableForms?.[form] || formTables(system, form).length) return false;
  const { [form]: _gone, ...rest } = system.tableForms;
  if (Object.keys(rest).length) system.tableForms = rest;
  else delete system.tableForms;
  return true;
}

export const takenKeys = (system: System): string[] => [...Object.keys(system.tables ?? {}), ...Object.keys(system.tableForms ?? {})];
