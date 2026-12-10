import { useState } from 'react';
import { ownColumnsOf, rowKeyOf, tableColumnsOf } from '@vtt/engine';
import type { System } from '@vtt/schema';

interface FieldLike { tag: string; home: string; cell?: { table: string; row: string; column: string } }

export function withFieldValue(system: System, field: FieldLike, value: number | null): System {
  if (value === null) return system;
  const copy = structuredClone(system);
  const expr = { expr: String(value) };
  if (field.cell) {
    const table = copy.tables?.[field.cell.table];
    const row = table && 'rows' in table ? (table.rows ?? []).find(one => rowKeyOf(one as never) === field.cell!.row) : undefined;
    if (row) {
      const cells = ((row as { cells?: Record<string, unknown> }).cells ??= {});
      cells[field.cell.column] = expr;
      return copy;
    }
  }
  const table = copy.tables?.[field.home];
  if (!table) return system;
  const own = ownColumnsOf(table as never).find(column => column.key === field.tag);
  if (own) { own.expr = expr; return copy; }
  const shared = tableColumnsOf(copy, table).find(column => column.key === field.tag);
  if (!shared) return system;
  table.columns = [...ownColumnsOf(table as never), { ...structuredClone(shared), expr }] as never;
  return copy;
}

export function TrialNumber({ value, shown, label, onChange }: { value: number | null; shown: string; label: string; onChange: (next: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input className="input input--num roll-trial__value-input" aria-label={label} title={label} placeholder={shown}
      value={draft ?? (value === null ? '' : String(value))}
      onChange={e => {
        const text = e.target.value;
        setDraft(text);
        const n = Number(text.replace('−', '-'));
        if (text.trim() === '') onChange(null);
        else if (Number.isFinite(n)) onChange(n);
      }}
      onBlur={() => setDraft(null)} />
  );
}
