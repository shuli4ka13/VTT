import { describe, it, expect } from 'vitest';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import type { Effect } from '@vtt/schema';
import { stepNumbers } from './numbering.ts';

const shoot = SAMPLE_WORLDS.find(one => one.system.name === 'Киберпанк RED')!.system.effects.shoot as unknown as Effect;

describe('номера шагов', () => {
  it('плата 1, 2; дальше 3…; «Если» и «конец» без номера, «Для каждого» с номером', () => {
    const { cost, steps } = stepNumbers(shoot);
    expect(cost).toEqual([1, 2]);
    const types = (shoot.steps ?? []).map(step => step.type);
    expect(steps[0]).toBe(3);
    types.forEach((type, at) => {
      if (type === 'branch' || type === 'end' || type === 'orElse') expect(steps[at]).toBeNull();
      else expect(steps[at]).toBeGreaterThan(2);
    });
    expect(steps[types.indexOf('each')]).not.toBeNull();
  });
});
