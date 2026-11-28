// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import { useWorld, emptySystem } from '../../store/world.ts';
import { CharacterSection } from './rules/character-section.tsx';
import type { System } from '@vtt/schema';

function Sheets() {
  const system = useWorld(s => s.system);
  const editSystem = useWorld(s => s.editSystem);
  return <CharacterSection system={system} editSystem={editSystem} />;
}


const system = (): System => ({
  ...emptySystem(),
  tables: { лист: { shape: 'single', columns: [
    { key: 'сила', label: 'Сила', kind: 'number', default: 14 },
    { key: 'мод', label: 'Модификатор Силы', expr: { expr: '(#сила - 10) / 2' } },
  ] } },
} as System);

describe('живое значение под формулой колонки персонажа', () => {
  beforeEach(() => {
    useWorld.setState(state => ({ ...state, system: system(), activeFieldTag: 'мод', activeGroupName: null }));
  });
  afterEach(() => { cleanup(); });

  it('считает формулу на новом листе, пересказывает её словами и называет зависимости', () => {
    render(<Sheets />);
    expect(document.body.textContent).toContain('= 2');
    expect(document.body.textContent).toContain('(Сила - 10) / 2');
    expect(screen.getByText('Зависит от:')).toBeTruthy();
    expect(screen.getAllByText('Сила').length).toBeGreaterThan(0);
  });

  it('правка формулы меняет «= N» сразу', () => {
    render(<Sheets />);
    expect(document.body.textContent).toContain('= 2');

    act(() => {
      useWorld.getState().editColumn('лист', 'мод', draft => { draft.expr = { expr: '#сила + 1' }; });
    });
    expect(document.body.textContent).toContain('= 15');
  });

  it('сломанная формула не роняет экран, а показывает прочерк', () => {
    render(<Sheets />);
    act(() => {
      useWorld.getState().editColumn('лист', 'мод', draft => { draft.expr = { expr: '#нет_такого + 1' }; });
    });
    expect(document.body.textContent).toContain('= —');
  });

  it('подставленное значение пересчитывает результат, не трогая мир; сброс возвращает прежнее', () => {
    render(<Sheets />);
    const before = useWorld.getState().system;
    fireEvent.click(screen.getByTitle('подставить своё значение — только для проверки'));
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '15' } });
    expect(document.body.textContent).toContain('= 2.5');
    expect(document.body.textContent).toContain('при подставленном');
    expect(useWorld.getState().system).toBe(before);
    expect(useWorld.getState().system.tables!['лист']!.columns![0]!.default).toBe(14);
    fireEvent.click(screen.getByRole('button', { name: 'сбросить' }));
    expect(document.body.textContent).toContain('= 2');
    expect(document.body.textContent).not.toContain('при подставленном');
  });
});
