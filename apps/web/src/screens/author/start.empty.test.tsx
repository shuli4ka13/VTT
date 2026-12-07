// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const api = { listSystems: vi.fn() };
vi.mock('../../api/client.ts', async importOriginal => ({
  ...(await importOriginal<typeof import('../../api/client.ts')>()),
  listSystems: (...args: unknown[]) => api.listSystems(...args),
}));
const { SystemStart } = await import('./start.tsx');

const sys = (id: string, title: string) =>
  ({ id, title, status: 'published', authorName: 'Лёша', updatedAt: '2026-12-01T00:00:00Z', mine: true });

describe('списки автора', () => {
  afterEach(() => { cleanup(); api.listSystems.mockReset(); });

  it('пустой список: кнопка «Система с нуля» открывает название новой системы', async () => {
    api.listSystems.mockResolvedValue([]);
    render(<MemoryRouter><SystemStart /></MemoryRouter>);
    await screen.findByText('Систем пока нет');
    fireEvent.click(screen.getAllByRole('button', { name: 'Система с нуля' }).at(-1)!);
    expect(await screen.findByText('Как назовём систему')).toBeTruthy();
  });

  it('поле поиска сужает список без учёта регистра и подсвечивает совпадение', async () => {
    api.listSystems.mockResolvedValue([sys('1', 'Кибер'), sys('2', 'Фэнтези')]);
    render(<MemoryRouter><SystemStart /></MemoryRouter>);
    await screen.findByText('Фэнтези');
    fireEvent.change(screen.getByPlaceholderText('Найти: название, автор'), { target: { value: 'КИБ' } });
    expect(screen.queryByText('Фэнтези')).toBeNull();
    expect(screen.getByRole('button', { name: 'Кибер' })).toBeTruthy();
    expect([...document.querySelectorAll('mark')].map(node => node.textContent)).toContain('Киб');
    expect(screen.getByText('1 из 2')).toBeTruthy();
  });

  it('поиск идёт по всем видимым колонкам: по состоянию тоже; пустой результат — «Ничего не нашлось» и сброс', async () => {
    api.listSystems.mockResolvedValue([sys('1', 'Кибер'), { ...sys('2', 'Фэнтези'), status: 'draft' }]);
    render(<MemoryRouter><SystemStart /></MemoryRouter>);
    await screen.findByText('Фэнтези');
    const find = screen.getByPlaceholderText('Найти: название, автор');
    fireEvent.change(find, { target: { value: 'черновик' } });
    expect(screen.queryByRole('button', { name: 'Кибер' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Фэнтези' })).toBeTruthy();
    fireEvent.change(find, { target: { value: 'болота' } });
    expect(screen.getByText('Ничего не нашлось')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить поиск' }));
    expect(screen.getByRole('button', { name: 'Фэнтези' })).toBeTruthy();
  });

  it('щелчок по заголовку задаёт порядок по колонке, второй — обратный', async () => {
    api.listSystems.mockResolvedValue([sys('1', 'Бета'), sys('2', 'Альфа')]);
    render(<MemoryRouter><SystemStart /></MemoryRouter>);
    await screen.findByText('Альфа');
    const names = () => [...document.querySelectorAll('.rows-table__row .rows-table__open')].map(node => node.textContent);
    fireEvent.click(screen.getByRole('button', { name: 'Система' }));
    expect(names()).toEqual(['Альфа', 'Бета']);
    fireEvent.click(screen.getByRole('button', { name: /^Система/ }));
    expect(names()).toEqual(['Бета', 'Альфа']);
  });
});
