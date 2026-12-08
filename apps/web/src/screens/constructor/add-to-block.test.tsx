// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { useWorld, emptySystem } from '../../store/world.ts';
import { pickCombo } from '../../testing/cards.ts';
import { BlockPanel } from './block-panel.tsx';
import { useAddition } from './add-to-block.tsx';
import { fieldsOf, tableColumnsOf } from '@vtt/engine';
import type { System } from '@vtt/schema';

function Panel({ name }: { name: string }) {
  const system = useWorld(s => s.system);
  return <BlockPanel name={name} system={system} />;
}

const world = (): System => ({
  ...emptySystem(),
  tables: {
    лист: { shape: 'single', columns: [{ key: 'hp', label: 'Хиты', kind: 'number' }] },
    навыки: {
      label: 'Навыки', owner: 'sheet',
      columns: [{ key: 'bonus', label: 'Бонус', kind: 'number' }],
      rows: [{ value: 'воля', label: 'Воля' }, { value: 'сила', label: 'Сила' }],
    },
    классы: { label: 'Классы', key: 'word', rows: [{ value: 'воин' }, { value: 'маг' }] },
    расы: { label: 'Расы', key: 'word', rows: [{ value: 'эльф' }] },
  },
  blocks: [{ key: 'Бой', parts: [{ table: 'лист', columns: ['hp'] }] }],
} as System);

const snapshot = () => JSON.stringify(useWorld.getState().system);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const openMenu = (item: RegExp) => {
  fireEvent.click(button(/^\+ в блок/));
  fireEvent.click(button(item));
};
const tablesNow = () => Object.entries(useWorld.getState().system.tables ?? {}).filter(([, table]) => table.shape !== 'single' && table.owner === 'sheet');

