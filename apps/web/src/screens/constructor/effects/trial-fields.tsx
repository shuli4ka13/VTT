import { fieldOf } from '@vtt/engine';
import type { System } from '@vtt/schema';
import { Card } from '../../../ui/primitives.tsx';
import { MANNEQUINS } from '../../../engine/dry-run.ts';
import type { TrialChange } from '../../../engine/trial.ts';
import { useT } from '../../../i18n/author.ts';
import { TrialChip } from './trial-parts.tsx';
import type { TrialView } from './trial-strip.tsx';

function Side({ side }: { side: 'actor' | 'target' }) {
  const t = useT('effects');
  const name = side === 'actor' ? MANNEQUINS[0]!.name : MANNEQUINS[1]!.name;
  return (
    <span className="trial-side">
      <span className={`trial-side__mark trial-side__mark--${side}`}>{name}</span>
      <b>{side === 'actor' ? t('trial.actor') : t('trial.target')}</b>
    </span>
  );
}

export function TrialFields({ effectId, view }: { effectId: string; view: TrialView }) {
  const t = useT('effects');
  if (view.state.hidden) return null;
  const sides = (['actor', 'target'] as const).map(side => ({ side, list: view.plan.fields.filter(field => field.role === side) }));
  return (
    <Card className="trial-fields">
      <h3 className="trial-fields__title">{t('trial.fields')}</h3>
      {view.plan.fields.length === 0 ? <p className="faint trial-fields__none">{t('trial.noFields')}</p> : (
        <div className="trial-fields__grid">
          {sides.filter(one => one.list.length).map(({ side, list }) => (
            <div key={side} className="trial-fields__row">
              <Side side={side} />
              <div className="trial-fields__chips">
                {list.map(field => (
                  <TrialChip
                    key={field.key} effectId={effectId} k={field.key} name={field.label} kind="number" labeled={field.label}
                    value={view.values[field.key]} text={String(view.values[field.key] ?? '—')} kept={field.key in view.state.kept}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function Changes({ side, list, system }: { side: 'actor' | 'target'; list: TrialChange[]; system: System }) {
  const t = useT('effects');
  return (
    <div className="trial-out__card">
      <Side side={side} />
      {list.length === 0 ? <div className="trial-out__none">{t('trial.unchangedSide')}</div> : list.map((change, at) => (
        <div key={at} className="trial-out__change">
          <b>{fieldOf(system as never, change.tag)?.label ?? change.tag}</b> {String(change.from)} → {String(change.to)}
        </div>
      ))}
    </div>
  );
}

export function TrialOut({ view, system }: { view: TrialView; system: System }) {
  const t = useT('effects');
  if (view.state.hidden || view.trouble) return null;
  return (
    <section className="trial-out" aria-label={t('trial.out')}>
      <h3 className="trial-out__title">{t('trial.out')}</h3>
      <div className="trial-out__cards">
        <Changes side="actor" list={view.changes.actor} system={system} />
        <Changes side="target" list={view.changes.target} system={system} />
      </div>
    </section>
  );
}
