// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { TurnSetting } from './turn-setting.tsx';
import { pickCombo } from '../../../testing/cards.ts';
import { useWorld, emptySystem } from '../../../store/world.ts';
import { lintSystem } from '@vtt/engine';
import type { System } from '@vtt/schema';

const base = (): System => ({
  ...emptySystem(),
  tables: {
    turn: { shape: 'rows', owner: 'sheet', label: 'За ход', columns: [
      { key: 'total', label: 'Всего', kind: 'number' },
      { key: 'left', label: 'Осталось', kind: 'number' },
      { key: 'note', label: 'Заметка', kind: 'text' },
    ], rows: [
      { value: 'a', label: 'Первое', cells: {} },
      { value: 'b', label: 'Второе', cells: {} },
    ] },
    other: { shape: 'rows', owner: 'sheet', label: 'Другая', columns: [{ key: 'n', label: 'Число', kind: 'number' }], rows: [{ value: 'x', cells: {} }] },
  },
} as unknown as System);

function Live({ id }: { id: string }) {
  const system = useWorld(state => state.system);
  const editSystem = useWorld(state => state.editSystem);
  return <TurnSetting id={id} table={system.tables![id]!} system={system} editSystem={editSystem} />;
}

const now = () => useWorld.getState().system;

describe('правила: полоса хода', () => {
  beforeEach(() => { useWorld.setState(state => ({ ...state, system: base(), compendium: { records: [] } })); });
  afterEach(cleanup);

  it('включение пишет все строки и первую числовую колонку, выключение снимает ключ', () => {
    render(<Live id="turn" />);
    fireEvent.click(screen.getByLabelText('строки этой таблицы — что тратится за ход'));
    expect(now().perTurn).toEqual({ table: 'turn', left: 'total', rows: ['a', 'b'] });
    expect(lintSystem(now()).filter(problem => problem.text.includes('полоса хода'))).toEqual([]);
    fireEvent.click(screen.getByLabelText('строки этой таблицы — что тратится за ход'));
    expect(now().perTurn).toBeUndefined();
  });

  it('колонка «сколько осталось» меняется из числовых; строки отмечаются, последнюю снять нельзя', () => {
    render(<Live id="turn" />);
    fireEvent.click(screen.getByLabelText('строки этой таблицы — что тратится за ход'));
    pickCombo(screen.getByLabelText('сколько осталось'), 'Осталось');
    expect(now().perTurn!.left).toBe('left');
    fireEvent.click(screen.getByLabelText('показывать в полосе хода: Первое'));
    expect(now().perTurn!.rows).toEqual(['b']);
    expect((screen.getByLabelText('показывать в полосе хода: Второе') as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('показывать в полосе хода: Первое'));
    expect(now().perTurn!.rows).toEqual(['a', 'b']);
  });

  it('если полоса взята из другой таблицы — только строка без правки', () => {
    useWorld.setState(state => ({ ...state, system: { ...base(), perTurn: { table: 'turn', left: 'left', rows: ['a'] } } }));
    render(<Live id="other" />);
    expect(screen.getByText('полоса хода берётся из таблицы «За ход»')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});
