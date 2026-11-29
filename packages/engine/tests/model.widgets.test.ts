import { describe, it, expect } from 'vitest';
import { SAMPLE_SYSTEMS } from '../src/model/systems.ts';
import { fieldsFor } from '../src/engine/calc.ts';
import { widgetProblems } from '../src/model/modules.ts';
import type { System } from '../src/model/types.ts';

describe('виджеты стола', () => {
  it('Daggerheart: «Страх ведущего» стоит над сценой точками', () => {
    const daggerheart = SAMPLE_SYSTEMS.find(one => Boolean(one.tables?.stol?.columns?.some(column => column.key === 'fear')))!;
    const fear = fieldsFor(daggerheart, 'desk').find(field => field.tag === 'fear')!;
    expect(fear.widget).toEqual({ view: { kind: 'pips' } });
    expect(widgetProblems(daggerheart)).toEqual([]);
  });

  it('«Проблемы»: виджет у поля листа, вид не по полю, точки без верха', () => {
    const system = {
      effects: {},
      tables: {
        list: { shape: 'single', columns: [{ key: 'hp', label: 'Хиты', kind: 'number', widget: {} }] },
        desk: { shape: 'single', owner: 'desk', columns: [
          { key: 'luck', label: 'Удача', kind: 'number', widget: { view: { kind: 'toggle' } } },
          { key: 'doom', label: 'Рок', kind: 'number', widget: { view: { kind: 'pips' } } },
        ] },
      },
    } as unknown as System;
    expect(widgetProblems(system).map(p => p.text)).toEqual([
      'поле «Хиты»: над сценой стоят только поля стола или группы',
      'поле «Удача»: вид над сценой не подходит полю',
      'поле «Рок»: виду над сценой нужен верх',
    ]);
  });
});
