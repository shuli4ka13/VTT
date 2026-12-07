import { describe, it, expect } from 'vitest';
import { newPart, homesOf, moveBlockTo, moveColumnTo, moveFieldIn, setPhone, phoneApplies, setMinor, dropMinor, neighbourOf, stepBlock, rowGroups } from './block-panel.tsx';
import { fieldsByBlock } from '@vtt/engine';
import type { System } from '@vtt/schema';

const system = (): System => ({
  id: 'x', name: 'x', effects: {},
  tables: { лист: { shape: 'single', columns: [
    { key: 'хиты', label: 'Хиты', kind: 'number' }, { key: 'кд', label: 'КД', kind: 'number' }, { key: 'опыт', label: 'Опыт', kind: 'number' },
  ] } },
  blocks: [{ key: 'Здоровье', parts: [{ table: 'лист', columns: ['хиты', 'кд'] }] }, { key: 'Шапка', parts: [{ table: 'лист', columns: ['хиты'] }] }],
} as unknown as System);

describe('одно поле — в нескольких блоках', () => {
  it('новые поля из таблицы — те, что ещё ни в одном блоке', () => {
    expect(newPart(system(), 'лист')).toEqual({ table: 'лист', columns: ['опыт'] });
  });

  it('хиты и в «Здоровье», и в «Шапке»: лист показывает их в обоих блоках', () => {
    const s = system();
    expect(homesOf(s, 'лист', 'хиты')).toEqual(['Здоровье', 'Шапка']);
    const blocks = fieldsByBlock(s);
    expect(blocks.map(([name, fields]) => [name, fields.map(f => f.tag)])).toEqual([
      ['Здоровье', ['хиты', 'кд']],
      ['Шапка', ['хиты']],
      ['Без блока', ['опыт']],
    ]);
  });
});

describe('порядок на листе — перетаскиванием', () => {
  const blocks = () => ({ tables: {}, effects: {}, blocks: [
    { key: 'А', parts: [] }, { key: 'Б', parts: [] }, { key: 'В', parts: [] }, { key: 'В1', parent: 'В', parts: [] },
  ] } as unknown as System);

  it('блок встаёт перед или после того, на который его бросили', () => {
    const s = blocks();
    moveBlockTo(s, 'В', 'А', false);
    expect(s.blocks!.map(b => b.key)).toEqual(['В', 'А', 'Б', 'В1']);
    moveBlockTo(s, 'В', 'Б', true);
    expect(s.blocks!.map(b => b.key)).toEqual(['А', 'Б', 'В', 'В1']);
  });

  it('брошенный рядом с вложенным блоком становится его соседом внутри, а в собственного потомка — не бросается', () => {
    const s = blocks();
    moveBlockTo(s, 'А', 'В1', false);
    expect(s.blocks!.find(b => b.key === 'А')!.parent).toBe('В');
    const before = s.blocks!.map(b => `${b.key}:${b.parent ?? ''}`);
    moveBlockTo(s, 'В', 'В1', true);
    expect(s.blocks!.map(b => `${b.key}:${b.parent ?? ''}`)).toEqual(before);
  });

  it('колонка в блоке встаёт на место той, на которую её бросили; порядок пишется в раскладку', () => {
    const part = { table: 'лист' } as { table: string; columns?: string[] };
    moveColumnTo(part, ['хиты', 'кд', 'скорость'], 'скорость', 'хиты', false);
    expect(part.columns).toEqual(['скорость', 'хиты', 'кд']);
    moveColumnTo(part, ['хиты', 'кд', 'скорость'], 'скорость', 'кд', true);
    expect(part.columns).toEqual(['хиты', 'кд', 'скорость']);
  });
});

