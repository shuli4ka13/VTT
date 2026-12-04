// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../api/client.ts', () => ({
  onTokenChange: () => () => {},
  onSessionLost: () => () => {},
  listWorlds: async () => [],
  listSystems: async () => [],
  listCompendiums: async () => [],
  listRooms: async () => [],
  currentToken: () => 't',
}));

import { MemoryRouter } from 'react-router';
import { Lobby } from './lobby.tsx';

describe('лобби: пустые списки ведут к следующему шагу', () => {
  afterEach(cleanup);

  it('столов нет — кнопка «Миры»; миров нет — кнопка «Собрать мир»', async () => {
    render(<MemoryRouter><Lobby /></MemoryRouter>);
    const rooms = (await screen.findByText('Столов пока нет')).closest('.empty')!;
    fireEvent.click([...rooms.querySelectorAll('button')].find(node => node.textContent === 'Миры')!);
    const worlds = await waitFor(() => document.querySelector('.lobby-list .empty')!);
    expect(worlds.textContent).toContain('Миров нет');
    fireEvent.click([...worlds.querySelectorAll('button')].find(node => node.textContent === 'Собрать мир')!);
    await waitFor(() => expect(document.querySelector('.lobby-list .empty')).toBeNull());
  });
});
