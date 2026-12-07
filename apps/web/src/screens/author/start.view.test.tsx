// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';

const api = {
  listSystems: vi.fn(), getSystem: vi.fn(), createSystem: vi.fn(), saveSystem: vi.fn(),
  listCompendiums: vi.fn(), getCompendium: vi.fn(), listWorlds: vi.fn(), copyCompendium: vi.fn(),
  deleteCompendium: vi.fn(), deleteSystem: vi.fn(),
};
vi.mock('../../api/client.ts', async importOriginal => ({
  ...(await importOriginal<typeof import('../../api/client.ts')>()),
  listSystems: (...args: unknown[]) => api.listSystems(...args),
  getSystem: (...args: unknown[]) => api.getSystem(...args),
  createSystem: (...args: unknown[]) => api.createSystem(...args),
  saveSystem: (...args: unknown[]) => api.saveSystem(...args),
  listCompendiums: (...args: unknown[]) => api.listCompendiums(...args),
  getCompendium: (...args: unknown[]) => api.getCompendium(...args),
  listWorlds: (...args: unknown[]) => api.listWorlds(...args),
  copyCompendium: (...args: unknown[]) => api.copyCompendium(...args),
  deleteCompendium: (...args: unknown[]) => api.deleteCompendium(...args),
  deleteSystem: (...args: unknown[]) => api.deleteSystem(...args),
}));
const { SystemStart } = await import('./start.tsx');
const { SystemBar } = await import('../constructor/world-bar.tsx');
const { useWorld } = await import('../../store/world.ts');
const { useAutosave, markClean } = await import('../../store/autosave.ts');
const { undoEdit } = await import('../../store/world.ts');

const summary = { id: 's1', title: 'Кибер', status: 'published', authorName: 'Лёша', updatedAt: '2026-12-01T00:00:00Z', mine: false };

const stand = () => (
  <MemoryRouter initialEntries={['/author/start']}>
    <Routes>
      <Route path="/author/start" element={<SystemStart />} />
      <Route path="/author/system" element={<SystemBar />} />
    </Routes>
  </MemoryRouter>
);

describe('просмотр образца', () => {
  beforeEach(() => {
    api.listSystems.mockResolvedValue([summary]);
    api.getSystem.mockResolvedValue({ id: 's1', title: 'Кибер', updatedAt: 'v1', system: { id: 's1', name: 'Кибер', effects: {}, grants: [], constants: {}, tables: {} } });
    api.listCompendiums.mockResolvedValue([
      { id: 'b1', title: 'Арсенал', systemId: 's1', authorName: 'Лёша', status: 'published', mine: false },
      { id: 'b2', title: 'Черновик', systemId: 's1', authorName: 'Лёша', status: 'draft', mine: false },
    ]);
    api.getCompendium.mockResolvedValue({ id: 'b1', compendium: { records: [{ id: 'gun', table: 'weapon', label: 'Пушка', cells: {} }] } });
    api.listWorlds.mockResolvedValue([]);
    api.createSystem.mockResolvedValue({ id: 'copy', updatedAt: 'v2' });
    api.copyCompendium.mockImplementation(async (id: string) => ({ id: `${id}-copy`, updatedAt: 'v2' }));
    useWorld.getState().replaceWorld({ system: { id: 'mine', name: 'Моя', effects: {}, grants: [], constants: {}, tables: {} }, compendium: { records: [] }, sheets: [] });
    markClean();
  });
  afterEach(() => { cleanup(); localStorage.clear(); Object.values(api).forEach(fn => fn.mockReset()); });

  const view = async () => {
    render(stand());
    fireEvent.click(screen.getByRole('button', { name: 'Копия образца' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Посмотреть' }));
    await screen.findByText(/открыт для просмотра/);
  };

  it('«Посмотреть» открывает образец с признаком; правка, привоз и отмена ничего не меняют, на сервер ничего не уходит', async () => {
    await view();
    const state = useWorld.getState();
    expect(state.viewing).toEqual({ id: 's1', title: 'Кибер' });
    expect(state.system.name).toBe('Кибер');
    expect(state.compendium.records.map(r => r.id)).toEqual(['gun']);
    expect(api.getCompendium.mock.calls).toEqual([['b1']]);
    expect(screen.queryByRole('button', { name: 'Опубликовать' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Отменить' })).toBeNull();
    state.editSystem(draft => { draft.name = 'Взлом'; });
    fireEvent.keyDown(document, { key: 'z', ctrlKey: true });
    expect(undoEdit()).toBe(false);
    await new Promise(resolve => setTimeout(resolve, 1800));
    expect(useWorld.getState().system.name).toBe('Кибер');
    expect(api.saveSystem).not.toHaveBeenCalled();
    expect(api.createSystem).not.toHaveBeenCalled();
  });

  it('несохранённый черновик: образец не открывается, сказано сохранить', async () => {
    useAutosave.getState().set({ kind: 'dirty' });
    render(stand());
    fireEvent.click(screen.getByRole('button', { name: 'Копия образца' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Посмотреть' }));
    expect(await screen.findByText(/Сначала сохраните свою систему/)).toBeTruthy();
    expect(useWorld.getState().viewing).toBeNull();
    expect(api.getSystem).not.toHaveBeenCalled();
    useAutosave.getState().set({ kind: 'idle' });
  });

  it('«Скопировать себе» делает копию и открывает её без признака', async () => {
    await view();
    fireEvent.click(screen.getByRole('button', { name: 'Скопировать себе' }));
    await waitFor(() => expect(useWorld.getState().viewing).toBeNull());
    expect(api.createSystem.mock.calls[0]![0]).toBe('Кибер — копия');
    expect(api.copyCompendium.mock.calls).toEqual([['b1', 'Арсенал — копия', 'copy']]);
    expect(useWorld.getState().origin.systemId).toBe('copy');
    expect(useWorld.getState().origin.systemMine).toBe(true);
    useWorld.getState().editSystem(draft => { draft.name = 'Своя'; });
    expect(useWorld.getState().system.name).toBe('Своя');
  });

  it('«Закрыть» снимает признак, чужая система из стора уходит, возвращает к списку', async () => {
    await view();
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    await screen.findByText('Мои системы');
    expect(useWorld.getState().viewing).toBeNull();
    expect(useWorld.getState().system.name).not.toBe('Кибер');
  });
});
