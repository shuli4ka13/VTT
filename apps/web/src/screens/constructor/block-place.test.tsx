// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, cleanup } from '@testing-library/react';
import { renderOpen } from '../../testing/render-open.tsx';
import { useWorld, emptySystem } from '../../store/world.ts';
import { useAddition } from './add-to-block.tsx';
import { useDonorSide } from './donor-side.ts';
import { useFresh } from '../../store/fresh.ts';
import { SheetTab } from './sheet-tab.tsx';
import type { System } from '@vtt/schema';

const world = (): System => ({
  ...emptySystem(),
  tables: {
    лист: { shape: 'single', columns: [{ key: 'a', label: 'Альфа', kind: 'number' }, { key: 'b', label: 'Бета', kind: 'number' }] },
    навыки: { label: 'Навыки', owner: 'sheet', columns: [{ key: 'bonus', label: 'Бонус', kind: 'number' }], rows: [{ value: 'воля', label: 'Воля' }] },
  },
  blocks: [
    { key: 'А', parts: [{ table: 'лист', columns: ['a'] }] },
    { key: 'Б', parts: [{ table: 'лист', columns: ['b'] }] },
  ],
} as System);

const keys = () => (useWorld.getState().system.blocks ?? []).map(block => block.key);
const end = () => screen.getByRole('button', { name: /^\+ блок/ });
const gaps = () => screen.getAllByRole('button', { name: 'Новый блок здесь' });
const dataTransfer = { setData: () => {}, getData: () => '', effectAllowed: '', dropEffect: '' };

describe('«+ блок» там, где он появится', () => {
  beforeEach(() => {
    useAddition.getState().clear();
    useDonorSide.getState().setOpen(false);
    useFresh.setState({ fresh: null });
    useWorld.setState(state => ({ ...state, system: world(), activeBlock: null, activeFieldTag: null, activeSheetTable: null, activePage: null }));
  });
  afterEach(() => { cleanup(); useDonorSide.getState().setOpen(false); });

  it('место в конце: «Пустой» заводит блок последним и открывает его окно', () => {
    renderOpen(<SheetTab />);
    fireEvent.click(end());
    fireEvent.click(screen.getByText('Пустой').closest('button')!);
    expect(keys()).toHaveLength(3);
    expect(keys().slice(0, 2)).toEqual(['А', 'Б']);
    expect(useWorld.getState().activeBlock).toBe(keys()[2]);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('«+» между двумя блоками ставит новый блок между ними', () => {
    renderOpen(<SheetTab />);
    expect(gaps()).toHaveLength(3);
    fireEvent.click(gaps()[1]!);
    fireEvent.click(screen.getByText('Пустой').closest('button')!);
    const now = keys();
    expect(now).toHaveLength(3);
    expect(now[0]).toBe('А');
    expect(now[2]).toBe('Б');
    expect(useWorld.getState().activeBlock).toBe(now[1]);
  });

  it('черта перед первым блоком ставит блок первым', () => {
    renderOpen(<SheetTab />);
    fireEvent.click(gaps()[0]!);
    fireEvent.click(screen.getByText('Пустой').closest('button')!);
    expect(keys().slice(1)).toEqual(['А', 'Б']);
  });

  it('«Из готовой таблицы» открывает окно блока на выборе таблицы', () => {
    renderOpen(<SheetTab />);
    fireEvent.click(end());
    fireEvent.click(screen.getByText('Из готовой таблицы').closest('button')!);
    expect(keys()).toHaveLength(3);
    expect(screen.getByPlaceholderText('найти таблицу')).toBeTruthy();
    expect(screen.getByText('Навыки')).toBeTruthy();
  });

  it('«Из образцов» открывает панель образца с блоками донора', () => {
    renderOpen(<SheetTab />);
    fireEvent.click(end());
    fireEvent.click(screen.getByText('Из образцов').closest('button')!);
    expect(screen.getByRole('complementary', { name: 'Образец' })).toBeTruthy();
    expect(document.querySelectorAll('.donor-side .sheet-lift').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть образец' }));
    expect(screen.queryByRole('complementary', { name: 'Образец' })).toBeNull();
  });

  it('бросок блока донора между блоками вставляет его на место броска; одна «отменить» возвращает как было', () => {
    renderOpen(<SheetTab />);
    const before = JSON.stringify(useWorld.getState().system);
    fireEvent.click(end());
    fireEvent.click(screen.getByText('Из образцов').closest('button')!);
    const head = document.querySelector('.donor-side .sheet-lift')!;
    fireEvent.dragStart(head, { dataTransfer });
    fireEvent.drop(gaps()[1]!, { dataTransfer });
    const now = keys();
    expect(now.length).toBeGreaterThan(2);
    expect(now[0]).toBe('А');
    expect(now[1]).not.toBe('Б');
    expect(now.indexOf('Б')).toBeGreaterThan(1);
    fireEvent.click(screen.getByText('отменить'));
    expect(JSON.stringify(useWorld.getState().system)).toBe(before);
  });

  it('бросок на место в конце ставит блок донора последним', () => {
    renderOpen(<SheetTab />);
    fireEvent.click(end());
    fireEvent.click(screen.getByText('Из образцов').closest('button')!);
    fireEvent.dragStart(document.querySelector('.donor-side .sheet-lift')!, { dataTransfer });
    fireEvent.drop(end(), { dataTransfer });
    expect(keys().slice(0, 2)).toEqual(['А', 'Б']);
    expect(keys().length).toBeGreaterThan(2);
  });
});
