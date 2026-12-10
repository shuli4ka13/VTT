// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { renderOpen } from '../../testing/render-open.tsx';
import { pickCombo } from '../../testing/cards.ts';
import { openSettings } from '../../testing/table-settings.ts';
import { useRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { tableSocket } from '../../api/socket.ts';
import { TableScreen } from './table.tsx';
import { SheetScreen } from './sheet.tsx';
import { AimProvider } from './aim.tsx';
import { frontSlot } from '../../ui/sheet-drawer.tsx';
import { StateIcon } from '../../ui/state-icon.tsx';
import { IconPick } from '../../ui/icon-pick.tsx';
import type { RoomState } from '@vtt/schema';

const sheet = (id: string, name: string, extra: object = {}) => ({ id, systemId: 'x', name, values: {}, has: [], effects: [], ...extra });

const passive = (label: string, extra: object = {}) => ({ label, activation: 'passive', ...extra });

const world = (extra: object = {}): RoomState => ({
  id: 'к', title: 'Стол',
  members: [
    { userId: 'g', name: 'Ведущий', role: 'gm' },
    { userId: 'p', name: 'Игрок', role: 'player', sheetId: 'а' },
  ],
  system: {
    id: 'x', name: 'x',
    tables: { лист: { shape: 'single', owner: 'sheet', columns: [{ key: 'очки', label: 'Очки', kind: 'number' }] } },
    groups: { bad: { label: 'Плохое' }, good: { label: 'Хорошее' } },
    grants: ['выдан'],
    sheets: { враг: { label: 'Враг', grants: ['тип'] } },
    effects: {
      яд: passive('Яд', { icon: '☠', group: 'bad', description: 'Теряет здоровье каждый ход' }),
      лежит: passive('Лежит', { group: 'bad' }),
      слеп: passive('Слеп', { group: 'bad' }),
      страх: passive('Страх', { group: 'bad' }),
      каждый: passive('Каждый', { group: 'good', reapply: 'stack' }),
      выдан: passive('Выдан', { group: 'good' }),
      тип: passive('Типовой', { group: 'good' }),
      щит: passive('Щит', { group: 'good', icon: '🛡' }),
    },
  },
  compendium: { records: [] },
  clock: { round: 2, order: ['а', 'б'], active: 'а' },
  sheets: [sheet('а', 'Арвен'), sheet('б', 'Мирра', { of: 'враг' }), sheet('в', 'Грок'), sheet('г', 'Дара')],
  ...extra,
} as unknown as RoomState);

const narrow = (on: boolean) => {
  if (!on) { Reflect.deleteProperty(window, 'matchMedia'); return; }
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
};

const setup = (state: RoomState, user = 'g') => {
  useSession.setState(s => ({ ...s, userId: user }));
  useRoom.setState(s => ({ ...s, room: state, log: [], error: null, closedAsk: null, sentAt: null, mySheetId: 'а' }));
};

const mount = () => renderOpen(<MemoryRouter><AimProvider><TableScreen /></AimProvider></MemoryRouter>);
const token = (name: string) => ([...document.querySelectorAll('.token')] as HTMLElement[]).find(node => node.querySelector('.token__name')?.textContent === name)!;
const dialog = () => screen.getByRole('dialog');
const tile = (name: string): HTMLButtonElement => {
  const cap = [...dialog().querySelectorAll('.states__cap')].find(node => node.textContent === name);
  if (!cap) throw new Error(`нет значка «${name}»`);
  return cap.closest('button') as HTMLButtonElement;
};
const hold = (node: HTMLElement, settle = true) => {
  fireEvent.pointerDown(node, { pointerType: 'touch', clientX: 10, clientY: 10, button: 0 });
  act(() => { vi.advanceTimersByTime(settle ? 1300 : 500); });
};

const belongs: unknown[][] = [];
const originalBelong = tableSocket.setBelonging.bind(tableSocket);
const originalRules = tableSocket.setRules.bind(tableSocket);
const rules: unknown[][] = [];

beforeEach(() => {
  if (!('PointerEvent' in window)) {
    class Pointer extends MouseEvent {
      pointerType: string;
      constructor(type: string, init: MouseEventInit & { pointerType?: string } = {}) { super(type, init); this.pointerType = init.pointerType ?? 'touch'; }
    }
    Object.defineProperty(window, 'PointerEvent', { configurable: true, value: Pointer });
  }
  belongs.length = 0;
  rules.length = 0;
  tableSocket.setBelonging = (...args: unknown[]) => { belongs.push(args); };
  tableSocket.setRules = ((...args: unknown[]) => { rules.push(args); }) as never;
  vi.useFakeTimers();
  window.localStorage.clear();
});
afterEach(() => {
  cleanup(); narrow(false); vi.useRealTimers(); vi.unstubAllGlobals();
  tableSocket.setBelonging = originalBelong;
  tableSocket.setRules = originalRules;
  useSession.setState(s => ({ ...s, userId: '' }));
});

describe('значок состояния', () => {
  it('значок эффекта в кружке, без значка — первая буква; подсказка — название и срок', () => {
    render(<><StateIcon icon="☠" label="Яд" left="ещё 2 хода" size="token" /><StateIcon label="лежит" size="grid" /></>);
    const [poison, letter] = screen.getAllByRole('img');
    expect(poison!.textContent).toBe('☠');
    expect(poison!.getAttribute('title')).toBe('Яд — ещё 2 хода');
    expect(poison!.getAttribute('aria-label')).toBe('Яд — ещё 2 хода');
    expect(letter!.textContent).toBe('Л');
  });

  it('очередь шторки: вопрос, состояния, форма, итог', () => {
    expect(frontSlot(['result', 'form', 'states'])).toBe('states');
    expect(frontSlot(['form', 'states', 'prompt'])).toBe('prompt');
    expect(frontSlot(['result', 'form'])).toBe('form');
  });
});

describe('значки на фишке', () => {
  it('до трёх значков, последнее наложенное сверху, остальные — «+N»; без значка — буква', () => {
    const state = world();
    state.sheets[1]!.effects = [{ effectId: 'щит' }, { effectId: 'лежит' }, { effectId: 'яд', turnsLeft: 2 }, { effectId: 'слеп' }] as never;
    setup(state);
    mount();
    const icons = [...token('Мирра').querySelectorAll('.state-icon')].map(node => node.textContent);
    expect(icons).toEqual(['С', '☠', 'Л', '+1']);
    const poison = token('Мирра').querySelector('[title^="Яд"]') as HTMLElement;
    expect(poison.title).toBe('Яд — ещё 2 хода');
  });
});

describe('удержание фишки', () => {
  it('полсекунды открывает окно листа и цель не выбирает; обычное касание выбирает и окна не открывает', () => {
    setup(world());
    mount();
    expect(token('Мирра').classList.contains('token--to')).toBe(false);
    hold(token('Мирра'), false);
    expect(dialog().textContent).toContain('Мирра');
    fireEvent.pointerUp(token('Мирра'));
    fireEvent.click(tile('Лежит'));
    expect(belongs).toHaveLength(0);
    fireEvent.click(screen.getByTestId('states-scrim'));
    expect(dialog()).toBeTruthy();
    fireEvent.click(token('Мирра'));
    expect(token('Мирра').classList.contains('token--to')).toBe(false);
    act(() => { vi.advanceTimersByTime(800); });
    fireEvent.click(token('Мирра'));
    expect(token('Мирра').classList.contains('token--to')).toBe(true);
    cleanup();

    setup(world());
    mount();
    fireEvent.pointerDown(token('Грок'), { pointerType: 'touch', clientX: 10, clientY: 10 });
    act(() => { vi.advanceTimersByTime(200); });
    fireEvent.pointerUp(token('Грок'));
    fireEvent.click(token('Грок'));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(token('Грок').classList.contains('token--to')).toBe(true);
  });

  it('сдвиг больше восьми пикселей отменяет удержание; правая кнопка открывает окно', () => {
    setup(world());
    mount();
    fireEvent.pointerDown(token('Грок'), { pointerType: 'touch', clientX: 10, clientY: 10 });
    fireEvent.pointerMove(token('Грок'), { pointerType: 'touch', clientX: 30, clientY: 10 });
    act(() => { vi.advanceTimersByTime(700); });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.contextMenu(token('Дара'));
    expect(dialog().textContent).toContain('Дара');
    act(() => { vi.advanceTimersByTime(800); });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => { vi.advanceTimersByTime(500); });
    fireEvent.contextMenu(token('Дара'));
    expect(dialog().textContent).toContain('Дара');
  });

  it('на узком окно — шторка; «висит: N» свёрнуто', () => {
    narrow(true);
    const state = world();
    state.sheets[1]!.effects = [{ effectId: 'яд' }] as never;
    setup(state);
    mount();
    hold(token('Мирра'));
    expect(document.querySelector('.sheet-drawer--states')).toBeTruthy();
    const fold = screen.getByRole('button', { name: 'висит: 1' });
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(fold);
    expect(dialog().textContent).toContain('Теряет здоровье каждый ход');
  });
});

