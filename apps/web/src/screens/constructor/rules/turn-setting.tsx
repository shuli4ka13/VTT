import type { System, Table } from '@vtt/schema';
import { holderOf, isSingle, isBook, rowKeyOf, ownColumnsOf } from '@vtt/engine';
import { Field, Select } from '../../../ui/primitives.tsx';
import { useT } from '../../../i18n/author.ts';
import type { WorldState } from '../../../store/world.ts';

type EditSystem = WorldState['editSystem'];

export const turnEligible = (table: Table): boolean =>
  holderOf(table) === 'sheet' && !isSingle(table) && !isBook(table) && (table.rows ?? []).length > 0 && numberColumns(table).length > 0;

export const numberColumns = (table: Table): { key: string; label: string }[] =>
  ownColumnsOf(table).filter(column => (column.kind ?? 'number') === 'number').map(column => ({ key: column.key, label: column.label || column.key }));

export function turnOn(draft: System, id: string): void {
  const table = draft.tables?.[id];
  if (!table || !turnEligible(table)) return;
  const [left] = numberColumns(table);
  draft.perTurn = { table: id, left: left!.key, rows: (table.rows ?? []).map(row => rowKeyOf(row)) };
}

export function turnOff(draft: System): void {
  delete draft.perTurn;
}

export function turnLeft(draft: System, left: string): void {
  if (draft.perTurn) draft.perTurn.left = left;
}

export function turnRow(draft: System, key: string, shown: boolean): void {
  const spec = draft.perTurn;
  const table = spec ? draft.tables?.[spec.table] : undefined;
  if (!spec || !table) return;
  const next = new Set(spec.rows);
  if (shown) next.add(key); else next.delete(key);
  if (!next.size) return;
  spec.rows = (table.rows ?? []).map(row => rowKeyOf(row)).filter(one => next.has(one));
}

export function TurnSetting({ id, table, system, editSystem }: { id: string; table: Table; system: System; editSystem: EditSystem }) {
  const t = useT('tables');
  const spec = system.perTurn;
  if (spec && spec.table !== id) {
    const other = system.tables?.[spec.table];
    return <Field label={t('turn.title')}><span className="faint">{t('turn.elsewhere', { name: other?.label || spec.table })}</span></Field>;
  }
  if (!spec && !turnEligible(table)) return null;
  const columns = numberColumns(table);
  const shown = new Set(spec?.rows ?? []);
  return (
    <Field label={t('turn.title')} hint={t('turn.hint')}>
      <label className="inline inline--tight">
        <input
          type="checkbox" className="sheet-grid__check"
          aria-label={t('turn.on')}
          checked={Boolean(spec)}
          onChange={e => editSystem(draft => { if (e.target.checked) turnOn(draft, id); else turnOff(draft); })}
        />
        <span>{t('turn.on')}</span>
      </label>
      {spec ? (
        <>
          <Field label={t('turn.left')}>
            <Select<string>
              label={t('turn.left')}
              value={spec.left}
              options={columns.map(column => [column.key, column.label] as const)}
              onChange={next => editSystem(draft => turnLeft(draft, next))}
            />
          </Field>
          <div className="stack stack--tight">
            {(table.rows ?? []).map(row => {
              const key = rowKeyOf(row);
              const on = shown.has(key);
              const label = row.label ?? String(row.value ?? key);
              return (
                <label key={key} className="inline inline--tight">
                  <input
                    type="checkbox" className="sheet-grid__check"
                    aria-label={t('turn.row', { name: label })}
                    checked={on}
                    disabled={on && shown.size === 1}
                    onChange={e => editSystem(draft => turnRow(draft, key, e.target.checked))}
                  />
                  <span>{label}</span>
                </label>
              );
            })}
          </div>
        </>
      ) : null}
    </Field>
  );
}
