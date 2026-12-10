// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { TableScreen } from './table.tsx';
import { BackdropPanel } from './backdrop.tsx';
import { freshKey } from './fresh-key.ts';
import { useRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { tableSocket } from '../../api/socket.ts';
import type { RoomState } from '@vtt/schema';

const A = 'https://img.test/a.png';
const B = 'https://img.test/b.png';

const room = (backdrop?: RoomState['backdrop']): RoomState => ({
  id: 'к', title: 'Стол',
  members: [{ userId: 'g', name: 'Ведущий', role: 'gm' }, { userId: 'p', name: 'Игрок', role: 'player', sheetId: 'а' }],
  system: { id: 'x', name: 'x', tables: {}, effects: {} },
  compendium: { records: [] },
  sheets: [{ id: 'а', systemId: 'x', name: 'Арвен', values: {}, has: [], effects: [] }],
  ...(backdrop ? { backdrop } : {}),
} as unknown as RoomState);

const narrow = (on: boolean) => {
  if (!on) { Reflect.deleteProperty(window, 'matchMedia'); return; }
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
};

const show = (state: RoomState, user: string, width: 'narrow' | 'wide' = 'wide', path = '/') => {
  narrow(width === 'narrow');
  useSession.setState(s => ({ ...s, userId: user }));
  useRoom.setState(s => ({ ...s, room: state, log: [], error: null }));
  return render(<MemoryRouter initialEntries={[path]}><TableScreen /></MemoryRouter>);
};

const sent: unknown[][] = [];
const original = tableSocket.setBackdrop.bind(tableSocket);

describe('фон стола', () => {
  beforeEach(() => { sent.length = 0; tableSocket.setBackdrop = (...args: unknown[]) => { sent.push(args); }; });
  afterEach(() => { cleanup(); narrow(false); tableSocket.setBackdrop = original; useSession.setState(s => ({ ...s, userId: '' })); });

  it('у игрока под фишками картинка текущего фона, без поля — нет; ссылка не в стиле', () => {
    show(room({ art: A }), 'p');
    const img = document.querySelector<HTMLImageElement>('.stage__img')!;
    expect(img.getAttribute('src')).toBe(A);
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(document.body.innerHTML).not.toMatch(/style="[^"]*img\.test/);
    cleanup();
    show(room(), 'p');
    expect(document.querySelector('.stage__img')).toBeNull();
  });

  it('ошибка загрузки убирает картинку', () => {
    show(room({ art: A }), 'p');
    fireEvent.error(document.querySelector('.stage__img')!);
    expect(document.querySelector('.stage__img')).toBeNull();
  });

  it('битая картинка: ни затемнения, ни картинки; новая ссылка возвращает картинку', () => {
    const view = show(room({ art: A }), 'p');
    fireEvent.error(document.querySelector('.stage__img')!);
    expect(document.querySelector('.stage__veil')).toBeNull();
    useRoom.setState(s => ({ ...s, room: room({ art: B }) }));
    view.rerender(<MemoryRouter><TableScreen /></MemoryRouter>);
    expect(document.querySelector('.stage__img')!.getAttribute('src')).toBe(B);
    expect(document.querySelector('.stage__veil')).not.toBeNull();
  });

  it('подраздел «Фон» есть у ведущего и нет у игрока', () => {
    show(room(), 'g', 'narrow', '/?view=desk');
    expect(screen.getByRole('tab', { name: 'Фон' })).toBeTruthy();
    cleanup();
    show(room(), 'p', 'narrow', '/?view=desk');
    expect(screen.queryByRole('tab', { name: 'Фон' })).toBeNull();
    cleanup();
    show(room(), 'p');
    expect(screen.queryByText('Фон стола')).toBeNull();
  });
});

