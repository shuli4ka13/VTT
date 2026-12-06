import { useState } from 'react';
import type { ReactElement } from 'react';
import { fieldOf } from '@vtt/engine';
import type { System } from '@vtt/schema';
import { Button } from '../../../../ui/primitives.tsx';
import { MANNEQUINS } from '../../../../engine/dry-run.ts';
import { useTrialStore } from '../../../../engine/trial.ts';
import type { TrialChange } from '../../../../engine/trial.ts';
import { useT } from '../../../../i18n/author.ts';
import { TrialChip, valueText } from '../trial-parts.tsx';
import type { TrialView } from '../trial-strip.tsx';

const FIRST_INPUTS = 4;
const FIRST_FIELDS = 2;

const sideName = (side: 'actor' | 'target'): string => (side === 'actor' ? MANNEQUINS[0]!.name : MANNEQUINS[1]!.name);

export function SunTrialBar({ effectId, system, view }: { effectId: string; system: System; view: TrialView }): ReactElement {
  const t = useT('sunSync');
  const e = useT('effects');
  const again = useTrialStore(store => store.again);
  const setHidden = useTrialStore(store => store.setHidden);
  const [wide, setWide] = useState(false);

  if (view.state.hidden) {
    return (
      <div className="sun-bar sun-bar--folded" role="region" aria-label={t('bar.label')}>
        <b className="sun-bar__title">{e('trial.title')}</b>
        <span className="spacer" />
        <Button onClick={() => setHidden(effectId, false)}>{e('trial.show')}</Button>
      </div>
    );
  }

  const inputs = view.plan.inputs;
  const fields = view.plan.fields.filter(field => field.role === 'actor' || field.role === 'target');
  const shownInputs = wide ? inputs : inputs.slice(0, FIRST_INPUTS);
  const shownFields = wide ? fields : fields.slice(0, FIRST_FIELDS);
  const more = (list: readonly unknown[], shown: readonly unknown[]): number => list.length - shown.length;

  const change = (side: 'actor' | 'target', one: TrialChange): string =>
    t('bar.change', { side: sideName(side), name: fieldOf(system as never, one.tag)?.label ?? one.tag, from: String(one.from), to: String(one.to) });
  const said = view.trouble
    ?? ([
      ...view.changes.actor.map(one => change('actor', one)),
      ...view.changes.target.map(one => change('target', one)),
    ].join(', ') || e('trial.unchanged'));

  return (
    <div className="sun-bar" role="region" aria-label={t('bar.label')}>
      <b className="sun-bar__title">{e('trial.title')}</b>
      <span className="sun-bar__pair">{e('trial.pair', { actor: view.sheets.actor.name, target: view.sheets.target.name })}</span>
      {shownInputs.map(input => (
        <TrialChip
          key={input.key} effectId={effectId} k={input.key} name={input.label} kind={input.kind} labeled={input.label}
          {...(input.options ? { options: input.options } : {})}
          value={view.values[input.key]} text={valueText(input, view.values[input.key])} kept={input.key in view.state.kept}
        />
      ))}
      {more(inputs, shownInputs) > 0 ? <span className="sun-bar__more">{t('bar.moreInputs', { count: more(inputs, shownInputs) })}</span> : null}
      {inputs.length && fields.length ? <span className="sun-bar__sep" aria-hidden /> : null}
      {shownFields.map(field => (
        <TrialChip
          key={field.key} effectId={effectId} k={field.key} name={field.label} kind="number"
          labeled={t('bar.side', { side: sideName(field.role as 'actor' | 'target'), name: field.label })}
          value={view.values[field.key]} text={String(view.values[field.key] ?? '—')} kept={field.key in view.state.kept}
        />
      ))}
      {more(fields, shownFields) > 0 ? <span className="sun-bar__more">{t('bar.moreFields', { count: more(fields, shownFields) })}</span> : null}
      <span className="spacer" />
      <span className={`sun-bar__result${view.trouble ? ' sun-bar__result--bad' : ''}`}>{t('bar.result', { text: said })}</span>
      <Button variant="primary" title={e('trial.againTitle')} onClick={() => again(effectId)}>{e('trial.again')}</Button>
      <Button title={wide ? t('bar.collapseTitle') : t('bar.expandTitle')} onClick={() => setWide(!wide)}>{wide ? t('bar.collapse') : t('bar.expand')}</Button>
    </div>
  );
}
