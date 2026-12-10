// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import type { LogEntry, RoomState } from '@vtt/schema';

const getLogPage = vi.fn();
vi.mock('../../api/client.ts', async () => ({
  ...(await vi.importActual<object>('../../api/client.ts')),
  getLogPage: (...args: unknown[]) => getLogPage(...args),
}));

import { Journal } from './journal.tsx';
import { useRoom } from '../../store/room.ts';

const line = (seq: number): LogEntry => ({ id: `e${seq}`, at: '2026-01-01T10:00:00Z', text: `строка ${seq}`, seq });

const open = (more: boolean, log: LogEntry[]) => useRoom.setState({
  room: { id: 'r' } as unknown as RoomState, log, logMore: more, olderBusy: false, olderError: null,
});

function Live() {
  const log = useRoom(s => s.log);
  return <Journal log={log} />;
}

describe('журнал: показать предыдущую сессию', () => {
  beforeEach(() => { getLogPage.mockReset(); });
  afterEach(cleanup);

  it('кнопки нет, пока раньше ничего нет', () => {
    open(false, [line(5), line(6)]);
    render(<Live />);
    expect(screen.queryByText('Показать предыдущую сессию')).toBeNull();
  });

  it('нажатие просит страницу до самого раннего номера, строки встают в начало без дублей, кнопка пропадает', async () => {
    open(true, [{ id: 'новая', at: 'x', text: 'без номера' }, line(5), line(6)]);
    getLogPage.mockResolvedValue({ log: [line(3), line(4), line(5)], more: false });
    render(<Live />);
    fireEvent.click(screen.getByText('Показать предыдущую сессию'));
    await waitFor(() => expect(screen.queryByText('Показать предыдущую сессию')).toBeNull());
    expect(getLogPage).toHaveBeenCalledWith('r', 5);
    expect(useRoom.getState().log.map(entry => entry.id)).toEqual(['e3', 'e4', 'новая', 'e5', 'e6']);
    expect(useRoom.getState().logMore).toBe(false);
  });

  it('пока грузится — кнопка выключена; при more=true остаётся; ошибка показывается строкой', async () => {
    open(true, [line(5)]);
    let finish: (page: unknown) => void = () => undefined;
    getLogPage.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<Live />);
    fireEvent.click(screen.getByText('Показать предыдущую сессию'));
    expect((screen.getByText('Загружаю…').closest('button') as HTMLButtonElement).disabled).toBe(true);
    finish({ log: [line(4)], more: true });
    await waitFor(() => expect(screen.getByText('Показать предыдущую сессию')).toBeTruthy());

    getLogPage.mockRejectedValue(new Error('сеть пропала'));
    fireEvent.click(screen.getByText('Показать предыдущую сессию'));
    await waitFor(() => expect(screen.getByText(/сеть пропала/)).toBeTruthy());
  });
});
