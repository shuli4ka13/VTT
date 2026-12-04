// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { render } from '@testing-library/react';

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
    render(<Lobby />);
    await screen.findByText('Мой стол');
    const marks = [...document.querySelectorAll('.lobby-behind')];
    expect(marks.map(node => node.textContent)).toEqual(['вышла новая версия правил']);
    expect(marks[0]!.parentElement!.textContent).toContain('Мой стол');
  });

  it('личная комната — в «Моих листах», среди столов её нет; убрать — после подтверждения', async () => {
    render(<Lobby />);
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
    render(<Lobby />);
    await screen.findByText('Мой стол');
    fireEvent.click(screen.getByRole('button', { name: 'Миры' }));
    fireEvent.click(screen.getByRole('button', { name: 'Лист без стола' }));
    fireEvent.change(screen.getByPlaceholderText('имя листа'), { target: { value: 'Борис' } });
    fireEvent.click(screen.getByRole('button', { name: 'Завести лист' }));
    await waitFor(() => expect(joined).toEqual(['новая']));
    expect(made.at(-1)).toEqual(['м', 'Борис', {}]);
  });

  it('готовый лист мира берётся одним нажатием; новый лист можно завести по типу', async () => {
    const joined: string[] = [];
    useRoom.setState({ join: (id: string) => { joined.push(id); } } as never);
    render(<Lobby />);
    await screen.findByText('Мой стол');
    fireEvent.click(screen.getByRole('button', { name: 'Миры' }));
    fireEvent.click(screen.getByRole('button', { name: 'Лист без стола' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Арвен · Герой' }));
    await waitFor(() => expect(joined).toEqual(['новая']));
    expect(made.at(-1)).toEqual(['м', 'Арвен', { sheetId: 'arven' }]);
  });
});

describe('лобби: убрать стол', () => {
  afterEach(cleanup);

  it('«Удалить» есть только у стола, где я ведущий, и зовёт сервер после подтверждения', async () => {
    render(<Lobby />);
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
    render(<Lobby />);
    await screen.findByText('Мой стол');
    fireEvent.click(screen.getByRole('button', { name: 'Миры' }));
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

import { sortRooms, sortWorlds } from './lobby.tsx';

const world = (id: string, title: string, systemName: string, updatedAt: string) =>
  ({ id, title, systemId: 'с', systemName, compendiumIds: [], compendiumCount: 0, authorName: 'Я', sheetCount: 0, updatedAt });
const room = (id: string, worldId: string, createdAt: string) =>
  ({ id, title: id, worldId, memberCount: 1, createdAt, gmName: 'Я', gm: false });

describe('лобби: одна вкладка и порядок', () => {
  afterEach(cleanup);

  it('сверху три кнопки, видна одна вкладка', async () => {
    render(<Lobby />);
    await screen.findByText('Мой стол');
    expect(screen.queryByText('Собранные миры')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Миры' }));
    expect(screen.getByText('Собранные миры')).toBeTruthy();
    expect(screen.queryByText('Мой стол')).toBeNull();
  });

  const worlds = [world('б', 'Бездна', 'Альфа', '2026-11-02'), world('а', 'Арка', 'Бета', '2026-11-01')];
  const rooms = [room('старый в Бездне', 'б', '2026-10-01'), room('новый в Арке', 'а', '2026-11-05'), room('новый в Бездне', 'б', '2026-11-03')];

  it('столы: по времени — новые сверху, по миру и по системе — группами, внутри новые сверху', () => {
    expect(sortRooms(rooms, worlds, 'time').map(r => r.id)).toEqual(['новый в Арке', 'новый в Бездне', 'старый в Бездне']);
    expect(sortRooms(rooms, worlds, 'world').map(r => r.id)).toEqual(['новый в Арке', 'новый в Бездне', 'старый в Бездне']);
    expect(sortRooms(rooms, worlds, 'system').map(r => r.id)).toEqual(['новый в Бездне', 'старый в Бездне', 'новый в Арке']);
  });

  it('миры: по времени — свежие сверху, по миру — по названию, по системе — по системе', () => {
    expect(sortWorlds(worlds, 'time').map(w => w.id)).toEqual(['б', 'а']);
    expect(sortWorlds(worlds, 'world').map(w => w.id)).toEqual(['а', 'б']);
    expect(sortWorlds(worlds, 'system').map(w => w.id)).toEqual(['б', 'а']);
  });
});

describe('лобби: продолжить последний стол', () => {
  afterEach(() => { cleanup(); localStorage.removeItem('vtt.lastTable'); });

  it('последний стол — с кнопкой «Продолжить»; без него везде «Войти»', async () => {
    localStorage.setItem('vtt.lastTable', 'чужой');
    render(<Lobby />);
    await screen.findByText('Чужой стол');
    expect(screen.getByRole('button', { name: 'Продолжить' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Войти' })).toHaveLength(1);
  });
});
