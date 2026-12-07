// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const closed: string[] = [];
const made: unknown[][] = [];
const edited: unknown[][] = [];

vi.mock('../../api/client.ts', () => ({
  onTokenChange: () => () => {},
  onSessionLost: () => () => {},
  listWorlds: async () => [{ id: 'м', title: 'Мир', systemId: 'с', systemName: 'Сис', compendiumIds: ['к1'], compendiumCount: 1, authorName: 'Я', sheetCount: 0, updatedAt: '2026-11-01T10:05:00.000Z', mine: true }],
  listSystems: async () => [{ id: 'с', title: 'с', systemName: 'Сис', authorName: 'Я', updatedAt: '', status: 'published' }],
  listWorldSheets: async () => ({ sheets: [{ id: 'arven', name: 'Арвен', kind: 'Герой' }], kinds: [{ key: 'geroy', label: 'Герой' }] }),
  listCompendiums: async () => [
    { id: 'к1', title: 'Первая книга', systemId: 'с', systemName: 'Сис', authorName: 'Я', itemCount: 3, updatedAt: '', status: 'published' },
    { id: 'к2', title: 'Вторая книга', systemId: 'с', systemName: 'Сис', authorName: 'Он', itemCount: 1, updatedAt: '', status: 'published' },
  ],
  publishWorld: async () => ({ id: 'м' }),
  editWorld: async (...args: unknown[]) => { edited.push(args); return { id: 'м' }; },
  createRoom: async (...args: unknown[]) => { made.push(args); return { id: 'новая' }; },
  getSystem: async () => ({ id: 'с', title: 'с', updatedAt: '', system: { id: 'x', name: 'x', effects: {}, tables: {}, sheets: { герой: { label: 'Герой' } } } }),
  listRooms: async () => [
    { id: 'мой', title: 'Мой стол', worldId: 'м', memberCount: 2, createdAt: '2026-11-01T10:05:00.000Z', gmName: 'Я', gm: true, behind: true },
    { id: 'лист', title: 'Мой Арвен', worldId: 'м', memberCount: 1, createdAt: '2026-11-02T10:05:00.000Z', gmName: '—', gm: false, solo: true },
    { id: 'чужой', title: 'Чужой стол', worldId: 'м', memberCount: 1, createdAt: '2026-10-01T10:05:00.000Z', gmName: 'Он', gm: false },
  ],
  closeRoom: async (id: string) => { closed.push(id); return { ok: true }; },
  currentToken: () => 't',
}));

import { Lobby } from './lobby.tsx';
import { useRoom } from '../../store/room.ts';

describe('лобби: листы без стола', () => {
  afterEach(cleanup);

  it('у стола, отставшего от правил, в списке стоит отметка; у остальных её нет', async () => {
    render(<MemoryRouter><Lobby /></MemoryRouter>);
    await screen.findByText('Мой стол');
    const marks = [...document.querySelectorAll('.lobby-behind')];
    expect(marks.map(node => node.textContent)).toEqual(['вышла новая версия правил']);
    expect(marks[0]!.parentElement!.textContent).toContain('Мой стол');
  });

  it('личная комната — в «Моих листах», среди столов её нет; убрать — после подтверждения', async () => {
    render(<MemoryRouter><Lobby /></MemoryRouter>);
    await screen.findByText('Мой стол');
    expect(screen.getByText('Мои листы')).toBeTruthy();
    const mine = document.querySelector('.solo-mine')!;
    expect(mine.textContent).toContain('Мой Арвен');
    expect(screen.getAllByText('Мой Арвен')).toHaveLength(1);
    closed.length = 0;
    const del = [...mine.querySelectorAll('button')].find(node => node.textContent === 'Удалить')!;
    fireEvent.click(del);
    fireEvent.click(screen.getByRole('button', { name: 'точно убрать' }));
    await waitFor(() => expect(closed).toEqual(['лист']));
  });

  it('«Лист без стола» заводит личную комнату с solo и входит в неё', async () => {
    const joined: string[] = [];
    useRoom.setState({ join: (id: string) => { joined.push(id); } } as never);
    render(<MemoryRouter><Lobby /></MemoryRouter>);
    await screen.findByText('Мой стол');
    fireEvent.click(screen.getByRole('tab', { name: 'Миры' }));
    fireEvent.click(screen.getByRole('button', { name: 'Лист без стола' }));
    fireEvent.change(screen.getByPlaceholderText('имя листа'), { target: { value: 'Борис' } });
    fireEvent.click(screen.getByRole('button', { name: 'Завести лист' }));
    await waitFor(() => expect(joined).toEqual(['новая']));
    expect(made.at(-1)).toEqual(['м', 'Борис', {}]);
  });

  it('готовый лист мира берётся одним нажатием; новый лист можно завести по типу', async () => {
    const joined: string[] = [];
    useRoom.setState({ join: (id: string) => { joined.push(id); } } as never);
    render(<MemoryRouter><Lobby /></MemoryRouter>);
    await screen.findByText('Мой стол');
    fireEvent.click(screen.getByRole('tab', { name: 'Миры' }));
    fireEvent.click(screen.getByRole('button', { name: 'Лист без стола' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Арвен · Герой' }));
    await waitFor(() => expect(joined).toEqual(['новая']));
    expect(made.at(-1)).toEqual(['м', 'Арвен', { sheetId: 'arven' }]);
  });
});

describe('лобби: убрать стол', () => {
  afterEach(cleanup);

  it('«Удалить» есть только у стола, где я ведущий, и зовёт сервер после подтверждения', async () => {
    render(<MemoryRouter><Lobby /></MemoryRouter>);
    await screen.findByText('Мой стол');
    closed.length = 0;
    const own = screen.getAllByRole('button', { name: 'Удалить' }).filter(node => !node.closest('.solo-mine'));
    expect(own).toHaveLength(1);
    fireEvent.click(own[0]!);
    expect(closed).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'точно убрать' }));
    await waitFor(() => expect(closed).toEqual(['мой']));
  });
});

