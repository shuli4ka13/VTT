import { describe, it, expect } from 'vitest';
import { perform } from '../src/core/perform.ts';
import { authorize } from '../src/core/authorize.ts';
import { flattenSystem } from '../src/model/inherit.ts';
import { deserializeSheet, serializeSheet } from '../src/model/serialize.ts';
import type { Room } from '../src/core/authorize.ts';
import type { System, Sheet, Compendium } from '../src/model/types.ts';

const system = flattenSystem({
  id: 'с', name: 'с', tags: {},
  constants: { к20: { label: 'к20', kind: 'die', dice: [{ sides: 20 }] } },
  tables: {
    лист: { shape: 'single', owner: 'sheet', columns: [{ key: 'ловк', label: 'Ловкость', kind: 'number', default: 0 }, { key: 'хиты', label: 'Хиты', kind: 'number', default: 10 }, { key: 'хиты_макс', label: 'Хиты макс', kind: 'number', default: 10 }] },
    ступени: { shape: 'rows', columns: [{ key: 'от', label: 'От', kind: 'number' }, { key: 'state', label: 'Состояние', kind: 'text' }], rows: [{ key: 'пал', label: 'пал', cells: { от: 0, state: 'пал' } }] },
  },
  health: { value: 'хиты', max: 'хиты_макс', steps: { table: 'ступени', from: 'от', state: 'state' } },
  initiative: { die: 'к20', bonus: { expr: '@ловк' } },
  effects: {
    лежит: { label: 'Лежит', activation: 'passive', duration: { kind: 'permanent' } },
    шок: { label: 'Шок', activation: 'passive', duration: { kind: 'rounds', max: 3 } },
    уклон: { label: 'Уклонение', activation: 'passive', duration: { kind: 'turns', max: 1, ends: 'turn-start' } },
    метка: { label: 'Метка', activation: 'passive', reapply: 'stack' },
    пал: { label: 'Пал', activation: 'passive' },
    якорь: { label: 'Якорь', activation: 'passive' },
    держимое: { label: 'Держимое', activation: 'passive', reapply: 'refresh', bond: { effect: 'якорь', by: 'кто' }, params: [{ key: 'кто', kind: 'sheet' }] },
  },
} as unknown as System);
const book = { records: [] } as unknown as Compendium;
const sheet = (id: string, name: string, ловк = 0, effects: Sheet['effects'] = []): Sheet =>
  ({ id, systemId: 'с', name, values: { ловк }, has: [], effects }) as unknown as Sheet;

let n = 0;
const run = (sheets: Sheet[], clock: unknown, op: unknown) => {
  const out = perform({ system, compendium: book, clock: clock as never, sheets, die: () => 10, newId: () => `э${++n}` }, op as never);
  if (out.kind !== 'done') throw new Error(out.kind);
  return out;
};
const idle = { round: 0, order: [], active: null };
const put = (sheetId: string, id: string, lasts?: unknown) => ({ op: 'belonging', sheetId, list: 'effects', id, on: true, ...(lasts === undefined ? {} : { lasts }) });
const worn = (sheets: readonly Sheet[], id: string) => sheets.find(one => one.id === id)!.effects;
const fight = () => run([sheet('а', 'Арен', 3), sheet('б', 'Бора', 1), sheet('в', 'Вера', 0)], idle, { op: 'turn', turn: 'start', order: ['а', 'б'] });

