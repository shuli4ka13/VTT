import { describe, it, expect } from 'vitest';
import { lintSystem } from '../src/model/lint.ts';
import { SAMPLE_WORLDS, LITE_WORLDS } from '../src/model/systems.ts';
import { flattenSystem } from '../src/model/inherit.ts';

describe('«Проблемы»: общий кусок не знает о действиях', () => {
  const base = (effects: Record<string, unknown>, bindings: { effect: string }[]) => ({
    id: 'с', name: 'с',
    tables: {
      лист: { shape: 'single', owner: 'sheet', columns: [{ key: 'хп', label: 'Хиты', kind: 'number' }] },
      приёмы: { shape: 'book', use: 'action', label: 'Приёмы', columns: [], bindings },
    },
    effects,
  });
  const layered = (system: unknown): string[] =>
    lintSystem(system as never).filter(one => one.level === 'warn' && one.text.includes('общий кусок')).map(one => one.text);
  const call = (effect: string) => ({ type: 'emit', effect });
  const hurt = { type: 'apply', target: { expr: '@цель.хп' }, op: 'sub', value: { expr: '1' } };
  const target = [{ key: 'цель', label: 'Цель', kind: 'sheet' }];

  it('действие вызывает общий кусок — чисто', () => {
    expect(layered(base({
      удар: { label: 'Удар', params: target, steps: [call('урон')] },
      урон: { label: 'Урон', params: target, steps: [hurt] },
    }, [{ effect: 'удар' }]))).toEqual([]);
  });

  it('общий кусок вызывает действие с кнопкой — замечание называет обоих', () => {
    const found = layered(base({
      удар: { label: 'Удар', params: target, steps: [call('урон')] },
      урон: { label: 'Урон', params: target, steps: [hurt, call('добивание')] },
      добивание: { label: 'Добивание', params: target, steps: [hurt] },
    }, [{ effect: 'удар' }, { effect: 'добивание' }]));
    expect(found.length).toBe(1);
    expect(found[0]).toContain('«Урон»');
    expect(found[0]).toContain('«Добивание»');
  });

  it('действие вызывает другое действие — чисто: у вызывающего своя кнопка', () => {
    expect(layered(base({
      удар: { label: 'Удар', params: target, steps: [call('добивание')] },
      добивание: { label: 'Добивание', params: target, steps: [hurt] },
    }, [{ effect: 'удар' }, { effect: 'добивание' }]))).toEqual([]);
  });

  it('висящий эффект, которого вызывают, зовёт действие — чисто: висящие знают действия', () => {
    expect(layered(base({
      удар: { label: 'Удар', params: target, steps: [call('ответ')] },
      ответ: { label: 'Ответ', activation: 'passive', params: target, steps: [call('добивание')] },
      добивание: { label: 'Добивание', params: target, steps: [hurt] },
    }, [{ effect: 'удар' }, { effect: 'добивание' }]))).toEqual([]);
  });

  it('у образцов таких замечаний нет', () => {
    for (const world of [...SAMPLE_WORLDS, ...LITE_WORLDS]) {
      expect(lintSystem(flattenSystem(world.system), world.compendium).filter(one => one.text.includes('общий кусок')).map(one => one.text), world.system.name).toEqual([]);
    }
  });
});
