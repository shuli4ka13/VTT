// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor, act } from '@testing-library/react';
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
const { useWorld, publicationOf, setHistoryClock } = await import('../../store/world.ts');
const { useHistory } = await import('../../store/history.ts');
const { useAutosave, rememberVersion, markClean } = await import('../../store/autosave.ts');
const { useProblemsPanel } = await import('./problems-panel.tsx');
const { useLocale } = await import('../../store/locale.ts');
const { SystemBar } = await import('./world-bar.tsx');

const publishNow = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));
  if (useWorld.getState().origin.publication === 'draft') fireEvent.click(screen.getByRole('button', { name: 'Точно: увидят все' }));
};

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

  it('после публикации рядом со статусом видно номер версии', async () => {
    saveSystem.mockResolvedValue({ id: 'sys-1', updatedAt: 'v2' });
    publishSystem.mockResolvedValue({ id: 'sys-1', updatedAt: 'v3', version: 2 });
    bar();
    expect(screen.queryByText('версия 2')).toBeNull();
    publishNow();
    expect(await screen.findByText('версия 2')).toBeTruthy();
  });

  it('отказ по линту даёт короткую запись и открывает «Проблемы»', async () => {
    publishSystem.mockRejectedValue(new ApiError('система не готова к публикации: 6 ошибок — смотрите «Проблемы»', 400, [], 'not-ready'));
    bar();
    publishNow();
    await waitFor(() => expect(screen.getByText('не опубликовано — ошибки в «Проблемах»')).toBeTruthy());
    expect(useProblemsPanel.getState().open).toBe(true);
  });

  it('прочий отказ остаётся как есть и панель не открывает', async () => {
    publishSystem.mockRejectedValue(new ApiError('сервер недоступен', 500, []));
    bar();
    publishNow();
    await waitFor(() => expect(screen.getByText('сервер недоступен')).toBeTruthy());
    expect(useProblemsPanel.getState().open).toBe(false);
  });
});

describe('публикация: подтверждение и следующий шаг', () => {
  beforeEach(() => {
    publishSystem.mockReset();
    useWorld.setState(state => ({ ...state, origin: { mode: 'system', systemId: 'sys-1', publication: 'draft' } }));
    markClean();
    useAutosave.getState().set({ kind: 'idle' });
  });
  afterEach(() => { cleanup(); });

  it('первая публикация — два шага той же кнопкой, отмена возвращает кнопку', async () => {
    publishSystem.mockResolvedValue({ id: 'sys-1', updatedAt: 'v3', version: 1 });
    bar();
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));
    expect(publishSystem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'отмена' }));
    expect(screen.getByRole('button', { name: 'Опубликовать' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));
    fireEvent.click(screen.getByRole('button', { name: 'Точно: увидят все' }));
    await waitFor(() => expect(publishSystem).toHaveBeenCalledTimes(1));
  });

  it('повторная публикация — одним нажатием, после неё подсказка с версией, правка её снимает', async () => {
    publishSystem.mockResolvedValue({ id: 'sys-1', updatedAt: 'v3', version: 4 });
    useWorld.getState().setOrigin({ publication: 'behind' });
    bar();
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));
    expect(await screen.findByText(/Опубликовано, версия 4/)).toBeTruthy();
    expect(screen.getByRole('link', { name: '«Собрать мир»' }).getAttribute('href')).toBe('/play');
    act(() => { useWorld.getState().editSystem(draft => { draft.name = 'Иначе'; }); });
    await waitFor(() => expect(screen.queryByText(/Опубликовано, версия 4/)).toBeNull());
  });
});

