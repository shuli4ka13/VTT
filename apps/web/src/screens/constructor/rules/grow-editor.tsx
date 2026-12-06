import { useState } from 'react';
import { fieldsOf, recordKinds } from '@vtt/engine';
import type { Compendium, System } from '@vtt/engine';
import type { Table, TableRow } from '@vtt/schema';
import { AddCombo, MultiCombo } from '../../../ui/combo.tsx';
import type { ComboOption } from '../../../ui/combo.tsx';
import { Button, Chip, Field, Fold, LabelInput, NumInput, Select } from '../../../ui/primitives.tsx';
import { freeId, useBook } from '../../../store/world.ts';
import { dataT, useT } from '../../../i18n/author.ts';
import { ClassSun } from '../../../sheet/class-sun.tsx';

type Step = NonNullable<TableRow['grow']>[number];
type Give = NonNullable<Step['gives']>[number];
type Pick = NonNullable<Step['picks']>[number];

const giveId = (give: Give): string => ('effect' in give ? `effect:${give.effect}` : 'record' in give ? `record:${give.record}` : `field:${give.field}`);

const giveOf = (id: string): Give => {
  const at = id.indexOf(':');
  const kind = id.slice(0, at);
  const value = id.slice(at + 1);
  return kind === 'effect' ? { effect: value } : kind === 'record' ? { record: value } : { field: value };
};

const giveLabel = (system: System, book: Compendium, give: Give): string => {
  if ('effect' in give) return system.effects?.[give.effect]?.label ?? give.effect;
  if ('record' in give) return book.records?.find(record => record.id === give.record)?.label ?? give.record;
  return fieldsOf(system).find(field => field.tag === give.field)?.label ?? give.field;
};

export const growersOfTable = (system: System, id: string): boolean =>
  fieldsOf(system).some(field => field.grows && field.value.kind === 'stored' && field.value.from === id);

export const growLevelOf = (system: System, id: string): string | undefined => {
  const all = fieldsOf(system);
  const level = all.find(field => field.grows && field.value.kind === 'stored' && field.value.from === id)?.grows?.level;
  return level ? all.find(field => field.tag === level)?.label ?? level : undefined;
};

