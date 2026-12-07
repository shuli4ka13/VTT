// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const api = {
  listSystems: vi.fn(), getSystem: vi.fn(), createSystem: vi.fn(),
  listCompendiums: vi.fn(), listWorlds: vi.fn(), copyCompendium: vi.fn(),
  deleteCompendium: vi.fn(), deleteSystem: vi.fn(),
};
vi.mock('../../api/client.ts', async importOriginal => ({
  ...(await importOriginal<typeof import('../../api/client.ts')>()),
  listSystems: (...args: unknown[]) => api.listSystems(...args),
  getSystem: (...args: unknown[]) => api.getSystem(...args),
  createSystem: (...args: unknown[]) => api.createSystem(...args),
  listCompendiums: (...args: unknown[]) => api.listCompendiums(...args),
  listWorlds: (...args: unknown[]) => api.listWorlds(...args),
  copyCompendium: (...args: unknown[]) => api.copyCompendium(...args),
  deleteCompendium: (...args: unknown[]) => api.deleteCompendium(...args),
  deleteSystem: (...args: unknown[]) => api.deleteSystem(...args),
}));
const { SystemStart } = await import('./start.tsx');

const book = (id: string, title: string, status: 'draft' | 'published', mine: boolean) =>
  ({ id, title, systemId: 's1', systemName: 'Кибер', authorName: mine ? 'Я' : 'Лёша', itemCount: 3, updatedAt: '2026-12-01T00:00:00Z', status, mine });

describe('копия системы забирает компендиумы и миры', () => {
  afterEach(() => { cleanup(); localStorage.clear(); Object.values(api).forEach(fn => fn.mockReset()); });

  it('галочки: опубликованные и свои компендиумы отмечены, чужой черновик не показан; свой мир отмечен, чужой нет; копии компендиумов заводятся, план мира — в браузере', async () => {
    api.listSystems.mockResolvedValue([{ id: 's1', title: 'Кибер', status: 'published', authorName: 'Лёша', updatedAt: '2026-12-01T00:00:00Z', mine: false }]);
    api.getSystem.mockResolvedValue({ id: 's1', title: 'Кибер', updatedAt: 'v1', system: { id: 's1', name: 'Кибер' } });
    api.listCompendiums.mockResolvedValue([book('b1', 'Арсенал', 'published', false), book('b2', 'Черновик Лёши', 'draft', false), book('b3', 'Моя лавка', 'draft', true)]);
    api.listWorlds.mockResolvedValue([
      { id: 'w1', title: 'Город', systemId: 's1', systemName: 'Кибер', compendiumIds: ['b1'], compendiumCount: 1, authorName: 'Я', sheetCount: 2, updatedAt: 'x', mine: true },
      { id: 'w2', title: 'Чужой город', systemId: 's1', systemName: 'Кибер', compendiumIds: [], compendiumCount: 0, authorName: 'Лёша', sheetCount: 1, updatedAt: 'x', mine: false },
    ]);
    api.createSystem.mockResolvedValue({ id: 'copy', updatedAt: 'v1' });
    api.copyCompendium.mockImplementation(async (id: string) => ({ id: `${id}-copy`, updatedAt: 'v1' }));
    render(<MemoryRouter><SystemStart /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Копия образца' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Снять копию' }));
    expect(await screen.findByText('Копия «Кибер — копия»')).toBeTruthy();
    const box = (name: string) => screen.getByText(name).closest('label')!.querySelector('input')!;
    expect(box('Арсенал').checked).toBe(true);
    expect(box('Моя лавка').checked).toBe(true);
    expect(screen.queryByText('Черновик Лёши')).toBeNull();
    expect(box('Город').checked).toBe(true);
    expect(box('Чужой город').checked).toBe(false);
    fireEvent.click(box('Моя лавка'));
    fireEvent.click(screen.getByRole('button', { name: 'Сделать копию' }));
    await waitFor(() => expect(localStorage.getItem('vtt.copyPlan.copy')).not.toBeNull());
    expect(api.copyCompendium.mock.calls).toEqual([['b1', 'Арсенал — копия', 'copy']]);
    expect(JSON.parse(localStorage.getItem('vtt.copyPlan.copy')!)).toEqual({
      books: [{ from: 'b1', to: 'b1-copy', title: 'Арсенал — копия' }],
      worlds: [{ id: 'w1', title: 'Город — копия', compendiumIds: ['b1'] }],
    });
  });

  it('сбой копии книги посередине: созданные копии и новая система убираются, плана-сироты нет', async () => {
    api.listSystems.mockResolvedValue([{ id: 's1', title: 'Кибер', status: 'published', authorName: 'Лёша', updatedAt: '2026-12-01T00:00:00Z', mine: false }]);
    api.getSystem.mockResolvedValue({ id: 's1', title: 'Кибер', updatedAt: 'v1', system: { id: 's1', name: 'Кибер' } });
    api.listCompendiums.mockResolvedValue([book('b1', 'Арсенал', 'published', false), book('b3', 'Моя лавка', 'draft', true)]);
    api.listWorlds.mockResolvedValue([]);
    api.createSystem.mockResolvedValue({ id: 'copy', updatedAt: 'v1' });
    api.copyCompendium.mockImplementation(async (id: string) => {
      if (id === 'b3') throw new Error('книги нет');
      return { id: `${id}-copy`, updatedAt: 'v1' };
    });
    api.deleteCompendium.mockResolvedValue({ ok: true });
    api.deleteSystem.mockResolvedValue({ ok: true });
    render(<MemoryRouter><SystemStart /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Копия образца' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Снять копию' }));
    await screen.findByText('Копия «Кибер — копия»');
    fireEvent.click(screen.getByRole('button', { name: 'Сделать копию' }));
    await screen.findByText('книги нет');
    expect(api.deleteCompendium.mock.calls).toEqual([['b1-copy']]);
    expect(api.deleteSystem.mock.calls).toEqual([['copy']]);
    expect(localStorage.getItem('vtt.copyPlan.copy')).toBeNull();
  });
});
