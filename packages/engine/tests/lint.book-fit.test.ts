import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { lintCompendium } from '../src/model/lint.ts';
import { flattenSystem } from '../src/model/inherit.ts';
import type { Compendium, System } from '../src/model/types.ts';

const FIT = /не заполнено|для свойства, которого в правилах нет/;

const system = (): System => ({
  effects: {
    burn: {
      label: 'Ожог', activation: 'manual',
      params: [{ key: 'power', label: 'Сила', kind: 'number' }],
      steps: [],
    },
  },
  tables: {
    weapon: {
      shape: 'book', use: 'item', label: 'Оружие',
      columns: [
        { key: 'damage', label: 'Урон', kind: 'number' },
        { key: 'weight', label: 'Вес', kind: 'number' },
        { key: 'heavy', label: 'Тяжёлое', kind: 'number', expr: { expr: '1' } },
      ],
      bindings: [{ label: 'Жечь', effect: 'burn', args: { power: { expr: '@damage' } } }],
    },
  },
} as unknown as System);

const book = (cells: Record<string, unknown>): Compendium => ({
  records: [{ id: 'sword', table: 'weapon', label: 'Меч', cells }],
} as unknown as Compendium);

const fit = (rules: System, records: Compendium) =>
  lintCompendium(flattenSystem(rules), records).filter(problem => FIT.test(problem.text)).map(problem => `${problem.level}: ${problem.text}`);

describe('«Проблемы» книги: подходит ли запись к правилам', () => {
  it('заполненная запись — без находок', () => {
    expect(fit(system(), book({ damage: 5, weight: 3 }))).toEqual([]);
  });

  it('пустая клетка, которую кнопка передаёт в обязательный вход, — ошибка с подписью свойства', () => {
    expect(fit(system(), book({ weight: 3 }))).toEqual(['error: не заполнено «Урон»']);
    expect(fit(system(), book({ damage: '', weight: 3 }))).toEqual(['error: не заполнено «Урон»']);
  });

  it('свойство, которое считается само, заполнять не нужно', () => {
    const rules = system();
    (rules.tables!.weapon as { bindings: unknown[] }).bindings = [{ label: 'Жечь', effect: 'burn', args: { power: { expr: '@heavy' } } }];
    expect(fit(rules, book({ weight: 3 }))).toEqual([]);
  });

  it('кнопку с условием, которого у записи нет, свойство не требует', () => {
    const rules = system();
    (rules.tables!.weapon as { bindings: unknown[] }).bindings = [{ label: 'Жечь', effect: 'burn', args: { power: { expr: '@damage' } }, if: { expr: 'not(empty(@damage))' } }];
    expect(fit(rules, book({ weight: 3 }))).toEqual([]);
    (rules.tables!.weapon as { bindings: unknown[] }).bindings = [{ label: 'Жечь', effect: 'burn', args: { power: { expr: '@damage' } }, if: { expr: 'not(empty(@weight))' } }];
    expect(fit(rules, book({ weight: 3 }))).toEqual(['error: не заполнено «Урон»']);
  });

  it('у правил убрали колонку — значение записи для неё предупреждением, ключом', () => {
    const rules = system();
    const table = rules.tables!.weapon as { columns: { key: string }[] };
    table.columns = table.columns.filter(column => column.key !== 'weight');
    expect(fit(rules, book({ damage: 5, weight: 3 }))).toEqual(['warn: есть значение «weight» для свойства, которого в правилах нет']);
  });

  it('образцы, полные и лёгкие, этих находок не дают', () => {
    const dir = new URL('../../../samples/', import.meta.url);
    for (const file of readdirSync(dir).filter(name => name.endsWith('.world.json'))) {
      const world = JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as { system: System; compendium: Compendium };
      expect(fit(world.system, world.compendium), file).toEqual([]);
    }
  }, 120_000);
});
