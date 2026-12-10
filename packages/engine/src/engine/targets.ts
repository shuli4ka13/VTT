import { UnknownTagError } from './errors.ts';
import { cellTagOf, columnTagOf } from './cells.ts';
import { isRange, columnsOf } from '../model/tables.ts';
import type { Field, System } from '../model/types.ts';
import { fieldsOf } from '../model/sheet-columns.ts';
import { tr, tongue } from '../words/tongue.ts';
import type { Tongue } from '../words/tongue.ts';

export type TargetKind = 'value' | 'cell';

export interface Target {
  tag: string;
  label: string;
  group?: string;
  kind: TargetKind;

  from?: string;
}

export function targets(system: System): Target[] {
  return [
    ...fieldsOf(system).map((f): Target => ({ tag: f.tag, label: f.label, group: f.group, kind: 'value' })),

    ...cellTargets(system),
  ];
}

function cellTargets(system: System): Target[] {
  const out: Target[] = [];
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    if (table.shape === 'single' || table.shape === 'book') continue;
    const name = table.label || id;
    for (const column of columnsOf(system, table)) {
      if (column.kind !== 'number') continue;
      const colName = column.label || column.key;
      out.push({
        tag: columnTagOf(id, column.key),
        label: tr`${name} → ${colName} — у каждой строки`,
        group: tr`Таблицы`,
        kind: 'cell',
        from: id,
      });
      if (isRange(system, table)) continue;
      for (const row of (table.rows ?? [])) {
        if (row.value === undefined) continue;
        out.push({
          tag: cellTagOf(id, String(row.value), column.key),
          label: `${name} → ${String(row.label ?? row.value)} → ${colName}`,
          group: tr`Таблицы`,
          kind: 'cell',
          from: id,
        });
      }
    }
  }
  return out;
}

const INDEX = new WeakMap<readonly Field[], Map<Tongue, Map<string, Target>>>();

function indexOf(system: System): Map<string, Target> {
  const fields = fieldsOf(system);
  let spoken = INDEX.get(fields);
  if (!spoken) { spoken = new Map(); INDEX.set(fields, spoken); }
  const lang = tongue();
  let index = spoken.get(lang);
  if (!index) {
    index = new Map();
    for (const target of targets(system)) if (!index.has(target.tag)) index.set(target.tag, target);
    spoken.set(lang, index);
  }
  return index;
}

export function findTarget(system: System, tag: string): Target | null {
  return indexOf(system).get(tag) ?? null;
}

export function assertTarget(system: System, tag: string, fromLabel?: string): Target {
  const target = findTarget(system, tag);
  if (!target) throw new UnknownTagError(tag, fromLabel);
  return target;
}

export function labelOf(system: System, tag: string): string {
  const target = findTarget(system, tag);
  return target ? target.label : tag;
}
