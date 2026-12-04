import type { SunRay } from '@vtt/engine';
import type { System, Effect, Step } from '@vtt/schema';
import { chainOf, sliceOf } from './chain.ts';
import { Readback } from '../../cards/group-card.tsx';
import { groupSteps } from '../../../cards.ts';
import { stepNames, factsOf } from '../../../slots.tsx';
import { titleOf } from '../../words.ts';
import { linesOf } from '../../what-next.tsx';
import { formulaWords } from '../../../../../ui/formula-words.ts';
import { t as tt } from '../../../../../i18n/author.ts';

export function namesBefore(system: System, effect: Effect, chain: readonly Step[], upTo: number): Map<string, string> {
  const earlier = chain.slice(0, Math.max(0, upTo)).map(step => ({
    id: String(step.id ?? ''), ...(step.label ? { label: step.label } : {}), type: step.type, ...factsOf(system, effect.params ?? [], step, chain),
    title: titleOf(groupSteps([step])[0]?.kind ?? '', step, system),
  })).filter(step => step.id);
  return stepNames({ system, effect, earlier });
}

export const exprOf = (value: unknown): string | null => {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'expr' in value) return String((value as { expr: unknown }).expr ?? '');
  return null;
};

export const wordsOf = (system: System, value: unknown, names: ReadonlyMap<string, string>): string => {
  const source = exprOf(value);
  return source === null || source.trim() === '' ? '' : formulaWords(system, source, names);
};

export function StepWords({ system, effect, steps, names }: {
  system: System;
  effect: Effect;
  steps: Step[];
  names: Map<string, string>;
}) {
  const cards = groupSteps(steps);
  return (
    <div className="sunw__words">
      {cards.map((card, index) => {
        const title = titleOf(card.kind, card.step, system);
        const lines = linesOf(card.kind, card.step, card.amount, system, effect, names);
        const bare = lines.length === 1 && 'text' in lines[0]! && (lines[0]!.text === title || lines[0]!.text === tt('effects:whatNext.step'));
        return (
          <div key={index} className="sunw__word">
            <span className="sunw__word-name">{title}</span>
            {bare ? null : <Readback segments={lines} />}
          </div>
        );
      })}
    </div>
  );
}

export interface RaySaid {
  steps: Step[];
  names: Map<string, string>;
  condition: string;
}

export function raySaid(system: System, effect: Effect, ray: SunRay): RaySaid {
  const chain = chainOf(effect, ray.span);
  const steps = sliceOf(chain, ray.span, Boolean(ray.condition));
  const names = namesBefore(system, effect, chain, ray.span?.to ?? 0);
  const condition = ray.condition ? wordsOf(system, ray.condition, names) : '';
  return { steps, names, condition };
}