describe('шапка на узком экране', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
    });
    useWorld.setState(state => ({ ...state, origin: { mode: 'system', systemId: 'sys-1', publication: 'draft' } }));
    useProblemsPanel.getState().set(false);
  });
  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(window, 'matchMedia');
  });

  it('на виду «Опубликовать», «Проблемы» и остальное — в меню «⋯»; Esc и касание вне закрывают, выбор пункта тоже', () => {
    bar();
    expect(screen.getByRole('button', { name: 'Опубликовать' })).toBeTruthy();
    expect(document.querySelector('.appbar__row > [data-guide="problems"] button')).toBeNull();
    expect(screen.queryByText('сменить систему')).toBeNull();
    expect(screen.queryByText(/язык:/)).toBeNull();
    const more = screen.getByRole('button', { name: 'ещё' });
    expect(more.getAttribute('aria-haspopup')).toBe('menu');
    expect(more.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('сменить систему')).toBeTruthy();
    expect(screen.getByText(/язык:/)).toBeTruthy();
    expect(document.querySelector('.bar-menu__list [data-guide="problems"] button')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('сменить систему')).toBeNull();

    fireEvent.click(more);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByText('сменить систему')).toBeNull();

    fireEvent.click(more);
    fireEvent.click(screen.getByText(/язык:/));
    expect(screen.queryByText('сменить систему')).toBeNull();
    useLocale.getState().setLang('ru');
  });

  it('на широком экране редкое тоже в меню «⋯», а «Обучение», «Проблемы» и «Опубликовать» на виду', () => {
    Reflect.deleteProperty(window, 'matchMedia');
    bar();
    expect(screen.queryByText('сменить систему')).toBeNull();
    expect(screen.getByText('Опубликовать')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ещё' }));
    expect(screen.getByText('сменить систему')).toBeTruthy();
  });
});

describe('публикация: компендиумы, которым правила перестанут подходить, и копия с компендиумами', () => {
  beforeEach(() => {
    publishSystem.mockReset();
    publishSystem.mockResolvedValue({ id: 'sys-1', updatedAt: 'v3', version: 2 });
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
    expect(await screen.findByText('К этой версии перестанут подходить компендиумы: «Лавка» — Компендиум · запись «Меч»: не заполнено «Вес»; «Арсенал» (автор Лёша)')).toBeTruthy();
    expect(publishSystem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать всё равно' }));
    await waitFor(() => expect(publishSystem).toHaveBeenCalledTimes(1));
  });

  it('проверка компендиумов не удалась — об этом сказано, публикация ждёт второго нажатия и уходит с известной версией черновика', async () => {
    misfitBooks.mockRejectedValue(new Error('нет связи'));
    publishSystem.mockResolvedValue({ id: 'sys-1', updatedAt: 'v9' });
    rememberVersion({ system: 'v7' });
    bar();
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));
    expect(await screen.findByText('Не удалось проверить, подходят ли компендиумы к этой версии')).toBeTruthy();
    expect(publishSystem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Точно: увидят все' }));
    await waitFor(() => expect(publishSystem).toHaveBeenCalledWith('sys-1', 'v7'));
  });

  it('у опубликованной копии строка «Копия ждёт» публикует компендиумы и собирает мир из их копий', async () => {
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

describe('шапка системы: отмена правки', () => {
  beforeEach(() => {
    useWorld.setState(state => ({ ...state, origin: { mode: 'system', systemId: 'sys-1', publication: 'draft' } }));
    markClean();
  });
  afterEach(() => { cleanup(); });

  it('кнопки «Отменить» и «Вернуть» и клавиши Ctrl+Z / Shift+Ctrl+Z; в поле ввода клавиши не перехватываются', () => {
    let time = 0;
    setHistoryClock(() => (time += 5_000));
    useHistory.getState().clear();
    useWorld.getState().editSystem(draft => { draft.name = 'До'; });
    bar();
    const undo = screen.getByRole('button', { name: 'Отменить' });
    const redo = screen.getByRole('button', { name: 'Вернуть' });
    act(() => { useWorld.getState().editSystem(draft => { draft.name = 'После'; }); });
    expect(undo).toHaveProperty('disabled', false);
    expect(redo).toHaveProperty('disabled', true);
    fireEvent.click(undo);
    expect(useWorld.getState().system.name).toBe('До');
    expect(redo).toHaveProperty('disabled', false);
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(useWorld.getState().system.name).toBe('После');
    const field = document.querySelector('input')!;
    fireEvent.keyDown(field, { key: 'z', ctrlKey: true });
    expect(useWorld.getState().system.name).toBe('После');
    fireEvent.keyDown(document.body, { key: 'z', metaKey: true });
    expect(useWorld.getState().system.name).toBe('До');
  });
});
