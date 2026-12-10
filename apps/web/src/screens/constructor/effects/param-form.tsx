import { recordKinds, choiceTables } from '@vtt/engine';
import { useWorld } from '../../../store/world.ts';
import { followKey, keyOf, referenced } from '../keys.ts';
import { KeyField } from '../../../ui/key-field.tsx';
import { FormulaInput } from '../../../ui/formula.tsx';
import { ChoiceCards, Dialog, DangerButton, Button, Field, Input, Select, LabelInput, NamePill } from '../../../ui/primitives.tsx';
import type { Effect, System, Stage } from '@vtt/schema';
import { StagesEditor } from '../stages-editor.tsx';
import { ConditionField } from '../condition-field.tsx';
import { useT } from '../../../i18n/author.ts';
import { KEYS } from '../factory.ts';
import { BoundsField, DefaultCell, KindField, Tick, applyMode, isAskable, modeOf, modesFor, summaryOf } from './param-parts.tsx';
import type { Loose, Mode } from './param-parts.tsx';
import { TrialBlock } from './trial-block.tsx';
import type { TrialView } from './trial-strip.tsx';

export function ParamDialog({ open, param, index, total, keys, system, effect, locked, trial, readers, change, onLabel, onKey, onMain, onKind, onDrop, onClose }: {
  open: boolean;
  param: Loose;
  index: number;
  total: number;
  keys: string[];
  system: System;
  effect: Effect;
  locked: boolean;
  trial: { effectId: string; view: TrialView } | undefined;
  readers: string[];
  change: (fn: (target: Loose) => void) => void;
  onLabel: (next: string) => void;
  onKey: (next: string) => void;
  onMain: (on: boolean) => void;
  onKind: () => void;
  onDrop: () => void;
  onClose: () => void;
}) {
  const t = useT('params');
  const ui = useT('ui');
  const name = param.label ?? param.key;
  return (
    <Dialog
      open={open}
      wide
      eyebrow={t('dialog.eyebrow', { n: index + 1, total })}
      title={name}
      label={t('dialog.label', { name })}
      sub={summaryOf(param, system, effect)}
      onClose={onClose}
      footer={(
        <>
          <DangerButton onConfirm={onDrop}>{t('pop.drop')}</DangerButton>
          <span className="spacer" />
          <span className="dialog__live">{ui('dialog.live')}</span>
          <Button variant="primary" onClick={onClose}>{ui('dialog.done')}</Button>
        </>
      )}
    >
      <ParamForm
        param={param} keys={keys} system={system} effect={effect} locked={locked} trial={trial} readers={readers}
        change={change} onLabel={onLabel} onKey={onKey} onMain={onMain} onKind={onKind}
      />
    </Dialog>
  );
}

