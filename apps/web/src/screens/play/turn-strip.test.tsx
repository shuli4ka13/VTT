// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { RoomState } from '@vtt/schema';
import { tableSocket } from '../../api/socket.ts';
import { SheetTurnStrip, TurnTable } from './turn-strip.tsx';
import { useSession } from '../../store/session.ts';

const room = (): RoomState => ({
  id: 'r', title: 'Стол',
  system: { id: 'x', name: 'x', effects: {}, perTurn: { table: 'turn', left: 'left', rows: ['a', 'b'] }, tables: {
    turn: { shape: 'rows', owner: 'sheet', label: 'За ход', columns: [{ key: 'left', label: 'Осталось', kind: 'number', default: 1 }], rows: [
      { value: 'a', label: 'Первое действие', cells: {} },
      { value: 'b', label: 'Второе', cells: {} },
    ] },
  } },
  compendium: { records: [] },
  sheets: [{ id: 'h', name: 'Герой', values: { 'turn.a.left': 0 } }],
  members: [{ userId: 'gm', name: 'В', role: 'gm' }],
  log: [],
  clock: { round: 1, order: ['h'], active: 'h' },
}) as unknown as RoomState;

describe('полоса хода на экране', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('потраченное и свободное различаются состоянием, касание у ведущего сдвигает клетку', () => {
    useSession.setState({ userId: 'gm' } as never);
    const shift = vi.spyOn(tableSocket, 'shiftValue').mockImplementation(() => undefined);
    const state = room();
    render(<SheetTurnStrip room={state} sheet={state.sheets[0]!} />);
    const spent = screen.getByRole('button', { name: 'Первое действие: потрачено' });
    expect(spent.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(spent);
    expect(shift).toHaveBeenCalledWith('r', 'h', 'turn.a.left', 1);
    fireEvent.click(screen.getByRole('button', { name: 'Второе: не потрачено' }));
    expect(shift).toHaveBeenLastCalledWith('r', 'h', 'turn.b.left', -1);
  });

  it('сводная таблица ведущего: строка на лист, колонка на отметку', () => {
    useSession.setState({ userId: 'gm' } as never);
    const state = room();
    render(<TurnTable room={state} />);
    expect(screen.getByText('Герой')).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Второе' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Герой · Первое действие: потрачено' })).toBeTruthy();
  });

  it('игрок видит кнопку отметки только при плате «на доверии»; ведущий — всегда', () => {
    const base = room();
    base.members = [...base.members, { userId: 'pl', name: 'И', role: 'player', sheetId: 'h' } as never];
    const buttons = (rules: object, who: string) => {
      cleanup();
      useSession.setState({ userId: who } as never);
      const state = { ...base, rules } as RoomState;
      render(<SheetTurnStrip room={state} sheet={state.sheets[0]!} />);
      return screen.queryAllByRole('button').length;
    };
    expect(buttons({ payment: 'strict' }, 'gm')).toBe(2);
    expect(buttons({ payment: 'strict' }, 'pl')).toBe(0);
    expect(buttons({}, 'pl')).toBe(0);
    expect(buttons({ payment: 'trust' }, 'pl')).toBe(2);
  });
});