describe('блок «Фон» ведущего', () => {
  const list = [{ id: 'les', label: 'Лес', art: A }, { id: 'more', label: 'Море', art: B }];
  beforeEach(() => { sent.length = 0; tableSocket.setBackdrop = (...args: unknown[]) => { sent.push(args); }; useRoom.setState(s => ({ ...s, error: null })); });
  afterEach(() => { cleanup(); tableSocket.setBackdrop = original; });

  const mount = (backdrop: RoomState['backdrop']) => render(<BackdropPanel room={room(backdrop)} />);

  it('плитка делает фон текущим, «без фона» шлёт без now', () => {
    mount({ list, now: 'les' });
    fireEvent.click(screen.getByRole('button', { name: 'Море' }));
    fireEvent.click(screen.getByRole('button', { name: 'без фона' }));
    expect(sent).toEqual([['к', { list, now: 'more' }], ['к', { list }]]);
  });

  it('два быстрых «убрать» без ответа сервера: второе уходит без первого убранного', () => {
    mount({ list, now: 'les' });
    fireEvent.click(screen.getByRole('button', { name: 'убрать: Лес' }));
    expect(screen.queryByText('Лес')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'убрать: Море' }));
    expect(sent).toEqual([['к', { list: [list[1]] }], ['к', { list: [] }]]);
  });

  it('«клетка, точек картинки»: число 8–512 уходит в фон, пусто снимает, лишнее не уходит', () => {
    mount({ list: [{ ...list[0]!, cell: 70 }, list[1]!], now: 'les' });
    expect(screen.getAllByText('сетка ляжет поверх картинки').length).toBeGreaterThan(0);
    const les = screen.getByLabelText('Клетка, точек картинки: Лес') as HTMLInputElement;
    const more = screen.getByLabelText('Клетка, точек картинки: Море') as HTMLInputElement;
    expect(les.value).toBe('70');
    expect(more.value).toBe('');
    fireEvent.change(more, { target: { value: '100' } });
    fireEvent.blur(more);
    expect(sent.at(-1)).toEqual(['к', { list: [{ ...list[0]!, cell: 70 }, { ...list[1]!, cell: 100 }], now: 'les' }]);
    const count = sent.length;
    fireEvent.change(more, { target: { value: '7' } });
    fireEvent.blur(more);
    fireEvent.change(more, { target: { value: 'много' } });
    fireEvent.blur(more);
    expect(sent).toHaveLength(count);
    fireEvent.change(les, { target: { value: '' } });
    fireEvent.keyDown(les, { key: 'Enter' });
    expect(sent.at(-1)![1]).toEqual({ list: [list[0], { ...list[1]!, cell: 100 }], now: 'les' });
  });

  it('убрать не текущий оставляет now', () => {
    mount({ list, now: 'les' });
    fireEvent.click(screen.getByRole('button', { name: 'убрать: Море' }));
    expect(sent).toEqual([['к', { list: [list[0]], now: 'les' }]]);
  });

  it('добавить и сразу плитка: новый фон остаётся во втором сообщении', () => {
    mount({ list: [list[0]!] });
    fireEvent.change(screen.getByLabelText('Название фона'), { target: { value: 'Море' } });
    fireEvent.change(screen.getByLabelText('Ссылка на картинку'), { target: { value: B } });
    fireEvent.click(screen.getByRole('button', { name: 'добавить фон' }));
    fireEvent.click(screen.getByRole('button', { name: 'Лес' }));
    expect(sent[1]).toEqual(['к', { list: [list[0], { id: 'more', label: 'Море', art: B }], now: 'les' }]);
  });

  it('добавить: ключ латиницей, повтор с номером; кнопка выключена при плохой ссылке', () => {
    mount({ list: [{ id: 'v_lesu', label: 'В лесу', art: A }] });
    const add = screen.getByRole('button', { name: 'добавить фон' }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText('Название фона'), { target: { value: 'В лесу' } });
    fireEvent.change(screen.getByLabelText('Ссылка на картинку'), { target: { value: 'Https://img.test/a.png' } });
    expect(add.disabled).toBe(true);
    expect(within(document.body).getByRole('alert').textContent).toContain('http');
    fireEvent.change(screen.getByLabelText('Ссылка на картинку'), { target: { value: B } });
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    expect(sent).toEqual([['к', { list: [{ id: 'v_lesu', label: 'В лесу', art: A }, { id: 'v_lesu_2', label: 'В лесу', art: B }] }]]);
    expect(document.body.textContent).not.toContain('v_lesu');
  });

  it('название в 64 русских знака и его повтор дают ключи не длиннее 64', () => {
    const name = 'щ'.repeat(64);
    const made = (taken: string[]) => freshKey(name, new Set(taken), 'backdrop');
    const first = made([]);
    const second = made([first]);
    expect(first.length).toBeLessThanOrEqual(64);
    expect(second.length).toBeLessThanOrEqual(64);
    expect(second).not.toBe(first);
    expect(first).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(second).toMatch(/^[a-z][a-z0-9_]*$/);
    const latin = 'a'.repeat(64);
    expect(freshKey(latin, new Set([latin]), 'x')).toHaveLength(64);
  });

  it('длинное название в форме: ключ не длиннее 64', () => {
    mount({ list: [] });
    fireEvent.change(screen.getByLabelText('Название фона'), { target: { value: 'Ж'.repeat(64) } });
    fireEvent.change(screen.getByLabelText('Ссылка на картинку'), { target: { value: A } });
    fireEvent.click(screen.getByRole('button', { name: 'добавить фон' }));
    const id = (sent[0]![1] as { list: { id: string }[] }).list[0]!.id;
    expect(id.length).toBeLessThanOrEqual(64);
  });

  it('отказ сервера: поля остаются, строка ошибки видна; чужая ошибка комнаты не показывается', () => {
    useRoom.setState(s => ({ ...s, error: 'чужое' }));
    mount({ list: [] });
    expect(screen.queryByText('чужое')).toBeNull();
    fireEvent.change(screen.getByLabelText('Название фона'), { target: { value: 'Лес' } });
    fireEvent.change(screen.getByLabelText('Ссылка на картинку'), { target: { value: A } });
    fireEvent.click(screen.getByRole('button', { name: 'добавить фон' }));
    expect(screen.queryByText('чужое')).toBeNull();
    act(() => { useRoom.setState(s => ({ ...s, error: 'отказ' })); });
    expect(screen.getByText('отказ')).toBeTruthy();
    expect((screen.getByLabelText('Название фона') as HTMLInputElement).value).toBe('Лес');
    expect((screen.getByLabelText('Ссылка на картинку') as HTMLInputElement).value).toBe(A);
  });

  it('пришёл новый фон — поля очищаются', () => {
    const view = mount({ list: [] });
    fireEvent.change(screen.getByLabelText('Название фона'), { target: { value: 'Лес' } });
    fireEvent.change(screen.getByLabelText('Ссылка на картинку'), { target: { value: A } });
    fireEvent.click(screen.getByRole('button', { name: 'добавить фон' }));
    view.rerender(<BackdropPanel room={room({ list: [{ id: 'les', label: 'Лес', art: A }] })} />);
    expect((screen.getByLabelText('Название фона') as HTMLInputElement).value).toBe('');
  });

  it('предпросмотр появляется после паузы в наборе', () => {
    vi.useFakeTimers();
    try {
      mount({ list: [] });
      fireEvent.change(screen.getByLabelText('Ссылка на картинку'), { target: { value: A } });
      expect(document.querySelector('.backdrop__pic--preview')).toBeNull();
      act(() => { vi.advanceTimersByTime(500); });
      expect(document.querySelector('.backdrop__pic--preview')).not.toBeNull();
    } finally { vi.useRealTimers(); }
  });

  it('библиотека на 24 фона полна — добавить нельзя', () => {
    const many = Array.from({ length: 24 }, (_, i) => ({ id: `f${i}`, label: `Ф${i}`, art: A }));
    mount({ list: many });
    fireEvent.change(screen.getByLabelText('Ссылка на картинку'), { target: { value: B } });
    expect((screen.getByRole('button', { name: 'добавить фон' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/уже 24 фона/)).toBeTruthy();
  });
});
