import type { System } from './types.ts';
import { addressOf, rowKeyOf } from './sheet-columns.ts';

export interface TurnMark { key: string; label: string; tag: string }

export interface TurnSpent extends TurnMark { left: number | null; spent: boolean }

export function turnMarks(system: System): TurnMark[] {
  const spec = system.perTurn;
  const table = spec ? system.tables?.[spec.table] : undefined;
  if (!spec || !table) return [];
  const shown = new Set(spec.rows);
  return (table.rows ?? [])
    .filter(row => shown.has(rowKeyOf(row)))
    .map(row => ({ key: rowKeyOf(row), label: row.label ?? String(row.value ?? ''), tag: addressOf(spec.table, row, spec.left) }));
}

export function turnSpent(system: System, read: (tag: string) => unknown): TurnSpent[] {
  return turnMarks(system).map(mark => {
    const value = read(mark.tag);
    const left = typeof value === 'number' && Number.isFinite(value) ? value : null;
    return { ...mark, left, spent: left !== null && left <= 0 };
  });
}
