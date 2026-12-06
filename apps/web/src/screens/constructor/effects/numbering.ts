import type { Effect } from '@vtt/schema';
import { groupSteps } from '../cards.ts';

export interface StepNumbers { cost: (number | null)[]; steps: (number | null)[] }

export function stepNumbers(effect: Pick<Effect, 'cost' | 'steps'>): StepNumbers {
  let next = 1;
  const lane = (list: Effect['steps']): (number | null)[] => {
    const out: (number | null)[] = (list ?? []).map(() => null);
    for (const card of groupSteps(list ?? [])) {
      if (card.kind === 'flow') continue;
      const number = next;
      next += 1;
      for (const index of card.indices) out[index] = number;
    }
    return out;
  };
  const cost = lane(effect.cost);
  return { cost, steps: lane(effect.steps) };
}
