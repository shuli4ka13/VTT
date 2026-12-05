import { Segmented, Select } from '../../ui/primitives.tsx';
import { DegreeList } from './degree-list.tsx';
import type { Degree } from './degree-list.tsx';
import type { System } from '@vtt/schema';
import { rowTables } from '@vtt/engine';
import { useT } from '../../i18n/author.ts';

type Shared = Parameters<typeof DegreeList>[0]['shared'];

export type DegreesValue = Degree[] | { table: string; of?: 'margin' };

export function DegreesEditor({ value, set, system, where, shared, placeholder, caught }: {
  value: unknown;
  set: (next: DegreesValue | undefined) => void;
  system: System;
  where: string;
  shared: Shared;
  placeholder?: string;
  caught?: Parameters<typeof DegreeList>[0]['caught'];
}) {
  const t = useT('fields');
  const tables = rowTables(system);
  const scale = value && !Array.isArray(value) ? value as { table: string; of?: string } : null;
  const list = Array.isArray(value) ? value as Degree[] : [];
  return (
    <>
      {tables.length || scale ? (
        <span className="inline inline--tight degrees-mode">
          <Segmented value={scale ? 'table' : 'list'} onChange={next => set(next === 'table' ? { table: tables[0]?.[0] ?? scale?.table ?? '' } : undefined)}
            options={[{ key: 'list', label: t('degrees.list') }, { key: 'table', label: t('degrees.tableMode'), disabled: !tables.length }]} />
          {scale ? (
            <>
              <Select
                label={t('degrees.label')}
                value={scale.table}
                options={tables.map(([key, table]) => [key, t('degrees.fromTable', { name: table.label || key })] as const) as never}
                onChange={(next: string) => set({ table: next, ...(scale.of === 'margin' ? { of: 'margin' as const } : {}) })}
              />
              <span className="faint">{t('degrees.by')}</span>
              <Select
                label={t('degrees.byLabel')}
                value={scale.of === 'margin' ? 'margin' : 'total'}
                options={[['total', t('degrees.byTotal')], ['margin', t('degrees.byMargin')]] as const}
                onChange={(next: string) => set({ table: scale.table, ...(next === 'margin' ? { of: 'margin' as const } : {}) })}
              />
            </>
          ) : null}
        </span>
      ) : null}
      {scale ? null : (
        <DegreeList list={list} system={system} where={where} shared={shared} {...(placeholder ? { placeholder } : {})} {...(caught ? { caught } : {})}
          change={apply => {
            const next = structuredClone(list);
            apply(next);
            set(next.length ? next : undefined);
          }} />
      )}
    </>
  );
}
