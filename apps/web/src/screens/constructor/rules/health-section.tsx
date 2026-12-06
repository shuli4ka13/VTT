import type { System, Sheet } from '@vtt/schema';
import { fieldsOf, rowTables, onSheet, tableColumnsOf, healthOf, healthSteps, shareOf, mannequin, rowKeyOf } from '@vtt/engine';
import type { Field as FieldModel } from '@vtt/engine';
import { Card, CardHead, Select, Button, SettingRow, LabelInput, Fold } from '../../../ui/primitives.tsx';
import { FieldPick } from '../../../ui/field-pick.tsx';
import { freeId } from '../../../store/world.ts';
import type { WorldState } from '../../../store/world.ts';
import { useT, dataT } from '../../../i18n/author.ts';

type EditSystem = WorldState['editSystem'];

const isNumber = (field: FieldModel): boolean =>
  field.lives !== 'desk' && (field.value.kind === 'formula' || (field.value.type === 'number' && !field.value.many));

export const healthNumbers = (system: System): FieldModel[] => fieldsOf(system).filter(isNumber);

export const stepTables = (system: System): [string, string][] =>
  rowTables(system).filter(([, table]) => !onSheet(table)).map(([key, table]) => [key, table.label || key]);

export const stepRows = (system: System): readonly (readonly [string, string, number])[] => {
  const td = dataT(system);
  return [['whole', td('rolls:new.healthWhole'), 100], ['hurt', td('rolls:new.healthHurt'), 50], ['badly_hurt', td('rolls:new.healthBadlyHurt'), 0]];
};

function dropLooks(draft: System) {
  if (!draft.tableRules?.looks) return;
  delete draft.tableRules.looks;
  if (!Object.keys(draft.tableRules).length) delete draft.tableRules;
}

export function addStepTable(draft: System): void {
  if (!draft.health) return;
  const td = dataT(draft);
  const key = freeId(Object.keys(draft.tables ?? {}), 'health_steps');
  (draft.tables ??= {})[key] = {
    label: td('rolls:new.healthSteps'), key: 'word',
    columns: [{ key: 'from', label: td('rolls:new.healthFrom'), kind: 'number' }, { key: 'state', label: td('rolls:new.healthState'), kind: 'effect' }],
    rows: stepRows(draft).map(([value, label, from]) => ({ value, label, cells: { from } })),
  };
  draft.health.steps = { table: key, from: 'from', state: 'state' };
}

type StepRow = NonNullable<NonNullable<System['tables']>[string]['rows']>[number];

const EXAMPLE_SHARE = 0.58;

function exampleOf(system: System): { value: number; max: number; share: number; step: string | null } | null {
  try {
    const sheet = mannequin(system as never, 'proba_health', '') as Sheet;
    const max = healthOf(system as never, sheet as never)?.max ?? null;
    if (max === null || max <= 0) return null;
    const value = Math.round(max * EXAMPLE_SHARE);
    const share = shareOf(value, max) ?? 0;
    const step = healthSteps(system as never).find(one => !one.state && one.from !== null && share >= one.from)?.step.label ?? null;
    return { value, max, share, step };
  } catch {
    return null;
  }
}

