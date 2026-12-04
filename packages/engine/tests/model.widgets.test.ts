import { describe, it, expect } from 'vitest';
import { SAMPLE_SYSTEMS } from '../src/model/systems.ts';
import { fieldsFor } from '../src/engine/calc.ts';
import { widgetProblems } from '../src/model/modules.ts';
import { lintSystem } from '../src/model/lint.ts';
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
      'поле «Рок»: виду над сценой нужен максимум',
    ]);
  });

  it('иконки у «Точек»: встроенные — можно; у другого вида — ошибка; неизвестные — ошибка; модуль не включён — предупреждение', () => {
    const system = {
      effects: {},
      tables: { list: { shape: 'single', columns: [{ key: 'hp', label: 'Хиты', kind: 'number', max: 10 }, { key: 'xp', label: 'Опыт', kind: 'number', max: 10 }] } },
      blocks: [{ key: 'b', label: 'Б', parts: [{ table: 'list', views: { hp: { kind: 'pips', icons: 'heart' }, xp: { kind: 'bar', icons: 'heart' } } }] }],
    } as unknown as System;
    const said = () => lintSystem(system).filter(p => p.text.includes('икон')).map(p => `${p.level}: ${p.text}`);
    expect(said()).toEqual(['error: поле «Опыт»: иконки бывают только у «Точек» и «Круга зарядов»']);
    (system.blocks![0]!.parts[0]!.views as Record<string, { kind: string; icons?: string }>).hp!.icons = 'kitten';
    expect(said()).toContain('error: поле «Хиты»: иконок «kitten» нет — встроенные или «автор/имя:ключ» модуля');
    (system.blocks![0]!.parts[0]!.views as Record<string, { kind: string; icons?: string }>).hp!.icons = 'ashwood/skull-fear:skull';
    expect(said()).toContain('warn: поле «Хиты»: иконки модуля «ashwood/skull-fear», а модуль в системе не включён — без него будут кружки');
  });

  it('«Анимация по значению»: без анимации модуля — ошибка; модуль не включён — предупреждение, без него рисуются точки', () => {
    const system = {
      effects: {},
      tables: { list: { shape: 'single', columns: [{ key: 'hp', label: 'Хиты', kind: 'number', max: 10 }] } },
      blocks: [{ key: 'b', label: 'Б', parts: [{ table: 'list', views: { hp: { kind: 'animated' } } }] }],
    } as unknown as System;
    const said = () => lintSystem(system).filter(p => p.text.includes('Хиты')).map(p => `${p.level}: ${p.text}`);
    expect(said()).toContain('error: поле «Хиты»: «Анимации по значению» нужна анимация модуля «автор/имя:ключ»');
    (system.blocks![0]!.parts[0]!.views as Record<string, { kind: string; anim?: string }>).hp!.anim = 'ashwood/hearts:beat';
    expect(said()).toEqual(['warn: поле «Хиты»: анимация модуля «ashwood/hearts», а модуль в системе не включён — без него будут точки']);
    system.modules = [{ id: 'ashwood/hearts', version: '1.0.0' }];
    expect(said()).toEqual([]);
  });
});
