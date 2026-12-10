// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { Suspense } from 'react';
import PlayApp from '../../apps/play.tsx';
import { App } from '../../app.tsx';
import { TableScreen } from './table.tsx';
import { useRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import type { RoomState } from '@vtt/schema';

const sheet = (id: string, name: string, extra: object = {}) => ({ id, systemId: 'x', name, values: {}, has: [], effects: [], ...extra });

const system = { id: 'x', name: 'x', effects: {}, tables: {}, sheets: { hero: { label: 'Герой' }, beast: { label: 'Чудище' } } };

const room = (extra: object = {}): RoomState => ({
  id: 'к', title: 'Стол',
  members: [{ userId: 'g', name: 'Ведущий', role: 'gm' }, { userId: 'p', name: 'Игрок', role: 'player', sheetId: 'а' }],
  system, compendium: { records: [] },
  sheets: [sheet('а', 'Арвен', { of: 'hero' }), sheet('о', 'Огр', { of: 'beast' }), sheet('м', 'Мирра')],
  ...extra,
} as unknown as RoomState);

const narrow = (on: boolean) => {
  if (!on) { Reflect.deleteProperty(window, 'matchMedia'); return; }
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
};

function Where() {
  const at = useLocation();
  return <output data-testid="at">{at.pathname + at.search}</output>;
}

const mount = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Suspense fallback={null}><Routes><Route path="/play/*" element={<PlayApp />} /></Routes></Suspense>
    <Where />
  </MemoryRouter>,
);

const at = () => screen.getByTestId('at').textContent;
const bar = () => within(screen.getByRole('navigation'));

