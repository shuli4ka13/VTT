import type { Column, Control, ControlKind, System } from '@vtt/schema';
import { BUILT_ICONS, ROW, fieldsOf, isSingle, tableColumnsOf } from '@vtt/engine';
import { useWorld, freeId } from '../../store/world.ts';
import { ViewGallery } from './view-gallery.tsx';
import { BoundFormula } from './bound-field.tsx';
import { rowNames } from './row-names.ts';
import { VIEWS, columnFamily, viewNeeds, takesBounds, TAKES_STEP } from '../../sheet/views/index.tsx';
import { IconMark, isBuiltIcon } from '../../sheet/views/icons.tsx';
import { Field, Input, Button, NumInput, Segmented, Verdict, Fold } from '../../ui/primitives.tsx';
import { useT, dataT } from '../../i18n/author.ts';

const PICKS_ICONS: readonly ControlKind[] = ['pips', 'charges'];

export function ControlEditor({ tableId, column, system, control, onControl, title, label, plain, stored, settings = true }: {
  tableId: string;
  column: Column;
  system: System;
  control: Control | undefined;
  onControl: (next: Control | undefined) => void;
  title: string;
  label?: string;
  plain: { label: string; hint: string };
  stored: boolean;
  settings?: boolean;
}) {
  const t = useT('records');
  const td = dataT(system);
  const editColumn = useWorld(s => s.editColumn);
  const editSystem = useWorld(s => s.editSystem);
  const table = system.tables![tableId]!;
  const single = isSingle(table);
  const kind = control?.kind;
  const lacking = kind ? viewNeeds(kind, column) : [];
  const edit = (change: (draft: Column) => void) => editColumn(tableId, column.key, change);
  const setControl = (patch: Partial<Control>) => {
    const next = { ...(control ?? { kind: kind! }), ...patch } as Record<string, unknown>;
    for (const [name, value] of Object.entries(patch)) if (value === undefined) delete next[name];
    onControl(next as unknown as Control);
  };
  const addTop = () => {
    const taken = [...fieldsOf(system).map(f => f.tag), ...tableColumnsOf(system, table).map(c => c.key), ...Object.keys(system.tables ?? {})];
    const key = freeId(taken, `${column.key}_max`);
    const name = column.label || column.key;
    editSystem(draft => {
      const target = draft.tables?.[tableId];
      if (!target) return;
      const columns = (target.columns ??= []);
      const at = columns.findIndex(c => c.key === column.key);
      columns.splice(at, 0, { key, label: td('records:table.column.max', { name }), kind: 'number' });
      const own = columns.find(c => c.key === column.key);
      if (own) own.max = { expr: single ? `@${key}` : `@${ROW}.${key}` };
    });
  };
  const icons = control?.icons;
  return (
    <>
      <Field label={title}>
        <ViewGallery
          label={label ?? t('table.view')}
          value={kind}
          family={columnFamily(column)}
          computed={!stored}
          plain={plain}
          needs={next => viewNeeds(next, column)}
          onChange={next => {
            if (!next) { onControl(undefined); return; }
            const keep = control ?? { kind: next };
            onControl({
              kind: next,
              ...(TAKES_STEP.includes(next) && keep.step !== undefined ? { step: keep.step } : {}),
              ...(next === 'bar' && keep.worse ? { worse: keep.worse } : {}),
              ...(next === 'bar' && keep.minus ? { minus: keep.minus } : {}),
              ...(next === 'bar' && keep.plus ? { plus: keep.plus } : {}),
              ...(next === 'toggle' && keep.yes ? { yes: keep.yes } : {}),
              ...(next === 'toggle' && keep.no ? { no: keep.no } : {}),
              ...(PICKS_ICONS.includes(next) && keep.icons ? { icons: keep.icons } : {}),
              ...(next === 'animated' && keep.anim ? { anim: keep.anim } : {}),
            });
          }}
        />
      </Field>
      {kind && settings && (lacking.length || takesBounds(kind, column) || TAKES_STEP.includes(kind) || PICKS_ICONS.includes(kind) || kind === 'animated' || ['bar', 'toggle', 'ring', 'choice', 'chips'].includes(kind)) ? (
        <div className="view-settings">
          {lacking.length ? <Verdict tone="warn">{t('table.lacking', { view: VIEWS[kind].label, what: lacking.join(', ') })}</Verdict> : null}
          {takesBounds(kind, column) ? (
            <div className="row">
              <Field label={kind === 'slider' || kind === 'ring' || kind === 'choice' ? t('table.low') : t('table.notBelow')}>
                <BoundFormula value={column.min} system={system} table={tableId} {...(single ? {} : { names: rowNames(system, tableId) })} where={t('table.whereLow', { table: table.label || tableId, column: column.label || column.key })}
                  onChange={next => edit(draft => { if (next === null) delete draft.min; else draft.min = next; })} />
              </Field>
              <Field label={kind === 'stepper' ? t('table.notAbove') : kind === 'ring' || kind === 'choice' ? t('table.top') : t('table.topTotal')}>
                <BoundFormula value={column.max} system={system} table={tableId} {...(single ? {} : { names: rowNames(system, tableId) })} where={t('table.whereTop', { table: table.label || tableId, column: column.label || column.key })} placeholder={t('table.topPlaceholder')}
                  onChange={next => edit(draft => { if (next === null) delete draft.max; else draft.max = next; })} />
              </Field>
            </div>
          ) : null}
          {takesBounds(kind, column) && column.max === undefined && kind !== 'stepper' ? (
            <Button size="sm" variant="ghost" onClick={addTop}>{t('table.addTop')}</Button>
          ) : null}
          {TAKES_STEP.includes(kind) ? (
            <Field label={t('table.step')}>
              <NumInput value={control?.step ?? 1} least={0}
                onCommit={n => setControl({ step: n > 0 && n !== 1 ? n : undefined })} />
            </Field>
          ) : null}
          {PICKS_ICONS.includes(kind) ? (
            <Field label={t('table.icons')}>
              <div className="stack stack--tight">
                <div className="icon-picker" role="radiogroup" aria-label={t('table.icons')}>
                  {[undefined, ...BUILT_ICONS].map(name => (
                    <button
                      key={name ?? 'circles'}
                      type="button"
                      role="radio"
                      aria-checked={icons === name}
                      aria-label={name ? t(`table.iconNames.${name}`) : t('table.iconsPlain')}
                      className={`icon-picker__item${icons === name ? ' icon-picker__item--on' : ''}`}
                      onClick={() => setControl({ icons: name })}
                    >
                      <span className="icon-picker__sample" aria-hidden="true">
                        {name ? <IconMark name={name} on /> : <span className="icon-picker__circle" />}
                      </span>
                      <span>{name ? t(`table.iconNames.${name}`) : t('table.iconsPlain')}</span>
                    </button>
                  ))}
                </div>
                <Fold title={t('common:more')} open={Boolean(icons && !isBuiltIcon(icons))}>
                  <Field label={t('table.iconsModule')} hint={t('table.iconsModuleHint')}>
                    <Input value={icons && !isBuiltIcon(icons) ? icons : ''} placeholder={t('table.iconsModulePlaceholder')}
                      onChange={text => setControl({ icons: text.trim() || undefined })} />
                  </Field>
                </Fold>
              </div>
            </Field>
          ) : null}
          {kind === 'animated' ? (
            <Field label={t('table.anim')} hint={t('table.animHint')}>
              <Fold title={t('common:more')} open={Boolean(control?.anim)}>
                <Input value={control?.anim ?? ''} placeholder={t('table.animPlaceholder')}
                  onChange={text => setControl({ anim: text.trim() || undefined })} />
              </Fold>
              {control?.anim ? null : <span className="faint">{t('table.animNeeded')}</span>}
            </Field>
          ) : null}
          {kind === 'bar' ? (
            <Field label={t('table.redWhen')}>
              <Segmented value={control?.worse ?? 'low'}
                options={[{ key: 'low', label: t('table.worseLow') }, { key: 'high', label: t('table.worseHigh') }]}
                onChange={next => setControl({ worse: next === 'high' ? 'high' : undefined })} />
            </Field>
          ) : null}
          {kind === 'bar' && stored ? (
            <div className="row">
              <Field label={t('table.minusButton')}>
                <Input value={control?.minus ?? ''} placeholder="−" onChange={text => setControl({ minus: text.trim() || undefined })} />
              </Field>
              <Field label={t('table.plusButton')}>
                <Input value={control?.plus ?? ''} placeholder="+" onChange={text => setControl({ plus: text.trim() || undefined })} />
              </Field>
            </div>
          ) : null}
          {kind === 'toggle' || ((kind === 'ring' || kind === 'choice') && column.kind === 'boolean') ? (
            <div className="row">
              <Field label={t('table.yesLabel')}>
                <Input value={control?.yes ?? ''} placeholder={t('common:yes')} onChange={text => setControl({ yes: text.trim() || undefined })} />
              </Field>
              <Field label={t('table.noLabel')}>
                <Input value={control?.no ?? ''} placeholder={t('common:no')} onChange={text => setControl({ no: text.trim() || undefined })} />
              </Field>
            </div>
          ) : null}
          {kind === 'ring' || kind === 'choice' || kind === 'chips' ? (
            <span className="faint">
              {column.kind === 'boolean'
                ? <>{t('table.stepsBool')}</>
                : column.kind !== 'choice' && kind !== 'chips'
                  ? <>{t('table.stepsNumbers')}</>
                  : column.from
                    ? <>{t('table.stepsTable', { table: system.tables?.[column.from]?.label || column.from })}</>
                    : <>{t('table.stepsNone')}</>}
            </span>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
