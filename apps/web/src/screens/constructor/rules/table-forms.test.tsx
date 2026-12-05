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

    expect(screen.getAllByText('Колонки набора').length).toBe(1);
    expect(screen.getByText('+ таблица в набор')).toBeTruthy();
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

    fireEvent.click(screen.getAllByText('Вынуть из набора')[1]!);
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
});
