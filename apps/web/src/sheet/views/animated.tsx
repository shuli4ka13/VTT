import { useState } from 'react';
import { Pips } from './number.tsx';
import type { ViewProps } from './kit.ts';
import { numberOf, clamp } from './kit.ts';
import { Lottie } from '../../ui/lottie.tsx';
import { useModuleArt } from './module-art.ts';

export function Animated(props: ViewProps) {
  const { value, label, min = 0, max, control, onChange } = props;
  const art = useModuleArt();
  const [failed, setFailed] = useState<string | null>(null);
  const got = control?.anim ? art?.anim(control.anim) ?? null : null;
  const src = got?.src ?? null;
  const frames = got?.frames ?? null;
  const now = numberOf(value);
  if (!src || !frames || typeof max !== 'number' || failed === src) return <Pips {...props} />;
  const at = clamp((now ?? min) - min, 0, frames.length - 1);
  const step = (by: number) => onChange?.(clamp((now ?? min) + by, min, max));
  return (
    <div className="v-animated" role="group" aria-label={label}>
      <Lottie src={src} frame={frames[at]!} className="v-animated__art" onFail={() => setFailed(src)} />
      {onChange ? (
        <>
          <button type="button" className="btn btn--ghost btn--sm" aria-label="−" disabled={(now ?? min) <= min} onClick={() => step(-1)}>−</button>
          <button type="button" className="btn btn--ghost btn--sm" aria-label="+" disabled={(now ?? min) >= max} onClick={() => step(1)}>+</button>
        </>
      ) : null}
      <span className="v-count">{now ?? '—'}/{max}</span>
    </div>
  );
}
