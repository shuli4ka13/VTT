import { useState } from 'react';
import type { Effect, System } from '@vtt/schema';
import { Button } from '../../../ui/primitives.tsx';
import { useT } from '../../../i18n/author.ts';
import { LockIcon, TrialValue, boundWords, useKeep, valueText } from './trial-parts.tsx';
import type { TrialView } from './trial-strip.tsx';
import type { Loose } from './param-parts.tsx';

export function TrialBlock({ param, system, effect, trial }: { param: Loose; system: System; effect: Effect; trial: { effectId: string; view: TrialView } }) {
  const t = useT('effects');
  const [editing, setEditing] = useState(false);
  const { effectId, view } = trial;
  const input = view.plan.inputs.find(one => one.key === param.key);
  const { keep, free } = useKeep(effectId, param.key);
  if (view.state.hidden) return null;
  const name = param.label ?? param.key;
  if (!input) return <div className="trial-block"><b className="trial-block__title">{t('trial.in')}</b><p className="trial-block__note">{t('trial.notDrawn')}</p></div>;
  const value = view.values[param.key];
  const kept = param.key in view.state.kept;
  const low = boundWords(system, input.low, effect);
  const high = boundWords(system, input.high, effect);
  return (
    <div className="trial-block">
      <div className="trial-block__head">
        <b className="trial-block__title">{t('trial.in')}</b>
        {input.kind === 'number' && (low || high) ? <span className="trial-block__range">{t('trial.range', { low: low || '—', high: high || '—' })}</span> : null}
      </div>
      <div className="trial-block__row">
        <span className={`trial-chip${kept ? ' trial-chip--kept' : ''}`}>
          <TrialValue
            effectId={effectId} k={param.key} name={name} kind={input.kind} {...(input.options ? { options: input.options } : {})}
            value={value} text={valueText(input, value)} kept={kept} editing={editing} onEditing={setEditing}
          />
        </span>
        <button type="button" className="btn trial-block__lock" aria-pressed={kept} onClick={() => (kept ? free() : keep(value))}>
          <LockIcon closed={kept} />{kept ? t('trial.unlockWord') : t('trial.lockWord')}
        </button>
        <Button onClick={() => setEditing(true)}>{t('trial.own')}</Button>
      </div>
      <p className="trial-block__note">{t('trial.notSaved')}</p>
    </div>
  );
}
