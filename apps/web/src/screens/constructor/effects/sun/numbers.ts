import { createContext, useContext } from 'react';
import type { Sun, SunRay } from '@vtt/engine';
import type { Effect } from '@vtt/schema';
import { groupSteps } from '../../cards.ts';
import { stepNumbers } from '../numbering.ts';
import { stepKey } from '../open-step.ts';

export interface RayMark {
  text: string | null;
  first: number | null;
  flow: 'if' | 'else' | null;
}

export interface Marks {
  of: ReadonlyMap<string, RayMark>;
  total: number;
  listed: readonly string[];
}

export const isListed = (ray: SunRay): boolean => ray.span?.part === 'cost' || ray.span?.part === 'steps';

const rangeText = (low: number, high: number): string => (low === high ? String(low) : `${low}–${high}`);

export function marksOf(effect: Effect | undefined, sun: Sun): Marks {
  const of = new Map<string, RayMark>();
  const listed = sun.rays.filter(isListed);
  const numbers = effect ? stepNumbers(effect) : { cost: [], steps: [] };
  let total = 0;
  for (const ray of sun.rays) {
    const span = ray.span;
    if (span && isListed(ray)) {
      const lane = span.part === 'cost' ? numbers.cost : numbers.steps;
      const hits = lane.slice(span.from, span.to + 1).filter((one): one is number => one !== null);
      if (hits.length) {
        const low = Math.min(...hits);
        const high = Math.max(...hits);
        total = Math.max(total, high);
        of.set(ray.key, { text: rangeText(low, high), first: low, flow: null });
      } else {
        const head = (span.part === 'cost' ? effect?.cost : effect?.steps)?.[span.from];
        of.set(ray.key, { text: null, first: null, flow: head?.type === 'orElse' ? 'else' : 'if' });
      }
    } else {
      of.set(ray.key, listed.length ? { text: null, first: null, flow: null } : { text: String(ray.number), first: ray.number, flow: null });
    }
  }
  return { of, total: listed.length ? total : sun.rays.length, listed: listed.map(ray => ray.key) };
}

export const MarksContext = createContext<Marks | null>(null);

export function useMark(ray: Pick<SunRay, 'key' | 'number'>): RayMark {
  const marks = useContext(MarksContext);
  return marks?.of.get(ray.key) ?? { text: String(ray.number), first: ray.number, flow: null };
}

export const useMarks = (): Marks | null => useContext(MarksContext);

export function openKeysOf(effect: Effect, ray: SunRay): string[] {
  const span = ray.span;
  if (!span || !isListed(ray)) return [];
  const lane = span.part === 'cost' ? 'cost' : 'steps';
  const cards = groupSteps((lane === 'cost' ? effect.cost : effect.steps) ?? []);
  return cards
    .filter(card => card.kind !== 'flow' && card.indices.some(at => at >= span.from && at <= span.to))
    .map(card => stepKey(effect.label ?? '', lane, String(card.step.id ?? card.indices[0])));
}
