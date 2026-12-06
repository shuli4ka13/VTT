import type { ReactElement } from 'react';
import type { Sun, SunRay } from '@vtt/engine';
import type { System } from '@vtt/schema';
import { useT } from '../../../../../i18n/author.ts';
import { modifierSentence } from '../../../modifier-words.ts';
import { StepWords, raySaid } from '../windows/step-words.tsx';
import { useMarks } from '../numbers.ts';

const depthOf = (sun: Sun, ray: SunRay): number => {
  let depth = 0;
  let up = ray.under;
  while (up && depth < 16) {
    const parent = sun.rays.find(one => one.key === up);
    if (!parent) break;
    depth += 1;
    up = parent.under;
  }
  return depth;
};

function RayLine({ system, effectId, ray }: { system: System; effectId: string; ray: SunRay }): ReactElement | null {
  const t = useT('sunWindow');
  const effect = system.effects?.[effectId];
  if (!effect) return null;
  const { steps, names, condition } = raySaid(system, effect, ray);
  const part = ray.span?.part;
  let body: ReactElement | null;
  if (steps.length) body = <StepWords system={system} effect={effect} steps={steps} names={names} />;
  else if (part === 'modifiers' && (effect.modifiers ?? []).length) {
    body = <ul className="sundock__mods">{(effect.modifiers ?? []).map((one, index) => <li key={index}>{modifierSentence(system, one)}</li>)}</ul>;
  } else if (part === 'handler-on') body = null;
  else body = <p>{t(`stage.${ray.stage}`)}</p>;
  return (
    <>
      {condition ? <p className="sunw__condition"><span className="faint">{t('step.condition')}: </span>{condition}</p> : null}
      {body}
    </>
  );
}

export function Says({ system, effectId, sun, onSelect }: {
  system: System;
  effectId: string;
  sun: Sun;
  onSelect?: (key: string) => void;
}): ReactElement {
  const t = useT('sunWindow');
  const description = system.effects?.[effectId]?.description;
  const marks = useMarks();
  if (!sun.rays.length) {
    return (
      <div className="sundock__says">
        {description ? <p className="sundock__about">{description}</p> : null}
        <p className="faint">{t('dock.saysEmpty')}</p>
      </div>
    );
  }
  return (
    <div className="sundock__says">
      {description ? <p className="sundock__about">{description}</p> : null}
      <ol className="sundock__lines">
        {sun.rays.map((ray, index) => {
          const before = sun.rays[index - 1];
          const apart = Boolean(before) && ray.group !== undefined && before!.group !== ray.group;
          return (
            <li
              key={ray.key}
              className={`sundock__line${apart ? ' sundock__line--apart' : ''}`}
              style={{ marginLeft: `calc(var(--s-5) * ${depthOf(sun, ray)})` }}
              data-ray={ray.key}
            >
              <button type="button" className="sundock__line-head" title={t('dock.showOnCanvas')} onClick={() => onSelect?.(ray.key)}>
                <span className="sundock__num">{marks?.of.get(ray.key)?.text ?? (marks ? '' : ray.number)}</span>
                <span className="sundock__label">{ray.label}</span>
              </button>
              <RayLine system={system} effectId={effectId} ray={ray} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
