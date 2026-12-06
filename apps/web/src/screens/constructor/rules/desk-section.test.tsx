// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { cloneElement } from 'react';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { DeskSection } from './desk-section.tsx';
import { TableColumnCard } from './tables-section.tsx';
import { pickCombo } from '../../../testing/cards.ts';
import { useWorld, emptySystem } from '../../../store/world.ts';
import { lintSystem } from '@vtt/engine';
import type { System, TableColumn } from '@vtt/schema';

const base = (): System => ({
  ...emptySystem(),
  health: { value: 'hp', max: 'hp_max', steps: { table: 'steps', from: 'from' } },
  tables: {
    лист: { shape: 'single', owner: 'sheet', label: 'Лист', columns: [{ key: 'hp', label: 'Хиты', kind: 'number' }, { key: 'hp_max', label: 'Предел', kind: 'number' }] },
    steps: {
      label: 'Ступени', key: 'word',
      columns: [{ key: 'from', label: 'От', kind: 'number' }],
      rows: [{ value: 'whole', label: 'цел', cells: { from: 100 } }, { value: 'hurt', label: 'ранен', cells: { from: 50 } }],
    },
  },
  blocks: [{ key: 'Основа', parts: [{ table: 'лист' }] }],
} as unknown as System);

function Live() {
  const system = useWorld(state => state.system);
  const editSystem = useWorld(state => state.editSystem);
  return <DeskSection system={system} editSystem={editSystem} />;
}

const now = () => useWorld.getState().system;

const segment = (name: string, text: string) => fireEvent.click(within(screen.getByRole('group', { name })).getByRole('button', { name: text }));

describe('правила: стол', () => {
  beforeEach(() => { useWorld.setState(state => ({ ...state, system: base(), compendium: { records: [] } })); });
  afterEach(cleanup);

  it('выбор пишет умолчание системы, значение по умолчанию движка снимает ключ, пустой набор убирает tableRules', () => {
    render(<Live />);
    pickCombo(screen.getByLabelText('Не хватает платы'), 'strict');
    expect(now().tableRules).toEqual({ payment: 'strict' });
    segment('Броски ведущего', 'втайне');
    expect(now().tableRules).toEqual({ payment: 'strict', secret: true });
    pickCombo(screen.getByLabelText('Не хватает платы'), 'ask');
    segment('Броски ведущего', 'открыто');
    expect(now().tableRules).toBeUndefined();
  });

  it('пункт, равный умолчанию, помечен «по умолчанию»', () => {
    render(<Live />);
    expect((screen.getByLabelText('Не хватает платы') as HTMLInputElement).value).toBe('спросить стол — по умолчанию');
  });

  it('облик по здоровью — свободный ввод подписи на ступень; пустая подпись снимает', () => {
    render(<Live />);
    const inputs = screen.getAllByPlaceholderText('подпись облика') as HTMLInputElement[];
    expect(inputs).toHaveLength(2);
    fireEvent.change(inputs[1]!, { target: { value: 'Раненый' } });
    fireEvent.blur(inputs[1]!);
    expect(now().tableRules).toEqual({ looks: { hurt: 'Раненый' } });
    expect(lintSystem(now()).filter(problem => problem.level === 'error' && /облик/.test(problem.text))).toEqual([]);
    const again = screen.getAllByPlaceholderText('подпись облика') as HTMLInputElement[];
    fireEvent.change(again[1]!, { target: { value: '' } });
    fireEvent.blur(again[1]!);
    expect(now().tableRules).toBeUndefined();
  });

  it('системе без ступеней и без записанных подписей раздела обликов нет', () => {
    useWorld.setState(state => ({ ...state, system: { ...base(), health: undefined } as unknown as System }));
    render(<Live />);
    expect(screen.queryByText('Облик по здоровью')).toBeNull();
  });

  it('подпись облика ушедшей ступени видна строкой «ступени больше нет», без ключа; «убрать» снимает её и ошибку', () => {
    useWorld.setState(state => ({ ...state, system: { ...base(), health: undefined, tableRules: { payment: 'trust', looks: { hurt: 'Раненый' } } } as unknown as System }));
    render(<Live />);
    expect(screen.getByText('Облик по здоровью')).toBeTruthy();
    expect(screen.getByText('ступени больше нет')).toBeTruthy();
    expect(screen.getByText('Раненый')).toBeTruthy();
    expect(document.body.textContent).not.toContain('hurt');
    expect(lintSystem(now()).some(problem => problem.level === 'error' && /облик/.test(problem.text))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'убрать' }));
    expect(now().tableRules).toEqual({ payment: 'trust' });
    expect(lintSystem(now()).filter(problem => problem.level === 'error' && /облик/.test(problem.text))).toEqual([]);
  });

  it('ступень удалена из таблицы, а подпись осталась: строка ушедшей ступени рядом с живыми', () => {
    useWorld.setState(state => ({ ...state, system: { ...base(), tableRules: { looks: { hurt: 'Раненый', badly: 'Тяжёлый' } } } as unknown as System }));
    render(<Live />);
    expect(screen.getAllByText('ступени больше нет')).toHaveLength(1);
    expect(screen.getByText('Тяжёлый')).toBeTruthy();
  });
});

describe('колонка: настройка стола', () => {
  const make = (owner: 'desk' | 'sheet', column: TableColumn) => {
    const table = { shape: 'single', owner, columns: [column] };
    const system = { tables: { т: table }, constants: {}, effects: {} } as unknown as System;
    const card = <TableColumnCard id="т" table={table as never} column={column} system={system} edit={change => change(table as never)} onClose={() => {}} />;
    const view = render(card);
    return () => view.rerender(cloneElement(card));
  };
  afterEach(cleanup);

  it('у колонки стола галочка пишет и снимает ключ', () => {
    const column = { key: 'dal', label: 'Дальность', kind: 'boolean' } as TableColumn;
    const again = make('desk', column);
    const box = screen.getByLabelText(/Настройка стола/) as HTMLInputElement;
    fireEvent.click(box);
    expect(column.setting).toBe(true);
    again();
    expect((screen.getByLabelText(/Настройка стола/) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByLabelText(/Настройка стола/));
    expect(column).not.toHaveProperty('setting');
  });

  it('у таблицы не стола и у колонки-формулы галочки нет', () => {
    make('sheet', { key: 'dal', label: 'Дальность', kind: 'boolean' } as TableColumn);
    expect(screen.queryByLabelText(/Настройка стола/)).toBeNull();
    cleanup();
    make('desk', { key: 'f', label: 'Формула', kind: 'number', expr: { expr: '1' } } as TableColumn);
    expect(screen.queryByLabelText(/Настройка стола/)).toBeNull();
  });
});
