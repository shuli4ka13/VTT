// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { RoomState } from '@vtt/schema';
import { tableSocket } from '../../api/socket.ts';
import { useSession } from '../../store/session.ts';
import { CombatBar } from './combat.tsx';

const room = (): RoomState => ({
  id: 'r', title: 'Стол',
  system: { id: 'x', name: 'x', effects: {}, tables: {} },
  compendium: { records: [] },
  sheets: [{ id: 'h', name: 'Герой', values: {} }],
  members: [{ userId: 'gm', name: 'В', role: 'gm' }],
  log: [],
  clock: { round: 1, order: ['h'], active: 'h', sec: 0 },
}) as unknown as RoomState;

describe('полоса боя: «Следующий ход»', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('кнопка стоит последней, у правого края, отдельно от остальных', () => {
    useSession.setState({ userId: 'gm' } as never);
    const { container } = render(<CombatBar room={room()} onError={() => undefined} />);
    const next = screen.getByRole('button', { name: 'Следующий ход' });
    const tools = container.querySelector('.fight__tools')!;
    expect(tools.lastElementChild!.classList.contains('fight__next')).toBe(true);
    expect(tools.lastElementChild!.contains(next)).toBe(true);
    expect(tools.querySelectorAll('.fight__next button').length).toBe(1);
    expect(tools.children.length).toBeGreaterThan(1);
  });

  it('второе нажатие сразу после первого — один ход; через секунду — снова ход', () => {
    useSession.setState({ userId: 'gm' } as never);
    const turn = vi.spyOn(tableSocket, 'turn').mockImplementation(() => undefined);
    let now = 10_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    render(<CombatBar room={room()} onError={() => undefined} />);
    const next = screen.getByRole('button', { name: 'Следующий ход' });
    fireEvent.click(next);
    now += 300;
    fireEvent.click(next);
    expect(turn).toHaveBeenCalledTimes(1);
    now += 1000;
    fireEvent.click(next);
    expect(turn).toHaveBeenCalledTimes(2);
  });
});