describe('лобби: правка своего мира', () => {
  afterEach(cleanup);

  it('«Изменить» открывает форму мира с его книгами; система не выбирается заново; сохранение шлёт название и книги', async () => {
    render(<MemoryRouter><Lobby /></MemoryRouter>);
    await screen.findByText('Мой стол');
    fireEvent.click(screen.getByRole('tab', { name: 'Миры' }));
    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    await screen.findByText('Изменить мир');
    expect(screen.queryByRole('button', { name: 'другая система' })).toBeNull();
    const first = (await screen.findByText('Первая книга')).closest('label')!.querySelector('input')! as HTMLInputElement;
    const second = screen.getByText('Вторая книга').closest('label')!.querySelector('input')! as HTMLInputElement;
    expect(first.checked).toBe(true);
    expect(second.checked).toBe(false);
    fireEvent.click(second);
    fireEvent.change(screen.getByDisplayValue('Мир'), { target: { value: 'Мир с двумя книгами' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить мир' }));
    await waitFor(() => expect(edited.at(-1)).toEqual(['м', 'Мир с двумя книгами', ['к1', 'к2']]));
    expect(await screen.findByText('Мир «Мир с двумя книгами» сохранён.')).toBeTruthy();
  });
});

describe('лобби: вкладки, поиск и порядок', () => {
  afterEach(cleanup);

  it('сверху три вкладки, видна одна', async () => {
    render(<MemoryRouter><Lobby /></MemoryRouter>);
    await screen.findByText('Мой стол');
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Столы', 'Миры', 'Собрать мир']);
    expect(screen.queryByText('Найти: мир, система, автор', { selector: 'input' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Миры' }));
    expect(screen.getByPlaceholderText('Найти: мир, система, автор')).toBeTruthy();
    expect(screen.queryByText('Мой стол')).toBeNull();
  });

  it('столы идут группами «Вы ведущий / Вы играете / Другие», порядок — внутри группы по заголовку колонки', async () => {
    render(<MemoryRouter><Lobby /></MemoryRouter>);
    await screen.findByText('Мой стол');
    expect([...document.querySelectorAll('.rows-table__band')].map(node => node.textContent)).toEqual(['Вы ведущий', 'Другие столы']);
    const head = (name: RegExp) => screen.getByRole('button', { name }).closest('[role="columnheader"]')!;
    expect(head(/^Создан/).getAttribute('aria-sort')).toBe('descending');
    fireEvent.click(screen.getByRole('button', { name: /^Стол/ }));
    expect(head(/^Стол/).getAttribute('aria-sort')).toBe('ascending');
    expect(head(/^Создан/).getAttribute('aria-sort')).toBe('none');
    fireEvent.click(screen.getByRole('button', { name: /^Стол/ }));
    expect(head(/^Стол/).getAttribute('aria-sort')).toBe('descending');
    expect(document.querySelectorAll('.rows-table__band')).toHaveLength(2);
  });

  it('поиск по столам: по ведущему и по миру; счётчик «1 из 2»', async () => {
    render(<MemoryRouter><Lobby /></MemoryRouter>);
    await screen.findByText('Мой стол');
    fireEvent.change(screen.getByPlaceholderText('Найти: стол, мир, система, ведущий'), { target: { value: 'он' } });
    expect(screen.queryByText('Мой стол')).toBeNull();
    expect(screen.getByRole('button', { name: 'Чужой стол' })).toBeTruthy();
    expect(screen.getByText('1 из 2')).toBeTruthy();
  });

  it('миры: поиск, не нашлось — «Ничего не нашлось» и «Сбросить поиск»', async () => {
    render(<MemoryRouter><Lobby /></MemoryRouter>);
    await screen.findByText('Мой стол');
    fireEvent.click(screen.getByRole('tab', { name: 'Миры' }));
    fireEvent.change(screen.getByPlaceholderText('Найти: мир, система, автор'), { target: { value: 'болота' } });
    expect(screen.getByText('Ничего не нашлось')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить поиск' }));
    expect(screen.getByRole('button', { name: 'Мир' })).toBeTruthy();
    expect(screen.queryByText('Ничего не нашлось')).toBeNull();
  });
});

describe('лобби: продолжить последний стол', () => {
  afterEach(() => { cleanup(); localStorage.removeItem('vtt.lastTable'); });

  it('последний стол — с кнопкой «Продолжить»; без него везде «Войти»', async () => {
    localStorage.setItem('vtt.lastTable', 'чужой');
    render(<MemoryRouter><Lobby /></MemoryRouter>);
    await screen.findByText('Чужой стол');
    expect(screen.getByRole('button', { name: 'Продолжить →' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Войти →' })).toHaveLength(1);
  });
});
