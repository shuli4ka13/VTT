import { group, test, eq, deepEq } from './harness.ts';
import { perform } from '../src/core/perform.ts';
import { act } from '../src/core/act.ts';
import { forecastOf } from '../src/core/forecast.ts';
import { emptyJournal } from '../src/core/external.ts';
import type { System, Sheet, Compendium } from '../src/model/types.ts';

const queue = (...values: number[]) => {
  const rest = [...values];
  return () => {
    if (!rest.length) throw new Error('кубик бросили больше раз, чем ожидал тест');
    return rest.shift()!;
  };
};

const ACTOR = { key: 'действующий', kind: 'sheet' };
const TARGETS = { key: 'цели', kind: 'sheet', many: true, item: { key: 'цель' } };
const EACH = { type: 'each', of: 'цели' };

const world = (extraEffects: Record<string, unknown> = {}): System => ({
  id: 'wh',
  name: 'wh',
  tables: {
    лист: {
      shape: 'single',
      columns: [
        { key: 'хп', label: 'Хиты', kind: 'number', default: 20 },
        { key: 'навык', label: 'Навык', kind: 'number', default: 40 },
        { key: 'кд', label: 'КД', kind: 'number', default: 10 },
      ],
    },
    приём: {
      shape: 'book',
      use: 'action',
      label: 'Приём',
      columns: [],
      bindings: [
        { label: 'Бросок', effect: 'бросок_действие', args: {} },
        { label: 'Удар по всем', effect: 'удар_по_всем', args: {} },
        { label: 'Урон', effect: 'ударить', args: {} },
        { label: 'Две проверки', effect: 'две_проверки', args: {} },
        { label: 'Два навеса', effect: 'два_навеса', args: {} },
      ],
    },
    rolls: { label: 'Броски', key: 'word', rows: [{ value: 'атака' }, { value: 'магия' }] },
  },
  constants: {
    к100: { label: 'к100', kind: 'die', dice: [{ count: 1, sides: 100 }] },
    к20: { label: 'к20', kind: 'die', dice: [{ count: 1, sides: 20 }] },
  },
  roll_edits: {
    adv: { label: 'Преимущество', ops: [{ op: 'flip', prefer: 'low' }], cancels: ['dis'] },
    dis: { label: 'Помеха', ops: [{ op: 'flip', prefer: 'high' }], cancels: ['adv'] },
    adv20: { label: 'Преимущество 20', ops: [{ op: 'addDie' }, { op: 'keepBest', n: 1 }], cancels: ['dis20'] },
    dis20: { label: 'Помеха 20', ops: [{ op: 'addDie' }, { op: 'keepWorst', n: 1 }], cancels: ['adv20'] },
  },
  rolls: {
    проверка: { label: 'Проверка', die: 'к100', number: 'under', tags: ['атака'], fields: [{ table: 'лист', column: 'навык' }] },
  },
  effects: {
    бросок_действие: {
      label: 'Бросок',
      activation: 'manual',
      params: [ACTOR],
      steps: [{ id: 'бросок', type: 'roll', die: 'к100', tags: ['атака'], by: { expr: '@действующий' } }],
    },
    удар_по_всем: {
      label: 'Удар по всем',
      activation: 'manual',
      params: [ACTOR, TARGETS],
      steps: [
        { id: 'атака', type: 'roll', die: 'к20', tags: ['атака'], by: { expr: '@действующий' } },
        EACH,
        { id: 'попал', type: 'check', value: { expr: '@атака' }, versus: { expr: '@цель.кд' } },
        { type: 'branch', if: { expr: '@попал.success' } },
        { type: 'apply', target: { expr: '@цель.хп' }, direction: 'subtract', value: { expr: '5' } },
        { type: 'end' },
      ],
    },
    урон: {
      label: 'Урон',
      activation: 'manual',
      params: [
        { key: 'цель', kind: 'sheet' },
        { key: 'сколько', kind: 'number', role: 'amount' },
      ],
      steps: [{ type: 'apply', target: { expr: '@цель.хп' }, direction: 'subtract', value: { expr: '@сколько' } }],
    },
    ударить: {
      label: 'Ударить',
      activation: 'manual',
      params: [ACTOR, TARGETS],
      steps: [
        EACH,
        { type: 'emit', effect: 'урон', args: { цель: { expr: '@цель' }, сколько: { expr: '4' } } },
      ],
    },
    две_проверки: {
      label: 'Две проверки',
      activation: 'manual',
      params: [ACTOR, TARGETS],
      steps: [
        { id: 'атака', type: 'roll', die: 'к20', tags: ['атака'], by: { expr: '@действующий' } },
        EACH,
        { id: 'раз', type: 'check', value: { expr: '@атака' }, versus: { expr: '@цель.кд' } },
        { id: 'два', type: 'check', value: { expr: '@атака' }, versus: { expr: '@цель.кд' } },
      ],
    },
    два_навеса: {
      label: 'Два навеса',
      activation: 'manual',
      params: [ACTOR],
      steps: [
        { type: 'status', action: 'add', to: { expr: '@действующий' }, effect: 'плюс_броску', args: { сколько: { expr: '2' } } },
        { type: 'status', action: 'add', to: { expr: '@действующий' }, effect: 'плюс_броску', args: { сколько: { expr: '3' } } },
        { id: 'бросок', type: 'roll', die: 'к20', tags: ['атака'], by: { expr: '@действующий' } },
      ],
    },
    удача: {
      label: 'Удача: преимущество',
      activation: 'passive',
      reapply: 'stack',
      duration: { kind: 'uses', max: 1 },
      modifiers: [{ kind: 'edit', call: 'roll', param: 'edits', edit: 'adv', if: { expr: '@roller == @holder' } }],
    },
    знамение: {
      label: 'Дурное знамение',
      activation: 'passive',
      duration: { kind: 'uses', max: 3 },
      modifiers: [{ kind: 'edit', call: 'roll', param: 'edits', edit: 'dis', if: { expr: '@roller == @holder' } }],
    },
    ...extraEffects,
  },
} as unknown as System);