describe('окно «Состояния»', () => {
  it('в сетке нет выданных системой и типом листа; папки — бейджиками, первой самая большая', () => {
    setup(world());
    mount();
    hold(token('Мирра'));
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Плохое4', 'Хорошее2']);
    expect(tile('Яд')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Хорошее/ }));
    expect(tile('Щит')).toBeTruthy();
    expect(() => tile('Выдан')).toThrow();
    expect(() => tile('Типовой')).toThrow();
    fireEvent.pointerUp(token('Мирра'));
    cleanup();

    setup(world());
    mount();
    hold(token('Арвен'));
    fireEvent.click(screen.getByRole('tab', { name: /Хорошее/ }));
    expect(tile('Типовой')).toBeTruthy();
    expect(() => tile('Выдан')).toThrow();
  });

  it('наложение шлёт срок: как в правилах, до конца хода, раунды, пока не снимут', () => {
    setup(world());
    mount();
    hold(token('Арвен'));
    const chip = (name: string) => within(dialog()).getByRole('button', { name });
    fireEvent.click(tile('Лежит'));
    fireEvent.click(chip('до конца хода'));
    fireEvent.click(tile('Лежит'));
    fireEvent.click(chip('раунды'));
    fireEvent.change(within(dialog()).getByLabelText('сколько раундов'), { target: { value: '3' } });
    fireEvent.click(tile('Лежит'));
    fireEvent.click(chip('пока не снимут'));
    fireEvent.click(tile('Лежит'));
    expect(belongs).toEqual([
      ['к', 'а', 'effects', 'лежит', true, undefined, {}],
      ['к', 'а', 'effects', 'лежит', true, undefined, { lasts: 'turn' }],
      ['к', 'а', 'effects', 'лежит', true, undefined, { lasts: { rounds: 3 } }],
      ['к', 'а', 'effects', 'лежит', true, undefined, { lasts: 'forever' }],
    ]);
  });

  it('вне боя ряда срока нет; у листа не из порядка хода «до конца хода» выключено; у группы только два срока', () => {
    setup(world({ clock: { round: 0, order: [], active: null } }));
    mount();
    hold(token('Арвен'));
    expect(within(dialog()).queryByRole('button', { name: 'до конца хода' })).toBeNull();
    cleanup();

    setup(world());
    mount();
    hold(token('Грок'));
    expect((within(dialog()).getByRole('button', { name: 'до конца хода' }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();

    const state = world();
    state.sheets[3]!.group = 'в';
    setup(state);
    mount();
    fireEvent.contextMenu(screen.getAllByText('Грок').map(node => node.closest('.token')!).find(Boolean) as HTMLElement);
    const names = within(dialog()).getAllByRole('button').map(node => node.textContent);
    expect(names).toContain('как в правилах');
    expect(names).toContain('пока не снимут');
    expect(names).not.toContain('до конца хода');
    expect(names).not.toContain('раунды');
  });

  it('висящее подсвечено, касание снимает; «каждое отдельно» добавляет, а снимается по номеру из «Висит сейчас»', () => {
    const state = world();
    state.sheets[0]!.effects = [{ effectId: 'лежит' }, { effectId: 'каждый', inst: 'i1' }, { effectId: 'каждый', inst: 'i2' }] as never;
    setup(state);
    mount();
    hold(token('Арвен'));
    expect(tile('Лежит').getAttribute('aria-pressed')).toBe('true');
    expect(tile('Слеп').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(tile('Лежит'));
    expect(belongs.at(-1)).toEqual(['к', 'а', 'effects', 'лежит', false]);
    fireEvent.click(screen.getByRole('tab', { name: /Хорошее/ }));
    fireEvent.click(tile('Каждый'));
    expect(belongs.at(-1)![4]).toBe(true);
    const removes = within(dialog()).getAllByRole('button', { name: 'снять «Каждый»' });
    expect(removes).toHaveLength(2);
    fireEvent.click(removes[1]!);
    expect(belongs.at(-1)).toEqual(['к', 'а', 'effects', 'каждый', false, undefined, { inst: 'i2' }]);
  });

  it('в «Висит сейчас» — значок, название, описание, кто держит и остаток срока', () => {
    const state = world();
    state.sheets[1]!.effects = [{ effectId: 'яд', turnsLeft: 2, bond: { sheet: 'в', effect: 'щит' } }] as never;
    setup(state);
    mount();
    hold(token('Мирра'));
    const text = dialog().querySelector('.states__hanging')?.textContent ?? '';
    expect(text).toContain('Яд');
    expect(text).toContain('Теряет здоровье каждый ход');
    expect(text).toContain('держит: Грок');
    expect(text).toContain('ещё 2 хода');
  });

  it('при правиле «ведущий» игрок видит окно только для чтения; при «на любого» ставит на чужого', () => {
    const state = world({ rules: { states: 'gm' } });
    state.sheets[0]!.effects = [{ effectId: 'лежит' }] as never;
    setup(state, 'p');
    mount();
    hold(token('Арвен'));
    expect(dialog().textContent).toContain('Лежит');
    expect(within(dialog()).queryByRole('button', { name: /^снять/ })).toBeNull();
    expect(() => tile('Слеп')).toThrow();
    expect(within(dialog()).queryByPlaceholderText('найти по названию')).toBeNull();
    cleanup();

    setup(world(), 'p');
    mount();
    hold(token('Мирра'));
    expect(dialog().textContent).toContain('смотреть можно');
    expect(() => tile('Слеп')).toThrow();
    cleanup();

    setup(world({ rules: { states: 'any' } }), 'p');
    mount();
    hold(token('Мирра'));
    fireEvent.click(tile('Слеп'));
    expect(belongs.at(-1)).toEqual(['к', 'б', 'effects', 'слеп', true, undefined, {}]);
  });

  it('поиск по названию; ошибка сервера — строкой в окне', () => {
    setup(world());
    mount();
    hold(token('Арвен'));
    fireEvent.change(within(dialog()).getByPlaceholderText('найти по названию'), { target: { value: 'щи' } });
    expect(tile('Щит')).toBeTruthy();
    expect(() => tile('Яд')).toThrow();
    act(() => { useRoom.getState().setError('вне боя срок не считается'); });
    expect(dialog().textContent).toContain('вне боя срок не считается');
  });

  it('недавние переживают перезаход, а без хранилища окно работает без ряда', () => {
    setup(world());
    mount();
    hold(token('Арвен'));
    fireEvent.click(tile('Слеп'));
    fireEvent.click(tile('Яд'));
    expect(JSON.parse(window.localStorage.getItem('vtt:states:к')!)).toEqual(['яд', 'слеп']);
    cleanup();

    setup(world());
    mount();
    hold(token('Арвен'));
    const row = within(dialog()).getByRole('group', { name: 'недавние' });
    expect([...row.querySelectorAll('button')].map(node => node.getAttribute('aria-label'))).toEqual(['Яд', 'Слеп']);
    cleanup();

    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('нет'); }, setItem: () => { throw new Error('нет'); } });
    setup(world());
    mount();
    hold(token('Арвен'));
    expect(within(dialog()).queryByRole('group', { name: 'недавние' })).toBeNull();
    const before = belongs.length;
    fireEvent.click(tile('Слеп'));
    expect(belongs).toHaveLength(before + 1);
  });
});