function StepRows({ system, editSystem }: { system: System; editSystem: EditSystem }) {
  const t = useT('rolls');
  const steps = system.health?.steps;
  const table = steps ? system.tables?.[steps.table] : undefined;
  if (!steps || !table) return null;
  const rows = table.rows ?? [];
  const effects = Object.entries(system.effects ?? {}).map(([key, effect]) => [key, effect.label || key] as const);
  const edit = (at: number, change: (row: StepRow) => void) => editSystem(draft => {
    const row = draft.tables?.[steps.table]?.rows?.[at];
    if (row) change(row);
  });
  const setCell = (at: number, column: string, value: unknown) => edit(at, row => {
    const cells = (row.cells ??= {}) as Record<string, unknown>;
    if (value === null || value === '') delete cells[column]; else cells[column] = value;
    if (!Object.keys(cells).length) delete row.cells;
  });
  const add = () => editSystem(draft => {
    const own = draft.tables?.[steps.table];
    if (!own) return;
    const label = dataT(draft)('rolls:new.healthStep');
    const value = freeId((own.rows ?? []).map(row => rowKeyOf(row)), 'step');
    (own.rows ??= []).push({ value, label } as never);
  });
  const drop = (at: number) => editSystem(draft => { draft.tables?.[steps.table]?.rows?.splice(at, 1); });
  return (
    <div className="health-steps">
      <table className="health-steps__table">
        <thead>
          <tr><th>{t('health.stepCol')}</th><th>{t('health.fromCol')}</th>{steps.state ? <th>{t('health.stateCol')}</th> : null}<th aria-hidden /></tr>
        </thead>
        <tbody>
          {rows.map((row, at) => {
            const from = (row.cells as Record<string, unknown> | undefined)?.[steps.from];
            const state = steps.state ? (row.cells as Record<string, unknown> | undefined)?.[steps.state] : undefined;
            const name = row.label ?? String(row.value ?? '');
            return (
              <tr key={rowKeyOf(row)}>
                <td><LabelInput value={name} onCommit={next => { if (next.trim()) edit(at, one => { one.label = next.trim(); }); }} /></td>
                <td>
                  {typeof state === 'string' && state ? <span className="faint">—</span> : (
                    <input className="input input--num" aria-label={t('health.fromOf', { name })} value={typeof from === 'number' ? String(from) : ''} placeholder="—"
                      onChange={e => { const text = e.target.value.trim(); const n = Number(text); setCell(at, steps.from, text === '' ? null : Number.isFinite(n) ? n : from); }} />
                  )}
                </td>
                {steps.state ? (
                  <td>
                    <Select<string> label={t('health.stateOf', { name })} value={typeof state === 'string' ? state : ''}
                      options={[['', '—'], ...effects]} onChange={next => setCell(at, steps.state!, next || null)} />
                  </td>
                ) : null}
                <td><button type="button" className="health-steps__x" aria-label={t('health.dropStep', { name })} onClick={() => drop(at)}>×</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Button size="sm" variant="ghost" onClick={add}>{t('health.addStep')}</Button>
    </div>
  );
}

export function HealthSection({ system, editSystem }: { system: System; editSystem: EditSystem }) {
  const t = useT('rolls');
  const health = system.health;
  const numbers = healthNumbers(system);
  const tables = stepTables(system);
  const steps = health?.steps;
  const columns = steps ? tableColumnsOf(system, system.tables?.[steps.table]) : [];
  const pick = (kind: string) => columns.filter(column => (column.kind ?? 'number') === kind).map(column => [column.key, column.label || column.key] as const);
  const example = health ? exampleOf(system) : null;
  return (
    <Card>
      <CardHead
        title={t('health.title')}
        sub={t('health.sub')}
        actions={health ? null : (
          <Button size="sm" disabled={!numbers.length} onClick={() => editSystem(draft => {
            const [first, second] = healthNumbers(draft);
            if (first) draft.health = { value: first.tag, max: (second ?? first).tag };
          })}>{t('health.add')}</Button>
        )}
      />
      {health ? (
        <>
          <SettingRow label={t('health.value')}>
            <FieldPick system={system} label={t('health.valueLabel')} value={health.value} fields={numbers}
              onChange={tag => editSystem(draft => { if (draft.health && tag) draft.health.value = tag; })} />
          </SettingRow>
          <SettingRow label={t('health.max')}>
            <FieldPick system={system} label={t('health.maxLabel')} value={health.max} fields={numbers}
              onChange={tag => editSystem(draft => { if (draft.health && tag) draft.health.max = tag; })} />
          </SettingRow>
          <SettingRow label={t('health.steps')} hint={t('health.stepsHint')}>
            <Select<string> label={t('health.stepsTable')} value={steps?.table ?? ''}
              options={[['', t('health.noSteps')], ...tables]}
              onChange={next => editSystem(draft => {
                if (!draft.health) return;
                if (next !== draft.health.steps?.table) dropLooks(draft);
                if (!next) { delete draft.health.steps; return; }
                const own = tableColumnsOf(system, draft.tables?.[next]);
                const from = own.find(column => (column.kind ?? 'number') === 'number')?.key ?? '';
                const state = own.find(column => column.kind === 'effect')?.key;
                draft.health.steps = { table: next, from, ...(state ? { state } : {}) };
              })} />
            {steps ? null : <Button size="sm" variant="ghost" onClick={() => editSystem(addStepTable)}>{t('health.addTable')}</Button>}
          </SettingRow>
          {steps ? <StepRows system={system} editSystem={editSystem} /> : null}
          {steps ? (
            <Fold title={t('health.more')}>
              <SettingRow label={t('health.fromColumn')}>
                <Select<string> label={t('health.fromLabel')} value={steps.from}
                  options={[...(pick('number').some(([key]) => key === steps.from) ? [] : [[steps.from, steps.from ? t('health.missing', { name: steps.from }) : t('health.notPicked')] as const]), ...pick('number')]}
                  onChange={next => editSystem(draft => { if (draft.health?.steps) draft.health.steps.from = next; })} />
              </SettingRow>
              <SettingRow label={t('health.stateColumn')}>
                <Select<string> label={t('health.stateLabel')} value={steps.state ?? ''}
                  options={[['', t('health.none')], ...pick('effect')]}
                  onChange={next => editSystem(draft => {
                    if (!draft.health?.steps) return;
                    if (next) draft.health.steps.state = next; else delete draft.health.steps.state;
                  })} />
              </SettingRow>
            </Fold>
          ) : null}
          {example ? (
            <p className="health-example">
              <b>{t('health.exampleLead')}</b>{' '}
              {example.step
                ? t('health.example', { value: example.value, max: example.max, share: example.share, step: example.step })
                : t('health.exampleBare', { value: example.value, max: example.max, share: example.share })}
            </p>
          ) : null}
          <button type="button" className="health-drop" onClick={() => editSystem(draft => { delete draft.health; })}>{t('health.drop')}</button>
        </>
      ) : null}
    </Card>
  );
}
