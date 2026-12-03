// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import type { System } from '@vtt/schema';
import { useWorld } from '../../../store/world.ts';
import { RulesTab } from './rules-tab.tsx';
import { TableColumnCard } from './tables-section.tsx';
import { EffectsTab } from '../effects/effects-tab.tsx';
import { within, stepCard, comboOptions, pickCombo } from '../../../testing/cards.ts';
import { columnSpot, lookupLits } from '../../../ui/formula-chips.tsx';
import { renderOpen } from '../../../testing/render-open.tsx';

afterEach(() => { cleanup(); });

const build = () => ({
  constants: {},
  tableForms: { dist: { label: 'Сложность по дистанции', key: 'range', columns: [{ key: 'slozhnost', label: 'Сложность', kind: 'number' }] } },
  tables: {
    pistolet: { label: 'Пистолет', form: 'dist', rows: [{ from: 0, to: 6, cells: { slozhnost: 13 } }] },
    luk: { label: 'Лук', form: 'dist', rows: [{ from: 0, to: 6, cells: { slozhnost: 15 } }] },
    prochaya: { label: 'Прочая', key: 'word', columns: [{ key: 'value', label: 'Значение', kind: 'number' }], rows: [] },
    vid: {
      label: 'Вид оружия', key: 'word',
      columns: [{ key: 'po_distancii', label: 'По дистанции', kind: 'table', from: 'dist' }],
      rows: [{ value: 'strela', label: 'Стрела', cells: { po_distancii: 'luk' } }, { value: 'nozh', label: 'Нож', cells: {} }],
    },
  },
  effects: {
    shoot: {
      label: 'Выстрел', activation: 'manual',
      params: [
        { key: 'deystvuyuschiy', label: 'Кто действует', kind: 'sheet' },
        { key: 'distance', label: 'Дистанция', kind: 'number' },
        { key: 'vid_oruzhiya', label: 'Вид оружия', kind: 'choice', from: 'vid' },
      ],
      steps: [{ id: 'slozhnost', type: 'table', table: { expr: '@vid_oruzhiya.po_distancii' }, value: { expr: '@distance' } }],
    },
  },
} as unknown as System);

const now = () => useWorld.getState().system;

describe('колонка вида «таблица» с набором', () => {
  it('в клетке только таблицы набора, «+ новая такая же» заводит таблицу в наборе', () => {
    Element.prototype.scrollIntoView = () => {};
    act(() => { useWorld.setState(state => ({ ...state, system: build(), activeTableId: 'vid' })); });
    render(<RulesTab />);
    const cell = [...document.querySelectorAll<HTMLElement>('[role="combobox"]')].find(c => comboOptions(c).some(o => o.value === '+fresh'));
    expect(cell).toBeTruthy();
    expect(comboOptions(cell!).map(o => o.value).filter(v => v && v !== '+fresh').sort()).toEqual(['luk', 'pistolet']);
    pickCombo(cell!, '+fresh');
    const name = document.querySelector<HTMLInputElement>('input[placeholder="название новой таблицы"]')!;
    expect(name.value).toBe('Стрела');
    fireEvent.change(name, { target: { value: 'Арбалеты' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    const made = Object.entries(now().tables!).filter(([, table]) => table.form === 'dist').map(([key]) => key);
    expect(made.length).toBe(3);
    const fresh = made.find(key => key !== 'luk' && key !== 'pistolet')!;
    expect(now().tables![fresh]!.columns).toBeUndefined();
    expect(now().tables![fresh]!.label).toBe('Арбалеты');
    const cells = now().tables!['vid']!.rows!.map(row => row.cells?.['po_distancii']);
    expect(cells).toContain(fresh);
  });

  it('у колонки поле «Какие таблицы»: любая или из набора, умолчание ключа не оставляет', () => {
    const system = build();
    const column = system.tables!['vid']!.columns![0]!;
    render(<TableColumnCard id="vid" table={system.tables!['vid']!} column={column} system={system}
      edit={change => change(system.tables!['vid']!)} onClose={() => {}} />);
    const which = [...document.querySelectorAll<HTMLInputElement>('[role="combobox"]')].find(el => comboOptions(el).some(o => o.label === 'любая справочная'))!;
    expect(comboOptions(which).map(o => o.label)).toEqual(['любая справочная', 'из набора «Сложность по дистанции»']);
    pickCombo(which, '');
    expect(column.from).toBeUndefined();
    cleanup();
    render(<TableColumnCard id="vid" table={system.tables!['vid']!} column={column} system={system}
      edit={change => change(system.tables!['vid']!)} onClose={() => {}} />);
    pickCombo([...document.querySelectorAll<HTMLInputElement>('[role="combobox"]')].find(el => comboOptions(el).some(o => o.label === 'любая справочная'))!, 'dist');
    expect(column.from).toBe('dist');
  });
});

describe('шаг «Таблица» берёт таблицу через вход', () => {
  it('пункт «Вид оружия · По дистанции» пишет формулу, колонка не нужна у набора с одной колонкой', () => {
    act(() => { useWorld.setState(state => ({ ...state, system: build(), activeEffectId: 'shoot' })); });
    renderOpen(<EffectsTab />);
    const card = () => stepCard(/^1 · /);
    const which = within(card()).field('Какая таблица');
    const combo = which.querySelector<HTMLElement>('[role="combobox"]')!;
    expect(combo.textContent + (combo as HTMLInputElement).value).toMatch(/Вид оружия · По дистанции/);
    expect(comboOptions(combo).map(o => o.value)).toContain('via:@vid_oruzhiya.po_distancii');
    const column = within(card()).field('Какая колонка').querySelector<HTMLElement>('[role="combobox"]')!;
    expect(comboOptions(column).map(o => o.label)).toEqual(['единственная: Сложность', 'Сложность']);
    pickCombo(combo, '');
    expect((now().effects.shoot!.steps![0] as { table?: unknown }).table).toBeUndefined();
    pickCombo(which.querySelector<HTMLElement>('[role="combobox"]')!, 'via:@vid_oruzhiya.po_distancii');
    expect((now().effects.shoot!.steps![0] as { table?: unknown }).table).toEqual({ expr: '@vid_oruzhiya.po_distancii' });
  });
});

describe('колонка по подписи в «таблица(…)» и «строки(…)»', () => {
  it('после запятой — колонки набора или таблицы по первой части, в данные — ключ', () => {
    const system = build();
    expect(columnSpot(system, 'таблица("dist", @x, ')?.options).toEqual([{ key: 'slozhnost', label: 'Сложность' }]);
    expect(columnSpot(system, 'таблица("pistolet", @x, "sl')?.options).toEqual([{ key: 'slozhnost', label: 'Сложность' }]);
    expect(columnSpot(system, 'строки("prochaya", ')?.options).toEqual([{ key: 'value', label: 'Значение' }]);
    expect(columnSpot(system, 'таблица("dist", @x)')).toBeNull();
    expect(columnSpot(system, 'таблица("dist", ')).toBeNull();
    const tables = new Map([['vid_oruzhiya', 'vid']]);
    expect(columnSpot(system, 'таблица(@vid_oruzhiya.po_distancii, @x, ', tables)?.options).toEqual([{ key: 'slozhnost', label: 'Сложность' }]);
    expect(lookupLits(system, 'таблица(@vid_oruzhiya.po_distancii, @x, "slozhnost")', tables).size).toBe(1);
  });
});
