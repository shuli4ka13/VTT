// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import type { RoomState } from '@vtt/schema';

vi.mock('../../api/client.ts', () => ({
  onTokenChange: () => () => {},
  onSessionLost: () => () => {},
  listSystems: async () => [],
  listCompendiums: async () => [],
  currentToken: () => 't',
}));

import { renderOpen } from '../../testing/render-open.tsx';
import { useRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { SheetScreen } from './sheet.tsx';
import { BuildWorld } from './build-world.tsx';

describe('пустые состояния стола ведут к следующему шагу', () => {
  afterEach(cleanup);

  it('«Персонаж»: листов нет — кнопка «новый лист» стоит внутри пустого места, второй кнопки нет', () => {
    const state = {
      id: 'к', title: 'Стол', members: [{ userId: 'u', name: 'Ведущий', role: 'gm' }],
      system: { id: 'x', name: 'x', effects: {}, tables: {} },
      compendium: { records: [] }, sheets: [],
    } as unknown as RoomState;
    useSession.setState({ userId: 'u' } as never);
    useRoom.setState(s => ({ ...s, room: state, mySheetId: null, log: [], error: null }));
    renderOpen(<SheetScreen />);
    const empty = screen.getByText('Листов ещё нет').closest('.empty')!;
    expect(empty.querySelectorAll('button')).toHaveLength(1);
    const label = empty.querySelector('button')!.textContent;
    expect([...document.querySelectorAll('button')].filter(node => node.textContent === label)).toHaveLength(1);
  });

  it('«Собрать мир»: систем нет — кнопка «Собрать систему» ведёт в конструктор', async () => {
    render(
      <MemoryRouter initialEntries={['/world']}>
        <Routes>
          <Route path="/world" element={<BuildWorld onBuilt={() => undefined} />} />
          <Route path="/author/start" element={<div>конструктор</div>} />
        </Routes>
      </MemoryRouter>,
    );
    const empty = (await screen.findByText('Опубликованных систем нет')).closest('.empty')!;
    fireEvent.click([...empty.querySelectorAll('button')].find(node => node.textContent === 'Собрать систему')!);
    await waitFor(() => expect(screen.getByText('конструктор')).toBeTruthy());
  });
});
