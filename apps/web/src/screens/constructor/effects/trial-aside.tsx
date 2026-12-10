import { useMemo, useState } from 'react';
import { fieldOf } from '@vtt/engine';
import { useWorld, useBook } from '../../../store/world.ts';
import { Button, Field, Select, Verdict } from '../../../ui/primitives.tsx';
import { useDryRun, mannequinsOf, DICE_MODES } from '../../../engine/dry-run.ts';
import type { DiceMode } from '../../../engine/dry-run.ts';
import type { Sheet, System } from '@vtt/schema';
import { useT } from '../../../i18n/author.ts';

const diceOptions = () => (Object.keys(DICE_MODES) as DiceMode[]).map(key => [key, DICE_MODES[key].label] as const);

export function TrialAside({ effectId, system: shown }: { effectId: string; system?: System }) {
  const t = useT('effects');
  const stored = useWorld(s => s.system);
  const system = shown ?? stored;
  const compendium = useBook();
  const [dice, setDice] = useState<DiceMode>('avg');
  const [round, setRound] = useState(0);
  const pair = useMemo<Sheet[]>(() => mannequinsOf(system), [system, round]);
  const [actor, target] = pair as [Sheet, Sheet];
  const run = useDryRun(system, compendium, effectId, dice, pair);
  const labelOf = (tag: string): string => fieldOf(system, tag)?.label ?? tag;

  return (
    <aside className="trial-aside" aria-label={t('trial.title')}>
      <div className="trial-aside__head">
        <span className="trial-aside__title">{t('trial.title')}</span>
        <span className="spacer" />
        <Button size="sm" onClick={() => setRound(round + 1)} title={t('trial.againTitle')}>{t('trial.again')}</Button>
      </div>
      <div className="trial-aside__chips">
        <span className="trial-aside__chip">{t('trial.pair', { actor: actor.name, target: target.name })}</span>
      </div>
      <Field label={t('preview.die')} hint={DICE_MODES[dice].hint}>
        <Select value={dice} options={diceOptions() as never} onChange={setDice} />
      </Field>
      {run?.trouble ? <Verdict tone="bad">{run.trouble}</Verdict> : null}
      {run && !run.trouble ? (
        <>
          <div className="trial-aside__lines">
            {run.lines.length === 0
              ? <span className="faint">{t('preview.nothing')}</span>
              : run.lines.map((line, at) => (
                <div key={at} className="trial-aside__line"><span className="trial-aside__dot" aria-hidden /><span className="trial__line">{line}</span></div>
              ))}
          </div>
          <div className="trial-aside__result">
            <div className="trial-aside__result-head">{t('preview.result')}</div>
            {run.changes.length
              ? run.changes.map((change, at) => (
                <div key={at} className="trial-aside__change">{change.sheet} · {labelOf(change.tag)}: {String(change.from)} → {String(change.to)}</div>
              ))
              : <div className="trial-aside__change">{t('trial.unchanged')}</div>}
          </div>
        </>
      ) : null}
    </aside>
  );
}