describe('срок при наложении рукой', () => {
  it('без срока — как в правилах эффекта', () => {
    const start = fight();
    const out = run(start.sheets, start.clock, put('б', 'шок'));
    expect(worn(out.sheets, 'б')).toEqual([{ effectId: 'шок', until: 4 }]);
  });

  it('«пока не снимут» сильнее срока эффекта', () => {
    const start = fight();
    const out = run(start.sheets, start.clock, put('б', 'шок', 'forever'));
    expect(worn(out.sheets, 'б')).toEqual([{ effectId: 'шок' }]);
    const later = run(out.sheets, out.clock, { op: 'turn', turn: 'stop' });
    expect(worn(later.sheets, 'б')).toEqual([{ effectId: 'шок' }]);
  });

  it('раунды: спадает в начале раунда, на котором срок вышел', () => {
    const start = fight();
    const out = run(start.sheets, start.clock, put('б', 'лежит', { rounds: 1 }));
    expect(worn(out.sheets, 'б')).toEqual([{ effectId: 'лежит', until: 2 }]);
    const second = run(out.sheets, out.clock, { op: 'turn', turn: 'next' });
    expect(worn(second.sheets, 'б')).toHaveLength(1);
    const round = run(second.sheets, second.clock, { op: 'turn', turn: 'next' });
    expect(round.clock).toMatchObject({ round: 2 });
    expect(worn(round.sheets, 'б')).toEqual([]);
  });

  it('раунды считаются и у листа вне порядка хода', () => {
    const start = fight();
    const out = run(start.sheets, start.clock, put('в', 'лежит', { rounds: 1 }));
    const second = run(out.sheets, out.clock, { op: 'turn', turn: 'next' });
    const round = run(second.sheets, second.clock, { op: 'turn', turn: 'next' });
    expect(worn(round.sheets, 'в')).toEqual([]);
  });

  it('«до конца хода» — конец хода носителя, даже если эффект сам кончается в начале хода', () => {
    const start = fight();
    const out = run(start.sheets, start.clock, put('б', 'уклон', 'turn'));
    expect(worn(out.sheets, 'б')).toEqual([{ effectId: 'уклон', turnsLeft: 1, ends: 'turn-end' }]);
    const second = run(out.sheets, out.clock, { op: 'turn', turn: 'next' });
    expect(second.clock).toMatchObject({ active: 'б' });
    expect(worn(second.sheets, 'б')).toHaveLength(1);
    const round = run(second.sheets, second.clock, { op: 'turn', turn: 'next' });
    expect(worn(round.sheets, 'б')).toEqual([]);
  });

  it('тот же эффект по правилам кончается в начале своего хода', () => {
    const start = fight();
    const out = run(start.sheets, start.clock, put('б', 'уклон'));
    const second = run(out.sheets, out.clock, { op: 'turn', turn: 'next' });
    expect(worn(second.sheets, 'б')).toEqual([]);
  });

  it('вне боя и у листа вне порядка хода срок не посчитать — отказ', () => {
    expect(() => run([sheet('а', 'Арен')], idle, put('а', 'лежит', 'turn'))).toThrow('вне боя срок не считается');
    expect(() => run([sheet('а', 'Арен')], idle, put('а', 'лежит', { rounds: 2 }))).toThrow('вне боя срок не считается');
    const start = fight();
    expect(() => run(start.sheets, start.clock, put('в', 'лежит', 'turn'))).toThrow('не в порядке хода');
    expect(run([sheet('а', 'Арен')], idle, put('а', 'лежит', 'forever')).sheets[0]!.effects).toEqual([{ effectId: 'лежит' }]);
  });

  it('уже висит — новый срок заменяет прежний, остальное в записи остаётся', () => {
    const start = fight();
    const had = start.sheets.map(one => (one.id === 'б' ? { ...one, effects: [{ effectId: 'лежит', args: { кто: 'а' }, until: 9 }] } as Sheet : one));
    const turn = run(had, start.clock, put('б', 'лежит', 'turn'));
    expect(worn(turn.sheets, 'б')).toEqual([{ effectId: 'лежит', args: { кто: 'а' }, turnsLeft: 1, ends: 'turn-end' }]);
    const forever = run(turn.sheets, turn.clock, put('б', 'лежит', 'forever'));
    expect(worn(forever.sheets, 'б')).toEqual([{ effectId: 'лежит', args: { кто: 'а' } }]);
    const same = run(forever.sheets, forever.clock, put('б', 'лежит'));
    expect(worn(same.sheets, 'б')).toEqual([{ effectId: 'лежит', args: { кто: 'а' } }]);
  });

  it('у листа группы срок не считается — отказ; «пока не снимут» можно', () => {
    const group = sheet('отряд', 'Отряд');
    const start = run([sheet('а', 'Арен', 3), { ...sheet('б', 'Бора', 1), group: 'отряд' } as Sheet, group], idle, { op: 'turn', turn: 'start', order: ['а', 'б'] });
    expect(() => run(start.sheets, start.clock, put('отряд', 'лежит', { rounds: 2 }))).toThrow('у листа группы срок не считается');
    expect(worn(run(start.sheets, start.clock, put('отряд', 'лежит', 'forever')).sheets, 'отряд')).toEqual([{ effectId: 'лежит' }]);
  });

  it('запись с краем хода проходит сторож листа и возвращается той же', () => {
    const start = fight();
    const out = run(start.sheets, start.clock, put('б', 'лежит', 'turn'));
    const bora = out.sheets.find(one => one.id === 'б')!;
    expect(deserializeSheet(serializeSheet(bora))).toEqual(bora);
  });
});

describe('снятие одного из нескольких', () => {
  it('с номером снимается один, без номера — все', () => {
    const one = run([sheet('а', 'Арен')], idle, put('а', 'метка'));
    const two = run(one.sheets, idle, put('а', 'метка'));
    const [first, second] = worn(two.sheets, 'а');
    expect(first!.inst).not.toBe(second!.inst);
    const less = run(two.sheets, idle, { op: 'belonging', sheetId: 'а', list: 'effects', id: 'метка', on: false, inst: first!.inst });
    expect(worn(less.sheets, 'а')).toEqual([second]);
    expect(() => run(less.sheets, idle, { op: 'belonging', sheetId: 'а', list: 'effects', id: 'метка', on: false, inst: 'нет' })).toThrow('на листе нет такого');
    const none = run(two.sheets, idle, { op: 'belonging', sheetId: 'а', list: 'effects', id: 'метка', on: false });
    expect(worn(none.sheets, 'а')).toEqual([]);
  });
});

