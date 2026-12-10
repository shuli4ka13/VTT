// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { renderOpen } from '../../testing/render-open.tsx';
import { pickCombo } from '../../testing/cards.ts';
import { openSettings } from '../../testing/table-settings.ts';
import { useRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { tableSocket } from '../../api/socket.ts';
import { TableScreen } from './table.tsx';
import { AimProvider } from './aim.tsx';
import { addCast, mixedSides, moveCast, onlyIn, partyLeft, removeCast, setAside, setAt, setFrame, setHidden, setMode, setSide } from './scene-cast.ts';
import { placeAt } from './scene-line.tsx';
import { frameOf } from './novel.tsx';
import type { LogEntry, RoomState, SceneState } from '@vtt/schema';

const ART = 'https://img.test/art.png';
const TOKEN = 'https://img.test/token.png';

const sheet = (id: string, name: string, extra: object = {}) => ({ id, systemId: 'x', name, values: {}, has: [], effects: [], ...extra });

const narrow = (on: boolean) => {
  if (!on) { Reflect.deleteProperty(window, 'matchMedia'); return; }
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
};

const world = (scene: SceneState | undefined, sheets: object[], extra: object = {}): RoomState => ({
  id: 'к', title: 'Стол',
  members: [{ userId: 'g', name: 'Ведущий', role: 'gm' }, { userId: 'p', name: 'Игрок', role: 'player', sheetId: 'а' }],
  system: { id: 'x', name: 'x', tables: {}, effects: {} },
  compendium: { records: [] },
  sheets,
  ...(scene ? { scene } : {}),
  ...extra,
} as unknown as RoomState);

const cast = (...entries: SceneState['cast']): SceneState => ({ cast: entries, mode: 'novel' });
const basic = [sheet('а', 'Арвен'), sheet('о', 'Огр'), sheet('г', 'Гоблин')];

const unfold = (name: string) => {
  const opener = screen.getByLabelText(`Подробности: ${name}`);
  if (opener.getAttribute('aria-expanded') !== 'true') fireEvent.click(opener);
};

const mount = (room: RoomState, user: string, log: LogEntry[] = [], path = '/') => {
  useSession.setState(s => ({ ...s, userId: user }));
  useRoom.setState(s => ({ ...s, room, log, error: null, closedAsk: null, sentAt: null, mySheetId: 'а' }));
  return renderOpen(<MemoryRouter initialEntries={[path]}><AimProvider><TableScreen /></AimProvider></MemoryRouter>);
};

const names = (side: string) => [...document.querySelectorAll(`.novel__side--${side} .novel__name`)].map(node => node.textContent);
const art = (name: string) => ([...document.querySelectorAll('.novel__one')] as HTMLElement[]).find(node => node.querySelector('.novel__name')?.textContent === name)!;
const piece = (name: string) => ([...document.querySelectorAll('.novel__more .token')] as HTMLElement[]).find(node => node.querySelector('.token__name')?.textContent === name);

beforeEach(() => {
  if (!('PointerEvent' in window)) {
    class Pointer extends MouseEvent {
      pointerType: string;
      constructor(type: string, init: MouseEventInit & { pointerType?: string } = {}) { super(type, init); this.pointerType = init.pointerType ?? 'touch'; }
    }
    Object.defineProperty(window, 'PointerEvent', { configurable: true, value: Pointer });
  }
  window.localStorage.clear();
});
afterEach(() => { cleanup(); narrow(false); vi.useRealTimers(); useSession.setState(s => ({ ...s, userId: '' })); });

describe('новелла: функции состава сохраняют поля', () => {
  const scene: SceneState = { mode: 'novel', cast: [{ sheet: 'о', as: 'foe', at: 'left' }, { sheet: 'г', as: 'npc', aside: true, hidden: true }] };

  it('все правки состава оставляют режим и поля строк', () => {
    for (const next of [moveCast(scene, 'г', 'о'), setSide(scene, 'о', 'pc'), setHidden(scene, 'о', true), removeCast(scene, 'г'), addCast(scene, 'р')]) {
      expect(next.mode).toBe('novel');
    }
    expect(setSide(scene, 'о', 'pc').cast[0]).toEqual({ sheet: 'о', as: 'pc', at: 'left' });
    expect(setHidden(scene, 'о', true).cast[1]).toEqual(scene.cast[1]);
    expect(moveCast(scene, 'г', 'о').cast[0]).toEqual(scene.cast[1]);
    expect(addCast(scene, 'р').cast.slice(0, 2)).toEqual(scene.cast);
  });

  it('«на сцене» на листе не теряет режим и поля', () => {
    const next = placeAt(scene, 'о', 'npc');
    expect(next).toEqual({ mode: 'novel', cast: [{ sheet: 'о', as: 'npc', at: 'left' }, scene.cast[1]] });
    expect(placeAt(scene, 'р', 'foe').mode).toBe('novel');
    expect(placeAt(scene, 'о', 'reserve').cast).toEqual([scene.cast[1]]);
  });

  it('режим включается и выключается, не трогая состав', () => {
    expect(setMode({ cast: scene.cast }, 'novel')).toEqual(scene);
    expect(setMode(scene, 'tokens')).toEqual({ cast: scene.cast });
  });

  it('сторона и «в кадре» ставятся и снимаются; нет строки — заводится строка игрока', () => {
    expect(setAt(scene, 'г', 'right').cast[1]).toEqual({ sheet: 'г', as: 'npc', at: 'right', aside: true, hidden: true });
    expect(setAt(scene, 'о', 'auto').cast[0]).toEqual({ sheet: 'о', as: 'foe' });
    expect(setAside(scene, 'г', false).cast[1]).toEqual({ sheet: 'г', as: 'npc', hidden: true });
    expect(setAside(scene, 'о', true).cast[0]).toEqual({ sheet: 'о', as: 'foe', at: 'left', aside: true });
    expect(setAt(scene, 'а', 'left').cast.at(-1)).toEqual({ sheet: 'а', as: 'pc', at: 'left' });
    expect(setAside(scene, 'а', true).cast.at(-1)).toEqual({ sheet: 'а', as: 'pc', aside: true });
  });

  it('пресеты: партия слева, вперемешку, только выбранные', () => {
    const mixed: SceneState = { mode: 'novel', cast: [{ sheet: 'а', as: 'pc' }, { sheet: 'о', as: 'foe', at: 'left' }, { sheet: 'г', as: 'npc', aside: true }] };
    expect(partyLeft(mixed, ['а'])).toEqual({ mode: 'novel', cast: [{ sheet: 'а', as: 'pc', at: 'left' }, { sheet: 'о', as: 'foe', at: 'right' }, { sheet: 'г', as: 'npc', at: 'right', aside: true }] });
    expect(mixedSides(partyLeft(mixed, ['а']))).toEqual({ mode: 'novel', cast: [{ sheet: 'а', as: 'pc' }, { sheet: 'о', as: 'foe' }, { sheet: 'г', as: 'npc', aside: true }] });
    expect(onlyIn(mixed, new Set(['г']))).toEqual({ mode: 'novel', cast: [{ sheet: 'а', as: 'pc', aside: true }, { sheet: 'о', as: 'foe', at: 'left', aside: true }, { sheet: 'г', as: 'npc' }] });
    expect(onlyIn(mixed, new Set(), ['а', 'п']).cast.at(-1)).toEqual({ sheet: 'п', as: 'pc', aside: true });
  });

  it('пресет «партия слева» дописывает игроков без строки, и кадр ставит троих слева, врага справа', () => {
    const three = [sheet('а', 'Арвен'), sheet('б', 'Борин'), sheet('в', 'Вера'), sheet('о', 'Огр')];
    const members = [
      { userId: 'g', name: 'Ведущий', role: 'gm' },
      { userId: 'p1', name: 'П1', role: 'player', sheetId: 'а' },
      { userId: 'p2', name: 'П2', role: 'player', sheetId: 'б' },
      { userId: 'p3', name: 'П3', role: 'player', sheetId: 'в' },
    ];
    const base: SceneState = { mode: 'novel', cast: [{ sheet: 'о', as: 'foe' }] };
    const next = partyLeft(base, ['а', 'б', 'в']);
    expect(next.cast).toEqual([{ sheet: 'о', as: 'foe', at: 'right' }, { sheet: 'а', as: 'pc', at: 'left' }, { sheet: 'б', as: 'pc', at: 'left' }, { sheet: 'в', as: 'pc', at: 'left' }]);
    const frame = frameOf(world(next, three, { members }));
    expect(frame.left).toEqual(['а', 'б', 'в']);
    expect(frame.right).toEqual(['о']);
  });

  it('«не в кадре» → «авто» у игрока оставляет строку и снимает только пометку; «вперемешку» тоже', () => {
    const base: SceneState = { mode: 'novel', cast: [{ sheet: 'о', as: 'foe' }, { sheet: 'а', as: 'pc' }] };
    expect(setFrame(base, 'а', 'out').cast.at(-1)).toEqual({ sheet: 'а', as: 'pc', aside: true });
    expect(setFrame(setFrame(base, 'а', 'out'), 'а', 'auto')).toEqual(base);
    expect(setFrame(base, 'а', 'right').cast.at(-1)).toEqual({ sheet: 'а', as: 'pc', at: 'right' });
    expect(mixedSides(partyLeft(base, ['а']))).toEqual(base);
    expect(setAside(base, 'о', false).cast).toEqual(base.cast);
  });

  it('«выше / ниже» меняет местами с названным соседом, а не с соседом по индексу', () => {
    const between: SceneState = { mode: 'novel', cast: [{ sheet: 'о', as: 'foe' }, { sheet: 'а', as: 'pc', aside: true }, { sheet: 'г', as: 'npc' }] };
    expect(moveCast(between, 'г', 'о').cast.map(entry => entry.sheet)).toEqual(['г', 'а', 'о']);
    expect(moveCast(between, 'о', 'г').cast.map(entry => entry.sheet)).toEqual(['г', 'а', 'о']);
  });
});

describe('новелла: кадр на экране', () => {
  it('режим рисует кадр вместо рядов, без режима — ряды', () => {
    mount(world(cast({ sheet: 'о', as: 'foe' }), basic), 'p');
    expect(document.querySelector('.novel__frame')).not.toBeNull();
    expect(document.querySelector('.cast__row--foes, .cast__row--party')).toBeNull();
    cleanup();
    mount(world({ cast: [{ sheet: 'о', as: 'foe' }] }, basic), 'p');
    expect(document.querySelector('.novel__frame')).toBeNull();
    expect(document.querySelector('.cast__row--foes')).not.toBeNull();
  });

  it('стороны — по кадру движка; один лист стоит по центру', () => {
    mount(world(cast({ sheet: 'о', as: 'foe', at: 'left' }, { sheet: 'г', as: 'npc', at: 'right' }), basic), 'p');
    expect(names('left')).toEqual(['Огр', 'Арвен']);
    expect(names('right')).toEqual(['Гоблин']);
    expect(document.querySelector('.novel__frame--solo')).toBeNull();
    cleanup();
    mount(world(cast(), [sheet('а', 'Арвен')]), 'p');
    expect(document.querySelector('.novel__frame--solo')).not.toBeNull();
    expect(names('left')).toEqual(['Арвен']);
  });

  it('шесть в кадре, остальные — фишками в «ещё N»; «не в кадре» тоже там', () => {
    const foes = Array.from({ length: 7 }, (_, i) => sheet(`в${i}`, `Враг ${i}`));
    const entries = foes.map(one => ({ sheet: one.id, as: 'foe' as const, ...(one.id === 'в0' ? { aside: true as const } : {}) }));
    mount(world(cast(...entries), [sheet('а', 'Арвен'), ...foes]), 'p');
    expect(document.querySelectorAll('.novel__one')).toHaveLength(6);
    expect(document.querySelectorAll('.novel__more .token')).toHaveLength(2);
    expect(screen.getByText('ещё 2')).toBeTruthy();
    expect(piece('Враг 0')).toBeTruthy();
    expect(art('Враг 0')).toBeUndefined();
  });

  it('13 листов: шесть в кадре, семь в «ещё 7»', () => {
    const foes = Array.from({ length: 12 }, (_, i) => sheet(`в${i}`, `Враг ${i}`));
    mount(world(cast(...foes.map(one => ({ sheet: one.id, as: 'foe' as const }))), [sheet('а', 'Арвен'), ...foes]), 'p');
    expect(document.querySelectorAll('.novel__one')).toHaveLength(6);
    expect(screen.getByText('ещё 7')).toBeTruthy();
    expect(document.querySelectorAll('.novel__more .token')).toHaveLength(7);
  });

  it('скрытого игрок не видит ни в кадре, ни в «ещё»; ведущий видит приглушённым', () => {
    const sheets = [...basic, sheet('х', 'Тень')];
    const hidden = cast({ sheet: 'о', as: 'foe' }, { sheet: 'х', as: 'foe', hidden: true });
    mount(world(hidden, sheets), 'g');
    expect(piece('Тень')!.classList.contains('token--hidden')).toBe(true);
    expect(art('Тень')).toBeUndefined();
    cleanup();
    mount(world(cast({ sheet: 'о', as: 'foe' }), basic), 'p');
    expect(document.body.textContent).not.toContain('Тень');
    expect(document.querySelector('.novel__more')).toBeNull();
  });
});

describe('новелла: лицо листа', () => {
  const looked = (extra: object) => sheet('о', 'Огр', { looks: [{ id: 'l', label: 'Обычный', ...extra }] });

  it('арт — картинкой, только токен — токеном, ничего — инициалами; ссылка не в стиле', () => {
    mount(world(cast({ sheet: 'о', as: 'foe' }, { sheet: 'г', as: 'npc' }, { sheet: 'б', as: 'npc' }), [
      sheet('а', 'Арвен'), looked({ art: ART, token: TOKEN }), sheet('г', 'Гоблин', { looks: [{ id: 'l', label: 'Обычный', token: TOKEN }] }), sheet('б', 'Бес Лик'),
    ]), 'p');
    expect(art('Огр').querySelector('.novel__img')!.getAttribute('src')).toBe(ART);
    expect(art('Огр').querySelector('.novel__img')!.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(art('Гоблин').querySelector('.novel__img')).toBeNull();
    expect(art('Гоблин').querySelector('.face__img')!.getAttribute('src')).toBe(TOKEN);
    expect(art('Бес Лик').querySelector('.novel__img, .face__img')).toBeNull();
    expect(art('Бес Лик').querySelector('.face')!.textContent).toBe('БЛ');
    expect(document.body.innerHTML).not.toMatch(/style="[^"]*img\.test/);
  });

  it('арт не загрузился — запасной вид: токен, а без него инициалы', () => {
    mount(world(cast({ sheet: 'о', as: 'foe' }), [sheet('а', 'Арвен'), looked({ art: ART, token: TOKEN })]), 'p');
    fireEvent.error(art('Огр').querySelector('.novel__img')!);
    expect(art('Огр').querySelector('.novel__img')).toBeNull();
    expect(art('Огр').querySelector('.face__img')!.getAttribute('src')).toBe(TOKEN);
    cleanup();
    mount(world(cast({ sheet: 'о', as: 'foe' }), [sheet('а', 'Арвен'), looked({ art: ART })]), 'p');
    fireEvent.error(art('Огр').querySelector('.novel__img')!);
    expect(art('Огр').querySelector('.face')!.textContent).toBe('О');
  });
});

describe('новелла: касание, удержание, кто говорит', () => {
  const frame = () => world(cast({ sheet: 'о', as: 'foe' }, { sheet: 'г', as: 'npc' }), basic);

  it('касание арта выбирает цель, как у фишки; у ведущего без действующего — делает действующим', () => {
    mount(frame(), 'p');
    fireEvent.click(art('Огр'));
    expect(art('Огр').classList.contains('novel__one--to')).toBe(true);
    expect(art('Огр').textContent).toContain('цель');
    fireEvent.click(art('Огр'));
    expect(art('Огр').classList.contains('novel__one--to')).toBe(false);
    cleanup();
    mount(frame(), 'g');
    fireEvent.click(art('Огр'));
    expect(art('Огр').classList.contains('novel__one--from')).toBe(true);
  });

  it('удержание открывает «Состояния» и цель не выбирает; правая кнопка — то же', () => {
    vi.useFakeTimers();
    mount(frame(), 'g');
    fireEvent.click(art('Арвен'));
    fireEvent.pointerDown(art('Огр'), { pointerType: 'touch', clientX: 10, clientY: 10, button: 0 });
    act(() => { vi.advanceTimersByTime(500); });
    fireEvent.click(art('Огр'));
    expect(screen.getByRole('dialog').textContent).toContain('Огр');
    expect(art('Огр').classList.contains('novel__one--to')).toBe(false);
    act(() => { vi.advanceTimersByTime(1500); });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.contextMenu(art('Гоблин'));
    expect(screen.getByRole('dialog').textContent).toContain('Гоблин');
  });

  it('в бою подсвечен чей ход, остальные приглушены; вне боя — от кого последняя нескрытая строка', () => {
    const fight = world(cast({ sheet: 'о', as: 'foe' }, { sheet: 'г', as: 'npc' }), basic, { clock: { round: 1, order: ['о', 'г'], active: 'г' } });
    mount(fight, 'p');
    expect(art('Гоблин').classList.contains('novel__one--speaks')).toBe(true);
    expect(art('Огр').classList.contains('novel__one--dim')).toBe(true);
    expect(art('Арвен').classList.contains('novel__one--dim')).toBe(true);
    expect(art('Гоблин').classList.contains('novel__one--dim')).toBe(false);
    cleanup();
    const log: LogEntry[] = [
      { id: '1', at: '2026-01-01T10:00:00Z', text: 'Огр бьёт', from: 'о' },
      { id: '2', at: '2026-01-01T10:01:00Z', text: 'тайный бросок', from: 'г', hidden: true },
    ];
    mount(frame(), 'p', log);
    expect(art('Огр').classList.contains('novel__one--speaks')).toBe(true);
    expect(art('Гоблин').classList.contains('novel__one--dim')).toBe(true);
    cleanup();
    mount(frame(), 'p', [{ id: '3', at: '2026-01-01T10:00:00Z', text: 'без автора' }]);
    expect(document.querySelector('.novel__one--dim, .novel__one--speaks')).toBeNull();
  });
});

describe('новелла: строка журнала под кадром', () => {
  const log: LogEntry[] = [
    { id: '1', at: '2026-01-01T10:00:00Z', text: 'Огр бьёт', lines: ['Огр бьёт Арвен', 'попал'] },
    { id: '2', at: '2026-01-01T10:01:00Z', text: 'тайна', hidden: true },
  ];
  const frame = () => world(cast({ sheet: 'о', as: 'foe' }), basic);

  it('на узком — последняя нескрытая запись, касание ведёт в «Чаты»', () => {
    narrow(true);
    mount(frame(), 'p', log);
    const line = document.querySelector('.novel__log')!;
    expect(line.textContent).toBe('Огр бьёт Арвен');
    fireEvent.click(line);
    expect(document.querySelector('.novel__log')).toBeNull();
    expect(document.querySelector('.novel__frame')).toBeNull();
    expect(document.querySelector('.log')).not.toBeNull();
  });

  it('на широком строки нет', () => {
    mount(frame(), 'p', log);
    expect(document.querySelector('.novel__log')).toBeNull();
    expect(document.querySelector('.log')).not.toBeNull();
  });
});

describe('новелла: раздел ведущего', () => {
  const sentScene: { roomId: string; scene: SceneState | null }[] = [];
  const original = tableSocket.setScene.bind(tableSocket);
  beforeEach(() => { sentScene.length = 0; tableSocket.setScene = (roomId: string, scene: SceneState | null) => { sentScene.push({ roomId, scene }); }; });
  afterEach(() => { tableSocket.setScene = original; });
  const plain: SceneState = { cast: [{ sheet: 'о', as: 'foe' }, { sheet: 'г', as: 'npc' }] };

  it('без сцены переключатель выключен с подсказкой', () => {
    mount(world(undefined, basic), 'g');
    openSettings('Сцена');
    const novel = within(screen.getByRole('dialog', { name: 'Настройки стола' })).getByRole('button', { name: 'новелла' }) as HTMLButtonElement;
    expect(novel.title).toBe('сначала соберите сцену');
    expect(screen.getAllByText('сначала соберите сцену').length).toBeGreaterThan(0);
    expect(screen.getByText(/карта откроется, когда автор задаст сетку поля/), 'вторая причина видна сразу, а не после сборки сцены').toBeTruthy();
    expect((within(screen.getByRole('dialog', { name: 'Настройки стола' })).getByRole('button', { name: 'карта' }) as HTMLButtonElement).title).toBe('в правилах нет сетки поля');
    fireEvent.click(novel);
    expect(sentScene).toEqual([]);
  });

  it('со сценой «новелла» шлёт сцену с режимом, «фишки» снимает его', () => {
    mount(world(plain, basic), 'g');
    openSettings('Сцена');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Настройки стола' })).getByRole('button', { name: 'новелла' }));
    expect(sentScene.at(-1)).toEqual({ roomId: 'к', scene: { ...plain, mode: 'novel' } });
    cleanup();
    mount(world({ ...plain, mode: 'novel' }, basic), 'g');
    openSettings('Сцена');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Настройки стола' })).getByRole('button', { name: 'фишки' }));
    expect(sentScene.at(-1)).toEqual({ roomId: 'к', scene: plain });
  });

  it('над сценой ведущий переключает вид сцены у всех, без окна настроек', () => {
    mount(world(plain, basic), 'g');
    const top = screen.getByRole('group', { name: 'Вид сцены' });
    fireEvent.click(within(top).getByRole('button', { name: 'новелла' }));
    expect(sentScene.at(-1)).toEqual({ roomId: 'к', scene: { ...plain, mode: 'novel' } });
  });

  it('у игрока переключателя вида над сценой нет', () => {
    mount(world(plain, basic), 'p');
    expect(screen.queryByRole('group', { name: 'Вид сцены' })).toBeNull();
  });

  it('«карта» шлёт сцену с видом «карта», у системы без сетки выключена с подсказкой', () => {
    const gridded = { system: { id: 'x', name: 'x', tables: {}, effects: {}, grid: { step: 1, unit: 'м' } } };
    mount(world(plain, basic, gridded), 'g');
    openSettings('Сцена');
    const map = within(screen.getByRole('dialog', { name: 'Настройки стола' })).getByRole('button', { name: 'карта' }) as HTMLButtonElement;
    expect(map.disabled).toBe(false);
    fireEvent.click(map);
    expect(sentScene.at(-1)).toEqual({ roomId: 'к', scene: { ...plain, mode: 'map' } });
    cleanup();
    mount(world({ ...plain, mode: 'map' }, basic, gridded), 'g');
    openSettings('Сцена');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Настройки стола' })).getByRole('button', { name: 'фишки' }));
    expect(sentScene.at(-1)).toEqual({ roomId: 'к', scene: plain });
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Настройки стола' })).getByRole('button', { name: 'новелла' }));
    expect(sentScene.at(-1)).toEqual({ roomId: 'к', scene: { ...plain, mode: 'novel' } });
    cleanup();
    sentScene.length = 0;
    mount(world(plain, basic), 'g');
    openSettings('Сцена');
    const closed = within(screen.getByRole('dialog', { name: 'Настройки стола' })).getByRole('button', { name: 'карта' }) as HTMLButtonElement;
    expect(closed.title).toBe('в правилах нет сетки поля');
    fireEvent.click(closed);
    expect(sentScene).toEqual([]);
  });

  it('один список «кадр», пресеты и «только выбранные» шлют ожидаемый состав; правки подряд копятся; в режиме фишек списка нет', () => {
    mount(world(plain, basic), 'g');
    openSettings('Сцена');
    expect(screen.queryByLabelText('Кадр: Огр')).toBeNull();
    cleanup();
    const novel: SceneState = { ...plain, mode: 'novel' };
    mount(world(novel, basic), 'g');
    openSettings('Сцена');
    expect(screen.queryByLabelText('Сторона кадра: Огр')).toBeNull();
    expect(screen.queryByLabelText('В кадре: Гоблин')).toBeNull();
    unfold('Огр');
    pickCombo(screen.getByLabelText('Кадр: Огр'), 'left');
    expect(sentScene.at(-1)!.scene).toEqual({ mode: 'novel', cast: [{ sheet: 'о', as: 'foe', at: 'left' }, plain.cast[1]] });
    unfold('Гоблин');
    pickCombo(screen.getByLabelText('Кадр: Гоблин'), 'out');
    expect(sentScene.at(-1)!.scene).toEqual({ mode: 'novel', cast: [{ sheet: 'о', as: 'foe', at: 'left' }, { sheet: 'г', as: 'npc', aside: true }] });
    unfold('Арвен');
    pickCombo(screen.getByLabelText('Кадр: Арвен'), 'out');
    expect(sentScene.at(-1)!.scene!.cast.at(-1)).toEqual({ sheet: 'а', as: 'pc', aside: true });
    unfold('Арвен');
    pickCombo(screen.getByLabelText('Кадр: Арвен'), 'right');
    expect(sentScene.at(-1)!.scene!.cast.at(-1)).toEqual({ sheet: 'а', as: 'pc', at: 'right' });
    pickCombo(screen.getByLabelText('Расстановка кадра'), 'party');
    expect(sentScene.at(-1)!.scene!.cast).toEqual([{ sheet: 'о', as: 'foe', at: 'right' }, { sheet: 'г', as: 'npc', at: 'right', aside: true }, { sheet: 'а', as: 'pc', at: 'left' }]);
    const before = sentScene.length;
    pickCombo(screen.getByLabelText('Расстановка кадра'), 'chosen');
    expect(sentScene).toHaveLength(before);
    expect((screen.getByLabelText('В кадре: Огр') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('В кадре: Гоблин') as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByLabelText('В кадре: Огр'));
    fireEvent.click(screen.getByText('Показать выбранных'));
    expect(sentScene).toHaveLength(before + 1);
    expect(sentScene.at(-1)!.scene!.cast).toEqual([{ sheet: 'о', as: 'foe', at: 'right', aside: true }, { sheet: 'г', as: 'npc', at: 'right', aside: true }, { sheet: 'а', as: 'pc', at: 'left' }]);
  });

  it('«только выбранные»: отметили двоих — одна отправка, в кадре двое; «Отмена» ничего не шлёт', () => {
    mount(world({ ...plain, mode: 'novel' }, basic), 'g');
    openSettings('Сцена');
    pickCombo(screen.getByLabelText('Расстановка кадра'), 'chosen');
    fireEvent.click(screen.getByLabelText('В кадре: Гоблин'));
    fireEvent.click(screen.getByText('Отмена'));
    expect(sentScene).toEqual([]);
    expect(screen.queryByText('Показать выбранных')).toBeNull();
    pickCombo(screen.getByLabelText('Расстановка кадра'), 'chosen');
    fireEvent.click(screen.getByLabelText('В кадре: Гоблин'));
    fireEvent.click(screen.getByText('Показать выбранных'));
    expect(sentScene).toHaveLength(1);
    const frame = frameOf(world(sentScene[0]!.scene!, basic));
    expect([...frame.left, ...frame.right].sort()).toEqual(['а', 'о']);
    expect(frame.more).toEqual(['г']);
  });

  it('«выше / ниже» меняют местами с видимым соседом, когда между ними невидимая строка игрока', () => {
    const between: SceneState = { mode: 'novel', cast: [{ sheet: 'о', as: 'foe' }, { sheet: 'а', as: 'pc', aside: true }, { sheet: 'г', as: 'npc' }] };
    mount(world(between, basic), 'g');
    openSettings('Сцена');
    unfold('Гоблин');
    fireEvent.click(screen.getByLabelText('Выше: Гоблин'));
    expect(sentScene.at(-1)!.scene!.cast.map(entry => entry.sheet)).toEqual(['г', 'а', 'о']);
  });

  it('игрок с листом-группой: управления кадром нет, пресет строки группы не заводит', () => {
    const sheets = [sheet('а', 'Арвен'), sheet('з', 'Зверёк', { group: 'а' }), sheet('о', 'Огр')];
    mount(world({ mode: 'novel', cast: [{ sheet: 'о', as: 'foe' }] }, sheets), 'g');
    openSettings('Сцена');
    unfold('Арвен');
    expect(screen.queryByLabelText('Кадр: Арвен')).toBeNull();
    pickCombo(screen.getByLabelText('Расстановка кадра'), 'party');
    expect(sentScene.at(-1)!.scene!.cast).toEqual([{ sheet: 'о', as: 'foe', at: 'right' }]);
    pickCombo(screen.getByLabelText('Расстановка кадра'), 'chosen');
    expect(screen.queryByLabelText('В кадре: Арвен')).toBeNull();
    expect(screen.getByLabelText('В кадре: Огр')).toBeTruthy();
  });

  it('«вперемешку» снимает стороны', () => {
    mount(world({ mode: 'novel', cast: [{ sheet: 'о', as: 'foe', at: 'left' }] }, basic), 'g');
    openSettings('Сцена');
    pickCombo(screen.getByLabelText('Расстановка кадра'), 'mixed');
    expect(sentScene.at(-1)!.scene).toEqual({ mode: 'novel', cast: [{ sheet: 'о', as: 'foe' }] });
  });
});

describe('новелла: свайп по строке журнала', () => {
  const log: LogEntry[] = [{ id: '1', at: '2026-01-01T10:00:00Z', text: 'Огр бьёт' }];

  it('свайп вверх больше 32 px ведёт в «Чаты»; отмена жеста и короткий сдвиг — нет', () => {
    narrow(true);
    mount(world(cast({ sheet: 'о', as: 'foe' }), basic), 'p', log);
    let line = document.querySelector('.novel__log')!;
    fireEvent.pointerDown(line, { clientY: 300 });
    fireEvent.pointerCancel(line);
    fireEvent.pointerUp(line, { clientY: 100 });
    expect(document.querySelector('.novel__log')).not.toBeNull();
    fireEvent.pointerDown(line, { clientY: 300 });
    fireEvent.pointerUp(line, { clientY: 280 });
    expect(document.querySelector('.novel__log')).not.toBeNull();
    line = document.querySelector('.novel__log')!;
    fireEvent.pointerDown(line, { clientY: 300 });
    fireEvent.pointerUp(line, { clientY: 200 });
    expect(document.querySelector('.novel__log')).toBeNull();
    expect(document.querySelector('.log')).not.toBeNull();
  });
});

describe('новелла: группы, здоровье, пропорции, стороны', () => {
  const system = {
    id: 'x', name: 'x', effects: {},
    health: { value: 'hp_current', max: 'hp_max', steps: { table: 'steps', from: 'from', state: 'state' } },
    tables: {
      vitals: {
        shape: 'single', owner: 'sheet', label: 'Состояние',
        columns: [{ key: 'hp_current', label: 'Хиты', kind: 'number' }, { key: 'hp_max', label: 'Максимум хитов', kind: 'number' }, { key: 'speed', label: 'Скорость', kind: 'number' }],
      },
      steps: {
        label: 'Ступени', key: 'word',
        columns: [{ key: 'from', label: 'От', kind: 'number' }, { key: 'state', label: 'Состояние', kind: 'effect' }],
        rows: [{ value: 'whole', label: 'цел', cells: { from: 100 } }, { value: 'hurt', label: 'ранен', cells: { from: 50 } }],
      },
    },
  };
  const values = [sheet('а', 'Арвен', { values: { speed: 30 } }), sheet('о', 'Огр', { values: { speed: 40 } }), sheet('г', 'Гоблин')];

  it('группа в новелле — фишкой под кадром, вне «ещё N», и выбирается', () => {
    const sheets = [sheet('а', 'Арвен'), sheet('о', 'Огр'), sheet('з', 'Зверёк', { group: 'к' }), sheet('к', 'Клан')];
    mount(world(cast({ sheet: 'о', as: 'foe' }), sheets), 'g');
    const group = [...document.querySelectorAll('.novel__groups .token')].find(node => node.querySelector('.token__name')?.textContent === 'Клан') as HTMLElement;
    expect(group).toBeTruthy();
    expect(document.querySelector('.novel__more')).toBeNull();
    fireEvent.click(group);
    expect(group.classList.contains('token--from')).toBe(true);
  });

  it('у ведущего выбранное поле — числом над артом; у игрока над чужим артом — точка по сводке', () => {
    const room = world(cast({ sheet: 'о', as: 'foe' }), values, { system });
    mount(room, 'g');
    const pin = document.querySelector('.tokens__pin') as HTMLSelectElement;
    const option = [...pin.options].find(one => one.textContent === 'Скорость')!;
    fireEvent.change(pin, { target: { value: option.value } });
    expect(art('Огр').querySelector('.novel__top .token__hp')!.textContent).toBe('40');
    expect(art('Арвен').querySelector('.novel__top .token__hp')!.textContent).toBe('30');
    cleanup();
    mount(world(cast({ sheet: 'о', as: 'foe' }), values, { system, health: { о: { step: { key: 'hurt', label: 'ранен', at: 1 } } } }), 'p');
    expect(art('Огр').querySelector('.novel__top .health-dot')).toBeTruthy();
    expect(art('Огр').querySelector('.novel__top .token__hp')).toBeNull();
  });

  it('после загрузки картинки пропорция ложится числом в стиль', () => {
    mount(world(cast({ sheet: 'о', as: 'foe' }), [sheet('а', 'Арвен'), sheet('о', 'Огр', { looks: [{ id: 'l', label: 'Обычный', art: ART }] })]), 'p');
    const img = art('Огр').querySelector('.novel__img') as HTMLImageElement;
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 400 });
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 800 });
    fireEvent.load(img);
    expect((art('Огр').querySelector('.novel__pic') as HTMLElement).style.getPropertyValue('--novel-ratio')).toBe('0.5');
  });

  it('арт берётся из сводки обликов, а без неё — выбранный облик', () => {
    const wounded = 'https://img.test/wounded-art.png';
    const looks = [{ id: 'l', label: 'Обычный', art: ART }, { id: 'w', label: 'Раненый', art: wounded }];
    mount(world(cast({ sheet: 'о', as: 'foe' }), [sheet('а', 'Арвен'), sheet('о', 'Огр', { looks })], { faces: { о: 'w' } }), 'p');
    expect((art('Огр').querySelector('.novel__img') as HTMLImageElement).getAttribute('src')).toBe(wounded);
    act(() => { useRoom.setState(state => ({ ...state, room: { ...state.room!, faces: {} } })); });
    expect((art('Огр').querySelector('.novel__img') as HTMLImageElement).getAttribute('src')).toBe(ART);
  });

  it('два листа слева и пустая правая: контейнер правой стороны есть; один лист — без пустой стороны', () => {
    const only = { members: [{ userId: 'g', name: 'Ведущий', role: 'gm' }] };
    mount(world(cast({ sheet: 'о', as: 'foe', at: 'left' }, { sheet: 'г', as: 'npc', at: 'left' }), basic, only), 'g');
    expect(names('left')).toEqual(['Огр', 'Гоблин']);
    expect(document.querySelector('.novel__side--right')).not.toBeNull();
    cleanup();
    mount(world(cast({ sheet: 'о', as: 'foe', at: 'left' }), basic, only), 'g');
    expect(document.querySelector('.novel__side--right')).toBeNull();
  });
});
