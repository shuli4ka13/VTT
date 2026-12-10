import type { ReactElement } from 'react';
import { SUN_STAGES } from '@vtt/engine';
import type { SunRay } from '@vtt/engine';
import { Button } from '../../../../../ui/primitives.tsx';
import { useT } from '../../../../../i18n/author.ts';
import { useMark, useMarks } from '../numbers.ts';

export function StepHead({ ray, onSelect }: { ray: SunRay; onSelect: (key: string | null) => void }): ReactElement {
  const t = useT('sunSync');
  const mark = useMark(ray);
  const marks = useMarks();
  const order = marks ? marks.listed.filter(key => marks.of.get(key)?.text) : [];
  const at = order.indexOf(ray.key);
  const count = mark.text
    ? t(mark.text.includes('–') ? 'head.ofMany' : 'head.of', { n: mark.text, total: marks?.total ?? order.length })
    : t('head.branch');
  const go = (step: number): void => {
    const next = order[at + step];
    if (next) onSelect(next);
  };
  return (
    <div className="sun-step">
      <div className="sun-step__head">
        <span className="sun-step__pill">{SUN_STAGES[ray.stage]}</span>
        <span className="sun-step__count">{count}</span>
        <span className="spacer" />
        <Button ariaLabel={t('head.prev')} title={t('head.prev')} disabled={at <= 0} onClick={() => go(-1)}>‹</Button>
        <Button ariaLabel={t('head.next')} title={t('head.next')} disabled={at < 0 || at >= order.length - 1} onClick={() => go(1)}>›</Button>
        <Button ariaLabel={t('head.close')} title={t('head.close')} onClick={() => onSelect(null)}>×</Button>
      </div>
      <h3 className="sun-step__title">{ray.label}</h3>
    </div>
  );
}
