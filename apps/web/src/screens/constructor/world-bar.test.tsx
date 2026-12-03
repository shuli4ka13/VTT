// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const publishSystem = vi.fn();
const saveSystem = vi.fn();
const misfitBooks = vi.fn(async () => [] as unknown[]);
const publishCompendium = vi.fn();
const copyWorld = vi.fn();
vi.mock('../../api/client.ts', async () => {
  const real = await vi.importActual<typeof import('../../api/client.ts')>('../../api/client.ts');
  return {
    ...real,
    publishSystem: (...args: unknown[]) => publishSystem(...args),
    saveSystem: (...args: unknown[]) => saveSystem(...args),
    misfitBooks: () => misfitBooks(),
    publishCompendium: (...args: unknown[]) => publishCompendium(...args),
    copyWorld: (...args: unknown[]) => copyWorld(...args),
  };
});

const { ApiError } = await import('../../api/client.ts');
const { useWorld, publicationOf } = await import('../../store/world.ts');
const { useAutosave, rememberVersion, markClean } = await import('../../store/autosave.ts');
const { useProblemsPanel } = await import('./problems-panel.tsx');
const { SystemBar } = await import('./world-bar.tsx');

const bar = () => render(<MemoryRouter><SystemBar /></MemoryRouter>);

describe('шапка системы: опубликована ли последняя версия', () => {
  beforeEach(() => {
    publishSystem.mockReset();
    saveSystem.mockReset();
    rememberVersion({ system: undefined });
    useWorld.setState(state => ({
      ...state, origin: { mode: 'system', systemId: 'sys-1', publication: 'draft' },
    }));
    markClean();
    useAutosave.getState().set({ kind: 'idle' });
    useProblemsPanel.getState().set(false);
  });
  afterEach(() => { cleanup(); });

  it('ответ сервера переводится в состояние: нет опубликованной — черновик, нет отставания — опубликована, есть — правки', () => {
    expect(publicationOf(undefined)).toBe('draft');
    expect(publicationOf(false)).toBe('live');
    expect(publicationOf(true)).toBe('behind');
  });

  it('у черновика отметка «черновик», у опубликованной — «опубликована», у отстающей — «правки не опубликованы» с подсказкой', () => {
    const view = bar();
    expect(screen.getByText('черновик')).toBeTruthy();
    useWorld.getState().setOrigin({ publication: 'live' });
    view.rerender(<MemoryRouter><SystemBar /></MemoryRouter>);
    expect(screen.getByText('опубликована')).toBeTruthy();
    useWorld.getState().setOrigin({ publication: 'behind' });
    view.rerender(<MemoryRouter><SystemBar /></MemoryRouter>);
    const mark = screen.getByText('правки не опубликованы');
    expect(mark.getAttribute('title')).toContain('Опубликовать');
  });

  it('в уроке отметки нет', () => {
    useWorld.setState(state => ({ ...state, origin: { mode: 'system', lesson: 'first' } }));
    bar();
    expect(screen.queryByText('черновик')).toBeNull();
    expect(screen.queryByText('опубликована')).toBeNull();
  });

  it('публикация даёт «опубликована», правка после неё — «правки не опубликованы»', async () => {
    saveSystem.mockResolvedValue({ id: 'sys-1', updatedAt: 'v2' });
    publishSystem.mockResolvedValue({ id: 'sys-1', updatedAt: 'v3' });
    useWorld.getState().setOrigin({ publication: 'behind' });
    bar();
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));
    await waitFor(() => expect(useWorld.getState().origin.publication).toBe('live'));
    expect(screen.getByText('опубликована')).toBeTruthy();
    expect(screen.queryByText('опубликовано')).toBeNull();

    saveSystem.mockClear();
    await new Promise(resolve => setTimeout(resolve, 1800));
    expect(saveSystem, 'публикация сама по себе не пересохраняет систему').not.toHaveBeenCalled();
    expect(useWorld.getState().origin.publication).toBe('live');

    useWorld.getState().editSystem(draft => { draft.name = 'Правка после публикации'; });
    expect(useWorld.getState().origin.publication, 'сразу с правкой, не дожидаясь сохранения').toBe('behind');
    expect(await screen.findByText('правки не опубликованы')).toBeTruthy();
  });

  it('отказ по линту даёт короткую запись и открывает «Проблемы»', async () => {
    publishSystem.mockRejectedValue(new ApiError('система не готова к публикации: 6 ошибок — смотрите «Проблемы»', 400, [], 'not-ready'));
    bar();
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));
    await waitFor(() => expect(screen.getByText('не опубликовано — ошибки в «Проблемах»')).toBeTruthy());
    expect(useProblemsPanel.getState().open).toBe(true);
  });

  it('прочий отказ остаётся как есть и панель не открывает', async () => {
    publishSystem.mockRejectedValue(new ApiError('сервер недоступен', 500, []));
    bar();
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));
    await waitFor(() => expect(screen.getByText('сервер недоступен')).toBeTruthy());
    expect(useProblemsPanel.getState().open).toBe(false);
  });
});