function ParamForm({ param, keys, system, effect, locked, trial, readers, change, onLabel, onKey, onMain, onKind }: {
  param: Loose; keys: string[]; system: System; effect: Effect; locked: boolean;
  trial: { effectId: string; view: TrialView } | undefined;
  readers: string[];
  change: (fn: (target: Loose) => void) => void;
  onLabel: (next: string) => void; onKey: (next: string) => void; onMain: (on: boolean) => void; onKind: () => void;
}) {
  const t = useT('params');
  const kind = String(param.kind ?? 'number');
  const askable = isAskable(kind);
  const tables = choiceTables(system).map(([key, list]) => [key, list.label || key] as const);
  const name = param.label ?? param.key;
  const measurable = Boolean(param.ask) && (kind === 'number' || kind === 'choice' || kind === 'boolean');
  const modes = modesFor(kind, askable);
  const mode = modeOf(param);
  return (
    <div className="param-form param-form--dialog" data-param={param.key}>
      <section className="param-form__col">
        <h4 className="param-form__head">{t('dialog.what')}</h4>
        <Field label={t('field.name')}><LabelInput value={param.label ?? ''} onCommit={onLabel} /></Field>
        <KindField param={param} keys={keys} system={system} change={change} onKind={onKind} />
        {kind === 'record' ? (
          <Field label={t('field.record.label')} tip={t('field.record.hint')}>
            <Select
              value={String(param.from ?? '')}
              options={[['', t('field.record.pick')], ...recordKinds(system).map(([key, table]) => [key, table.label || key] as const)] as never}
              onChange={next => change(target => { if (next) target.from = next; else delete target.from; })}
            />
          </Field>
        ) : null}
        {kind === 'choice' ? (
          <Field label={t('field.table')}>
            <Select
              value={String(param.from ?? '')}
              options={[['', t('pick.which')], ...tables] as never}
              onChange={next => change(target => { if (next) target.from = next; else delete target.from; })}
            />
          </Field>
        ) : null}
        {kind === 'sheet' && param.many ? (
          <Field label={t('each.label')} tip={t('each.hint')}>
            <Input value={param.item?.label ?? param.item?.key ?? ''} placeholder={t('each.placeholder')}
              onChange={next => change(target => {
                const label = next.trim();
                if (!label) { delete target.item; return; }
                const st = useWorld.getState();
                const before = target.item?.key ?? '';
                const inUse = Boolean(before) && referenced({ s: st.system, c: st.compendium }, before, { steps: effect.steps ?? [], cost: effect.cost ?? [] });
                const key = followKey({ used: inUse, key: before || keyOf(label), base: KEYS.each, before: target.item?.label ?? '', after: label, taken: keys.filter(k => k !== before) });
                target.item = { key, label };
              })} />
          </Field>
        ) : null}
        {kind === 'sheet' && !param.many ? (
          <Field label={t('who.label')} tip={t('who.hint')}>
            <Select
              value={param.role === 'target' || param.role === 'actor' ? param.role : ''}
              options={[['', t('who.given')], ['target', t('who.target')], ['actor', t('who.actor')]] as const}
              onChange={next => change(target => { if (next) target.role = next as 'target' | 'actor'; else delete target.role; })}
            />
          </Field>
        ) : null}
        {kind === 'sheet' && Object.keys(system.sheets ?? {}).length ? (
          <Field label={t('sheetType.label')} tip={t('sheetType.hint')}>
            <Select
              value={String(param.from ?? '')}
              options={[['', t('pick.any')], ...Object.entries(system.sheets ?? {}).map(([key, one]) => [key, (one as { label?: string }).label || key] as const)] as never}
              onChange={next => change(target => { if (next) target.from = next; else delete target.from; })}
            />
          </Field>
        ) : null}
        {kind === 'sheet' && param.many ? (
          <Field label={t('count.label')} tip={t('count.hint')}>
            <FormulaInput
              system={system}
              where={t('count.where', { name })}
              extraNames={new Map((effect.params ?? []).filter(one => one.key !== param.key && one.kind === 'number').map(one => [one.key, one.label ?? one.key] as const))}
              placeholder={t('count.placeholder')}
              value={param.count?.expr ?? ''}
              onChange={expr => change(target => { if (expr.trim()) target.count = { expr }; else delete target.count; })}
            />
          </Field>
        ) : null}
        {kind === 'number' ? <BoundsField param={param} change={change} /> : null}
        <div className="field" title={t('missing.title')}>
          <span className="field__label">{t('missing.label')}</span>
          <ChoiceCards<Mode>
            label={t('missing.aria', { name })}
            value={mode}
            options={modes.map(([key, label]) => ({ key, label, hint: t(`dialog.hint.${key}`) }))}
            onChange={next => change(target => applyMode(target, next, kind))}
          />
          {mode === 'value' ? (
            <DefaultCell param={param} system={system} onChange={next => change(target => { target.default = (next ?? '') as never; })} />
          ) : null}
        </div>
        {kind === 'number' ? (
          <Tick label={t('amount.label')} tip={t('amount.hint')} aria={t('amount.aria', { name })}
            checked={param.role === 'amount'} onChange={onMain} />
        ) : null}
        {kind === 'number' && param.role === 'amount' ? (
          <StagesEditor
            stages={(param as { stages?: Stage[] }).stages}
            onChange={next => change(target => { const x = target as { stages?: Stage[] }; if (next) x.stages = next; else delete x.stages; })}
          />
        ) : null}
        <Field label={t('field.key')} tip={t('keyHint.param')}>
          <KeyField value={param.key} locked={locked} taken={keys} onChange={onKey} />
        </Field>
      </section>

      <section className="param-form__col">
        <h4 className="param-form__head">{t('dialog.how')}</h4>
        {param.ask ? (
          <>
            <Field label={t('hint.label')} tip={t('hint.hint')}>
              <Input
                value={param.ask.hint ?? ''}
                placeholder={t('hint.placeholder')}
                onChange={next => change(target => {
                  if (!target.ask) return;
                  if (next) target.ask.hint = next; else delete target.ask.hint;
                })}
              />
            </Field>
            <div className="field">
              <span className="field__label">{t('askIf.title')}</span>
              <ConditionField
                bare
                value={param.ask.if?.expr}
                onChange={expr => change(target => {
                  if (!target.ask) return;
                  if (expr) target.ask.if = { expr }; else delete target.ask.if;
                })}
                system={system}
                where={t('askIf.where', { name })}
                quick={(effect.params ?? []).filter(one => one.key !== param.key && one.kind === 'boolean').map(one => ({ ref: one.key, label: one.label ?? one.key, kind: 'boolean' as const }))}
                placeholder={t('askIf.placeholder')}
              />
            </div>
            <Tick label={t('skip.label')} tip={t('skip.hint')} aria={t('skip.aria', { name })}
              checked={Boolean(param.optional)}
              onChange={on => change(target => { if (on) target.optional = true; else delete target.optional; })} />
          </>
        ) : <p className="faint param-form__note">{t('dialog.notAsked')}</p>}
        {measurable ? (
          <Tick label={t(kind === 'boolean' ? 'measure.nearLabel' : 'measure.label')} tip={t(kind === 'boolean' ? 'measure.nearHint' : 'measure.hint')}
            aria={t(kind === 'boolean' ? 'measure.nearAria' : 'measure.aria', { name })}
            checked={Boolean(param.measure)}
            onChange={on => change(target => { if (on) target.measure = true; else delete target.measure; })} />
        ) : null}
        {kind === 'sheet' && param.many ? (
          <Tick label={t('repeat.label')} tip={t('repeat.hint')} aria={t('repeat.aria', { name })}
            checked={Boolean(param.repeat)}
            onChange={on => change(target => { if (on) target.repeat = true; else delete target.repeat; })} />
        ) : null}
        <div className="param-form__readers">
          <span>{readers.length ? t('dialog.readers') : t('dialog.readersNone')}</span>
          {readers.map(one => <NamePill key={one}>{one}</NamePill>)}
        </div>
        {trial ? <TrialBlock param={param} system={system} effect={effect} trial={trial} /> : null}
      </section>
    </div>
  );
}