describe('как открыть ещё', () => {
  it('у ведущего кнопка в строке листа «Стол → Сцена»', () => {
    const state = world({ scene: { cast: [{ sheet: 'б', as: 'foe' }] } });
    setup(state);
    mount();
    openSettings('Сцена');
    fireEvent.click(screen.getByLabelText('Подробности: Мирра'));
    fireEvent.click(screen.getByRole('button', { name: 'Состояния: Мирра' }));
    expect(document.querySelector('.states-win__panel')!.textContent).toContain('Мирра');
  });

  it('на листе блок «Висит сейчас» открывает то же окно с раскрытым списком', () => {
    narrow(true);
    const state = world();
    state.sheets[0]!.effects = [{ effectId: 'яд' }] as never;
    setup(state);
    renderOpen(<MemoryRouter><AimProvider><SheetScreen /></AimProvider></MemoryRouter>);
    fireEvent.click(screen.getAllByRole('button', { name: 'Состояния: Арвен' })[0]!);
    expect(screen.getByRole('button', { name: 'висит: 1' }).getAttribute('aria-expanded')).toBe('true');
  });
});

describe('правило стола «кто ставит состояния»', () => {
  it('пишется значением, а на умолчании ключ снимается', () => {
    setup(world({ rules: { reactionRolls: true } }));
    mount();
    openSettings('Правила');
    const select = screen.getByLabelText('Кто ставит состояния');
    pickCombo(select, 'gm');
    expect(rules.at(-1)).toEqual(['к', { reactionRolls: true, states: 'gm' }]);
    cleanup();

    setup(world({ rules: { reactionRolls: true, states: 'any' } }));
    mount();
    openSettings('Правила');
    pickCombo(screen.getByLabelText('Кто ставит состояния'), 'self');
    expect(rules.at(-1)).toEqual(['к', { reactionRolls: true }]);
  });
});

