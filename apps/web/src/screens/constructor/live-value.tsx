import { useMemo, useState } from 'react';
import { compile, fieldOf } from '@vtt/engine';
import { Chip, Tip, Input, Select, Button } from '../../ui/primitives.tsx';
import { useReader, show } from '../../engine/use-calc.ts';
import { mannequinsOf } from '../../engine/dry-run.ts';
import { formulaAsLabels } from '../../ui/formula.tsx';
import type { System, Compendium, Sheet, StoredValue } from '@vtt/schema';
import { useT } from '../../i18n/author.ts';

const depsOf = (source: string): readonly string[] => {
  try { return compile(source).deps; } catch { return []; }
};

export function LiveValue({ system, compendium, tag, source }: {
  system: System;
  compendium: Compendium;
  tag: string;
  source: string;
}) {
  const t = useT('sheetTab');
  const [doll] = mannequinsOf(system);
  const [trial, setTrial] = useState<Record<string, StoredValue>>({});
  const [opened, setOpened] = useState<string | null>(null);
  const tried = Object.keys(trial).length > 0;
  const tryOn = useMemo<Sheet>(() => (tried ? { ...doll!, values: { ...doll!.values, ...trial } } : doll!), [doll, trial, tried]);
  const reader = useReader(system, tryOn, compendium);
  const deps = useMemo(() => depsOf(source), [source]);
  const kindOf = (dep: string): 'number' | 'boolean' | null => {
    const value = fieldOf(system, dep)?.value;
    return value?.kind === 'stored' && (value.type === 'number' || value.type === 'boolean') ? value.type : null;
  };
  const put = (dep: string, next: StoredValue | undefined): void => {
    const rest = { ...trial };
    if (next === undefined) delete rest[dep]; else rest[dep] = next;
    setTrial(rest);
  };
  const was = (dep: string): string => {
    const stored = doll!.values[dep];
    return stored === undefined || stored === null ? '' : String(stored);
  };
  const value = show(reader.valueOf(tag), undefined, fieldOf(system, tag)?.dice);
  const words = formulaAsLabels(system, source);

  return (
    <div className="stack stack--tight live">
      <span className={`live__value ${value.bad ? 'field__error' : ''}`} title={value.title}>
        = {value.text}{' '}
        {tried
          ? <span className="faint">{t('live.onTried')}</span>
          : <Tip text={t('live.tip')}><span className="faint">{t('live.onNew')}</span></Tip>}
      </span>
      {words && words !== source ? <span className="faint">{words}</span> : null}
      {deps.length ? (
        <div className="inline inline--tight">
          <span className="faint">{t('live.depends')}</span>
          {deps.map(dep => (
            kindOf(dep)
              ? <Chip key={dep} active={opened === dep || dep in trial} title={t('live.tryTip')} onClick={() => setOpened(opened === dep ? null : dep)}>{formulaAsLabels(system, `@${dep}`)}</Chip>
              : <Chip key={dep}>{formulaAsLabels(system, `@${dep}`)}</Chip>
          ))}
        </div>
      ) : null}
      {opened && kindOf(opened) ? (
        <div className="inline inline--tight">
          <span className="faint">{t('live.try')}</span>
          {kindOf(opened) === 'number' ? (
            <Input type="number" mono value={typeof trial[opened] === 'number' ? (trial[opened] as number) : ''} placeholder={was(opened)}
              onChange={text => put(opened, text.trim() === '' || Number.isNaN(Number(text)) ? undefined : Number(text))} />
          ) : (
            <Select<string> value={typeof trial[opened] === 'boolean' ? (trial[opened] ? 'yes' : 'no') : ''}
              options={[['', t('live.asIs')], ['yes', t('live.yes')], ['no', t('live.no')]]}
              onChange={next => put(opened, next === '' ? undefined : next === 'yes')} />
          )}
        </div>
      ) : null}
      {tried ? <div className="inline inline--tight"><Button size="sm" variant="ghost" onClick={() => { setTrial({}); setOpened(null); }}>{t('live.reset')}</Button></div> : null}
    </div>
  );
}
