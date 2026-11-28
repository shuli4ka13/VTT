// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const listSystems = vi.fn();
vi.mock('../../api/client.ts', async importOriginal => ({
  ...(await importOriginal<typeof import('../../api/client.ts')>()),
  listSystems: (...args: unknown[]) => listSystems(...args),
}));
const { SystemStart } = await import('./start.tsx');
const { useGuide } = await import('../../store/guide.ts');
const start = vi.fn().mockResolvedValue(false);

const draw = () => render(<MemoryRouter><SystemStart /></MemoryRouter>);

describe('первый вход автора', () => {
  beforeEach(() => { useGuide.setState({ start } as never); });
  afterEach(() => { cleanup(); listSystems.mockReset(); start.mockClear(); });

  it('без своих систем — «Пройти урок» и «Взять образец»', async () => {
    listSystems.mockResolvedValue([]);
    draw();
    fireEvent.click(screen.getByText('Продолжить работу'));
    const lesson = await screen.findByRole('button', { name: 'Пройти урок' });
    fireEvent.click(lesson);
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Взять образец' }));
    expect(await screen.findByText('С чего снять копию')).toBeTruthy();
  });

  it('есть своя система — блока первого входа нет', async () => {
    listSystems.mockResolvedValue([{ id: 's1', title: 'Моя', status: 'draft', authorName: 'я', updatedAt: '2026-01-01T00:00:00Z', mine: true }]);
    draw();
    fireEvent.click(screen.getByText('Продолжить работу'));
    await screen.findByText('Моя');
    expect(screen.queryByRole('button', { name: 'Пройти урок' })).toBeNull();
  });
});
