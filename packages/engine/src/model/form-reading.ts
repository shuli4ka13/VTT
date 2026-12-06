import type { System, Compendium, Effect, TableRow } from './types.ts';
import { readWithVia } from './table-forms.ts';
import { namesAt } from './names-at.ts';
import { chains } from './variants.ts';
import { isUnder } from './owned.ts';
import { columnsOf } from './tables.ts';

export interface FormReading {
  effect: string;
  step?: string;
  record?: { label: string; prop: string; row: string };
  via?: { table: string; row: string; member: string };
  input?: { label: string; value: number | string; row: string };
  at?: number;
  result?: { label: string; value: unknown };
}

const nameOf = (source: unknown): string | null => {
  const expr = source && typeof source === 'object' ? (source as { expr?: unknown }).expr : null;
  const found = typeof expr === 'string' ? /^@([\p{L}\p{N}_]+)/u.exec(expr.trim()) : null;
  return found ? found[1]! : null;
};

const loneName = (source: unknown): string | null => {
  const expr = source && typeof source === 'object' ? (source as { expr?: unknown }).expr : null;
  const found = typeof expr === 'string' ? /^@([\p{L}\p{N}_]+)$/u.exec(expr.trim()) : null;
  return found ? found[1]! : null;
};

const rowSaid = (row: TableRow): string => {
  const it = row as TableRow & { from?: number; to?: number };
  if (typeof it.from === 'number' || typeof it.to === 'number') return `${it.from ?? ''}–${it.to ?? ''}`;
  return String(row.label ?? row.value ?? '');
};

const sample = (row: TableRow): number | string => {
  const it = row as TableRow & { from?: number; to?: number };
  if (typeof it.from === 'number' && typeof it.to === 'number') return it.from + Math.floor((it.to - it.from) / 2);
  if (typeof it.from === 'number') return it.from;
  if (typeof it.to === 'number') return it.to;
  return (row.value ?? '') as number | string;
};

export function formReading(system: System, compendium: Compendium | undefined, formKey: string, memberKey: string): FormReading | null {
  const form = system.tableForms?.[formKey];
  const member = system.tables?.[memberKey];
  if (!form || !member || member.form !== formKey) return null;
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    for (const chain of chains(id, effect as Effect)) {
      for (const [index, step] of chain.steps.entries()) {
        if (step.type !== 'table') continue;
        const it = step as unknown as { table?: unknown; value?: unknown; column?: unknown; label?: unknown };
        const found = readWithVia(system, it.table, namesAt(system, id, chain.place(index)));
        if (found.read?.kind !== 'form' || found.read.key !== formKey) continue;
        const params = (effect as Effect).params ?? [];
        const out: FormReading = { effect: (effect as Effect).label ?? id, ...(typeof it.label === 'string' && it.label ? { step: it.label } : {}) };
        const via = found.via;
        const ref = via ? system.tables?.[via.table] : undefined;
        const refRow = ref?.rows?.find(row => (row.cells ?? {})[via!.column] === memberKey);
        if (ref && refRow) {
          out.via = { table: ref.label ?? via!.table, row: String(refRow.label ?? refRow.value ?? ''), member: member.label ?? memberKey };
          const head = nameOf(it.table);
          for (const [typeKey, type] of Object.entries(system.tables ?? {})) {
            const binding = (type.bindings ?? []).find(one => one.effect === id && head && loneName(one.args?.[head]));
            if (!binding) continue;
            const prop = loneName(binding.args![head!])!;
            const record = (compendium?.records ?? []).find(one => isUnder(system, one.table, typeKey) && (one.cells ?? {})[prop] === refRow.value);
            if (!record) continue;
            const column = columnsOf(system, type).find(one => one.key === prop);
            out.record = { label: record.label ?? record.id, prop: column?.label ?? prop, row: out.via.row };
            break;
          }
        }
        const rows = member.rows ?? [];
        const at = rows.length ? Math.floor((rows.length - 1) / 2) : -1;
        const row = rows[at];
        if (row) {
          out.at = at;
          const key = loneName(it.value);
          const param = key ? params.find(one => one.key === key) : undefined;
          out.input = { label: param?.label ?? '', value: sample(row), row: rowSaid(row) };
          const columns = form.columns;
          const column = (typeof it.column === 'string' && columns.find(one => one.key === it.column)) || columns[0];
          if (column) out.result = { label: column.label ?? column.key, value: (row.cells ?? {})[column.key] };
        }
        return out;
      }
    }
  }
  return null;
}