export function GrowEditor({ row, at, system, edit, by }: {
  row: TableRow;
  at: number;
  by?: string;
  system: System;
  edit: (change: (draft: Table) => void) => void;
}) {
  const t = useT('grow');
  const book = useBook();
  const [sun, setSun] = useState(false);
  const steps = row.grow ?? [];
  const change = (apply: (target: TableRow) => void) => edit(draft => {
    const target = draft.rows?.[at];
    if (!target) return;
    apply(target);
    if (target.grow && !target.grow.length) delete target.grow;
  });
  const stepAt = (index: number, apply: (step: Step) => void) => change(target => {
    const step = target.grow?.[index];
    if (!step) return;
    apply(step);
    if (step.gives && !step.gives.length) delete step.gives;
    if (step.picks && !step.picks.length) delete step.picks;
  });
  const addStep = () => change(target => {
    const next = Math.max(0, ...(target.grow ?? []).map(step => step.at)) + 1;
    (target.grow ??= []).push({ at: next });
    target.grow.sort((a, b) => a.at - b.at);
  });
  const effects: ComboOption[] = Object.entries(system.effects ?? {}).map(([id, effect]) => ({ value: `effect:${id}`, label: effect.label ?? id, group: t('effects') }));
  const records: ComboOption[] = (book.records ?? []).map(record => ({ value: `record:${record.id}`, label: record.label ?? record.id, group: t('records') }));
  const fields: ComboOption[] = fieldsOf(system).filter(field => field.grown).map(field => ({ value: `field:${field.tag}`, label: field.label, group: t('fields') }));

  const name = row.label ?? String(row.value ?? '');
  const pickWords = (pick: Pick): string => {
    const n = pick.count ?? 1;
    if (pick.only) return t('pickOf', { n, list: pick.only.map(id => book.records?.find(record => record.id === id)?.label ?? id).join(', ') });
    if (pick.from) return t('pickOfTable', { n, table: system.tables?.[pick.from]?.label || pick.from });
    return t('pickOfNone');
  };

  return (
    <Fold title={t('titleOf', { name })} summary={t('count', { n: steps.length })}>
      <div className="grow-head">
        {by ? <span className="faint">{t('by', { field: by })}</span> : null}
        <span className="spacer" />
        {steps.length ? <Button size="sm" variant="ghost" title={t('sunTitle')} onClick={() => setSun(true)}>{t('sun')}</Button> : null}
        <Button size="sm" variant="ghost" onClick={addStep}>{t('addStep')}</Button>
      </div>
      {steps.length === 0 ? <span className="faint">{t('empty')}</span> : null}
      <div className="grow-ladder">
        {steps.map((step, index) => (
          <div key={index} className="grow-step">
            <div className="grow-step__at">
              <NumInput int least={1} value={step.at} onCommit={next => { if (next !== step.at) change(target => { target.grow![index]!.at = next; target.grow!.sort((a, b) => a.at - b.at); }); }} />
              <span className="faint">{t('levelWord')}</span>
              <Button size="sm" variant="ghost" title={t('removeStep')} onClick={() => change(target => { target.grow!.splice(index, 1); })}>×</Button>
            </div>
            <div className="grow-step__part">
              <span className="grow-step__label">{t('gives')}</span>
              {(step.gives ?? []).map(give => (
                <Chip key={giveId(give)} onRemove={() => stepAt(index, one => { one.gives = (one.gives ?? []).filter(other => giveId(other) !== giveId(give)); })}>{giveLabel(system, book, give)}</Chip>
              ))}
              {step.gives?.length ? null : <span className="faint">{t('givesNone')}</span>}
              <AddCombo
                prompt={t('giveAdd')}
                options={[...effects, ...records, ...fields].filter(option => !(step.gives ?? []).some(give => giveId(give) === option.value))}
                onPick={id => stepAt(index, one => { (one.gives ??= []).push(giveOf(id)); })}
              />
            </div>
            <div className="grow-step__part grow-step__part--picks">
              <span className="grow-step__label">{t('picks')}</span>
              {step.picks?.length ? null : <span className="faint">{t('picksNone')}</span>}
              {(step.picks ?? []).map((pick, pickAt) => (
                <div key={pick.key} className="grow-step__pick">
                  <Fold title={pick.label} summary={pickWords(pick)}>
                    <PickEditor
                      pick={pick} system={system} book={book}
                      edit={apply => stepAt(index, one => { const target = one.picks?.[pickAt]; if (target) apply(target); })}
                      remove={() => stepAt(index, one => { one.picks!.splice(pickAt, 1); })}
                    />
                  </Fold>
                </div>
              ))}
              <Button size="sm" variant="ghost" onClick={() => change(target => {
                const taken = (target.grow ?? []).flatMap(one => (one.picks ?? []).map(pick => pick.key));
                const made = target.grow![index]!;
                (made.picks ??= []).push({ key: freeId(taken, 'choice'), label: dataT(system)('data:grow.pick') });
              })}>{t('addPick')}</Button>
            </div>
          </div>
        ))}
      </div>
      {sun ? <ClassSun system={system} compendium={book} row={row} onClose={() => setSun(false)} /> : null}
    </Fold>
  );
}

function PickEditor({ pick, system, book, edit, remove }: {
  pick: Pick;
  system: System;
  book: Compendium;
  edit: (apply: (target: Pick) => void) => void;
  remove: () => void;
}) {
  const t = useT('grow');
  const [mode, setMode] = useState<'table' | 'list'>(pick.only ? 'list' : 'table');
  const tables = recordKinds(system).map(([id, table]) => [id, table.label || id] as const);
  const records: ComboOption[] = (book.records ?? []).map(record => ({ value: record.id, label: record.label ?? record.id }));
  return (
    <div className="stack stack--tight grow-pick">
      <div className="inline inline--tight">
        <Field label={t('pickName')}>
          <LabelInput value={pick.label} onCommit={next => { if (next.trim() && next !== pick.label) edit(target => { target.label = next.trim(); }); }} />
        </Field>
        <Field label={t('pickCount')}>
          <NumInput int least={1} value={pick.count ?? 1} onCommit={next => { if (next !== (pick.count ?? 1)) edit(target => { if (next === 1) delete target.count; else target.count = next; }); }} />
        </Field>
        <Button size="sm" variant="ghost" title={t('removePick')} onClick={remove}>×</Button>
      </div>
      <div className="inline inline--tight">
        <Field label={t('pickFrom')}>
          <Select<'table' | 'list'>
            value={mode}
            options={[['table', t('fromTable')], ['list', t('fromList')]] as const}
            onChange={next => {
              if (next === mode) return;
              setMode(next);
              edit(target => { if (next === 'list') delete target.from; else delete target.only; });
            }}
          />
        </Field>
        {mode === 'table' ? (
          <Field label={t('table')}>
            <Select<string>
              value={pick.from ?? ''}
              options={[['', t('tableBlank')], ...tables] as never}
              onChange={next => { if (next !== (pick.from ?? '')) edit(target => { if (next) target.from = next; else delete target.from; }); }}
            />
          </Field>
        ) : (
          <MultiCombo
            value={pick.only ?? []}
            options={records}
            onChange={next => edit(target => { if (next.length) target.only = next; else delete target.only; })}
          />
        )}
      </div>
    </div>
  );
}