const book = { records: [{ id: 'приём', table: 'приём', label: 'Приём', cells: {} }] } as Compendium;

const sheet = (id: string, effects: { effectId: string; usesLeft?: number }[] = []): Sheet =>
  ({ id, systemId: 'wh', name: id, values: {}, has: [{ of: 'приём' }], effects } as unknown as Sheet);

const effectsOf = (sheets: Sheet[], id: string) => sheets.find(s => s.id === id)!.effects ?? [];

group('списание «на N срабатываний» у правок броска и вызова', () => {
  test('одноразовая правка броска (Преимущество) сгорает после первого броска поля', () => {
    const system = world();
    const s1 = perform({ system, compendium: book, clock: null, sheets: [sheet('а', [{ effectId: 'удача', usesLeft: 1 }])], die: queue(73) },
      { op: 'roll', sheetId: 'а', tag: 'навык' });
    if (s1.kind !== 'done') throw new Error('done expected');
    eq(s1.log[0]!.includes('Преимущество'), true, 'первый бросок идёт с преимуществом');
    deepEq(effectsOf(s1.sheets, 'а'), [], 'после первого броска эффект снят');

    const s2 = perform({ system, compendium: book, clock: null, sheets: s1.sheets, die: queue(73) },
      { op: 'roll', sheetId: 'а', tag: 'навык' });
    if (s2.kind !== 'done') throw new Error('done expected');
    eq(s2.log[0]!.includes('Преимущество'), false, 'второй бросок уже без преимущества');
  });

  test('многоразовая правка (на 3 броска) уменьшает счётчик 3 → 2 → 1 → снята', () => {
    const system = world();
    let sheets = [sheet('б', [{ effectId: 'знамение', usesLeft: 3 }])];
    for (const expectLeft of [2, 1, 0]) {
      const out = perform({ system, compendium: book, clock: null, sheets, die: queue(29) },
        { op: 'roll', sheetId: 'б', tag: 'навык' });
      if (out.kind !== 'done') throw new Error('done expected');
      eq(out.log[0]!.includes('Помеха'), true);
      sheets = out.sheets;
      if (expectLeft > 0) deepEq(effectsOf(sheets, 'б'), [{ effectId: 'знамение', usesLeft: expectLeft }]);
      else deepEq(effectsOf(sheets, 'б'), []);
    }
    const fourth = perform({ system, compendium: book, clock: null, sheets, die: queue(29) },
      { op: 'roll', sheetId: 'б', tag: 'навык' });
    if (fourth.kind !== 'done') throw new Error('done expected');
    eq(fourth.log[0]!.includes('Помеха'), false, '4-й бросок без помехи');
  });

  test('правка с невыполнившимся условием (чужой бросок или другая метка) не тратится', () => {
    const system = world({
      маг_фокус: {
        label: 'Фокус магии', activation: 'passive', duration: { kind: 'uses', max: 1 },
        modifiers: [{ kind: 'edit', call: 'roll', param: 'edits', edit: 'adv', tags: ['магия'], if: { expr: '@roller == @holder' } }],
      },
    });
    const sheets = [sheet('а', [{ effectId: 'маг_фокус', usesLeft: 1 }]), sheet('б', [{ effectId: 'удача', usesLeft: 1 }])];
    const out = perform({ system, compendium: book, clock: null, sheets, die: queue(50) },
      { op: 'roll', sheetId: 'а', tag: 'навык' });
    if (out.kind !== 'done') throw new Error('done expected');
    deepEq(effectsOf(out.sheets, 'а'), [{ effectId: 'маг_фокус', usesLeft: 1 }], 'метка «магия» не совпала — не сгорело');
    deepEq(effectsOf(out.sheets, 'б'), [{ effectId: 'удача', usesLeft: 1 }], 'бросал другой лист — не сгорело');
  });

  test('две правки одного эффекта (слово + сдвиг порога + прибавка) тратят 1 заряд за бросок', () => {
    const system = world({
      комбо: {
        label: 'Комбо', activation: 'passive', duration: { kind: 'uses', max: 2 },
        modifiers: [
          { kind: 'edit', call: 'roll', param: 'edits', edit: 'adv', if: { expr: '@roller == @holder' } },
          { kind: 'edit', call: 'roll', param: 'threshold', op: 'add', value: { expr: '10' }, if: { expr: '@roller == @holder' } },
          { kind: 'edit', call: 'roll', param: 'bonus', op: 'add', value: { expr: '0' }, if: { expr: '@roller == @holder' } },
        ],
      },
    });
    const out = perform({ system, compendium: book, clock: null, sheets: [sheet('а', [{ effectId: 'комбо', usesLeft: 2 }])], die: queue(73) },
      { op: 'roll', sheetId: 'а', tag: 'навык' });
    if (out.kind !== 'done') throw new Error('done expected');
    eq(out.log[0]!.includes('50'), true, `сдвиг порога +10 сработал: ${out.log[0]}`);
    eq(out.log[0]!.includes('Преимущество'), true, 'преимущество сработало');
    deepEq(effectsOf(out.sheets, 'а'), [{ effectId: 'комбо', usesLeft: 1 }], 'списался ровно 1 заряд');
  });

  test('взаимное гашение Преимущество + Помеха тратит оба одноразовых эффекта', () => {
    const system = world();
    const sheets = [sheet('а', [{ effectId: 'удача', usesLeft: 1 }, { effectId: 'знамение', usesLeft: 1 }])];
    const out = perform({ system, compendium: book, clock: null, sheets, die: queue(50) },
      { op: 'roll', sheetId: 'а', tag: 'навык' });
    if (out.kind !== 'done') throw new Error('done expected');
    deepEq(effectsOf(out.sheets, 'а'), [], 'оба взаимно погасившихся эффекта сгорели');
  });

  test('стопка из двух нескладывающихся Преимуществ тратит только одно за бросок', () => {
    const system = world();
    const sheets = [sheet('а', [{ effectId: 'удача', usesLeft: 1 }, { effectId: 'удача', usesLeft: 1 }])];
    const out = perform({ system, compendium: book, clock: null, sheets, die: queue(73) },
      { op: 'roll', sheetId: 'а', tag: 'навык' });
    if (out.kind !== 'done') throw new Error('done expected');
    deepEq(effectsOf(out.sheets, 'а'), [{ effectId: 'удача', usesLeft: 1 }], 'вторая копия осталась на следующий бросок');
  });

  test('правка параметра вызова (урон вдвое на 1 раз) срабатывает один раз и снимается', () => {
    const system = world({
      удвоение: {
        label: 'Удвоение', activation: 'passive', duration: { kind: 'uses', max: 1 },
        modifiers: [{ kind: 'edit', call: 'урон', param: 'сколько', op: 'mul', value: { expr: '2' }, if: { expr: '@цель == @holder' } }],
      },
    });
    let sheets = [sheet('а'), sheet('б', [{ effectId: 'удвоение', usesLeft: 1 }])];
    const r1 = act({ system, compendium: book, clock: null, sheets, die: queue(), journal: emptyJournal() },
      { actionId: 'приём:2', fromId: 'а', toIds: ['б'] });
    if (r1.kind !== 'done') throw new Error('done expected');
    eq(r1.sheets.find(s => s.id === 'б')!.values.хп, 12, 'первый удар удвоился: 20 − 8 = 12');
    deepEq(effectsOf(r1.sheets, 'б'), [], 'эффект сгорел');

    const r2 = act({ system, compendium: book, clock: null, sheets: r1.sheets, die: queue(), journal: emptyJournal() },
      { actionId: 'приём:2', fromId: 'а', toIds: ['б'] });
    if (r2.kind !== 'done') throw new Error('done expected');
    eq(r2.sheets.find(s => s.id === 'б')!.values.хп, 8, 'второй удар обычный: 12 − 4 = 8');
  });

  test('правка «против» в общем броске (retarget) тратит эффект цели', () => {
    const system = world({
      уворот: {
        label: 'Уворот', activation: 'passive', duration: { kind: 'uses', max: 1 },
        modifiers: [{ kind: 'edit', call: 'roll', param: 'edits', edit: 'dis20', if: { expr: '@against == @holder' } }],
      },
    });
    const sheets = [sheet('а'), sheet('б', [{ effectId: 'уворот', usesLeft: 1 }]), sheet('в')];
    const out = act({ system, compendium: book, clock: null, sheets, die: queue(15, 3), journal: emptyJournal() },
      { actionId: 'приём:1', fromId: 'а', toIds: ['б', 'в'] });
    if (out.kind !== 'done') throw new Error('done expected');
    eq(out.sheets.find(s => s.id === 'б')!.values.хп, undefined, 'против б сработала помеха (15, 3 → 3), промах');
    eq(out.sheets.find(s => s.id === 'в')!.values.хп, 15, 'по в попало (15)');
    deepEq(effectsOf(out.sheets, 'б'), [], 'одноразовый уворот цели сгорел');
  });

  test('предпросмотр (forecastOf) не сжигает заряды исходных листов', () => {
    const system = world();
    const sheets = [sheet('а', [{ effectId: 'удача', usesLeft: 1 }])];
    const forecast = forecastOf({ system, compendium: book, clock: null, sheets }, { actionId: 'приём:0', fromId: 'а', toIds: [] });
    eq(forecast?.edits.includes('Преимущество'), true);
    deepEq(effectsOf(sheets, 'а'), [{ effectId: 'удача', usesLeft: 1 }]);
  });

  test('повторный check по одной цели (retarget) тратит только 1 заряд за один общий бросок', () => {
    const system = world({
      уворот2: {
        label: 'Уворот', activation: 'passive', duration: { kind: 'uses', max: 2 },
        modifiers: [{ kind: 'edit', call: 'roll', param: 'edits', edit: 'dis20', if: { expr: '@against == @holder' } }],
      },
    });
    const sheets = [sheet('а'), sheet('б', [{ effectId: 'уворот2', usesLeft: 2 }])];
    const out = act({ system, compendium: book, clock: null, sheets, die: queue(15, 4, 15, 4), journal: emptyJournal() },
      { actionId: 'приём:3', fromId: 'а', toIds: ['б'] });
    if (out.kind !== 'done') throw new Error('done expected');
    deepEq(effectsOf(out.sheets, 'б'), [{ effectId: 'уворот2', usesLeft: 1 }], 'списался ровно 1 заряд из 2');
  });

  test('два attach эффекта с reapply refresh и разными args в одном Run оба списываются за бросок', () => {
    const system = world({
      плюс_броску: {
        label: 'Плюс к броску',
        activation: 'passive',
        reapply: 'refresh',
        duration: { kind: 'uses', max: 1 },
        params: [{ key: 'сколько', kind: 'number' }],
        modifiers: [{ kind: 'edit', call: 'roll', param: 'bonus', op: 'add', value: { expr: '@сколько' }, if: { expr: '@roller == @holder' } }],
      },
    });
    const out = act({ system, compendium: book, clock: null, sheets: [sheet('а')], die: queue(10), journal: emptyJournal() },
      { actionId: 'приём:4', fromId: 'а', toIds: [] });
    if (out.kind !== 'done') throw new Error('done expected');
    deepEq(effectsOf(out.sheets, 'а'), [], 'оба одноразовых экземпляра с разными args сгорели');
  });

  test('взаимно гасящие правки цели в retarget при чистом броске списывают оба эффекта цели', () => {
    const system = world({
      цель_плюс: {
        label: 'Цель плюс', activation: 'passive', duration: { kind: 'uses', max: 1 },
        modifiers: [{ kind: 'edit', call: 'roll', param: 'edits', edit: 'adv20', if: { expr: '@against == @holder' } }],
      },
      цель_минус: {
        label: 'Цель минус', activation: 'passive', duration: { kind: 'uses', max: 1 },
        modifiers: [{ kind: 'edit', call: 'roll', param: 'edits', edit: 'dis20', if: { expr: '@against == @holder' } }],
      },
    });
    const sheets = [sheet('а'), sheet('б', [{ effectId: 'цель_плюс', usesLeft: 1 }, { effectId: 'цель_минус', usesLeft: 1 }])];
    const out = act({ system, compendium: book, clock: null, sheets, die: queue(15), journal: emptyJournal() },
      { actionId: 'приём:1', fromId: 'а', toIds: ['б'] });
    if (out.kind !== 'done') throw new Error('done expected');
    deepEq(effectsOf(out.sheets, 'б'), [], 'оба погасивших друг друга эффекта цели сгорели');
  });

  test('одноразовая правка сгорает до on: seen и не применяется повторно к вложенному броску', () => {
    const system = world({
      эхо: {
        label: 'Эхо',
        activation: 'passive',
        on: [{
          on: 'seen',
          if: { expr: '@roller == @holder and has(@roll.tags, "атака")' },
          steps: [
            { id: 'вложенный', type: 'roll', die: 'к100', tags: ['магия'], by: { expr: '@holder' } },
            { type: 'apply', target: { expr: '@holder.хп' }, direction: 'set', value: { expr: '@вложенный.total' } },
          ],
        }],
      },
    });
    const sheets = [sheet('а', [{ effectId: 'удача', usesLeft: 1 }, { effectId: 'эхо' }])];
    const out = act({ system, compendium: book, clock: null, sheets, die: queue(73, 82), journal: emptyJournal() },
      { actionId: 'приём:0', fromId: 'а', toIds: [] });
    if (out.kind !== 'done') throw new Error('done expected');
    eq(out.sheets.find(s => s.id === 'а')!.values.хп, 82, 'вложенный бросок без преимущества остался 82, а не перевернулся в 28');
    deepEq(effectsOf(out.sheets, 'а'), [{ effectId: 'эхо' }], 'одноразовая удача сгорела');
  });
});
