import { Button, Select, Verdict } from '../../../ui/primitives.tsx';
import { DICE_MODES } from '../../../engine/dry-run.ts';
import type { DiceMode } from '../../../engine/dry-run.ts';
import { useTrialStore } from '../../../engine/trial.ts';
import type { TrialOutcome, TrialState } from '../../../engine/trial.ts';
import { useT } from '../../../i18n/author.ts';

export type TrialView = TrialOutcome & { state: TrialState };

const diceOptions = () => (Object.keys(DICE_MODES) as DiceMode[]).map(key => [key, DICE_MODES[key].label] as const);

export const keptCount = (view: TrialView): number => {
  const keys = new Set([...view.plan.fields.map(field => field.key), ...view.plan.inputs.map(input => input.key)]);
  return Object.keys(view.state.kept).filter(key => keys.has(key)).length;
};

export function TrialStrip({ effectId, view }: { effectId: string; view: TrialView }) {
  const t = useT('effects');
  const again = useTrialStore(store => store.again);
  const setDice = useTrialStore(store => store.setDice);
  const setHidden = useTrialStore(store => store.setHidden);
  const hidden = view.state.hidden;
  const kept = keptCount(view);

  if (hidden) {
    return (
      <div className="trial-strip trial-strip--folded" role="region" aria-label={t('trial.title')}>
        <h3 className="trial-strip__title">{t('trial.title')}</h3>
        <span className="spacer" />
        <Button onClick={() => setHidden(effectId, false)}>{t('trial.show')}</Button>
      </div>
    );
  }
  return (
    <div className="trial-strip" role="region" aria-label={t('trial.title')}>
      <div className="trial-strip__row">
        <h3 className="trial-strip__title">{t('trial.title')}</h3>
        <span className="trial-strip__pair">{t('trial.pair', { actor: view.sheets.actor.name, target: view.sheets.target.name })}</span>
        <span className="trial-strip__hint">{t('trial.hint')}</span>
        <span className="spacer" />
        <span className="trial-strip__die">
          <span className="trial-strip__label">{t('preview.die')}</span>
          <Select<DiceMode> label={t('preview.die')} value={view.state.dice} options={diceOptions()} onChange={next => setDice(effectId, next)} />
        </span>
        <span className="trial-strip__label">{t('trial.kept', { n: kept })}</span>
        <Button variant="primary" title={t('trial.againTitle')} onClick={() => again(effectId)}>{t('trial.again')}</Button>
        <Button onClick={() => setHidden(effectId, true)}>{t('trial.hide')}</Button>
      </div>
      {view.trouble ? <Verdict tone="bad">{view.trouble}</Verdict> : null}
    </div>
  );
}