describe('нижняя панель и разделы на узком экране', () => {
  beforeEach(() => {
    narrow(true);
    useRoom.setState(state => ({ ...state, room: room(), log: [], error: null, mySheetId: null }));
  });
  afterEach(() => { cleanup(); narrow(false); useSession.setState(state => ({ ...state, userId: '' })); });

  it('у игрока и у ведущего по четыре раздела', () => {
    useSession.setState(state => ({ ...state, userId: 'p' }));
    mount('/play/table');
    expect(bar().getAllByRole('button').map(b => b.textContent)).toEqual(['Сцена', 'Чаты', 'Персонаж', 'Стол']);
    cleanup();
    useSession.setState(state => ({ ...state, userId: 'g' }));
    mount('/play/table');
    expect(bar().getAllByRole('button').map(b => b.textContent)).toEqual(['Сцена', 'Чаты', 'Листы', 'Стол']);
  });

  it('переход по разделам меняет адрес и показывает одну часть', () => {
    useSession.setState(state => ({ ...state, userId: 'g' }));
    mount('/play/table');
    expect(screen.getByText('Кто действует?')).toBeTruthy();
    expect(document.querySelector('.log')).toBeNull();

    fireEvent.click(bar().getByText('Чаты'));
    expect(at()).toBe('/play/table?view=chat');
    expect(screen.queryByText('Кто действует?')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Системный' })).toBeTruthy();

    fireEvent.click(bar().getByText('Стол'));
    expect(at()).toBe('/play/table?view=desk');
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Сцена', 'Фон', 'Модули', 'Правила']);

    fireEvent.click(bar().getByText('Листы'));
    expect(at()).toBe('/play/sheet');
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Герой1', 'Чудище1', 'без типа1']);
    expect(screen.getByText('Арвен')).toBeTruthy();
    expect(screen.queryByText('Огр')).toBeNull();

    fireEvent.click(bar().getByText('Сцена'));
    expect(at()).toBe('/play/table');
  });

  it('перезагрузка по адресу возвращает в тот же раздел', () => {
    useSession.setState(state => ({ ...state, userId: 'g' }));
    mount('/play/table?view=chat');
    expect(screen.getByRole('tab', { name: 'Системный' })).toBeTruthy();
    expect(bar().getByText('Чаты').closest('button')!.getAttribute('aria-current')).toBe('page');
  });

  it('выбор действующего и цели переживает «Сцена → Листы → Сцена»', () => {
    useSession.setState(state => ({ ...state, userId: 'g' }));
    mount('/play/table');
    const token = (name: string) => screen.getAllByText(name)[0]!.closest('button')!;
    fireEvent.click(token('Арвен'));
    fireEvent.click(token('Огр'));
    fireEvent.click(bar().getByText('Листы'));
    expect(document.querySelector('.token')).toBeNull();
    fireEvent.click(bar().getByText('Сцена'));
    expect(token('Арвен').className).toContain('token--from');
    expect(token('Огр').className).toContain('token--to');
  });

  it('у игрока без листа в «Персонаже» — выбор, кем играть', () => {
    useRoom.setState(state => ({ ...state, room: room({ members: [{ userId: 'p', name: 'Игрок', role: 'player' }, { userId: 'g', name: 'В', role: 'gm' }] }) }));
    useSession.setState(state => ({ ...state, userId: 'p' }));
    mount('/play/sheet');
    expect(screen.getByText(/Своего листа ещё нет/)).toBeTruthy();
    expect(screen.getByText('Мирра')).toBeTruthy();
  });

  it('счётчик «Сцены» — вопрос, ждущий моего ответа; «Чатов» — новые строки, сбрасывается открытием', () => {
    useSession.setState(state => ({ ...state, userId: 'p' }));
    useRoom.setState(state => ({ ...state, room: room({ pending: { sheetId: 'а', question: 'Бить?', preview: [], options: [] } }) }));
    mount('/play/table?view=chat');
    expect(bar().getByText('Сцена').parentElement!.textContent).toBe('Сцена1');
    expect(bar().getByText('Чаты').parentElement!.textContent).toBe('Чаты');

    act(() => { useRoom.setState(state => ({ ...state, log: [{ id: '1', at: '2026-01-01T00:00:00Z', text: 'раз' }] })); });
    expect(bar().getByText('Чаты').parentElement!.textContent).toBe('Чаты');

    fireEvent.click(bar().getByText('Сцена'));
    act(() => { useRoom.setState(state => ({ ...state, log: [...state.log, { id: '2', at: '2026-01-01T00:00:01Z', text: 'два' }, { id: '3', at: '2026-01-01T00:00:02Z', text: 'три' }] })); });
    expect(bar().getByText('Чаты').parentElement!.textContent).toBe('Чаты2');
    fireEvent.click(bar().getByText('Чаты'));
    expect(bar().getByText('Чаты').parentElement!.textContent).toBe('Чаты');
  });

  it('чужой вопрос счётчиком не считается', () => {
    useSession.setState(state => ({ ...state, userId: 'g' }));
    useRoom.setState(state => ({ ...state, room: room({ pending: { sheetId: 'а', question: 'Бить?', preview: [], options: [] } }) }));
    mount('/play/table?view=chat');
    expect(bar().getByText('Сцена').parentElement!.textContent).toBe('Сцена');
  });
});

describe('широкий экран: две колонки и «Настройки стола», панели нет', () => {
  afterEach(() => { cleanup(); useSession.setState(state => ({ ...state, userId: '' })); });
  it('без нижней панели', () => {
    narrow(false);
    useSession.setState(state => ({ ...state, userId: 'g' }));
    useRoom.setState(state => ({ ...state, room: room(), log: [], error: null }));
    mount('/play/table');
    expect(document.querySelector('.botbar')).toBeNull();
    expect(document.querySelectorAll('.column').length).toBe(2);
    expect(screen.getByRole('button', { name: 'Настройки стола' })).toBeTruthy();
  });
});

const crowd = (extra: object = {}): RoomState => {
  const foes = Array.from({ length: 8 }, (_, i) => sheet(`в${i}`, `Враг ${i + 1}`));
  const party = Array.from({ length: 5 }, (_, i) => sheet(`п${i}`, `Герой ${i + 1}`));
  return room({
    members: [{ userId: 'g', name: 'Ведущий', role: 'gm' }, ...party.map((one, i) => ({ userId: `u${i}`, name: `И${i}`, role: 'player', sheetId: one.id }))],
    sheets: [...foes, ...party, sheet('з', 'Запасной')],
    ...extra,
  });
};

describe('сцена с фишками: два ряда', () => {
  beforeEach(() => { useSession.setState(state => ({ ...state, userId: 'g' })); });
  afterEach(() => { cleanup(); narrow(false); useSession.setState(state => ({ ...state, userId: '' })); });

  const view = (width: 'narrow' | 'wide') => {
    narrow(width === 'narrow');
    return render(<MemoryRouter><TableScreen /></MemoryRouter>);
  };
  const names = (selector: string) => [...document.querySelectorAll(`${selector} .token__name`)].map(node => node.textContent);

  it('13 фишек: 8 сверху и 5 снизу; верхний ряд уменьшен, переносится, вбок не листается', () => {
    const scene = { cast: Array.from({ length: 8 }, (_, i) => ({ sheet: `в${i}`, as: 'foe' as const })) };
    useRoom.setState(state => ({ ...state, room: crowd({ scene }), log: [], error: null }));
    view('narrow');
    expect(names('.cast__row--foes')).toHaveLength(8);
    expect(names('.cast__row--party')).toHaveLength(5);
    expect(document.querySelector('.cast__row--foes')!.className).toContain('cast__row--dense');
    expect(document.querySelector('.cast__row--party')!.className, 'пять фишек — тоже уплотнённый ряд: в одну строку на телефоне').toContain('cast__row--dense');
    expect(screen.queryByText('Запасной')).toBeNull();
    const css = readFileSync(join(process.cwd(), 'src/screens/play/table.css'), 'utf8');
    const rule = (selector: string) => new RegExp(`${selector.replace(/\./g, '\\.')}\\s*\\{([^}]*)\\}`).exec(css)![1]!;
    expect(rule('.cast__row')).toContain('flex-wrap: wrap');
    expect(rule('.cast__row')).not.toMatch(/overflow/);
    expect(rule('.cast__row--dense')).toContain('--tok: 56px');
    expect(document.querySelectorAll('.cast [style*="overflow"]').length).toBe(0);
  });

  it('без сцены: снизу те, кем играют, сверху остальные', () => {
    useRoom.setState(state => ({ ...state, room: crowd(), log: [], error: null }));
    view('narrow');
    expect(names('.cast__row--party')).toHaveLength(5);
    expect(names('.cast__row--foes')).toHaveLength(9);
  });

  it('у ведущего скрытый приглушён и подписан; лист в запасе не стоит ни на узком, ни на широком', () => {
    const scene = { cast: [{ sheet: 'в0', as: 'foe' as const, hidden: true as const }, { sheet: 'в1', as: 'npc' as const }] };
    for (const width of ['narrow', 'wide'] as const) {
      useRoom.setState(state => ({ ...state, room: crowd({ scene }), log: [], error: null }));
      view(width);
      const hidden = screen.getByText('Враг 1').closest('button')!;
      expect(hidden.className).toContain('token--hidden');
      expect(hidden.title).toContain('скрыт от игроков');
      expect(screen.getByText('Враг 2').closest('button')!.className).not.toContain('token--hidden');
      expect(screen.queryByText('Враг 3')).toBeNull();
      expect(screen.queryByText('Запасной')).toBeNull();
      expect(names('.cast__row--party')).toHaveLength(5);
      cleanup();
    }
  });

  it('ярлыки «ты» и «цель»', () => {
    useSession.setState(state => ({ ...state, userId: 'u0' }));
    useRoom.setState(state => ({ ...state, room: crowd(), log: [], error: null }));
    view('wide');
    expect(screen.getByText('ты').closest('button')!.textContent).toContain('Герой 1');
    expect(screen.getByText('Герой 1').closest('button')!.className).toContain('token--from');
    fireEvent.click(screen.getByText('Враг 1').closest('button')!);
    expect(screen.getByText('цель').closest('button')!.textContent).toContain('Враг 1');
  });
});

describe('верхняя полоса приложения на столе', () => {
  afterEach(() => { cleanup(); narrow(false); useSession.setState(state => ({ ...state, userId: '', signed: false })); });
  const open = async () => {
    useSession.setState(state => ({ ...state, userId: 'g', signed: true }));
    useRoom.setState(state => ({ ...state, room: room(), log: [], error: null }));
    render(<MemoryRouter initialEntries={['/play/table']}><App /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector('.at-table, .columns')).toBeTruthy());
  };

  it('на узком — одна строка: название стола и «выйти», вкладок нет', async () => {
    narrow(true);
    await open();
    const header = document.querySelector('header.topbar')!;
    expect(header.textContent).toContain('Стол');
    expect(within(header as HTMLElement).getByText('выйти')).toBeTruthy();
    expect(header.querySelector('.topbar__link')).toBeNull();
  });

  it('на широком — вкладки «Персонаж» и «Стол» как были, рядом «Каталог модулей»', async () => {
    narrow(false);
    await open();
    const links = [...document.querySelectorAll('header.topbar .topbar__link')].map(link => link.textContent);
    expect(links).toEqual(['Персонаж', 'Стол', 'Каталог модулей']);
  });
});

describe('уроки на столе не предлагаются', () => {
  it('ни экраны стола, ни приложение партии не знают подсказок урока', () => {
    for (const file of ['src/apps/play.tsx', 'src/screens/play/table.tsx', 'src/screens/play/sheet.tsx', 'src/screens/play/bar.tsx']) {
      expect(readFileSync(join(process.cwd(), file), 'utf8'), file).not.toMatch(/guide\//);
    }
  });
});