describe('кто ставит состояния', () => {
  const held = sheet('враг', 'Враг', 0, [{ effectId: 'шок', bond: { sheet: 'мирра', effect: 'якорь' } }, { effectId: 'лежит' }] as never);
  const base: Room = {
    system,
    sheets: [sheet('арвен', 'Арвен'), sheet('мирра', 'Мирра'), held, sheet('тень', 'Тень'), sheet('запас', 'Запас'), sheet('desk', 'Стол')],
    members: [
      { userId: 'ведущий', role: 'gm', sheetId: null },
      { userId: 'игрок-а', role: 'player', sheetId: 'арвен' },
      { userId: 'игрок-м', role: 'player', sheetId: 'мирра' },
    ],
    clock: null,
  };
  const want = (sheetId: string, id: string, on = true, inst?: string) =>
    ({ kind: 'world' as const, op: { op: 'belonging' as const, sheetId, list: 'effects' as const, id, on, ...(inst ? { inst } : {}) } });

  it('не записано — игрок на своём листе, как прежде', () => {
    expect(authorize(base, 'игрок-а', want('арвен', 'лежит'))).toBeNull();
    expect(authorize(base, 'игрок-а', want('мирра', 'лежит'))).toMatch(/чужой лист/);
    expect(authorize(base, 'ведущий', want('враг', 'лежит'))).toBeNull();
  });

  it('«ведущий» — игроку отказ и на своём листе; вещи идут прежним путём; лист без стола — свой', () => {
    const room = { ...base, states: 'gm' as const };
    expect(authorize(room, 'игрок-а', want('арвен', 'лежит'))).toMatch(/ставит и снимает ведущий/);
    expect(authorize(room, 'игрок-а', want('арвен', 'лежит', false))).toMatch(/ставит и снимает ведущий/);
    expect(authorize(room, 'ведущий', want('арвен', 'лежит'))).toBeNull();
    expect(authorize(room, 'игрок-а', { kind: 'world', op: { op: 'belonging', sheetId: 'арвен', list: 'has', id: 'меч', on: true } })).toBeNull();
    expect(authorize({ ...room, solo: true }, 'игрок-а', want('арвен', 'лежит'))).toBeNull();
  });

  it('«на любого» — чужая фишка можно, стол нельзя; ступень здоровья и привязанное — только ведущий', () => {
    const room = { ...base, states: 'any' as const };
    expect(authorize(room, 'игрок-а', want('враг', 'лежит'))).toBeNull();
    expect(authorize(room, 'игрок-а', want('враг', 'лежит', false))).toBeNull();
    expect(authorize(room, 'игрок-а', want('арвен', 'пал'))).toBeNull();
    expect(authorize(room, 'игрок-а', want('desk', 'лежит'))).toMatch(/стола и группы/);
    expect(authorize(room, 'игрок-а', want('враг', 'пал'))).toMatch(/ступени здоровья/);
    expect(authorize(room, 'игрок-а', want('враг', 'шок', false))).toMatch(/держится привязкой/);
    expect(authorize(room, 'игрок-а', want('враг', 'шок'))).toMatch(/держится привязкой/);
    expect(authorize(room, 'игрок-а', want('мирра', 'якорь', false))).toMatch(/привязку к якорю/);
    expect(authorize(room, 'игрок-а', want('мирра', 'якорь'))).toMatch(/привязку к якорю/);
    expect(authorize(room, 'игрок-м', want('мирра', 'якорь', false))).toBeNull();
    expect(authorize(room, 'ведущий', want('враг', 'шок', false))).toBeNull();
    expect(authorize(room, 'игрок-а', want('нет', 'лежит'))).toMatch(/нет листа/);
  });

  it('«на любого» при собранной сцене — скрытого и запасного листа нет', () => {
    const scene = { cast: [{ sheet: 'арвен', as: 'pc' as const }, { sheet: 'враг', as: 'foe' as const }, { sheet: 'тень', as: 'foe' as const, hidden: true }] };
    const room = { ...base, states: 'any' as const, scene };
    expect(authorize(room, 'игрок-а', want('враг', 'лежит'))).toBeNull();
    expect(authorize(room, 'игрок-а', want('тень', 'лежит'))).toMatch(/нет листа/);
    expect(authorize(room, 'игрок-а', want('запас', 'лежит'))).toMatch(/нет листа/);
    expect(authorize(room, 'игрок-а', want('мирра', 'лежит'))).toBeNull();
    expect(authorize({ ...room, states: 'self' as const }, 'игрок-а', want('враг', 'лежит'))).toMatch(/играет ведущий/);
  });
});
