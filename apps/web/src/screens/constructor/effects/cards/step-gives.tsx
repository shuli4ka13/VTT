import { useState } from 'react';
import type { System, Effect, Step } from '@vtt/schema';
import { resultsOf, withoutYesNo } from '@vtt/engine';
import { useFormulaBar } from '../../../../store/formula-bar.ts';
import { useT } from '../../../../i18n/author.ts';

export function insertGiven(value: string, piece: string): string {
  return !value || /[\s(,]$/.test(value) ? `${value}${piece}` : `${value} ${piece}`;
}

export function StepGives({ step, effect, system }: { step: Step; effect: Effect; system: System }) {
  const t = useT('stepCards');
  const [tip, setTip] = useState<string | null>(null);
  const id = step.id ? String(step.id) : '';
  const gives = resultsOf(system, effect.params ?? [], step).filter(one => one.path);
  if (!gives.length) return null;
  const pick = (path: string) => {
    const bar = useFormulaBar.getState();
    if (id && bar.target) {
      bar.write(insertGiven(bar.target.value, `@${id}${path}`));
      setTip(null);
    } else setTip(id ? t('gives.tip') : t('gives.tipUnnamed'));
  };
  return (
    <div className="gives-row">
      <span className="faint">{t('gives.label')}</span>
      {gives.map(one => (
        <button
          key={one.path} type="button" className="gives-row__chip"
          title={id ? undefined : t('gives.tipUnnamed')}
          onMouseDown={event => event.preventDefault()}
          onClick={() => pick(one.path)}
        >{withoutYesNo(one.label)}</button>
      ))}
      {tip ? <span className="faint" role="status">{tip}</span> : null}
    </div>
  );
}