describe('телефон и порядок кнопками', () => {
  const sys = () => ({ tables: {}, effects: {}, pages: [{ key: 'Шапка', top: true }, { key: 'Бой' }, { key: 'Вещи' }], blocks: [
    { key: 'Имя', page: 'Шапка', parts: [] },
    { key: 'А', page: 'Бой', parts: [] }, { key: 'Б', page: 'Бой', parts: [] }, { key: 'Б1', parent: 'Б', parts: [] }, { key: 'В', page: 'Бой', parts: [] },
    { key: 'Г', page: 'Вещи', parts: [] },
  ] } as unknown as System);

  it('«На телефоне» пишет свёрнуто/скрыто, «показать» снимает ключ; к шапке и вложенным не относится', () => {
    const s = sys();
    setPhone(s, 'А', 'fold');
    expect(s.blocks!.find(b => b.key === 'А')!.phone).toBe('fold');
    setPhone(s, 'А', 'hide');
    expect(s.blocks!.find(b => b.key === 'А')!.phone).toBe('hide');
    setPhone(s, 'А', '');
    expect('phone' in s.blocks!.find(b => b.key === 'А')!).toBe(false);
    expect(phoneApplies(s, 'А')).toBe(true);
    expect(phoneApplies(s, 'Имя')).toBe(false);
    expect(phoneApplies(s, 'Б1')).toBe(false);
  });

  it('отметка колонки пишет и снимает minor; пустой список снимает ключ', () => {
    const part = { table: 'т', columns: ['a', 'b', 'c'] };
    setMinor(part, 'b', true);
    setMinor(part, 'c', true);
    expect((part as { minor?: string[] }).minor).toEqual(['b', 'c']);
    setMinor(part, 'b', false);
    setMinor(part, 'c', false);
    expect('minor' in part).toBe(false);
  });

  it('убранная колонка уходит и из minor; если не осталось обычных колонок — minor снимается', () => {
    const part = { table: 'т', minor: ['b', 'c'] };
    dropMinor(part, ['a', 'b', 'c']);
    expect(part.minor).toEqual(['b', 'c']);
    dropMinor(part, ['b', 'c']);
    expect('minor' in part).toBe(false);
    const other = { table: 'т', minor: ['b', 'c'] };
    dropMinor(other, ['a', 'b']);
    expect(other.minor).toEqual(['b']);
  });

  it('«выше» и «ниже» — сосед того же уровня и страницы; на краях соседа нет', () => {
    const s = sys();
    expect(neighbourOf(s, 'А', -1)).toBeUndefined();
    expect(neighbourOf(s, 'А', 1)).toBe('Б');
    expect(neighbourOf(s, 'В', 1)).toBeUndefined();
    expect(neighbourOf(s, 'В', -1)).toBe('Б');
    expect(neighbourOf(s, 'Г', 1)).toBeUndefined();
    stepBlock(s, 'А', 1);
    expect(s.blocks!.map(b => b.key)).toEqual(['Имя', 'Б', 'Б1', 'А', 'В', 'Г']);
    stepBlock(s, 'В', -1);
    expect(s.blocks!.filter(b => b.page === 'Бой').map(b => b.key)).toEqual(['Б', 'В', 'А']);
  });
});

describe('группы строк таблицы', () => {
  it('строки собираются по колонке-выбору: название группы — подпись строки справочника', () => {
    const system = {
      tables: {
        abilities: { shape: 'rows', key: 'word', columns: [], rows: [{ value: 'sila', label: 'Сила' }, { value: 'lovkost', label: 'Ловкость' }] },
        skills: {
          owner: 'sheet', key: 'word', label: 'Навыки',
          columns: [{ key: 'ability', label: 'Характеристика', kind: 'choice', from: 'abilities' }],
          rows: [
            { value: 'a', label: 'А', cells: { ability: 'sila' } },
            { value: 'b', label: 'Б', cells: { ability: 'sila' } },
            { value: 'c', label: 'В', cells: { ability: 'lovkost' } },
          ],
        },
      },
    } as unknown as System;
    expect(rowGroups(system, 'skills')).toEqual([{ title: 'Сила', keys: ['a', 'b'] }, { title: 'Ловкость', keys: ['c'] }]);
  });
});

describe('поле тянут внутри блока на листе', () => {
  it('«КД» встаёт перед «Хитами» только в своём блоке, лист показывает новый порядок', () => {
    const s = system();
    moveFieldIn(s, 'Здоровье', 'лист', 'кд', 'хиты', false);
    expect(s.blocks![0]!.parts[0]!.columns).toEqual(['кд', 'хиты']);
    expect(s.blocks![1]!.parts[0]!.columns).toEqual(['хиты']);
    expect(fieldsByBlock(s)[0]![1].map(f => f.tag)).toEqual(['кд', 'хиты']);
  });

  it('блок без списка колонок получает весь список таблицы в новом порядке', () => {
    const s = system();
    s.blocks = [{ key: 'Всё', parts: [{ table: 'лист' }] }] as never;
    moveFieldIn(s, 'Всё', 'лист', 'опыт', 'хиты', false);
    expect(s.blocks![0]!.parts[0]!.columns).toEqual(['опыт', 'хиты', 'кд']);
  });
});
