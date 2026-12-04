// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { useWorld, setHistoryClock } from '../../store/world.ts';
import { useHistory } from '../../store/history.ts';
import { markClean } from '../../store/autosave.ts';
import { BookBar } from '../compendium/book-bar.tsx';
import { CompendiumScreen } from '../compendium/compendium.tsx';
import { UndoButtons } from './undo-buttons.tsx';
import { SystemBar } from './world-bar.tsx';
import { EffectsTab } from './effects/effects-tab.tsx';

const recordIds = (): string[] => (useWorld.getState().compendium.records ?? []).map(r => r.id);

const addRecord = () => {
  useWorld.getState().editCompendium(draft => {
    draft.records = [...(draft.records ?? []), { id: 'axe', table: 'weapon', label: 'Топор', cells: {} }];
  });
};

describe('отмена и возврат на экране книги', () => {
  beforeEach(() => {
    let time = 0;
    setHistoryClock(() => (time += 5_000));
    useWorld.setState(state => ({
      ...state,
      origin: { mode: 'compendium', compendiumId: 'book-1', systemTitle: 'Система' },
      system: { ...state.system, tables: { weapon: { shape: 'book', use: 'item', label: 'Оружие', block: 'Снаряжение', columns: [] } } },
      compendium: { records: [{ id: 'sword', table: 'weapon', label: 'Меч', cells: {} }] },
      activeRecordId: null,
      activeEffectId: null,
    }));
    markClean();
    useHistory.getState().clear();
  });
  afterEach(() => { cleanup(); });

  it('кнопки в шапке книги отменяют и возвращают правку книги', () => {
    render(<MemoryRouter><BookBar /></MemoryRouter>);
    const undo = screen.getByRole('button', { name: 'Отменить' });
    const redo = screen.getByRole('button', { name: 'Вернуть' });
    expect(undo).toHaveProperty('disabled', true);
    act(() => { addRecord(); });
    expect(recordIds()).toEqual(['sword', 'axe']);
    expect(undo).toHaveProperty('disabled', false);
    fireEvent.click(undo);
    expect(recordIds()).toEqual(['sword']);
    expect(redo).toHaveProperty('disabled', false);
    fireEvent.click(redo);
    expect(recordIds()).toEqual(['sword', 'axe']);
  });

  it('клавиши работают вне полей ввода и не перехватываются в поле ввода', () => {
    render(<MemoryRouter><BookBar /></MemoryRouter>);
    act(() => { addRecord(); });
    const field = document.querySelector('input')!;
    fireEvent.keyDown(field, { key: 'z', ctrlKey: true });
    expect(recordIds()).toEqual(['sword', 'axe']);
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(recordIds()).toEqual(['sword']);
    fireEvent.keyDown(document.body, { key: 'z', metaKey: true, shiftKey: true });
    expect(recordIds()).toEqual(['sword', 'axe']);
  });

  it('отмена убрала выбранную запись книги: названия на экране нет, экран не падает', () => {
    render(<MemoryRouter><BookBar /><CompendiumScreen /></MemoryRouter>);
    act(() => { addRecord(); useWorld.setState({ activeRecordId: 'axe' }); });
    const shown = (name: string) => screen.queryAllByText(name).length + screen.queryAllByDisplayValue(name).length;
    expect(shown('Топор')).toBeGreaterThan(0);
    expect(() => fireEvent.click(screen.getByRole('button', { name: 'Отменить' }))).not.toThrow();
    expect(recordIds()).toEqual(['sword']);
    expect(shown('Топор')).toBe(0);
  });

  it('отмена убрала выбранный эффект: название было нарисовано, после отмены его нет, экран не упал', () => {
    render(<MemoryRouter><UndoButtons /><EffectsTab /></MemoryRouter>);
    act(() => {
      useWorld.getState().editSystem(draft => {
        draft.effects = { ...(draft.effects ?? {}), hit: { label: 'Удар', activation: 'manual', params: [], steps: [] } };
      });
      useWorld.setState({ activeEffectId: 'hit' });
    });
    const shown = () => screen.queryAllByText('Удар').length + screen.queryAllByDisplayValue('Удар').length;
    expect(shown()).toBeGreaterThan(0);
    expect(() => fireEvent.click(screen.getByRole('button', { name: 'Отменить' }))).not.toThrow();
    expect(useWorld.getState().system.effects?.hit).toBeUndefined();
    expect(shown()).toBe(0);
  });
});

describe('отмена и возврат в шапке системы', () => {
  beforeEach(() => {
    let time = 0;
    setHistoryClock(() => (time += 5_000));
    useWorld.setState(state => ({ ...state, origin: { mode: 'system', systemId: 'sys-1', publication: 'draft' }, activeEffectId: null }));
    markClean();
    useHistory.getState().clear();
  });
  afterEach(() => { cleanup(); });

  it('кнопки в шапке системы отменяют и возвращают правку системы', () => {
    render(<MemoryRouter><SystemBar /></MemoryRouter>);
    const undo = screen.getByRole('button', { name: 'Отменить' });
    const redo = screen.getByRole('button', { name: 'Вернуть' });
    expect(undo).toHaveProperty('disabled', true);
    act(() => {
      useWorld.getState().editSystem(draft => {
        draft.effects = { ...(draft.effects ?? {}), hit: { label: 'Удар', activation: 'manual', params: [], steps: [] } };
      });
    });
    expect(useWorld.getState().system.effects?.hit).toBeDefined();
    expect(undo).toHaveProperty('disabled', false);
    fireEvent.click(undo);
    expect(useWorld.getState().system.effects?.hit).toBeUndefined();
    expect(redo).toHaveProperty('disabled', false);
    fireEvent.click(redo);
    expect(useWorld.getState().system.effects?.hit?.label).toBe('Удар');
  });
});
