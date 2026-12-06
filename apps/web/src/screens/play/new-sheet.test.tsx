// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { screen, cleanup, fireEvent, act, render } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router';
import PlayApp from '../../apps/play.tsx';
import { SheetDrawer, DrawerQueue } from '../../ui/sheet-drawer.tsx';
import { renderOpen } from '../../testing/render-open.tsx';
import { pickCombo, comboOptions } from '../../testing/cards.ts';
import { useRoom, listenToRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { tableSocket } from '../../api/socket.ts';
import { TableScreen } from './table.tsx';
import { SheetScreen } from './sheet.tsx';
import { AimProvider } from './aim.tsx';
import { freeName } from './new-sheet.tsx';
import { placeAt, placeOf } from './scene-line.tsx';
import type { RoomState, SceneState, ServerMessage } from '@vtt/schema';

const sheet = (id: string, name: string, extra: object = {}) => ({ id, systemId: 'x', name, values: {}, has: [], effects: [], ...extra });

const typed = { npc: { label: 'Противник', makes: 'gm' }, pc: { label: 'Герой' } };

const room = (me: 'gm' | 'player', extra: object = {}, kinds: object | null = typed, mine = false): RoomState => ({
  id: 'к', title: 'Стол',
  members: [
    { userId: 'g', name: 'Ведущий', role: 'gm' },
    { userId: 'p', name: 'Игрок', role: 'player', ...(mine ? { sheetId: 'а' } : {}) },
  ],
  system: { id: 'x', name: 'x', tables: {}, effects: {}, ...(kinds ? { sheets: kinds } : {}) },
  compendium: { records: [] },
  log: [],
  sheets: [sheet('а', 'Герой 1', { of: 'pc' }), sheet('о', 'Противник 1', { of: 'npc' })],
  ...extra,
  _me: me,
} as unknown as RoomState);

const narrow = (on: boolean) => {
  if (!on) { Reflect.deleteProperty(window, 'matchMedia'); return; }
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
};

const made: unknown[][] = [];
const scenes: { scene: SceneState | null }[] = [];
const originalCreate = tableSocket.createSheet.bind(tableSocket);
const originalScene = tableSocket.setScene.bind(tableSocket);

beforeEach(() => {
  made.length = 0;
  scenes.length = 0;
  tableSocket.createSheet = (...args) => { made.push(args); };
  tableSocket.setScene = (_id, scene) => { scenes.push({ scene }); };
  useRoom.setState(s => ({ ...s, expected: null, error: null }));
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  narrow(false);
  tableSocket.createSheet = originalCreate;
  tableSocket.setScene = originalScene;
  useSession.setState(state => ({ ...state, userId: '' }));
});

const open = (who: 'g' | 'p', state: RoomState, ui: 'table' | 'sheet' = 'table', picked: string | null = null) => {
  useSession.setState(s => ({ ...s, userId: who }));
  useRoom.setState(s => ({ ...s, room: state, log: [], error: null, mySheetId: picked, expected: null, filling: null }));
  renderOpen(<MemoryRouter><AimProvider>{ui === 'table' ? <TableScreen /> : <SheetScreen />}</AimProvider></MemoryRouter>);
};

const settle = () => act(() => { useRoom.setState(s => ({ ...s, expected: null })); });

const scene: SceneState = { cast: [{ sheet: 'о', as: 'foe' }] };

describe('форма «новый лист»', () => {
  it('свободное имя: наименьший номер, которого нет в комнате', () => {
    expect(freeName('Противник', ['Противник 1', 'Противник 3'])).toBe('Противник 2');
    expect(freeName('Лист', [])).toBe('Лист 1');
  });

  it('ведущему — все типы и «без типа», имя подставлено свободным', () => {
    open('g', room('gm'));
    fireEvent.click(screen.getByText('+ лист'));
    expect((screen.getByPlaceholderText('имя') as HTMLInputElement).value).toBe('Противник 2');
    expect(comboOptions(screen.getByLabelText('тип листа')).map(o => o.value)).toEqual(['npc', 'pc', '']);
  });

  it('игроку нет «только ведущий» и «без типа»; один разрешённый тип — без выбора', () => {
    open('p', room('player', {}, { ...typed, ally: { label: 'Союзник' } }), 'sheet');
    fireEvent.click(screen.getByText('новый персонаж'));
    expect(comboOptions(screen.getByLabelText('тип листа')).map(o => o.value)).toEqual(['pc', 'ally']);
    cleanup();
    open('p', room('player', {}, typed), 'sheet');
    fireEvent.click(screen.getByText('новый персонаж'));
    expect(screen.queryByLabelText('тип листа')).toBeNull();
    expect(screen.getByText('тип: Герой')).toBeTruthy();
    expect((screen.getByPlaceholderText('имя') as HTMLInputElement).value).toBe('Герой 2');
    fireEvent.keyDown(screen.getByPlaceholderText('имя'), { key: 'Enter' });
    expect(made.at(-1)).toEqual(['к', 'Герой 2', 'pc', undefined]);
  });

  it('игроку без разрешённых типов формы нет', () => {
    open('p', room('player', {}, { npc: { label: 'Противник', makes: 'gm' } }), 'sheet');
    expect(screen.queryByText('новый персонаж')).toBeNull();
    expect(screen.queryByText('+ лист')).toBeNull();
  });

  it('у системы без типов выбора типа нет, имя — общее слово с номером', () => {
    open('p', room('player', {}, null), 'sheet');
    fireEvent.click(screen.getByText('новый персонаж'));
    expect(screen.queryByLabelText('тип листа')).toBeNull();
    expect((screen.getByPlaceholderText('имя') as HTMLInputElement).value).toBe('Лист 1');
    fireEvent.click(screen.getByText('Завести'));
    expect(made.at(-1)).toEqual(['к', 'Лист 1', undefined, undefined]);
  });

  it('ведущий при собранной сцене: по умолчанию «в запас» без стороны, выбранная сторона уходит; без сцены ряда нет', () => {
    open('g', { ...room('gm'), scene } as RoomState);
    fireEvent.click(screen.getByText('+ лист'));
    fireEvent.click(screen.getByText('Завести'));
    expect(made.at(-1)).toEqual(['к', 'Противник 2', 'npc', undefined]);
    settle();
    fireEvent.click(screen.getByText('враг'));
    fireEvent.click(screen.getByText('Завести'));
    expect(made.at(-1)).toEqual(['к', 'Противник 2', 'npc', 'foe']);
    settle();
    fireEvent.click(screen.getByText('NPC'));
    fireEvent.click(screen.getByText('Завести'));
    expect(made.at(-1)?.[3]).toBe('npc');
    cleanup();
    made.length = 0;
    open('g', room('gm'));
    fireEvent.click(screen.getByText('+ лист'));
    expect(screen.queryByText('в запас')).toBeNull();
    fireEvent.click(screen.getByText('Завести'));
    expect(made).toEqual([['к', 'Противник 2', 'npc', undefined]]);
  });

  it('последний выбор стороны помнится при повторном открытии формы', () => {
    open('g', { ...room('gm'), scene } as RoomState);
    fireEvent.click(screen.getByText('+ лист'));
    fireEvent.click(screen.getByText('NPC'));
    fireEvent.click(screen.getByText('Отмена'));
    fireEvent.click(screen.getByText('+ лист'));
    fireEvent.click(screen.getByText('Завести'));
    expect(made.at(-1)?.[3]).toBe('npc');
  });

  it('пока лист не пришёл, «Завести» и Enter не шлют второй; после прихода форма снова готова', () => {
    open('g', room('gm'));
    fireEvent.click(screen.getByText('+ лист'));
    fireEvent.click(screen.getByText('Завести'));
    fireEvent.click(screen.getByText('Завести'));
    fireEvent.keyDown(screen.getByPlaceholderText('имя'), { key: 'Enter' });
    expect(made).toHaveLength(1);
    settle();
    fireEvent.keyDown(screen.getByPlaceholderText('имя'), { key: 'Enter' });
    expect(made).toHaveLength(2);
  });

  it('отказ сервера виден у формы, имя не потеряно, форма не закрыта и снова готова', () => {
    narrow(true);
    open('g', room('gm'));
    fireEvent.click(screen.getByText('+ лист'));
    fireEvent.change(screen.getByPlaceholderText('имя'), { target: { value: 'Гоблин' } });
    fireEvent.click(screen.getByText('Завести'));
    act(() => { useRoom.setState(s => ({ ...s, error: 'стол ждёт ответа', expected: null })); });
    expect(screen.getAllByText('стол ждёт ответа').length).toBeGreaterThan(0);
    expect((screen.getByPlaceholderText('имя') as HTMLInputElement).value).toBe('Гоблин');
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByText('Завести'));
    expect(made).toHaveLength(2);
  });

  it('на узком экране форма — в шторке, после создания она закрыта', () => {
    narrow(true);
    open('g', room('gm'));
    fireEvent.click(screen.getByText('+ лист'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByText('Завести'));
    expect(made).toHaveLength(1);
    expect(screen.getByRole('dialog')).toBeTruthy();
    settle();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('где стоит форма', () => {
  it('«Листы» ведущего на узком экране: «+» подставляет тип открытого бейджика', () => {
    narrow(true);
    open('g', room('gm'), 'sheet');
    fireEvent.click(screen.getByRole('tab', { name: /Противник/ }));
    fireEvent.click(screen.getByLabelText('Новый лист'));
    expect((screen.getByPlaceholderText('имя') as HTMLInputElement).value).toBe('Противник 2');
    fireEvent.click(screen.getByText('Завести'));
    expect(made.at(-1)).toEqual(['к', 'Противник 2', 'npc', undefined]);
  });

  it('«+» на бейджике «без типа» подставляет «без типа», кнопка стоит в одном ряду с бейджиками', () => {
    narrow(true);
    const base = room('gm');
    base.sheets.push(sheet('в', 'Прохожий') as never);
    open('g', base, 'sheet');
    fireEvent.click(screen.getByRole('tab', { name: /без типа/ }));
    const plus = screen.getByLabelText('Новый лист');
    expect(plus.closest('.badges__row')).not.toBeNull();
    fireEvent.click(plus);
    expect((screen.getByPlaceholderText('имя') as HTMLInputElement).value).toBe('Лист 1');
    fireEvent.click(screen.getByText('Завести'));
    expect(made.at(-1)).toEqual(['к', 'Лист 1', undefined, undefined]);
  });

  it('«Персонаж» игрока: без листа — «новый персонаж», с листом — нет', () => {
    narrow(true);
    open('p', room('player'), 'sheet');
    fireEvent.click(screen.getByText('новый персонаж'));
    fireEvent.click(screen.getByText('Завести'));
    expect(made.at(-1)).toEqual(['к', 'Герой 2', 'pc', undefined]);
    cleanup();
    open('p', room('player', {}, typed, true), 'sheet');
    expect(screen.queryByText('новый персонаж')).toBeNull();
    expect(screen.queryByText('+ лист')).toBeNull();
  });

  it('игрок, который уже играет, не видит «+ лист» ни в «Сцене», ни в «Листах»; ведущий видит', () => {
    open('p', room('player', {}, typed, true));
    expect(screen.queryByText('+ лист')).toBeNull();
    cleanup();
    open('g', room('gm', {}, typed, true));
    expect(screen.getByText('+ лист')).toBeTruthy();
  });
});

describe('строка «на сцене» на листе', () => {
  it('ведущий меняет сторону, скрывает и убирает в запас', () => {
    open('g', { ...room('gm'), scene } as RoomState, 'sheet', 'о');
    pickCombo(screen.getByLabelText('на сцене'), 'npc');
    expect(scenes.at(-1)!.scene).toEqual({ cast: [{ sheet: 'о', as: 'npc' }] });
    pickCombo(screen.getByLabelText('на сцене'), 'hidden');
    expect(scenes.at(-1)!.scene).toEqual({ cast: [{ sheet: 'о', as: 'foe', hidden: true }] });
    pickCombo(screen.getByLabelText('на сцене'), 'reserve');
    expect(scenes.at(-1)!.scene).toEqual({ cast: [] });
  });

  it('у листа, которым играет игрок, строка словами без выбора', () => {
    open('g', { ...room('gm', {}, typed, true), scene: { cast: [{ sheet: 'а', as: 'pc' }] } } as RoomState, 'sheet', 'а');
    expect(screen.getByText('на сцене: для игрока')).toBeTruthy();
    expect(screen.queryByLabelText('на сцене')).toBeNull();
  });

  it('игроку строки нет', () => {
    open('p', { ...room('player', {}, typed, true), scene: { cast: [{ sheet: 'а', as: 'pc' }] } } as RoomState, 'sheet', 'а');
    expect(screen.queryByLabelText('на сцене')).toBeNull();
  });

  it('чистые правки: запас → сторона, сторона → скрыт', () => {
    expect(placeOf(scene, 'р')).toBe('reserve');
    expect(placeAt(scene, 'р', 'npc').cast.at(-1)).toEqual({ sheet: 'р', as: 'npc' });
    expect(placeOf(placeAt(scene, 'о', 'hidden'), 'о')).toBe('hidden');
    expect(placeAt(placeAt(scene, 'о', 'hidden'), 'о', 'foe')).toEqual(scene);
  });
});

describe('список «Тип листа»', () => {
  it('у игрока за столом нет типов «заводит ведущий», в комнате на одного — все', () => {
    open('p', room('player', {}, { ...typed, ally: { label: 'Союзник' } }, true), 'sheet', 'а');
    expect(comboOptions(screen.getByLabelText('Тип листа')).map(o => o.value)).toEqual(['', 'pc', 'ally']);
    cleanup();
    open('p', { ...room('player', {}, typed, true), solo: true } as RoomState, 'sheet', 'а');
    expect(comboOptions(screen.getByLabelText('Тип листа')).map(o => o.value)).toEqual(['', 'npc', 'pc']);
  });
});

describe('шторки', () => {
  it('шторка нового листа не пропадает, когда уходит шторка дока того же экрана', () => {
    const view = (dock: boolean) => (
      <DrawerQueue>
        <SheetDrawer slot="make" open onClose={() => undefined} title="Новый лист">форма</SheetDrawer>
        {dock ? <SheetDrawer slot="form" open onClose={() => undefined} title="Действие">док</SheetDrawer> : null}
      </DrawerQueue>
    );
    const shown = render(view(true));
    expect(screen.queryByText('форма')).not.toBeNull();
    shown.rerender(view(false));
    expect(screen.queryByText('форма')).not.toBeNull();
  });
});

describe('ожидание нового листа', () => {
  const deliver = (message: unknown) => {
    for (const listener of (tableSocket as unknown as { listeners: Set<(m: ServerMessage) => void> }).listeners) listener(message as ServerMessage);
  };

  it('отказ сервера снимает ожидание: чужой лист с тем же именем «Править» не открывает', () => {
    listenToRoom();
    const before = room('player');
    deliver({ type: 'room:state', state: before });
    useRoom.setState(s => ({ ...s, filling: null }));
    useRoom.getState().expectSheet('Герой 2', 'pc');
    deliver({ type: 'error', message: 'стол ждёт ответа' });
    expect(useRoom.getState().expected).toBeNull();
    deliver({ type: 'room:delta', delta: { sheets: [sheet('ч', 'Герой 2', { of: 'pc' })], log: [] } });
    expect(useRoom.getState().filling).toBeNull();
  });

  it('само сходит через 8 секунд', () => {
    vi.useFakeTimers();
    listenToRoom();
    const before = room('player');
    deliver({ type: 'room:state', state: before });
    useRoom.setState(s => ({ ...s, filling: null }));
    useRoom.getState().expectSheet('Герой 2', 'pc');
    vi.advanceTimersByTime(8100);
    expect(useRoom.getState().expected).toBeNull();
    deliver({ type: 'room:state', state: { ...before, sheets: [...before.sheets, sheet('ч', 'Герой 2', { of: 'pc' })] } });
    expect(useRoom.getState().filling).toBeNull();
  });

  it('лист, который уже был в комнате, за новый не принимается', () => {
    listenToRoom();
    const before = { ...room('player'), sheets: [sheet('а', 'Герой 2', { of: 'pc' })] } as unknown as RoomState;
    deliver({ type: 'room:state', state: before });
    useRoom.setState(s => ({ ...s, filling: null }));
    useRoom.getState().expectSheet('Герой 2', 'pc');
    deliver({ type: 'room:state', state: { ...before } });
    expect(useRoom.getState().filling).toBeNull();
  });
});

describe('«Править» после создания не запирает на листе', () => {
  function Where() {
    const at = useLocation();
    const go = useNavigate();
    return (
      <>
        <output data-testid="at">{at.pathname}</output>
        <button type="button" onClick={() => go('/play/table')}>на стол</button>
      </>
    );
  }
  it('переход на лист один раз; потом уход на стол не возвращает обратно', () => {
    useSession.setState(s => ({ ...s, userId: 'g' }));
    useRoom.setState(s => ({ ...s, room: room('gm'), log: [], error: null, filling: null }));
    render(
      <MemoryRouter initialEntries={['/play/table']}>
        <Routes><Route path="/play/*" element={<PlayApp />} /></Routes>
        <Where />
      </MemoryRouter>,
    );
    act(() => { useRoom.setState(s => ({ ...s, filling: 'а' })); });
    expect(screen.getByTestId('at').textContent).toBe('/play/sheet');
    fireEvent.click(screen.getByText('на стол'));
    expect(screen.getByTestId('at').textContent).toBe('/play/table');
    expect(useRoom.getState().filling).toBe('а');
  });
});

describe('новый лист приходит полным состоянием', () => {
  const deliver = (message: unknown) => {
    for (const listener of (tableSocket as unknown as { listeners: Set<(m: ServerMessage) => void> }).listeners) listener(message as ServerMessage);
  };

  it('открывается в «Править» и становится выбранным', () => {
    listenToRoom();
    const before = room('player');
    deliver({ type: 'room:state', state: before });
    useRoom.getState().expectSheet('Герой 2', 'pc');
    deliver({ type: 'room:state', state: { ...before, sheets: [...before.sheets, sheet('н', 'Герой 2', { of: 'pc' })] } });
    expect(useRoom.getState().filling).toBe('н');
    expect(useRoom.getState().mySheetId).toBe('н');
    expect(useRoom.getState().expected).toBeNull();
  });
});
