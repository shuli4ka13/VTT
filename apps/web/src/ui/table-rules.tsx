import { useMemo, useState } from 'react';
import { healthSteps, rulesOf, tidyRules } from '@vtt/engine';
import type { ActingRules } from '@vtt/engine';
import type { Sheet, System, TableRules } from '@vtt/schema';
import { Select, LabelInput, Fold, Button } from './primitives.tsx';
import { useT } from '../i18n/index.ts';
import './table-rules.css';

type Choice = readonly [string, string];

const LOOK_MAX = 64;

const stepsOf = (system: System | null): { key: string; label: string }[] => {
  if (!system) return [];
  try { return healthSteps(system).map(one => ({ key: one.step.key, label: one.step.label })); } catch { return []; }
};

const looksOn = (sheets: readonly Sheet[]): string[] =>
  [...new Set(sheets.flatMap(sheet => (sheet.looks ?? []).map(look => look.label)))];

export function TableRulesEditor({ system, rules, sheets, onChange }: {
  system: System | null;
  rules: TableRules;
  sheets?: readonly Sheet[];
  onChange: (next: TableRules) => void;
}) {
  const t = useT('ui');
  const under = system && sheets ? system : null;
  const base: ActingRules = useMemo(() => rulesOf(under, null), [under]);
  const steps = useMemo(() => stepsOf(system), [system]);
  const mark = (value: string, same: string, text: string): Choice => [value, value === same ? `${text} ${t(sheets ? 'tableRules.asInSystem' : 'tableRules.byDefault')}` : text];
  const put = (patch: Partial<TableRules>) => onChange(tidyRules(under, { ...rules, ...patch }));
  const yesNo = (key: 'reactionRolls' | 'reactionUseful') => {
    const now = String(rules[key] ?? base[key]);
    return (
      <div key={key} className="table-rules__pick">
        <span>{t(`tableRules.${key}`)}</span>
        <Select<string>
          value={now}
          label={t(`tableRules.${key}`)}
          options={[mark('true', String(base[key]), t('tableRules.yes')), mark('false', String(base[key]), t('tableRules.no'))]}
          onChange={next => put({ [key]: next === 'true' })}
        />
      </div>
    );
  };
  const pick = (key: 'payment' | 'states', list: readonly Choice[], hint: string) => (
    <>
      <div className="table-rules__pick">
        <span>{t(`tableRules.${key}`)}</span>
        <Select<string>
          value={rules[key] ?? base[key]}
          label={t(`tableRules.${key}`)}
          options={list.map(([value, text]) => mark(value, base[key], text))}
          onChange={next => put({ [key]: next } as Partial<TableRules>)}
        />
      </div>
      <span className="faint">{hint}</span>
    </>
  );
  const looks = rules.looks ?? {};
  const wordOf = (key: string): string | null => (key in looks ? looks[key] ?? null : base.looks[key] ?? null);
  const setLook = (key: string, label: string | null) => put({ looks: { ...looks, [key]: label } });
  const known = sheets ? looksOn(sheets) : [];
  const gone = Object.keys(looks).filter(key => !steps.some(step => step.key === key));
  const [startOpen] = useState(() => gone.length > 0 || steps.some(step => Boolean(wordOf(step.key))));
  const dropLook = (key: string) => {
    const rest = { ...looks };
    delete rest[key];
    onChange(tidyRules(under, { ...rules, looks: rest }));
  };
  return (
    <div className="stack stack--tight table-rules">
      {yesNo('reactionRolls')}
      {yesNo('reactionUseful')}
      {pick('payment', [['ask', t('tableRules.payAsk')], ['trust', t('tableRules.payTrust')], ['strict', t('tableRules.payStrict')]], t('tableRules.paymentHint'))}
      {pick('states', [['self', t('tableRules.statesSelf')], ['gm', t('tableRules.statesGm')], ['any', t('tableRules.statesAny')]], t('tableRules.statesHint'))}
      <div className="table-rules__pick">
        <span>{t('tableRules.secret')}</span>
        <Select<string>
          value={String(rules.secret ?? base.secret)}
          label={t('tableRules.secret')}
          options={[mark('false', String(base.secret), t('tableRules.secretOpen')), mark('true', String(base.secret), t('tableRules.secretHidden'))]}
          onChange={next => put({ secret: next === 'true' })}
        />
      </div>
      {steps.length || gone.length ? (
        <Fold title={t('tableRules.looks')} open={startOpen}>
          <div className="stack stack--tight">
            {steps.map(step => {
              const now = wordOf(step.key);
              const was = base.looks[step.key] ?? '';
              const names = [...new Set([...known, ...(was ? [was] : []), ...(now ? [now] : [])])];
              return (
                <div key={step.key} className="table-rules__pick">
                  <span>{step.label}</span>
                  {sheets ? (
                    <Select<string>
                      value={now ?? ''}
                      label={`${t('tableRules.looks')}: ${step.label}`}
                      options={[mark('', was, t('tableRules.looksKeep')), ...names.map(name => mark(name, was, name))]}
                      onChange={next => setLook(step.key, next || null)}
                    />
                  ) : (
                    <LabelInput
                      value={now ?? ''}
                      placeholder={t('tableRules.looksFree')}
                      onCommit={next => {
                        const label = next.trim().slice(0, LOOK_MAX);
                        const rest = { ...looks };
                        delete rest[step.key];
                        onChange(tidyRules(under, { ...rules, looks: label ? { ...rest, [step.key]: label } : rest }));
                      }}
                    />
                  )}
                </div>
              );
            })}
            {gone.map(key => (
              <div key={key} className="table-rules__gone">
                <span className="faint">{t('tableRules.looksGone')}</span>
                <span>{looks[key] ?? ''}</span>
                <Button size="sm" variant="ghost" onClick={() => dropLook(key)}>{t('tableRules.looksGoneRemove')}</Button>
              </div>
            ))}
            <span className="faint">{t('tableRules.looksHint')}</span>
          </div>
        </Fold>
      ) : null}
    </div>
  );
}
