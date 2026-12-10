import { describe, it, expect } from 'vitest';
import { PLAYABLE_WORLDS, LITE_WORLDS } from '@vtt/engine/samples';
import { launchOf } from '@vtt/engine';
import { trialOutcome } from './trial.ts';
import { valueText } from '../screens/constructor/effects/trial-parts.tsx';

describe('проба эффекта на образцах', () => {
  for (const world of [...PLAYABLE_WORLDS, ...LITE_WORLDS]) {
    it(`${world.system.id}: проба каждого эффекта-кнопки не падает, значения входов — словами`, () => {
      const problems: string[] = [];
      for (const [id, effect] of Object.entries(world.system.effects ?? {})) {
        if (launchOf(effect as never).kind !== 'manual') continue;
        for (const seed of [1, 2, 3]) {
          try {
            const out = trialOutcome(world.system as never, world.compendium as never, world.sheets as never, id, { seed, dice: 'random', kept: {}, hidden: false });
            for (const input of out.plan.inputs) {
              const said = valueText(input, out.values[input.key]);
              if (input.options?.length && said === String(out.values[input.key]) && input.options.every(one => one.label !== said)) problems.push(`${id}/${input.key}: «${said}»`);
            }
          } catch (error) {
            problems.push(`${id}: ${(error as Error).message}`);
          }
        }
      }
      expect(problems).toEqual([]);
    });
  }
});