describe('публикация: компендиумы, которым правила перестанут подходить, и копия с компендиумами', () => {
  beforeEach(() => {
    publishSystem.mockReset();
    publishSystem.mockResolvedValue({ id: 'sys-1', updatedAt: 'v3' });
    saveSystem.mockResolvedValue({ id: 'sys-1', updatedAt: 'v2' });
    useWorld.setState(state => ({ ...state, origin: { mode: 'system', systemId: 'sys-1', publication: 'behind' } }));
    markClean();
    useAutosave.getState().set({ kind: 'idle' });
    localStorage.clear();
  });
  afterEach(() => { cleanup(); misfitBooks.mockResolvedValue([]); });

  it('неподходящий компендиум называется до публикации: свой — с находкой, чужой — с автором; публикация — «Опубликовать всё равно»', async () => {
    misfitBooks.mockResolvedValue([
      { id: 'b1', title: 'Лавка', authorName: 'Я', mine: true, problems: [{ where: 'Компендиум · запись «Меч»', text: 'не заполнено «Вес»' }] },
      { id: 'b2', title: 'Арсенал', authorName: 'Лёша', mine: false, problems: [{ where: 'x', text: 'y' }] },
    ]);
    bar();
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));
    expect(await screen.findByText('После публикации перестанут подходить компендиумы: «Лавка» — Компендиум · запись «Меч»: не заполнено «Вес»; «Арсенал» (автор Лёша)')).toBeTruthy();
    expect(publishSystem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать всё равно' }));
    await waitFor(() => expect(publishSystem).toHaveBeenCalledTimes(1));
  });

  it('без неподходящих компендиумов публикуется сразу', async () => {
    bar();
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));
    await waitFor(() => expect(publishSystem).toHaveBeenCalledTimes(1));
  });

  it('у опубликованной копии кнопка «Копия ждёт» публикует компендиумы и собирает мир из их копий', async () => {
    localStorage.setItem('vtt.copyPlan.sys-1', JSON.stringify({
      books: [{ from: 'b1', to: 'c1', title: 'Лавка — копия' }],
      worlds: [{ id: 'w1', title: 'Мир — копия', compendiumIds: ['b1', 'b9'] }],
    }));
    publishCompendium.mockResolvedValue({ id: 'c1', updatedAt: 'x' });
    copyWorld.mockResolvedValue({ id: 'w2' });
    bar();
    const waiting = await screen.findByRole('button', { name: 'Копия ждёт (2)' });
    expect(waiting.getAttribute('title')).toBe('Копия ждёт: опубликовать компендиумы (1) и собрать миры (1)');
    fireEvent.click(waiting);
    await waitFor(() => expect(copyWorld).toHaveBeenCalledWith('w1', 'Мир — копия', 'sys-1', ['c1']));
    expect(publishCompendium).toHaveBeenCalledWith('c1');
    expect(localStorage.getItem('vtt.copyPlan.sys-1')).toBeNull();
    expect(screen.queryByRole('button', { name: /Копия ждёт/ })).toBeNull();
  });
});
