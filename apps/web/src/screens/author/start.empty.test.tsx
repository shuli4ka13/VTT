// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const api = { listSystems: vi.fn() };
vi.mock('../../api/client.ts', async importOriginal => ({
  ...(await importOriginal<typeof import('../../api/client.ts')>()),
  listSystems: (...args: unknown[]) => api.listSystems(...args),
}));
const { SystemStart, matchTitle } = await import('./start.tsx');

const sys = (id: string, title: string) =>
  ({ id, title, status: 'published', authorName: 'Лёша', updatedAt: '2026-12-01T00:00:00Z', mine: true });

describe('списки автора', () => {
  afterEach(() => { cleanup(); api.listSystems.mockReset(); });

  it('пустой список: кнопка «Начать с нуля» открывает название новой системы', async () => {
    api.listSystems.mockResolvedValue([]);
    render(<MemoryRouter><SystemStart /></MemoryRouter>);
    fireEvent.click(screen.getByText('Продолжить работу'));
    await screen.findByText('Систем пока нет');
    fireEvent.click(screen.getAllByRole('button', { name: 'Начать с нуля' }).at(-1)!);
    expect(await screen.findByText('Как назовём систему')).toBeTruthy();
  });

  it('поиск по названию отбирает строки без учёта регистра', () => {
    const list = [sys('1', 'Кибер'), sys('2', 'Фэнтези')];
    expect(matchTitle(list, 'КИБ').map(x => x.id)).toEqual(['1']);
    expect(matchTitle(list, '  ').length).toBe(2);
  });

  it('поле поиска в списке сужает его', async () => {
    api.listSystems.mockResolvedValue([sys('1', 'Кибер'), sys('2', 'Фэнтези')]);
    render(<MemoryRouter><SystemStart /></MemoryRouter>);
    fireEvent.click(screen.getByText('Продолжить работу'));
    await screen.findByText('Фэнтези');
    fireEvent.change(screen.getByPlaceholderText('Название системы'), { target: { value: 'киб' } });
    expect(screen.queryByText('Фэнтези')).toBeNull();
    expect(screen.getByText('Кибер')).toBeTruthy();
  });
});
