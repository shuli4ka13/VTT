import type { System, Table, TableRow, TableForm, TableKey, Column } from './types.ts';
import { isBlank, orDefault } from './blank.ts';
import { EngineError } from '../engine/errors.ts';
import { tr } from '../words/tongue.ts';

export const VALUE_COLUMN = 'value';

export function tableOf(system: System, key: string | undefined): Table | undefined {
  if (!key) return undefined;
  return system.tables?.[key];
}

export const formOf = (system: System, table: Table | undefined): TableForm | undefined =>
  (table?.form ? system.tableForms?.[table.form] : undefined);

export const columnsHome = (system: System, table: Table): { columns?: Column[]; key?: TableKey } =>
  (table.form ? system.tableForms?.[table.form] ?? { columns: [] } : table);

export const columnsOf = (system: System, table: Table | undefined): Column[] =>
  (table?.form ? formOf(system, table)?.columns : table?.columns) ?? [];

export const tableShell = (table: Table): Table => {
  const { columns: _columns, rows: _rows, ...shell } = table;
  return shell;
};

export const ownColumnsOf = (kind: { columns?: Column[] } | undefined): Column[] => kind?.columns ?? [];

export const columnOf = (system: System, table: Table | undefined, key: string): Column | undefined =>
  columnsOf(system, table).find(column => column.key === key);

export const keyOf = (system: System, table: Table | undefined): TableKey =>
  (table?.form ? formOf(system, table)?.key : table?.key) ?? 'word';

export const isRange = (system: System, table: Table | undefined): boolean => keyOf(system, table) === 'range';

export const isNumberKeyed = (system: System, table: Table | undefined): boolean => keyOf(system, table) !== 'word';

export function staticCell(system: System, table: string | undefined, value: unknown, path: readonly string[]): unknown {
  let at = table;
  let current = value;
  for (const key of path) {
    const spec = at ? columnOf(system, system.tables?.[at], key) : undefined;
    if (!spec) return null;
    const row = (system.tables?.[at!]?.rows ?? []).find(one => String(one.value) === String(current));
    const cell = row ? (row.cells ?? {})[key] : undefined;
    current = orDefault(cell, spec);
    at = linkOf(spec);
  }
  return current ?? null;
}

export const linkOf = (column: { kind?: string; from?: string } | undefined): string | undefined =>
  (column?.from && (column.kind === 'choice' || column.kind === 'number') ? column.from : undefined);

export function rowByKey(system: System, table: Table | undefined, key: unknown): TableRow | undefined {
  if (!table || isBlank(key)) return undefined;
  if (isRange(system, table)) {
    const n = Number(key);
    return (table.rows ?? []).find(r => n >= (r.from ?? -Infinity) && n <= (r.to ?? Infinity));
  }
  return (table.rows ?? []).find(r => String(r.value) === String(key));
}

export const rowsOf = (table: Table | undefined): TableRow[] => table?.rows ?? [];

export const cellOf = (row: TableRow | undefined, column: string): unknown =>
  (row?.cells ?? {})[column];

export const isWordTable = (system: System, table: Table): boolean => !isRange(system, table);

export function choiceTables(system: System): [string, Table][] {
  return Object.entries(system.tables ?? {}).filter(([, table]) => isWordTable(system, table) && hasRows(table));
}

export const hasRows = (table: Table | undefined): boolean => Boolean(table) && table!.shape !== 'single' && table!.shape !== 'book';

export const rowTables = (system: System): [string, Table][] =>
  Object.entries(system.tables ?? {}).filter(([, table]) => hasRows(table));

export const numberTables = (system: System): [string, Table][] =>
  rowTables(system).filter(([, table]) => isNumberKeyed(system, table));

export function degreeWords(system: System, tableId: string | undefined): string[] {
  const table = tableId ? system.tables?.[tableId] : undefined;
  const words = (table?.rows ?? []).map(row => cellOf(row, VALUE_COLUMN) ?? row.value);
  return [...new Set(words.filter(word => word !== undefined && word !== null && word !== '').map(String))];
}

export const saidColumns = (columns: readonly Column[]): string => columns.map(column => column.label || column.key).join(', ');

export function pickColumn(system: System, tableId: string, asked: unknown): string {
  if (typeof asked === 'string' && asked) return asked;
  const table = system.tables?.[tableId];
  const columns = columnsOf(system, table);
  if (columns.length === 1) return columns[0]!.key;
  if (!columns.length) return VALUE_COLUMN;
  throw new EngineError(tr`у таблицы «${table?.label || tableId}» несколько колонок — не сказано, какую взять: ${saidColumns(columns)}`);
}