describe('редактор значка', () => {
  it('рукой вписывается в поле, из подборки выбирается касанием, пустое значение снимает', () => {
    const seen: string[] = [];
    const { rerender } = render(<IconPick value="" placeholder="значок" onChange={next => seen.push(next)} />);
    fireEvent.change(screen.getByPlaceholderText('значок'), { target: { value: '🔥' } });
    fireEvent.click(screen.getByRole('button', { name: 'Подобрать значок' }));
    fireEvent.click(screen.getByRole('button', { name: '⚔' }));
    expect(screen.queryByRole('group', { name: 'Значки' })).toBeNull();
    rerender(<IconPick value="⚔" placeholder="значок" onChange={next => seen.push(next)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Подобрать значок' }));
    fireEvent.click(screen.getByRole('button', { name: 'Убрать значок' }));
    expect(seen).toEqual(['🔥', '⚔', '']);
  });
});

describe('права и срок', () => {
  it('игрок при умолчании ставит и снимает на своём листе', () => {
    const state = world();
    state.sheets[0]!.effects = [{ effectId: 'лежит' }] as never;
    setup(state, 'p');
    mount();
    hold(token('Арвен'));
    fireEvent.click(tile('Слеп'));
    expect(belongs.at(-1)).toEqual(['к', 'а', 'effects', 'слеп', true, undefined, {}]);
    fireEvent.click(tile('Лежит'));
    expect(belongs.at(-1)).toEqual(['к', 'а', 'effects', 'лежит', false]);
    expect(within(dialog()).getByRole('button', { name: 'снять «Лежит»' })).toBeTruthy();
  });

  it('при «на любого» привязанное к якорю на чужом листе не снять, а сам якорь не поставить', () => {
    const state = world({ rules: { states: 'any' } });
    (state.system.effects as Record<string, unknown>).держит = passive('Держит', { bond: { effect: 'щит', by: 'x' } });
    state.sheets[1]!.effects = [{ effectId: 'страх', bond: { sheet: 'г', effect: 'держит' } }] as never;
    setup(state, 'p');
    mount();
    hold(token('Мирра'));
    expect(within(dialog()).queryByRole('button', { name: /^снять/ })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Хорошее/ }));
    expect(tile('Щит').disabled).toBe(true);
    expect(tile('Каждый').disabled).toBe(false);
  });

  it('у листа без стола окно без срока', () => {
    const state = world({ solo: true, members: [{ userId: 'p', name: 'Игрок', role: 'player', sheetId: 'а' }] });
    setup(state, 'p');
    renderOpen(<MemoryRouter><AimProvider><SheetScreen /></AimProvider></MemoryRouter>);
    fireEvent.click(screen.getAllByRole('button', { name: 'Состояния: Арвен' })[0]!);
    expect(tile('Лежит')).toBeTruthy();
    expect(within(dialog()).queryByRole('button', { name: 'до конца хода' })).toBeNull();
  });

  it('счётчик раундов очищается и набирается заново; выбранный срок живёт вместе с окном', () => {
    setup(world());
    mount();
    hold(token('Арвен'));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'раунды' }));
    const count = within(dialog()).getByLabelText('сколько раундов') as HTMLInputElement;
    fireEvent.change(count, { target: { value: '' } });
    expect(count.value).toBe('');
    fireEvent.change(count, { target: { value: '3' } });
    expect(count.value).toBe('3');
    fireEvent.click(tile('Лежит'));
    expect(belongs.at(-1)).toEqual(['к', 'а', 'effects', 'лежит', true, undefined, { lasts: { rounds: 3 } }]);
  });

  it('бой — это раунд больше нуля, даже когда игроку не видно, чей ход', () => {
    setup(world({ clock: { round: 2, order: ['а'], active: null } }), 'p');
    mount();
    hold(token('Арвен'));
    expect(within(dialog()).getByRole('button', { name: 'раунды' })).toBeTruthy();
  });

  it('недавние — те же плитки: висящее подсвечено', () => {
    const state = world();
    state.sheets[0]!.effects = [{ effectId: 'слеп' }] as never;
    window.localStorage.setItem('vtt:states:к', JSON.stringify(['слеп']));
    setup(state);
    mount();
    hold(token('Арвен'));
    const row = within(dialog()).getByRole('group', { name: 'недавние' });
    const mini = row.querySelector('button')!;
    expect(mini.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(mini);
    expect(belongs.at(-1)).toEqual(['к', 'а', 'effects', 'слеп', false]);
  });

  it('отказ гаснет со следующим действием', () => {
    setup(world());
    mount();
    hold(token('Арвен'));
    act(() => { useRoom.getState().setError('листы не правятся'); });
    expect(dialog().textContent).toContain('листы не правятся');
    fireEvent.click(tile('Слеп'));
    expect(dialog().textContent).not.toContain('листы не правятся');
  });

  it('сетка при нескольких папках лежит там, где ей дано сжиматься и прокручиваться', () => {
    setup(world());
    mount();
    hold(token('Арвен'));
    expect(tile('Яд').closest('.states__grid')!.closest('.badges__body')).toBeTruthy();
    const css = readFileSync(resolve(__dirname, 'states.css'), 'utf8');
    expect(css).toMatch(/\.states \.badges, \.states \.badges__body \{[^}]*min-height: 0/);
    expect(css).toMatch(/\.states__grid \{[^}]*overflow-y: auto/);
  });

  it('в «Сцене» кнопка есть и у листа партии', () => {
    setup(world({ scene: { cast: [{ sheet: 'б', as: 'foe' }] } }));
    mount();
    openSettings('Сцена');
    fireEvent.click(screen.getByLabelText('Подробности: Арвен'));
    fireEvent.click(screen.getByRole('button', { name: 'Состояния: Арвен' }));
    expect(document.querySelector('.states-win__panel')!.textContent).toContain('Арвен');
  });

  it('снятая с экрана фишка не открывает окно по таймеру', () => {
    setup(world());
    const view = mount();
    fireEvent.pointerDown(token('Грок'), { pointerType: 'touch', clientX: 1, clientY: 1 });
    view.unmount();
    act(() => { vi.advanceTimersByTime(900); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('жест шторки', () => {
  it('смахивание вниз с вложенного прокрученного блока шторку не закрывает; с верхнего положения — закрывает', async () => {
    const { SheetDrawer } = await import('../../ui/sheet-drawer.tsx');
    const closed = vi.fn();
    render(<SheetDrawer slot="states" open onClose={closed} title="x"><div data-testid="inner"><button type="button">плитка</button></div></SheetDrawer>);
    const inner = screen.getByTestId('inner');
    const target = screen.getByText('плитка');
    Object.defineProperty(inner, 'scrollTop', { configurable: true, value: 30 });
    fireEvent.touchStart(target, { touches: [{ clientY: 0 }] });
    fireEvent.touchEnd(target, { changedTouches: [{ clientY: 120 }] });
    expect(closed).not.toHaveBeenCalled();
    Object.defineProperty(inner, 'scrollTop', { configurable: true, value: 0 });
    fireEvent.touchStart(target, { touches: [{ clientY: 0 }] });
    fireEvent.touchEnd(target, { changedTouches: [{ clientY: 120 }] });
    expect(closed).toHaveBeenCalledTimes(1);
  });
});
