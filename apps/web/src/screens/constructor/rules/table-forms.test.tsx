// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act, within } from '@testing-library/react';
import { world } from '@vtt/schema';
import type { System } from '@vtt/schema';
import { useWorld } from '../../../store/world.ts';
import { RulesTab } from './rules-tab.tsx';

afterEach(() => { cleanup(); });

const build = () => ({
  constants: {}, effects: {},
  tables: {
    alfa: { label: 'Альфа', key: 'range', columns: [{ key: 'znachenie', label: 'Значение', kind: 'number' }], rows: [{ from: 0, to: 6, cells: { znachenie: 1 } }, { from: 7, to: 12, cells: { znachenie: 2 } }] },
    beta: { label: 'Бета', key: 'range', columns: [{ key: 'value', label: 'значение', kind: 'number' }], rows: [{ from: 0, to: 3, cells: { value: 5 } }] },
    slova: { label: 'Слова', key: 'word', columns: [{ key: 'value', label: 'Значение', kind: 'number' }], rows: [{ value: 'лук', cells: { value: 3 } }] },
  },
} as unknown as System);

const now = () => useWorld.getState().system;

describe('набор таблиц на экране «Правила → Таблицы»', () => {
  it('сделать набор, внести подходящую, неподходящая серая, колонка у всех, вынуть', () => {
    Element.prototype.scrollIntoView = () => {};
    act(() => { useWorld.getState().replaceWorld({ system: build(), compendium: { records: [] }, sheets: [] }); });
    render(<RulesTab />);

    fireEvent.click(screen.getAllByText('Сделать набор из этой таблицы')[0]!);
    const formKey = Object.keys(now().tableForms ?? {})[0]!;
    expect(now().tableForms![formKey]!.label).toBe('Альфа');
    expect(now().tableForms![formKey]!.key).toBe('range');
    expect(now().tables!['alfa']).toEqual({ label: 'Альфа', form: formKey, rows: expect.any(Array) });

    const shown = document.getElementById(`form|${formKey}`)!;
    expect(within(shown).getAllByText('Общее для всего набора').length).toBe(1);
    expect(within(shown).getByRole('tab', { name: 'Альфа' }).getAttribute('aria-selected')).toBe('true');
    expect(within(shown).getByText('+ таблица')).toBeTruthy();
    expect(screen.getByText(/строки — слова, а в наборе — промежутки от – до/)).toBeTruthy();
    const grey = screen.getAllByRole('button', { name: 'Альфа' });
    expect((grey[grey.length - 1] as HTMLButtonElement).disabled).toBe(true);

    const fits = screen.getAllByRole('button', { name: 'Альфа' }).filter(b => !(b as HTMLButtonElement).disabled);
    expect(fits.length).toBe(1);
    fireEvent.click(fits[0]!);
    expect(now().tables!['beta']!.form).toBe(formKey);
    expect(now().tables!['beta']!.columns).toBeUndefined();
    expect(now().tables!['beta']!.rows![0]!.cells).toEqual({ znachenie: 5 });

    const block = document.getElementById(`form|${formKey}`)!;
    fireEvent.click(within(block).getByTitle('добавить колонку'));
    expect(now().tableForms![formKey]!.columns.length).toBe(2);
    for (const key of ['alfa', 'beta']) {
      expect(now().tables![key]!.columns).toBeUndefined();
      expect(now().tables![key]!.key).toBeUndefined();
    }
    expect(within(screen.getByRole('dialog')).getAllByText(/колонка/i).length).toBeGreaterThan(0);
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Готово'));

    fireEvent.click(within(block).getByRole('tab', { name: 'Бета' }));
    fireEvent.click(within(block).getByText('Убрать из набора'));
    expect(now().tables!['beta']!.form).toBeUndefined();
    const out = Object.values(now().tables!).filter(table => !table.form && table.key === 'range');
    expect(out.length).toBe(1);
    expect(out[0]!.columns!.length).toBe(2);
    expect(world.system.safeParse(now()).success).toBe(true);
    expect(JSON.parse(JSON.stringify(now()))).toEqual(now());
  });

  it('набор без таблиц удаляется, «+ набор таблиц» делает пустой набор с колонкой «Значение»', () => {
    act(() => { useWorld.getState().replaceWorld({ system: build(), compendium: { records: [] }, sheets: [] }); });
    render(<RulesTab />);
    fireEvent.click(screen.getByText('+ набор таблиц'));
    const [key, form] = Object.entries(now().tableForms!)[0]!;
    expect(form.columns).toEqual([{ key: 'znachenie', label: 'Значение', kind: 'number' }]);
    const block = document.getElementById(`form|${key}`)!;
    fireEvent.click(within(block).getByText('Удалить'));
    fireEvent.click(within(block).getByText('точно убрать'));
    expect(now().tableForms).toBeUndefined();
  });

  it('вкладки показывают все таблицы набора, щелчок открывает строки, «+ таблица» добавляет и выбирает', () => {
    Element.prototype.scrollIntoView = () => {};
    const system = build();
    system.tableForms = { dist: { label: 'Дистанция', key: 'range', columns: [{ key: 'znachenie', label: 'Значение', kind: 'number' }] } } as never;
    for (const key of ['alfa', 'beta']) (system.tables![key] as { form?: string }).form = 'dist';
    delete (system.tables!['alfa'] as { columns?: unknown }).columns;
    delete (system.tables!['beta'] as { columns?: unknown }).columns;
    act(() => { useWorld.getState().replaceWorld({ system, compendium: { records: [] }, sheets: [] }); });
    render(<RulesTab />);
    const block = document.getElementById('form|dist')!;
    const tabs = within(block).getAllByRole('tab').map(tab => tab.textContent);
    expect(tabs).toEqual(['Альфа', 'Бета']);
    expect(within(block).getByRole('tab', { name: 'Альфа' }).getAttribute('aria-selected')).toBe('true');
    expect(within(block).getAllByDisplayValue('6').length).toBeGreaterThan(0);
    fireEvent.click(within(block).getByRole('tab', { name: 'Бета' }));
    expect(within(block).getByRole('tab', { name: 'Бета' }).getAttribute('aria-selected')).toBe('true');
    expect(within(block).queryAllByDisplayValue('6').length).toBe(0);
    expect(within(block).getAllByDisplayValue('3').length).toBeGreaterThan(0);

    fireEvent.click(within(block).getByText('+ таблица'));
    const members = Object.entries(now().tables!).filter(([, table]) => table.form === 'dist');
    expect(members.length).toBe(3);
    const fresh = members.find(([key]) => key !== 'alfa' && key !== 'beta')!;
    expect(within(block).getAllByRole('tab').length).toBe(3);
    const selected = within(block).getAllByRole('tab').filter(tab => tab.getAttribute('aria-selected') === 'true');
    expect(selected.length).toBe(1);
    expect(within(block).getByDisplayValue(fresh[1].label ?? '')).toBeTruthy();
  });

  it('«открыть набор» раскрывает набор и выбирает в нём таблицу', () => {
    Element.prototype.scrollIntoView = () => {};
    const system = build();
    system.tableForms = { dist: { label: 'Дистанция', key: 'range', columns: [{ key: 'znachenie', label: 'Значение', kind: 'number' }] } } as never;
    for (const key of ['alfa', 'beta']) {
      (system.tables![key] as { form?: string }).form = 'dist';
      delete (system.tables![key] as { columns?: unknown }).columns;
    }
    act(() => { useWorld.getState().replaceWorld({ system, compendium: { records: [] }, sheets: [] }); });
    render(<RulesTab />);
    const block = document.getElementById('form|dist')!;
    expect(block.querySelector('details')!.hasAttribute('open')).toBe(false);
    act(() => { useWorld.getState().pick({ activeTableId: 'beta' }); });
    expect(block.querySelector('details')!.hasAttribute('open')).toBe(true);
    expect(within(block).getByRole('tab', { name: 'Бета' }).getAttribute('aria-selected')).toBe('true');
    expect(useWorld.getState().activeTableId).toBeNull();
  });
  it('общее у набора — строками: ключ строки по щелчку, колонка открывается и из правой панели, и шапкой над строками', () => {
    Element.prototype.scrollIntoView = () => {};
    act(() => { useWorld.getState().replaceWorld({ system: build(), compendium: { records: [] }, sheets: [] }); });
    render(<RulesTab />);
    fireEvent.click(screen.getAllByText('Сделать набор из этой таблицы')[0]!);
    const formKey = Object.keys(now().tableForms ?? {})[0]!;
    const block = document.getElementById(`form|${formKey}`)!;
    const side = block.querySelector<HTMLElement>('.form-view__side')!;
    expect(side.querySelector('input')).toBeNull();
    expect(within(side).getByText('Ключ строки').closest('button')!.textContent).toContain('диапазон');
    fireEvent.click(within(side).getByText('Ключ строки'));
    expect(side.querySelector('select, [role="combobox"]')).not.toBeNull();
    expect(within(block).queryByText('Вынуть все')).toBeTruthy();
    const head = block.querySelector<HTMLElement>('.form-view__main .sheet-grid__title--button')!;
    expect(head.textContent).toContain('Значение');
    fireEvent.click(head);
    expect(screen.getAllByText(/колонка таблицы/).length).toBeGreaterThan(0);
  });
});
