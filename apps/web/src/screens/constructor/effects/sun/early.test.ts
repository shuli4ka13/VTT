import { describe, it, expect } from 'vitest';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import { sunOf } from '@vtt/engine';
import type { System } from '@vtt/schema';
import { earlyReads } from './early.ts';

const dnd = SAMPLE_WORLDS.find(world => world.system.name === 'D&D 5e')!.system as unknown as System;

const lowered = (id: string): System => {
  const effect = structuredClone(dnd.effects![id]!);
  const at = effect.steps!.findIndex(step => (step as { id?: string }).id === 'brosok');
  effect.steps!.push(...effect.steps!.splice(at, 1));
  return { ...dnd, effects: { ...dnd.effects, [id]: effect } } as System;
};

describe('луч читает результат, который считается ниже', () => {
  it('в образце «Атака» таких лучей нет', () => {
    expect([...earlyReads(dnd, sunOf(dnd, 'strike')!).keys()]).toEqual([]);
  });

  it('если бросок опустить в конец, лучи, читающие «попал», помечены и названо, кто считает', () => {
    const system = lowered('strike');
    const sun = sunOf(system, 'strike')!;
    const early = earlyReads(system, sun);
    const last = sun.rays.find(ray => ray.label === 'бросок')!;
    expect(early.size).toBeGreaterThan(0);
    for (const [key, one] of early) {
      const ray = sun.rays.find(item => item.key === key)!;
      expect(ray.number).toBeLessThan(last.number);
      expect(one).toEqual({ name: 'бросок', number: last.number, label: 'бросок' });
    }
  });

  it('сам бросок, который теперь внизу, не помечается', () => {
    const system = lowered('strike');
    const sun = sunOf(system, 'strike')!;
    expect(earlyReads(system, sun).has(sun.rays.find(ray => ray.label === 'бросок')!.key)).toBe(false);
  });
});