describe('«+ в блок»: четыре пути, новое — черновиком', () => {
  beforeEach(() => {
    useAddition.getState().clear();
    useWorld.setState(state => ({ ...state, system: world(), activeBlock: null, activeFieldTag: null, activeSheetTable: null }));
  });
  afterEach(() => { cleanup(); });

  it('в меню четыре пункта с подсказками; у готовых таблиц подсказка называет таблицы системы', () => {
    render(<Panel name="Бой" />);
    fireEvent.click(button(/^\+ в блок/));
    expect(button(/^Новое поле/).textContent).toContain('хиты, имя, уровень');
    expect(button(/^Новая таблица/).textContent).toContain('навыки, ресурсы');
    expect(button(/^Поля из готовой таблицы/).textContent).toContain('Навыки, Классы, Расы');
    expect(button(/^Из образцов/).textContent).toContain('готовый кусок другой системы');
  });

  it('черновик таблицы без «Завести» не меняет систему; «Отмена» — тоже', () => {
    const before = snapshot();
    render(<Panel name="Бой" />);
    openMenu(/^Новая таблица/);
    expect(screen.getByText('новая таблица — ещё не создана')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('как зовётся таблица'), { target: { value: 'Приёмы' } });
    expect(snapshot()).toBe(before);
    fireEvent.click(button('Отмена'));
    expect(screen.queryByText('новая таблица — ещё не создана')).toBeNull();
    expect(snapshot()).toBe(before);
  });

  it('«Завести» выключена, пока название пустое; Enter в названии заводит', () => {
    render(<Panel name="Бой" />);
    openMenu(/^Новое поле/);
    expect((button('Завести') as HTMLButtonElement).disabled).toBe(true);
    const name = screen.getByPlaceholderText('как зовётся поле');
    expect(document.activeElement).toBe(name);
    fireEvent.change(name, { target: { value: 'Ки' } });
    expect((button('Завести') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(fieldsOf(useWorld.getState().system).map(f => f.label)).toContain('Ки');
  });

  it('«Завести» заводит таблицу с названием и ключом из названия, колонками из фишек, кладёт её в блок и открывает редактор', () => {
    render(<Panel name="Бой" />);
    openMenu(/^Новая таблица/);
    fireEvent.change(screen.getByPlaceholderText('как зовётся таблица'), { target: { value: 'Приёмы' } });
    const column = screen.getByPlaceholderText('колонка');
    fireEvent.change(column, { target: { value: 'Приём' } });
    fireEvent.keyDown(column, { key: 'Enter' });
    fireEvent.change(column, { target: { value: 'Осталось' } });
    fireEvent.click(button('+ колонка'));
    fireEvent.click(button('Завести'));
    const [key, table] = tablesNow().find(([, one]) => one.label === 'Приёмы')!;
    expect(key).toBe('priemy');
    expect(table.owner).toBe('sheet');
    expect((table.columns ?? []).map(c => c.label)).toEqual(['Приём', 'Осталось']);
    expect(useWorld.getState().system.blocks![0]!.parts.map(p => p.table)).toEqual(['лист', key]);
    expect(useWorld.getState().activeSheetTable).toBe(key);
  });

  it('таблица без колонок получает обычную колонку «Значение», как раньше', () => {
    render(<Panel name="Бой" />);
    openMenu(/^Новая таблица/);
    fireEvent.change(screen.getByPlaceholderText('как зовётся таблица'), { target: { value: 'Ресурсы' } });
    fireEvent.click(button('Завести'));
    const [, table] = tablesNow().find(([, one]) => one.label === 'Ресурсы')!;
    expect((table.columns ?? []).map(c => c.label)).toEqual(['Значение']);
  });

  it('черновик поля заводит поле с выбранным видом и названием, ставит в блок', () => {
    render(<Panel name="Бой" />);
    openMenu(/^Новое поле/);
    fireEvent.change(screen.getByPlaceholderText('как зовётся поле'), { target: { value: 'Заметка бойца' } });
    pickCombo(screen.getByLabelText('Что в нём'), 'note');
    fireEvent.click(button('Завести'));
    const field = fieldsOf(useWorld.getState().system).find(f => f.label === 'Заметка бойца')!;
    expect(field.tag).toBe('zametka_boyca');
    expect(tableColumnsOf(useWorld.getState().system, useWorld.getState().system.tables?.[field.home]).find(c => c.key === field.tag)?.kind).toBe('note');
    expect(field.group).toBe('Бой');
    expect(useWorld.getState().activeFieldTag).toBe(field.tag);
  });

  it('закрытие окна блока убирает черновик', () => {
    render(<Panel name="Бой" />);
    openMenu(/^Новое поле/);
    expect(useAddition.getState().draft).toBe('field');
    fireEvent.click(button('Готово'));
    expect(useAddition.getState().draft).toBeNull();
  });

  it('список готовых таблиц делится на «Таблицы листа» и справочники, ищется по названию; таблицы этого блока в нём нет', () => {
    render(<Panel name="Бой" />);
    openMenu(/^Поля из готовой таблицы/);
    expect(screen.getByText('Таблицы листа')).toBeTruthy();
    expect(screen.getByText(/^Справочники/)).toBeTruthy();
    const rows = () => [...document.querySelectorAll('.add-tables__row')].map(row => row.querySelector('.add-tables__name')!.textContent);
    expect(rows()).toEqual(['Навыки', 'Классы', 'Расы']);
    expect(document.querySelector('.add-tables__row')!.textContent).toContain('2 строки');
    fireEvent.change(screen.getByPlaceholderText('найти таблицу'), { target: { value: 'кла' } });
    expect(rows()).toEqual(['Классы']);
    expect(screen.queryByText('Таблицы листа')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('найти таблицу'), { target: { value: 'нет такой' } });
    expect(rows()).toEqual([]);
    expect(screen.getByText('Ничего не нашлось')).toBeTruthy();
  });

  it('таблица листа из списка встаёт в блок сразу, справочник — после вопроса', () => {
    render(<Panel name="Бой" />);
    openMenu(/^Поля из готовой таблицы/);
    fireEvent.click(button(/^Навыки/));
    expect(useWorld.getState().system.blocks![0]!.parts.map(p => p.table)).toEqual(['лист', 'навыки']);
    openMenu(/^Поля из готовой таблицы/);
    fireEvent.click(button(/^Классы/));
    expect(useWorld.getState().system.blocks![0]!.parts.map(p => p.table)).toEqual(['лист', 'навыки']);
    fireEvent.click(button('Да, своими у каждого листа'));
    expect(useWorld.getState().system.tables!.классы!.owner).toBe('sheet');
    expect(useWorld.getState().system.blocks![0]!.parts.map(p => p.table)).toEqual(['лист', 'навыки', 'классы']);
  });
});
