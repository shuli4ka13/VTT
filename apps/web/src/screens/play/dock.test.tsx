// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { Suspense } from 'react';
import PlayApp from '../../apps/play.tsx';
import { useRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { tableSocket } from '../../api/socket.ts';
import type { RoomState } from '@vtt/schema';

const sheet = (id: string, name: string, extra: object = {}) => ({ id, systemId: 'x', name, values: {}, has: [], effects: [], ...extra });

const world = (points: number, extra: object = {}): RoomState => ({
  id: 'к', title: 'Стол',
  members: [
    { userId: 'g', name: 'Ведущий', role: 'gm' },
    { userId: 'p', name: 'Игрок', role: 'player', sheetId: 'а' },
  ],
  system: {
    id: 'x', name: 'x',
    tables: {
      лист: { shape: 'single', owner: 'sheet', columns: [{ key: 'очки', label: 'Очки', kind: 'number' }] },
      меч: { shape: 'book', use: 'item', label: 'Меч', columns: [], bindings: [{ label: 'Удар', effect: 'удар', args: {} }] },
      щит: { shape: 'book', use: 'item', label: 'Щит', columns: [], bindings: [{ label: 'Закрыться', effect: 'финт', args: {} }] },
      приём: { shape: 'book', use: 'action', label: 'Приём', columns: [], bindings: [{ label: 'Финт', effect: 'финт', args: {} }] },
    },
    effects: {
      удар: {
        label: 'Удар', activation: 'manual',
        params: [
          { key: 'действующий', label: 'Кто действует', kind: 'sheet' },
          { key: 'цели', label: 'Цели', kind: 'sheet', many: true, item: { key: 'цель', label: 'Цель' }, count: { expr: '1' } },
        ],
        cost: [
          { type: 'branch', if: { expr: '@действующий.очки < 1' } },
          { type: 'stop', note: { expr: '"действие на этом ходу уже потрачено"' } },
          { type: 'end' },
        ],
        steps: [],
      },
      финт: { label: 'Финт', activation: 'manual', params: [{ key: 'действующий', label: 'Кто действует', kind: 'sheet' }], steps: [] },
    },
  },
  compendium: { records: [
    { id: 'меч', table: 'меч', label: 'Меч', cells: {} },
    { id: 'щит', table: 'щит', label: 'Щит', cells: {} },
    { id: 'приём', table: 'приём', label: 'Приём', cells: {} },
  ] },
  sheets: [
    sheet('а', 'Арвен', { values: { очки: points }, has: [{ of: 'меч' }, { of: 'щит' }, { of: 'приём' }] }),
    sheet('б', 'Мирра'),
    sheet('в', 'Грок'),
  ],
  ...extra,
} as unknown as RoomState);

const narrow = (on: boolean) => {
  if (!on) { Reflect.deleteProperty(window, 'matchMedia'); return; }
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
};

const mount = () => render(
  <MemoryRouter initialEntries={['/play/table']}>
    <Suspense fallback={null}><Routes><Route path="/play/*" element={<PlayApp />} /></Routes></Suspense>
  </MemoryRouter>,
);
const token = (name: string) => ([...document.querySelectorAll('.token')] as HTMLElement[]).find(node => node.querySelector('.token__name')?.textContent === name)!;
const sent: unknown[] = [];
const original = tableSocket.act.bind(tableSocket);

const setup = (state: RoomState, user = 'g', log: unknown[] = []) => {
  useSession.setState(s => ({ ...s, userId: user }));
  useRoom.setState(s => ({ ...s, room: state, log: log as never, error: null, closedAsk: null, sentAt: null }));
};

beforeEach(() => {
  sent.length = 0;
  tableSocket.act = (intent: unknown) => { sent.push(intent); };
});
afterEach(() => {
  cleanup(); narrow(false); vi.useRealTimers();
  tableSocket.act = original;
  useSession.setState(s => ({ ...s, userId: '' }));
});

describe('док действий', () => {
  it('на широком раскрыт: бейджики групп, кнопки выбранной группы', () => {
    setup(world(1));
    mount();
    fireEvent.click(token('Арвен'));
    const tabs = screen.getAllByRole('tab').map(tab => tab.textContent);
    expect(tabs).toEqual(['Снаряжение', 'Умения']);
    expect(screen.getByRole('button', { name: /^Меч/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Приём/ })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Умения' }));
    expect(screen.getByRole('button', { name: /^Приём/ })).toBeTruthy();
  });

  it('на узком свёрнут в строку; «действия» раскрывает шторку с группами', () => {
    narrow(true);
    setup(world(1));
    mount();
    fireEvent.click(token('Арвен'));
    expect(screen.queryByRole('button', { name: /^Меч/ })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'действия' }));
    const sheetBox = within(screen.getByRole('dialog'));
    expect(sheetBox.getByRole('button', { name: /^Меч/ })).toBeTruthy();
    expect(sheetBox.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Снаряжение', 'Умения']);
  });

  it('действующий: у игрока всегда его лист, у ведущего в бою — лист, чей ход', () => {
    const clock = { round: 1, order: ['а', 'б'], active: 'а' };
    setup(world(1, { clock }), 'p');
    mount();
    expect(token('Арвен').className).toContain('token--from');
    cleanup();
    setup(world(1, { clock: { ...clock, active: 'б' } }), 'p');
    mount();
    expect(token('Арвен').className).toContain('token--from');
    cleanup();
    setup(world(1, { clock: { ...clock, active: 'б' } }), 'g');
    mount();
    expect(token('Мирра').className).toContain('token--from');
  });

  it('узкая строка: выбор действия, касание фишки берёт цель и строку не закрывает, «Применить» шлёт с целью', () => {
    narrow(true);
    setup(world(1));
    mount();
    fireEvent.click(token('Арвен'));
    fireEvent.click(screen.getByRole('button', { name: 'действия' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Меч/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Меч · Удар')).toBeTruthy();
    expect(screen.getByText('выберите цель (ещё 1)')).toBeTruthy();
    fireEvent.click(token('Мирра'));
    expect(screen.getByText('Меч · Удар')).toBeTruthy();
    expect(screen.getByText('цель выбрана')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    expect(sent.at(-1)).toMatchObject({ actionId: 'меч:0', fromId: 'а', toIds: ['б'] });
  });

  it('действие без платы серое на своём месте в своей группе', () => {
    narrow(true);
    setup(world(0));
    mount();
    fireEvent.click(token('Арвен'));
    fireEvent.click(screen.getByRole('button', { name: 'действия' }));
    const box = within(screen.getByRole('dialog'));
    const names = box.getAllByRole('button').map(node => node.textContent).filter(text => /^(Меч|Закрыться|Щит)/.test(text ?? ''));
    expect(names).toEqual(['Меч · Удар', 'Щит · Закрыться']);
    const button = box.getByRole('button', { name: /^Меч/ });
    expect(button.className).not.toContain('btn--primary');
    expect(box.getByRole('button', { name: /^Щит/ }).className).toContain('btn--primary');
    fireEvent.click(button);
    expect(screen.getByText(/действие на этом ходу уже потрачено/)).toBeTruthy();
    fireEvent.click(token('Мирра'));
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    expect(sent.at(-1)).toMatchObject({ actionId: 'меч:0' });
    expect(sent.at(-1)).not.toHaveProperty('waive');
  });
});

describe('итог действия', () => {
  const entry = (extra: object) => ({ id: 'e1', at: '2026-11-29T10:00:00Z', text: 'Арвен бьёт', lines: ['Арвен бьёт Мирру', 'попал'], ...extra });

  const act = () => {
    fireEvent.click(token('Арвен'));
    fireEvent.click(token('Мирра'));
    fireEvent.click(screen.getByRole('button', { name: /^Меч/ }));
  };

  it('моя строка открывает плашку итога', () => {
    setup(world(1));
    mount();
    act();
    expect(document.querySelector('.result')).toBeNull();
    act2(() => useRoom.setState(s => ({ ...s, log: [entry({ from: 'а', to: 'б', seq: 5 })] as never })));
    expect(document.querySelector('.result')!.textContent).toContain('Арвен бьёт Мирру');
  });

  it('на узком — шторка, закрывается касанием', () => {
    narrow(true);
    setup(world(1));
    mount();
    fireEvent.click(token('Арвен'));
    fireEvent.click(token('Мирра'));
    fireEvent.click(screen.getByRole('button', { name: 'действия' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Меч/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    act2(() => useRoom.setState(s => ({ ...s, log: [entry({ from: 'а', to: 'б', seq: 5 })] as never })));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('попал');
    fireEvent.click(within(dialog).getByText('попал'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('чужая строка — короткая строка у фишки цели на 4 секунды; скрытая — ничего', () => {
    vi.useFakeTimers();
    setup(world(1));
    mount();
    act2(() => useRoom.setState(s => ({ ...s, log: [entry({ from: 'в', to: 'б', hidden: true, seq: 1 })] as never })));
    expect(document.querySelector('.token__note')).toBeNull();
    act2(() => useRoom.setState(s => ({ ...s, log: [...s.log, entry({ id: 'e2', seq: 2, from: 'в', to: 'б', lines: ['Грок рубит Мирру так сильно, что это не помещается в строку', 'попал'] })] as never })));
    const note = token('Мирра').querySelector('.token__note')!;
    expect(note.textContent!.length).toBeLessThanOrEqual(40);
    act2(() => { vi.advanceTimersByTime(4000); });
    expect(document.querySelector('.token__note')).toBeNull();
  });
});

describe('вопросы', () => {
  const ask = (extra: object = {}) => ({ id: 'q', sheetId: 'а', stage: 'target', question: 'Щит?', options: [{ id: 'shield', label: 'Щит' }], preview: [], one: true, ...extra });

  it('вопрос мне — шторка; закрыл — осталась строка; касание открывает снова', () => {
    narrow(true);
    setup(world(1, { pending: ask() }), 'p');
    mount();
    expect(screen.getByRole('dialog').textContent).toContain('Щит?');
    fireEvent.click(screen.getByRole('button', { name: 'закрыть' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Щит?');
    fireEvent.click(screen.getByRole('button', { name: 'к вопросу' }));
    expect(screen.getByRole('dialog').textContent).toContain('Щит?');
  });

  it('вопрос скрытого листа шторкой не открывается', () => {
    narrow(true);
    setup(world(1, { pending: ask({ sheetId: '', options: [], hidden: true }) }), 'g');
    mount();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('на широком вопрос — блок на месте, без шторки', () => {
    setup(world(1, { pending: ask() }), 'p');
    mount();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('.prompt')).toBeTruthy();
  });

  it('пока действие ждёт ответа, итога нет; доиграно — шторка итога', () => {
    narrow(true);
    setup(world(1), 'p');
    mount();
    fireEvent.click(token('Мирра'));
    fireEvent.click(screen.getByRole('button', { name: 'действия' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Меч/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    act2(() => useRoom.setState(s => ({
      ...s,
      room: { ...s.room!, pending: ask() } as RoomState,
      log: [{ id: 'e1', at: '2026-11-29T10:00:00Z', text: 'x', lines: ['Арвен бьёт', 'попал'], from: 'а', to: 'б', seq: 5 }] as never,
    })));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog').textContent).toContain('Щит?');
    fireEvent.click(screen.getByRole('button', { name: 'закрыть' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    act2(() => useRoom.setState(s => ({ ...s, room: { ...s.room!, pending: null } as RoomState })));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog').textContent).toContain('попал');
  });
});

describe('после правки ревью', () => {
  const clockOf = (active: string) => ({ round: 1, order: ['а', 'б', 'в'], active });
  const swap = (active: string) => act2(() => useRoom.setState(s => ({ ...s, room: { ...s.room!, clock: clockOf(active) } as RoomState })));

  it('игрок: свой лист действует и вне своего хода и переживает смену хода', () => {
    setup(world(1, { clock: clockOf('б') }), 'p');
    mount();
    expect(token('Арвен').className).toContain('token--from');
    swap('в');
    expect(token('Арвен').className).toContain('token--from');
    swap('а');
    expect(token('Арвен').className).toContain('token--from');
  });

  it('ведущий: на смене хода встаёт лист, чей ход, и выходит из целей', () => {
    setup(world(1, { clock: clockOf('а') }), 'g');
    mount();
    fireEvent.click(token('Мирра'));
    expect(token('Мирра').className).toContain('token--to');
    swap('б');
    expect(token('Мирра').className).toContain('token--from');
    expect(token('Мирра').className).not.toContain('token--to');
  });

  it('узкий: выбранное действие переживает уход в «Чаты» и возврат', () => {
    narrow(true);
    setup(world(1));
    mount();
    fireEvent.click(token('Арвен'));
    fireEvent.click(screen.getByRole('button', { name: 'действия' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Меч/ }));
    expect(screen.getByText('Меч · Удар')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('navigation')).getByText('Чаты'));
    expect(screen.queryByText('выберите цель (ещё 1)')).toBeNull();
    fireEvent.click(within(screen.getByRole('navigation')).getByText('Сцена'));
    expect(screen.getByText('выберите цель (ещё 1)')).toBeTruthy();
  });

  it('«действия» при выбранном действии открывает список; после «Применить» список сам не всплывает', () => {
    narrow(true);
    setup(world(1));
    mount();
    fireEvent.click(token('Арвен'));
    fireEvent.click(token('Мирра'));
    fireEvent.click(screen.getByRole('button', { name: 'действия' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Меч/ }));
    fireEvent.click(screen.getByRole('button', { name: 'действия' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Щит/ }));
    expect(screen.getByText('Щит · Закрыться')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    act2(() => useRoom.setState(s => ({ ...s, log: [{ id: 'e1', at: '2026-11-29T10:00:00Z', text: 'x', lines: ['Арвен закрылась', 'ок'], from: 'а', seq: 3 }] as never })));
    expect(screen.getByRole('dialog').textContent).toContain('ок');
  });

  it('лишние цели: подсказка и выключенная «Применить»', () => {
    narrow(true);
    setup(world(1));
    mount();
    fireEvent.click(token('Арвен'));
    fireEvent.click(token('Мирра'));
    fireEvent.click(token('Грок'));
    fireEvent.click(screen.getByRole('button', { name: 'действия' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Меч/ }));
    expect(screen.getByText('лишних целей: 1 — уберите')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Применить' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('итог ищется по seq и гаснет: старая строка и чужое действие тем же листом плашку не открывают', () => {
    setup(world(1));
    const old = { id: 'o', at: '2026-11-29T09:00:00Z', text: 'x', lines: ['старое', 'итог'], from: 'а', seq: 1 };
    useRoom.setState(s => ({ ...s, log: [{ ...old, id: 'o2', seq: 10 }] as never }));
    mount();
    fireEvent.click(token('Арвен'));
    fireEvent.click(token('Мирра'));
    fireEvent.click(screen.getByRole('button', { name: /^Меч/ }));
    act2(() => useRoom.setState(s => ({ ...s, log: [old, ...s.log] as never })));
    expect(document.querySelector('.result')).toBeNull();
    act2(() => useRoom.setState(s => ({ ...s, log: [...s.log, { ...old, id: 'n', seq: 11, lines: ['новое', 'попал'], to: 'б' }] as never })));
    expect(document.querySelector('.result')!.textContent).toContain('новое');
    fireEvent.click(screen.getByText('закрыть'));
    expect(document.querySelector('.result')).toBeNull();
    act2(() => useRoom.setState(s => ({ ...s, log: [...s.log, { ...old, id: 'm', seq: 12, lines: ['реакция', 'ок'], to: 'в' }] as never })));
    expect(document.querySelector('.result')).toBeNull();
    expect(token('Грок').querySelector('.token__note')!.textContent).toBe('ок');
  });

  it('две цели одной пачки — две строки, у каждой фишки своя', () => {
    setup(world(1));
    mount();
    act2(() => useRoom.setState(s => ({ ...s, log: [
      { id: 'a', at: '2026-11-29T10:00:00Z', text: 'x', lines: ['бьёт', 'по Мирре'], from: 'в', to: 'б', seq: 1 },
      { id: 'b', at: '2026-11-29T10:00:00Z', text: 'x', lines: ['бьёт', 'по Арвен'], from: 'в', to: 'а', seq: 2 },
      { id: 'c', at: '2026-11-29T10:00:00Z', text: 'x', lines: ['стол ждёт'], seq: 3 },
    ] as never })));
    expect(token('Мирра').querySelector('.token__note')!.textContent).toBe('по Мирре');
    expect(token('Арвен').querySelector('.token__note')!.textContent).toBe('по Арвен');
  });

  it('широкий: плашка итога видна и без действующего', () => {
    setup(world(1), 'g');
    mount();
    fireEvent.click(token('Арвен'));
    fireEvent.click(token('Мирра'));
    fireEvent.click(screen.getByRole('button', { name: /^Меч/ }));
    act2(() => useRoom.setState(s => ({ ...s, log: [{ id: 'z', at: '2026-11-29T10:00:00Z', text: 'x', lines: ['итог', 'ок'], from: 'а', to: 'б', seq: 4 }] as never })));
    expect(document.querySelector('.result')).toBeTruthy();
    fireEvent.click(token('Арвен'));
    expect(screen.getByText('Кто действует?')).toBeTruthy();
    expect(document.querySelector('.result')!.textContent).toContain('итог');
  });

  it('свайп вниз с ручки закрывает шторку, с прокрученного содержимого — нет', () => {
    narrow(true);
    setup(world(1, { pending: { id: 'q', sheetId: 'а', stage: 'target', question: 'Щит?', options: [{ id: 's', label: 'Щит' }], preview: [], one: true } }), 'p');
    mount();
    const body = screen.getByTestId('drawer-body');
    Object.defineProperty(body, 'scrollTop', { configurable: true, value: 30 });
    fireEvent.touchStart(body, { touches: [{ clientY: 0 }] });
    fireEvent.touchEnd(body, { changedTouches: [{ clientY: 120 }] });
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.touchStart(screen.getByTestId('drawer-grip'), { touches: [{ clientY: 0 }] });
    fireEvent.touchEnd(screen.getByTestId('drawer-grip'), { changedTouches: [{ clientY: 120 }] });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

function act2(fn: () => void) { act(() => { fn(); }); }
