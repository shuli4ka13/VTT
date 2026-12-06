// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { screen, cleanup, fireEvent, act, within } from '@testing-library/react';
import { renderOpen } from '../../testing/render-open.tsx';
import { openSettings } from '../../testing/table-settings.ts';
import { pickCombo } from '../../testing/cards.ts';
import { useRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { tableSocket } from '../../api/socket.ts';
import { TableScreen, mayAnswer } from './table.tsx';
import { MemoryRouter } from 'react-router';
import type { RoomState } from '@vtt/schema';

const room = (clock: object | null): RoomState => ({
  id: 'к', title: 'Стол', members: [{ userId: 'u', name: 'Ведущий', role: 'gm' }],
  system: {
    id: 'x', name: 'x', tables: {}, effects: {},
  },
  compendium: { records: [] },
  sheets: [
    { id: 'а', systemId: 'x', name: 'Арвен', values: {}, has: [], effects: [] },
    { id: 'б', systemId: 'x', name: 'Мирра', values: {}, has: [], effects: [] },
  ],
  ...(clock ? { clock } : {}),
} as unknown as RoomState);

describe('стол: журнал и бой', () => {
  beforeEach(() => {
    useRoom.setState(state => ({
      ...state,
      room: room({ round: 2, order: ['а', 'б'], active: 'а' }),
      log: [
        { id: '1', at: '2026-09-20T07:05:00.000Z', text: 'Арвен бьёт Мирру' },
        { id: '2', at: 'не время', text: 'без отметки' },
      ],
      error: null,
    }));
  });
  afterEach(() => { cleanup(); });

  it('журнал подписан временем, битая отметка не ломает строку', () => {
    renderOpen(<TableScreen />);
    const lines = [...document.querySelectorAll('.log-line')].map(node => node.textContent ?? '');
    expect(lines[0]).toMatch(/^\d{2}:\d{2}Арвен бьёт Мирру$/);
    expect(lines[1]).toBe('без отметки');
  });

  it('вне боя стол так и говорит', () => {
    useRoom.setState(state => ({ ...state, room: room(null) }));
    renderOpen(<TableScreen />);
    expect(screen.getByText('Бой не идёт')).toBeTruthy();
  });
});

describe('выбор целей на столе', () => {
  beforeEach(() => {
    useRoom.setState(state => ({ ...state, room: room(null), log: [], error: null }));
  });
  afterEach(() => { cleanup(); });

  it('первый клик назначает действующего, следующие набирают цели и снимают их', () => {
    renderOpen(<TableScreen />);
    const token = (name: string) => screen.getAllByText(name)[0]!.closest('button')!;

    fireEvent.click(token('Арвен'));
    expect(token('Арвен').className).toContain('token--from');
    expect(screen.getByText(/без целей — выберите цель/)).toBeTruthy();
    fireEvent.click(screen.getByText('на себя'));
    expect(screen.getByText('по Арвен')).toBeTruthy();

    fireEvent.click(token('Мирра'));
    expect(token('Мирра').className).toContain('token--to');
    expect(screen.getByText('по Мирра')).toBeTruthy();

    fireEvent.click(token('Мирра'));
    expect(token('Мирра').className).not.toContain('token--to');

    fireEvent.click(token('Арвен'));
    expect(token('Арвен').className).not.toContain('token--from');
  });

  it('«сбросить выбор» снимает и действующего, и цели разом', () => {
    renderOpen(<TableScreen />);
    const token = (name: string) => screen.getAllByText(name)[0]!.closest('button')!;

    fireEvent.click(token('Арвен'));
    fireEvent.click(token('Мирра'));
    expect(token('Мирра').className).toContain('token--to');

    fireEvent.click(screen.getByText('сбросить выбор'));
    expect(token('Арвен').className).not.toContain('token--from');
    expect(token('Мирра').className).not.toContain('token--to');
    expect(screen.getByText('Кто действует?')).toBeTruthy();
  });

  it('за другим столом выбор начинается заново', () => {
    renderOpen(<TableScreen />);
    const token = (name: string) => screen.getAllByText(name)[0]!.closest('button')!;
    fireEvent.click(token('Арвен'));
    fireEvent.click(token('Мирра'));

    act(() => { useRoom.setState(state => ({ ...state, room: { ...room(null), id: 'другой' } })); });
    expect(token('Арвен').className).not.toContain('token--from');
    expect(token('Мирра').className).not.toContain('token--to');
    expect(screen.getByText('Кто действует?')).toBeTruthy();
  });
});

describe('стороны фишек: взятые игроками листы — свои, остальные — чужие', () => {
  afterEach(() => { cleanup(); });
  const token = (name: string) => screen.getAllByText(name)[0]!.closest('button')!;

  it('пока никто не взял лист, сторон нет', () => {
    useRoom.setState(state => ({ ...state, room: room(null), log: [], error: null }));
    renderOpen(<TableScreen />);
    expect(token('Арвен').className).not.toMatch(/token--(ally|foe)/);
  });

  it('лист игрока — свой, остальные — чужие', () => {
    const base = room(null);
    useRoom.setState(state => ({ ...state, room: { ...base, members: [...base.members, { userId: 'и', name: 'Игрок', role: 'player', sheetId: 'а' }] } as RoomState, log: [], error: null }));
    renderOpen(<TableScreen />);
    expect(token('Арвен').className).toContain('token--ally');
    expect(token('Мирра').className).toContain('token--foe');
  });
});

describe('вопрос стола: отвечает владелец листа или ведущий', () => {
  const asked = (): RoomState => ({
    ...room(null),
    members: [
      { userId: 'gm', name: 'Ведущий', role: 'gm', sheetId: null },
      { userId: 'p1', name: 'Первый', role: 'player', sheetId: 'а' },
      { userId: 'p2', name: 'Второй', role: 'player', sheetId: null },
    ],
    pending: { id: 'q', sheetId: 'а', stage: 'target', question: 'Арвен: ответить?', options: [{ id: 'shield', label: 'Щит' }], preview: [] },
  }) as unknown as RoomState;
  afterEach(() => { cleanup(); });

  it('право отвечать: ведущий — всегда, владелец — за свой лист, чужой — нет, свободный лист — любой без своего', () => {
    const state = asked();
    expect(mayAnswer(state, 'gm', 'а')).toBe(true);
    expect(mayAnswer(state, 'p1', 'а')).toBe(true);
    expect(mayAnswer(state, 'p2', 'а')).toBe(false);
    expect(mayAnswer(state, 'p2', 'б')).toBe(true);
    expect(mayAnswer(state, 'нет', 'а')).toBe(false);
  });

  it('чужому кнопки выключены и объяснено, кто отвечает', () => {
    useSession.setState({ userId: 'p2' });
    useRoom.setState(state => ({ ...state, room: asked(), log: [], error: null }));
    renderOpen(<TableScreen />);
    const skip = screen.getByText('Пропустить').closest('button') as HTMLButtonElement;
    expect(skip.disabled).toBe(true);
    expect(screen.getByText('отвечает владелец листа или ведущий')).toBeTruthy();
  });

  it('владельцу кнопки доступны', () => {
    useSession.setState({ userId: 'p1' });
    useRoom.setState(state => ({ ...state, room: asked(), log: [], error: null }));
    renderOpen(<TableScreen />);
    const skip = screen.getByText('Пропустить').closest('button') as HTMLButtonElement;
    expect(skip.disabled).toBe(false);
  });
  it('«не спрашивать до конца хода» — переключатель, а не реакция: уходит вместе с выбранным и с «Пропустить»', () => {
    const sent = vi.spyOn(tableSocket, 'answer').mockImplementation(() => undefined as never);
    const quiet = { ...asked(), pending: { ...asked().pending!, options: [{ id: 'shield', label: 'Щит' }, { id: '~quiet', label: 'не спрашивать до конца хода' }] } } as unknown as RoomState;
    useSession.setState({ userId: 'p1' });
    useRoom.setState(state => ({ ...state, room: quiet, log: [], error: null }));
    renderOpen(<TableScreen />);
    const box = screen.getByRole('checkbox', { name: 'не спрашивать до конца хода' });
    expect(screen.queryByRole('button', { name: 'не спрашивать до конца хода' })).toBeNull();
    fireEvent.click(box);
    fireEvent.click(screen.getByText('Щит'));
    fireEvent.click(screen.getByText('Применить'));
    expect(sent).toHaveBeenLastCalledWith({ roomId: 'к', pendingId: 'q', chosen: ['shield', '~quiet'] });
    fireEvent.click(screen.getByRole('checkbox', { name: 'не спрашивать до конца хода' }));
    fireEvent.click(screen.getByText('Пропустить'));
    expect(sent).toHaveBeenLastCalledWith({ roomId: 'к', pendingId: 'q', chosen: ['~quiet'] });
    vi.restoreAllMocks();
  });
});

describe('вопрос шага «Спросить»: один выбор кнопками', () => {
  const one = (): RoomState => ({
    ...room(null),
    members: [
      { userId: 'gm', name: 'Ведущий', role: 'gm', sheetId: null },
      { userId: 'p1', name: 'Первый', role: 'player', sheetId: 'а' },
    ],
    pending: {
      id: 'q', sheetId: 'desk', stage: 'step', one: true, question: 'Ведущий: Ничья. Кто победил?',
      options: [{ id: 'yes', label: 'Бьющий' }, { id: 'no', label: 'Защитник' }], preview: [],
    },
  }) as unknown as RoomState;
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('две кнопки с подписями, нажатие сразу шлёт один ответ, пропустить и применить нет', () => {
    const sent = vi.spyOn(tableSocket, 'answer').mockImplementation(() => undefined as never);
    useSession.setState({ userId: 'gm' });
    useRoom.setState(state => ({ ...state, room: one(), log: [], error: null }));
    renderOpen(<TableScreen />);
    expect(screen.getByText('Ведущий: Ничья. Кто победил?')).toBeTruthy();
    expect(screen.queryByText('Пропустить')).toBeNull();
    expect(screen.queryByText('Применить')).toBeNull();
    fireEvent.click(screen.getByText('Защитник'));
    expect(sent).toHaveBeenCalledTimes(1);
    expect(sent).toHaveBeenCalledWith({ roomId: 'к', pendingId: 'q', chosen: ['no'] });
  });

  it('игроку вопрос к ведущему недоступен', () => {
    useSession.setState({ userId: 'p1' });
    useRoom.setState(state => ({ ...state, room: one(), log: [], error: null }));
    renderOpen(<TableScreen />);
    expect((screen.getByText('Бьющий').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('панель «Стол»', () => {
  const withDesk = (role: 'gm' | 'player'): RoomState => ({
    ...room(null),
    members: [{ userId: 'u', name: 'Я', role }],
    system: {
      id: 'x', name: 'x', effects: {},
      tables: { стол: { shape: 'single', owner: 'desk', columns: [
    { key: 'страх', label: 'Страх', kind: 'number' },
  ] } },
    },
    sheets: [
      { id: 'а', systemId: 'x', name: 'Арвен', values: {}, has: [], effects: [] },
      { id: 'desk', systemId: 'x', name: 'Стол', values: { страх: 3 }, has: [], effects: [] },
    ],
  } as unknown as RoomState);

  beforeEach(() => { useSession.setState(state => ({ ...state, userId: 'u' })); });
  afterEach(() => { cleanup(); });

  it('ведущий правит значение стола, стола нет среди фишек', () => {
    useRoom.setState(state => ({ ...state, room: withDesk('gm'), log: [], error: null }));
    renderOpen(<TableScreen />);
    expect(screen.getByText('общий для всех — правите вы')).toBeTruthy();
    expect(screen.getByDisplayValue('3')).toBeTruthy();
    expect([...document.querySelectorAll('.token__name')].map(n => n.textContent)).toEqual(['Арвен']);
  });

  it('игрок видит значение, но не правит', () => {
    useRoom.setState(state => ({ ...state, room: withDesk('player'), log: [], error: null }));
    renderOpen(<TableScreen />);
    expect(screen.getByText('общий для всех — правит ведущий')).toBeTruthy();
    expect(screen.queryByDisplayValue('3')).toBeNull();
    expect(screen.getByText('3')).toBeTruthy();
  });
});

describe('полоса боя: начать, вступить, выйти', () => {
  const sent: unknown[] = [];
  const original = tableSocket.turn.bind(tableSocket);
  const withInitiative = (clock: object | null): RoomState => {
    const base = room(clock);
    return { ...base, system: { ...base.system, initiative: { die: 'к6', count: 1 } } } as unknown as RoomState;
  };
  beforeEach(() => {
    sent.length = 0;
    tableSocket.turn = intent => { sent.push(intent); };
    useSession.setState(state => ({ ...state, userId: 'u' }));
  });
  afterEach(() => { cleanup(); tableSocket.turn = original; });

  it('«Бросить инициативу» шлёт отмеченных, «Задать порядок» — порядок стрелками без броска', () => {
    useRoom.setState(state => ({ ...state, room: withInitiative(null), log: [], error: null }));
    renderOpen(<TableScreen />);
    fireEvent.click(screen.getByText('Начать бой…'));
    fireEvent.click(screen.getByLabelText('Мирра'));
    fireEvent.click(screen.getByText('Бросить инициативу и начать').closest('button')!);
    expect(sent.at(-1)).toEqual({ roomId: 'к', op: 'start', who: ['а'] });

    fireEvent.click(screen.getByText('Начать бой…'));
    fireEvent.click(screen.getByText('Задать порядок'));
    fireEvent.click(screen.getByLabelText('Мирра выше'));
    fireEvent.click(screen.getByText('Начать по порядку'));
    expect(sent.at(-1)).toEqual({ roomId: 'к', op: 'start', order: ['б', 'а'] });
  });

  it('в бою — числа инициативы, кольцо у того, чей ход; «Вступить» шлёт join, крестик — leave', () => {
    useRoom.setState(state => ({ ...state, room: withInitiative({ round: 1, order: ['а'], active: 'а', scores: { а: 14 }, sec: 86400 + 3 }), log: [], error: null }));
    renderOpen(<TableScreen />);
    expect(screen.getByText('Раунд 1 · ходит Арвен')).toBeTruthy();
    expect(screen.getByText('День 2, 00:00:03')).toBeTruthy();
    expect(document.querySelector('.fight__score')?.textContent).toBe('14');
    expect(document.querySelector('.token--turn .token__name')?.textContent).toBe('Арвен');

    fireEvent.click(screen.getByText('Вступить…'));
    fireEvent.click(screen.getByLabelText('Мирра'));
    fireEvent.click(screen.getAllByText('Вступить').at(-1)!.closest('button')!);
    expect(sent.at(-1)).toEqual({ roomId: 'к', op: 'join', who: ['б'] });

    fireEvent.click(screen.getByLabelText('Арвен: выйти из боя'));
    expect(sent.at(-1)).toEqual({ roomId: 'к', op: 'leave', who: ['а'] });
  });

  it('«Прошло время» — число и единица', () => {
    useRoom.setState(state => ({ ...state, room: room(null), log: [], error: null }));
    renderOpen(<TableScreen />);
    fireEvent.change(document.querySelector('.fight__span input')!, { target: { value: '2' } });
    pickCombo(screen.getByLabelText('единица времени'), 'days');
    fireEvent.click(screen.getByText('Прошло время'));
    expect(sent.at(-1)).toEqual({ roomId: 'к', op: 'time', seconds: 172800 });
  });
});

describe('журнал строками и фишки со сроками', () => {
  afterEach(() => { cleanup(); });

  it('запись действия: шапка, итог, подробности под «ещё»; без строк — текст целиком', () => {
    useRoom.setState(state => ({
      ...state, room: room(null), error: null,
      log: [
        { id: '1', at: 'не время', text: 'Арвен применяет «Удар» по Мирра · Бросок: [5] · хп: 10 → 7', lines: ['Арвен применяет «Удар» по Мирра', 'Бросок: [5]', 'хп: 10 → 7'] },
        { id: '2', at: 'не время', text: 'Мирра вступает в бой: инициатива 9' },
      ],
    }));
    renderOpen(<TableScreen />);
    const [act, plain] = [...document.querySelectorAll('.log-line')];
    expect(act!.querySelector('.log-line__head')?.textContent).toBe('Арвен применяет «Удар» по Мирра');
    expect(act!.querySelector('.log-line__outcome')?.textContent).toBe('хп: 10 → 7');
    expect(act!.querySelector('details .log-line__detail')?.textContent).toBe('Бросок: [5]');
    expect(plain!.textContent).toBe('Мирра вступает в бой: инициатива 9');
  });

  it('на фишке — значок висящего эффекта со сроком словами', () => {
    const base = room({ round: 2, order: ['а', 'б'], active: 'а' });
    base.system.effects = { яд: { label: 'Яд', activation: 'passive' } } as never;
    base.sheets[1]!.effects = [{ effectId: 'яд', turnsLeft: 2 }];
    useRoom.setState(state => ({ ...state, room: base, log: [], error: null }));
    renderOpen(<TableScreen />);
    const badge = document.querySelector('.token .state-icon') as HTMLElement;
    expect(badge.textContent).toBe('Я');
    expect(badge.title).toBe('Яд — ещё 2 хода');
  });
});

describe('+ лист со стола', () => {
  const made: unknown[][] = [];
  const original = tableSocket.createSheet.bind(tableSocket);
  beforeEach(() => { made.length = 0; tableSocket.createSheet = (...args) => { made.push(args); }; });
  afterEach(() => { cleanup(); tableSocket.createSheet = original; });

  it('имя и тип одной формой', () => {
    const base = room(null);
    base.system.sheets = { npc: { label: 'Противник' }, pc: { label: 'Раннер' } } as never;
    useRoom.setState(state => ({ ...state, room: base, log: [], error: null }));
    renderOpen(<TableScreen />);
    fireEvent.click(screen.getByText('+ лист'));
    fireEvent.change(screen.getByPlaceholderText('имя'), { target: { value: 'Охранник' } });
    fireEvent.change(screen.getByLabelText('тип листа'), { target: { value: 'npc' } });
    fireEvent.click(screen.getByText('Завести'));
    expect(made.at(-1)).toEqual(['к', 'Охранник', 'npc', undefined]);
  });
});

describe('вид «карта»', () => {
  const placed: unknown[][] = [];
  const original = tableSocket.placePiece.bind(tableSocket);
  beforeEach(() => { placed.length = 0; tableSocket.placePiece = (...args) => { placed.push(args); }; });
  afterEach(() => { cleanup(); tableSocket.placePiece = original; useSession.setState(state => ({ ...state, userId: '' })); });

  const mapRoom = (grid = true): RoomState => {
    const base = room(null);
    if (grid) base.system.grid = { step: 2, unit: 'м' } as never;
    return {
      ...base,
      scene: { cast: [{ sheet: 'а', as: 'foe' }, { sheet: 'б', as: 'foe' }], mode: 'map' },
      places: { а: { x: 3, y: 1 } },
    } as unknown as RoomState;
  };
  const open = (state: RoomState, user = 'u') => {
    useSession.setState(now => ({ ...now, userId: user }));
    useRoom.setState(now => ({ ...now, room: state, log: [], error: null }));
    return renderOpen(<TableScreen />);
  };
  const view = () => document.querySelector('.map__view')!;
  const touch = (steps: [number, number][], pointer = 1) => {
    const [first, ...rest] = steps;
    fireEvent.pointerDown(view(), { pointerId: pointer, pointerType: 'touch', clientX: first![0], clientY: first![1], button: 0 });
    for (const [x, y] of rest.slice(0, -1)) fireEvent.pointerMove(view(), { pointerId: pointer, pointerType: 'touch', clientX: x, clientY: y });
    const [x, y] = rest.at(-1) ?? first!;
    fireEvent.pointerUp(view(), { pointerId: pointer, pointerType: 'touch', clientX: x, clientY: y });
  };

  it('фишка стоит в своей клетке, лист без места — в ряду «не на поле», старой сетки нет', () => {
    open(mapRoom());
    const at = document.querySelector('.mapp[data-x="3"][data-y="1"]')!;
    expect(at.querySelector('.mapp__face')?.textContent).toContain('А');
    expect(document.querySelectorAll('.map__view .mapp')).toHaveLength(1);
    expect(document.querySelector('.map__off')?.textContent).toContain('Мирра');
    expect(document.querySelector('.field-board')).toBeNull();
  });

  it('без вида «карта» поля нет, фишки стоят рядами', () => {
    const base = mapRoom();
    open({ ...base, scene: { cast: base.scene!.cast } } as RoomState);
    expect(document.querySelector('.map__view')).toBeNull();
    expect(document.querySelector('.tokens')?.textContent).toContain('Мирра');
  });

  it('перенос фишки пальцем шлёт одно сообщение с клеткой, куда она встала', () => {
    open(mapRoom());
    touch([[140, 60], [180, 80], [220, 100], [220, 100]]);
    expect(placed).toEqual([['к', 'а', { x: 5, y: 2 }]]);
  });

  it('касание фишки выбирает действующего, следующее касание — цель', () => {
    const base = mapRoom();
    open({ ...base, places: { а: { x: 3, y: 1 }, б: { x: 4, y: 1 } } } as RoomState);
    touch([[140, 60]]);
    expect(document.querySelector('.mapp[data-id="а"]')?.getAttribute('title')).toBe('действует');
    touch([[180, 60]]);
    expect(document.querySelector('.mapp[data-id="б"]')?.getAttribute('title')).toBe('цель — клик снимает');
    expect(placed).toEqual([]);
  });

  it('«Переставить» и касание клетки ставят фишку; «Убрать с поля» снимает', () => {
    open(mapRoom());
    touch([[140, 60]]);
    fireEvent.click(screen.getByText('Переставить Арвен'));
    touch([[300, 140]]);
    expect(placed.at(-1)).toEqual(['к', 'а', { x: 7, y: 3 }]);
    fireEvent.click(screen.getByText('Убрать с поля'));
    expect(placed.at(-1)).toEqual(['к', 'а', null]);
  });

  it('игрок тянет только свою фишку, чужая двигает поле', () => {
    const base = mapRoom();
    const state = {
      ...base,
      members: [{ userId: 'u', name: 'Ведущий', role: 'gm' }, { userId: 'p', name: 'Игрок', role: 'player', sheetId: 'б' }],
      places: { а: { x: 3, y: 1 }, б: { x: 4, y: 4 } },
    } as unknown as RoomState;
    open(state, 'p');
    touch([[140, 60], [180, 80], [220, 100], [220, 100]]);
    expect(placed).toEqual([]);
    expect(document.querySelector<HTMLElement>('.map__world')?.style.transform).toBe('translate(80px, 40px)');
    touch([[260, 220], [280, 240], [300, 260], [300, 260]]);
    expect(placed).toEqual([['к', 'б', { x: 5, y: 5 }]]);
  });
});

describe('стол: кто меняет вещи', () => {
  const calls: unknown[][] = [];
  const original = tableSocket.allowItems.bind(tableSocket);
  const withPlayers = (): RoomState => ({
    ...room(null),
    members: [
      { userId: 'g', name: 'Ведущий', role: 'gm' },
      { userId: 'p', name: 'Аня', role: 'player', editsItems: true },
      { userId: 'q', name: 'Боря', role: 'player' },
    ],
  } as unknown as RoomState);
  beforeEach(() => {
    calls.length = 0;
    tableSocket.allowItems = (...args: unknown[]) => { calls.push(args); };
    useRoom.setState(state => ({ ...state, room: withPlayers(), log: [], error: null }));
  });
  afterEach(() => { cleanup(); tableSocket.allowItems = original; useSession.setState(state => ({ ...state, userId: '' })); });

  it('ведущий видит фишки игроков, щелчок разрешает', () => {
    useSession.setState(state => ({ ...state, userId: 'g' }));
    renderOpen(<TableScreen />);
    openSettings('Правила');
    const line = screen.getByText('вещи меняют: ведущий').parentElement!;
    const chips = [...line.querySelectorAll('.chip')].map(node => node.textContent);
    expect(chips).toEqual(['Аня', 'Боря']);
    fireEvent.click([...line.querySelectorAll('.chip')].find(node => node.textContent === 'Боря')!);
    expect(calls.at(-1)).toEqual(['к', 'q', true]);
  });

  it('игрок видит только имена', () => {
    useSession.setState(state => ({ ...state, userId: 'q' }));
    renderOpen(<TableScreen />);
    openSettings('Правила');
    const text = screen.getByText('вещи меняют: ведущий, Аня');
    expect(text.querySelector('.chip')).toBeNull();
  });
});

describe('стол: правки броска у действия', () => {
  const sent: unknown[] = [];
  const original = tableSocket.act.bind(tableSocket);
  const withAction = (): RoomState => ({
    ...room(null),
    system: {
      id: 'x', name: 'x',
      effects: { удар: { label: 'Удар', activation: 'manual', params: [], steps: [] } },
      roll_edits: { wild: { label: 'Дикий кубик', ops: [{ op: 'wild' }] } },
      tables: {
        меч: { shape: 'book', use: 'action', label: 'Меч', columns: [], bindings: [{ label: 'Удар', effect: 'удар', args: {} }] },
        броски: { label: 'Броски', key: 'word', columns: [{ key: 'claim', label: 'Заявляют за столом', kind: 'boolean' }], rows: [{ value: 'атака' }, { value: 'зрение', cells: { claim: true } }] },
      },
    },
    compendium: { records: [{ id: 'меч', table: 'меч', label: 'Меч', cells: {} }] },
    sheets: [
      { id: 'а', systemId: 'x', name: 'Арвен', values: {}, has: [{ of: 'меч' }], effects: [] },
      { id: 'б', systemId: 'x', name: 'Мирра', values: {}, has: [], effects: [] },
    ],
  } as unknown as RoomState);
  beforeEach(() => {
    sent.length = 0;
    tableSocket.act = (intent: unknown) => { sent.push(intent); };
    useRoom.setState(state => ({ ...state, room: withAction(), log: [], error: null }));
    useSession.setState(state => ({ ...state, userId: 'u' }));
  });
  afterEach(() => { cleanup(); tableSocket.act = original; useSession.setState(state => ({ ...state, userId: '' })); });

  it('те же отметки, что над листом, — и для действующего, и для целей; действие уходит с ними', () => {
    renderOpen(<TableScreen />);
    const token = (name: string) => screen.getAllByText(name)[0]!.closest('button')!;
    fireEvent.click(token('Арвен'));
    fireEvent.click(token('Мирра'));
    fireEvent.click(screen.getByText('Правки броска'));
    const chipsOf = (label: string) => [...screen.getByText(`${label}:`).parentElement!.querySelectorAll('.chip')] as HTMLElement[];
    expect(chipsOf('броски Арвен').map(node => node.textContent)).toEqual(['Дикий кубик', 'зрение']);
    fireEvent.click(chipsOf('броски Арвен').find(node => node.textContent === 'зрение')!);
    fireEvent.click(chipsOf('броски целей').find(node => node.textContent === 'зрение')!);
    fireEvent.click(screen.getByRole('button', { name: 'Меч' }));
    expect(sent.at(-1)).toMatchObject({ actionId: 'меч:0', fromId: 'а', toIds: ['б'], claims: { а: ['зрение'], б: ['зрение'] } });
  });
});

describe('стол: отказ действия виден у действия', () => {
  const sent: unknown[] = [];
  const original = tableSocket.act.bind(tableSocket);
  const refusal = '«Меч» не состоялось: действие на этом ходу уже потрачено';
  const paid = (points: number): RoomState => ({
    ...room(null),
    system: {
      id: 'x', name: 'x',
      tables: {
        лист: { shape: 'single', owner: 'sheet', columns: [{ key: 'очки', label: 'Очки действия', kind: 'number' }] },
        меч: { shape: 'book', use: 'action', label: 'Меч', columns: [], bindings: [{ label: 'Удар', effect: 'удар', args: {} }] },
      },
      effects: {
        удар: {
          label: 'Удар', activation: 'manual', params: [{ key: 'действующий', label: 'Кто действует', kind: 'sheet' }],
          cost: [
            { type: 'branch', if: { expr: '@действующий.очки < 1' } },
            { type: 'stop', note: { expr: '"действие на этом ходу уже потрачено"' } },
            { type: 'end' },
          ],
          steps: [],
        },
      },
    },
    compendium: { records: [{ id: 'меч', table: 'меч', label: 'Меч', cells: {} }] },
    sheets: [
      { id: 'а', systemId: 'x', name: 'Арвен', values: { очки: points }, has: [{ of: 'меч' }], effects: [] },
      { id: 'б', systemId: 'x', name: 'Мирра', values: {}, has: [], effects: [] },
    ],
  } as unknown as RoomState);
  const token = (name: string) => screen.getAllByText(name)[0]!.closest('button')!;
  const actionsCard = () => screen.getByText('Арвен действует').closest('.card') as HTMLElement;
  beforeEach(() => {
    sent.length = 0;
    tableSocket.act = (intent: unknown) => { sent.push(intent); };
    useSession.setState(state => ({ ...state, userId: 'u' }));
  });
  afterEach(() => { cleanup(); tableSocket.act = original; useSession.setState(state => ({ ...state, userId: '' })); });

  it('строго: действие, которое нечем оплатить, неактивно, и рядом сказано почему', () => {
    useRoom.setState(state => ({ ...state, room: { ...paid(0), rules: { payment: 'strict' } } as RoomState, log: [], error: null }));
    renderOpen(<TableScreen />);
    fireEvent.click(token('Арвен'));
    const button = screen.getByRole('button', { name: 'Меч' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(document.querySelector('.actions-off')!.textContent).toContain('действие на этом ходу уже потрачено');
    expect(screen.getAllByText('действие на этом ходу уже потрачено')).toHaveLength(1);
    fireEvent.click(button);
    expect(sent).toEqual([]);
  });

  it('по умолчанию кнопка без платы серая, но нажимается; ведущему предложено провести без платы', () => {
    useRoom.setState(state => ({ ...state, room: paid(0), log: [], error: null }));
    renderOpen(<TableScreen />);
    fireEvent.click(token('Арвен'));
    const button = screen.getByRole('button', { name: 'Меч' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.className).toContain('btn--ghost');
    expect(document.querySelector('.actions-off')!.textContent).toContain('действие на этом ходу уже потрачено');
    fireEvent.click(button);
    expect(sent.at(-1)).toMatchObject({ actionId: 'меч:0' });
    expect(sent.at(-1)).not.toHaveProperty('waive');
    fireEvent.click(screen.getByRole('button', { name: 'Провести без платы' }));
    expect(sent.at(-1)).toMatchObject({ actionId: 'меч:0', waive: true });
  });

  it('игроку — строка про запрос ведущему и нет кнопки «без платы»; на доверии — другая строка', () => {
    useRoom.setState(state => ({ ...state, room: { ...paid(0), members: [{ userId: 'u', name: 'Я', role: 'player' }] } as unknown as RoomState, log: [], error: null }));
    renderOpen(<TableScreen />);
    fireEvent.click(token('Арвен'));
    expect(screen.getByText('Запрос уйдёт ведущему')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Провести без платы' })).toBeNull();
    cleanup();
    useRoom.setState(state => ({ ...state, room: { ...paid(0), rules: { payment: 'trust' }, members: [{ userId: 'u', name: 'Я', role: 'player' }] } as unknown as RoomState, log: [], error: null }));
    renderOpen(<TableScreen />);
    fireEvent.click(token('Арвен'));
    expect(screen.getByText('Подтверждать будешь сам')).toBeTruthy();
  });

  it('кнопка висящего эффекта «!…» не просит целей и уходит без них', () => {
    const base = paid(1) as unknown as { system: { effects: Record<string, unknown> }; sheets: unknown[] };
    const room2 = {
      ...base,
      system: { ...base.system, effects: { ...base.system.effects,
        щит: { label: 'Щит', activation: 'passive', on: [{ on: 'before:удар', manual: true, steps: [] }] } } },
    } as unknown as RoomState;
    const sender = { id: 'а', systemId: 'x', name: 'Арвен', values: { очки: 1 }, has: [{ of: 'меч' }], effects: [{ effectId: 'щит' }] };
    useRoom.setState(state => ({ ...state, room: { ...room2, sheets: [sender, room2.sheets[1]] } as unknown as RoomState, log: [], error: null }));
    renderOpen(<TableScreen />);
    fireEvent.click(token('Арвен'));
    fireEvent.click(token('Мирра'));
    const button = screen.getByRole('button', { name: 'Щит' });
    expect(screen.queryByText(/выбрано \d+ из/)).toBeNull();
    fireEvent.click(button);
    expect(sent.at(-1)).toMatchObject({ actionId: expect.stringMatching(/^!/), fromId: 'а', toIds: [] });
  });

  it('оплатить есть чем — действие активно и без пояснений', () => {
    useRoom.setState(state => ({ ...state, room: paid(1), log: [], error: null }));
    renderOpen(<TableScreen />);
    fireEvent.click(token('Арвен'));
    const button = screen.getByRole('button', { name: 'Меч' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(document.querySelector('.actions-off')).toBeNull();
  });

  it('отказ сервера после нажатия показан у действий, один раз', () => {
    useRoom.setState(state => ({ ...state, room: paid(1), log: [], error: null }));
    renderOpen(<TableScreen />);
    fireEvent.click(token('Арвен'));
    fireEvent.click(screen.getByRole('button', { name: 'Меч' }));
    expect(sent).toHaveLength(1);
    act(() => { useRoom.setState(state => ({ ...state, error: refusal })); });
    expect(screen.getAllByText(refusal)).toHaveLength(1);
    expect(actionsCard().textContent).toContain(refusal);
  });

  it('ошибка не от действия остаётся наверху, а не у действий', () => {
    useRoom.setState(state => ({ ...state, room: paid(1), log: [], error: null }));
    renderOpen(<TableScreen />);
    fireEvent.click(token('Арвен'));
    act(() => { useRoom.setState(state => ({ ...state, error: 'бой не идёт — вступать некуда' })); });
    expect(screen.getAllByText('бой не идёт — вступать некуда')).toHaveLength(1);
    expect(actionsCard().textContent).not.toContain('бой не идёт');
  });
});

describe('стол: цели по счёту и повторы', () => {
  const sent: unknown[] = [];
  const original = tableSocket.act.bind(tableSocket);
  const volley = (repeat: boolean): RoomState => ({
    ...room(null),
    system: {
      id: 'x', name: 'x',
      tables: {
        лист: { shape: 'single', owner: 'sheet', columns: [] },
        стрелы: { shape: 'book', use: 'action', label: 'Стрелы', columns: [], bindings: [{ label: 'Залп', effect: 'залп', args: {} }] },
      },
      effects: {
        залп: {
          label: 'Залп', activation: 'manual',
          params: [
            { key: 'действующий', label: 'Кто действует', kind: 'sheet' },
            { key: 'круг', label: 'Круг', kind: 'number', min: 1, max: 9, ask: { by: 'actor' } },
            { key: 'цели', label: 'Цели', kind: 'sheet', many: true, item: { key: 'цель', label: 'Цель' }, count: { expr: '2 + @круг' }, ...(repeat ? { repeat: true } : {}) },
          ],
          steps: [],
        },
      },
    },
    compendium: { records: [{ id: 'стрелы', table: 'стрелы', label: 'Стрелы', cells: {} }] },
    sheets: [
      { id: 'а', systemId: 'x', name: 'Арвен', values: {}, has: [{ of: 'стрелы' }], effects: [] },
      { id: 'б', systemId: 'x', name: 'Мирра', values: {}, has: [], effects: [] },
    ],
  } as unknown as RoomState);
  const token = (name: string) => screen.getAllByText(name)[0]!.closest('button')!;
  const aimAt = (name: string, times: number) => { for (let i = 0; i < times; i++) fireEvent.click(token(name)); };
  beforeEach(() => {
    sent.length = 0;
    tableSocket.act = (intent: unknown) => { sent.push(intent); };
    useSession.setState(state => ({ ...state, userId: 'u' }));
  });
  afterEach(() => { cleanup(); tableSocket.act = original; useSession.setState(state => ({ ...state, userId: '' })); });

  it('с повтором щелчок по выбранной цели добавляет ещё выбор, крестик снимает один, в намерении повторы', () => {
    useRoom.setState(state => ({ ...state, room: volley(true), log: [], error: null }));
    renderOpen(<TableScreen />);
    fireEvent.click(token('Арвен'));
    aimAt('Мирра', 3);
    expect(screen.getAllByText('по Мирра')).toHaveLength(3);
    fireEvent.click(screen.getAllByLabelText('убрать')[0]!);
    expect(screen.getAllByText('по Мирра')).toHaveLength(2);
    aimAt('Мирра', 1);
    fireEvent.click(screen.getByText('Стрелы…'));
    fireEvent.change(screen.getByLabelText('Круг'), { target: { value: '1' } });
    expect(screen.getByText('выбрано 3 из 3')).toBeTruthy();
    fireEvent.click(screen.getByText('Стрелы'));
    expect(sent).toEqual([expect.objectContaining({ actionId: 'стрелы:0', toIds: ['б', 'б', 'б'], inputs: { круг: 1 } })]);
  });

  it('счёт зависит от ответа формы, сверх счёта кнопка неактивна и сказано почему', () => {
    useRoom.setState(state => ({ ...state, room: volley(true), log: [], error: null }));
    renderOpen(<TableScreen />);
    fireEvent.click(token('Арвен'));
    aimAt('Мирра', 4);
    fireEvent.click(screen.getByText('Стрелы…'));
    const circle = screen.getByLabelText('Круг');
    fireEvent.change(circle, { target: { value: '1' } });
    expect(screen.getByText('выбрано 4 из 3').className).toContain('aim-count--over');
    expect(screen.getByText('целей выбрано 4, а можно не больше 3')).toBeTruthy();
    expect((screen.getByText('Стрелы').closest('button') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(circle, { target: { value: '2' } });
    expect(screen.getByText('выбрано 4 из 4')).toBeTruthy();
    expect((screen.getByText('Стрелы').closest('button') as HTMLButtonElement).disabled).toBe(false);
  });

  it('без повтора щелчок по выбранной цели снимает её, как раньше', () => {
    useRoom.setState(state => ({ ...state, room: volley(false), log: [], error: null }));
    renderOpen(<TableScreen />);
    fireEvent.click(token('Арвен'));
    aimAt('Мирра', 2);
    expect(token('Мирра').className).not.toContain('token--to');
    expect(screen.queryByLabelText('убрать')).toBeNull();
  });
});

describe('стол: правила стола', () => {
  const sent: unknown[] = [];
  const original = tableSocket.setRules.bind(tableSocket);
  const as = (role: 'gm' | 'player', rules?: object): RoomState => ({
    ...room(null), members: [{ userId: 'u', name: 'Я', role }], ...(rules ? { rules } : {}),
  } as unknown as RoomState);
  beforeEach(() => {
    sent.length = 0;
    tableSocket.setRules = (roomId: string, rules: object) => { sent.push({ roomId, rules }); };
    useSession.setState(state => ({ ...state, userId: 'u' }));
  });
  afterEach(() => { cleanup(); tableSocket.setRules = original; useSession.setState(state => ({ ...state, userId: '' })); });
  beforeEach(() => { useRoom.setState(state => ({ ...state, aheadRules: null })); });

  it('ведущему виден блок правил, выбор «да» шлёт правила', () => {
    useRoom.setState(state => ({ ...state, room: as('gm', { reactionUseful: true }), log: [], error: null }));
    renderOpen(<TableScreen />);
    openSettings('Правила');
    expect(screen.getByText('Правила стола')).toBeTruthy();
    const group = (name: string) => within(screen.getByRole('group', { name }));
    expect(group('Бросок в вопросах реакций').getByRole('button', { pressed: true }).textContent).toBe('нет');
    expect(group('Реакцию предлагать').getByRole('button', { pressed: true }).textContent).toBe('только если меняет исход');
    fireEvent.click(group('Бросок в вопросах реакций').getByRole('button', { name: 'показывать' }));
    expect(sent).toEqual([{ roomId: 'к', rules: { reactionUseful: true, reactionRolls: true } }]);
  });

  it('выбор строгости платы шлёт правила, значение по умолчанию снимает ключ', () => {
    useRoom.setState(state => ({ ...state, room: as('gm', { reactionUseful: true }), log: [], error: null }));
    renderOpen(<TableScreen />);
    openSettings('Правила');
    pickCombo(screen.getByLabelText('Не хватает платы'), 'strict');
    expect(sent.at(-1)).toEqual({ roomId: 'к', rules: { reactionUseful: true, payment: 'strict' } });
    cleanup();
    useRoom.setState(state => ({ ...state, room: as('gm', { payment: 'trust' }), log: [], error: null, aheadRules: null }));
    renderOpen(<TableScreen />);
    openSettings('Правила');
    pickCombo(screen.getByLabelText('Не хватает платы'), 'ask');
    expect(sent.at(-1)).toEqual({ roomId: 'к', rules: {} });
  });

  it('игроку блока нет', () => {
    useRoom.setState(state => ({ ...state, room: as('player'), log: [], error: null }));
    renderOpen(<TableScreen />);
    openSettings();
    for (const tab of screen.getAllByRole('tab')) {
      fireEvent.click(tab);
      expect(screen.queryByText('Правила стола')).toBeNull();
    }
  });

});

describe('стол: вопрос без предпросмотра', () => {
  beforeEach(() => { useSession.setState(state => ({ ...state, userId: 'u' })); });
  afterEach(() => { cleanup(); useSession.setState(state => ({ ...state, userId: '' })); });
  it('рисуется заголовок и кнопки, без пустых строк', () => {
    useRoom.setState(state => ({
      ...state, log: [], error: null,
      room: { ...room(null), pending: { id: 'q', sheetId: 'а', stage: 'step', one: true, question: 'По тебе попали. Щит?', preview: [], options: [{ id: 'да', label: 'Щит' }] } } as unknown as RoomState,
    }));
    renderOpen(<TableScreen />);
    const card = screen.getByText('По тебе попали. Щит?').closest('.card') as HTMLElement;
    expect(card.querySelectorAll('.faint')).toHaveLength(0);
    expect(card.querySelector('.prompt__preview')).toBeNull();
    expect(screen.getByText('Щит')).toBeTruthy();
  });
});

describe('лист на столе', () => {
  beforeEach(() => {
    useSession.setState(state => ({ ...state, userId: 'u' }));
    useRoom.setState(state => ({ ...state, room: room(null), log: [], error: null }));
  });
  afterEach(() => { cleanup(); });

  it('ведущему лист выбранной фишки открывается панелью, не уходя со стола', () => {
    renderOpen(<MemoryRouter><TableScreen /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: 'Лист' })).toBeNull();
    fireEvent.click(screen.getAllByText('Арвен')[0]!.closest('button')!);
    fireEvent.click(screen.getByRole('button', { name: 'Лист' }));
    expect(screen.getByRole('dialog', { name: 'Арвен' })).toBeTruthy();
    expect(screen.getByText('стол остаётся виден')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Открыть целиком' }));
    expect(useRoom.getState().mySheetId).toBe('а');
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть лист' }));
    expect(screen.queryByRole('dialog', { name: 'Арвен' })).toBeNull();
  });
});
