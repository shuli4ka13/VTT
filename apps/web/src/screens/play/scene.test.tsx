// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { screen, cleanup, fireEvent } from '@testing-library/react';
import { renderOpen } from '../../testing/render-open.tsx';
import { pickCombo } from '../../testing/cards.ts';
import { openSettings } from '../../testing/table-settings.ts';
import { useRoom, listenToRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { tableSocket } from '../../api/socket.ts';
import { TableScreen } from './table.tsx';
import { SheetScreen } from './sheet.tsx';
import { addCast, moveCast, removeCast, reserveOf, setHidden, setSide } from './scene-cast.ts';
import { withWays } from './scene.tsx';
import { toneOf } from './health.tsx';
import type { RoomState, SceneState, ServerMessage } from '@vtt/schema';

const sheet = (id: string, name: string, values: Record<string, number> = {}) => ({ id, systemId: 'x', name, values, has: [], effects: [] });

const system = {
  id: 'x', name: 'x', effects: {},
  health: { value: 'hp_current', max: 'hp_max', steps: { table: 'steps', from: 'from', state: 'state' } },
  tables: {
    vitals: {
      shape: 'single', owner: 'sheet', label: 'Состояние',
      columns: [
        { key: 'hp_current', label: 'Хиты', kind: 'number' },
        { key: 'hp_max', label: 'Максимум хитов', kind: 'number' },
        { key: 'speed', label: 'Скорость', kind: 'number' },
      ],
    },
    steps: {
      label: 'Ступени', key: 'word',
      columns: [{ key: 'from', label: 'От', kind: 'number' }, { key: 'state', label: 'Состояние', kind: 'effect' }],
      rows: [
        { value: 'dead', label: 'мёртв', cells: { state: 'dead' } },
        { value: 'whole', label: 'цел', cells: { from: 100 } },
        { value: 'hurt', label: 'ранен', cells: { from: 50 } },
        { value: 'bad', label: 'тяжело ранен', cells: { from: 0 } },
      ],
    },
  },
};

const base = (role: 'gm' | 'player', extra: object = {}): RoomState => ({
  id: 'к', title: 'Стол',
  members: [{ userId: 'u', name: 'Я', role, ...(role === 'player' ? { sheetId: 'а' } : {}) }],
  system, compendium: { records: [] },
  sheets: [sheet('а', 'Арвен', { hp_current: 5, hp_max: 9, speed: 30 }), sheet('о', 'Огр', { hp_current: 59, hp_max: 80, speed: 40 }), sheet('г', 'Гоблин'), sheet('р', 'Резерв')],
  ...extra,
} as unknown as RoomState);

const unfold = (name: string) => {
  const opener = screen.getByLabelText(`Подробности: ${name}`);
  if (opener.getAttribute('aria-expanded') !== 'true') fireEvent.click(opener);
};

const scene: SceneState = { cast: [{ sheet: 'о', as: 'foe' }, { sheet: 'г', as: 'npc' }] };

describe('сцена: чистые правки состава', () => {
  it('порядок, сторона, скрытие, убрать, добавить', () => {
    expect(moveCast(scene, 'г', 'о').cast.map(e => e.sheet)).toEqual(['г', 'о']);
    expect(moveCast(scene, 'о', 'о')).toBe(scene);
    expect(setSide(scene, 'о', 'pc').cast[0]).toEqual({ sheet: 'о', as: 'pc' });
    const hidden = setHidden(scene, 'о', true);
    expect(hidden.cast[0]).toEqual({ sheet: 'о', as: 'foe', hidden: true });
    expect(setHidden(hidden, 'о', false)).toEqual(scene);
    expect(removeCast(scene, 'о').cast.map(e => e.sheet)).toEqual(['г']);
    expect(addCast(scene, 'р').cast.at(-1)).toEqual({ sheet: 'р', as: 'foe' });
    expect(addCast(scene, 'о')).toBe(scene);
    expect(reserveOf(scene, base('gm').sheets, new Set(['а']), () => false).map(s => s.id)).toEqual(['р']);
  });

  it('набор способов: умолчание снимает ключ, пустой хранится', () => {
    const plain = { id: 'x', name: 'x', effects: {} } as never;
    expect(withWays(plain, { health: { foe: ['number'] } }, 'foe', ['words', 'dot'])).toEqual({});
    expect(withWays(plain, { payment: 'trust' }, 'foe', ['number', 'words'])).toEqual({ payment: 'trust', health: { foe: ['number', 'words'] } });
    expect(withWays(plain, {}, 'npc', [])).toEqual({ health: { npc: [] } });
    const own = { id: 'x', name: 'x', effects: {}, tableRules: { health: { foe: ['number'] } } } as never;
    expect(withWays(own, {}, 'foe', ['words', 'dot'])).toEqual({ health: { foe: ['words', 'dot'] } });
    expect(withWays(own, { health: { foe: ['words', 'dot'] } }, 'foe', ['number'])).toEqual({});
  });

  it('цвет ступени идёт от порога, а не от порядка строк', () => {
    const tone = (key: string) => toneOf(system as never, { key, at: 0 });
    expect(tone('whole')).toBe('good');
    expect(tone('hurt')).toBe('warn');
    expect(tone('bad')).toBe('bad');
    expect(tone('dead')).toBe('bad');
  });
});

describe('сцена: раздел ведущего и правила здоровья', () => {
  const sentScene: unknown[] = [];
  const sentRules: unknown[] = [];
  const originalScene = tableSocket.setScene.bind(tableSocket);
  const originalRules = tableSocket.setRules.bind(tableSocket);
  beforeEach(() => {
    sentScene.length = 0;
    sentRules.length = 0;
    tableSocket.setScene = (roomId: string, next: SceneState | null) => { sentScene.push({ roomId, scene: next }); };
    tableSocket.setRules = (roomId: string, rules: object) => { sentRules.push({ roomId, rules }); };
    useSession.setState(state => ({ ...state, userId: 'u' }));
  });
  afterEach(() => { cleanup(); tableSocket.setScene = originalScene; tableSocket.setRules = originalRules; useSession.setState(state => ({ ...state, userId: '' })); });
  const open = (room: RoomState) => { useRoom.setState(state => ({ ...state, room, log: [], error: null, aheadRules: null })); renderOpen(<TableScreen />); };

  it('без сцены: пояснение и «Собрать сцену» шлёт развёрнутый состав; здоровье ждёт сцены', () => {
    open(base('gm'));
    openSettings('Сцена');
    expect(screen.getByText(/Пока сцена не собрана/)).toBeTruthy();
    openSettings('Здоровье');
    expect(screen.getByText('действует после «Собрать сцену»')).toBeTruthy();
    openSettings('Сцена');
    fireEvent.click(screen.getByText('Собрать сцену'));
    expect(sentScene).toEqual([{ roomId: 'к', scene: { cast: [{ sheet: 'а', as: 'foe' }, { sheet: 'о', as: 'foe' }, { sheet: 'г', as: 'foe' }, { sheet: 'р', as: 'foe' }] } }]);
  });

  it('со сценой: сторона, скрытие, порядок, убрать, на сцену, разобрать', () => {
    open({ ...base('gm'), scene } as RoomState);
    openSettings('Сцена');
    expect(screen.getByText('В запасе')).toBeTruthy();
    pickCombo(screen.getByLabelText('Кто это: Огр'), 'pc');
    expect(sentScene.at(-1)).toEqual({ roomId: 'к', scene: { cast: [{ sheet: 'о', as: 'pc' }, { sheet: 'г', as: 'npc' }] } });
    unfold('Гоблин');
    fireEvent.click(screen.getByLabelText('Скрыт от игроков: Гоблин'));
    expect(sentScene.at(-1)).toEqual({ roomId: 'к', scene: { cast: [{ sheet: 'о', as: 'pc' }, { sheet: 'г', as: 'npc', hidden: true }] } });
    unfold('Гоблин');
    fireEvent.click(screen.getByLabelText('Выше: Гоблин'));
    expect(sentScene.at(-1)).toEqual({ roomId: 'к', scene: { cast: [{ sheet: 'г', as: 'npc', hidden: true }, { sheet: 'о', as: 'pc' }] } });
    unfold('Огр');
    fireEvent.click(screen.getByLabelText('Убрать со сцены: Огр'));
    expect(sentScene.at(-1)).toEqual({ roomId: 'к', scene: { cast: [{ sheet: 'г', as: 'npc', hidden: true }] } });
    fireEvent.click(screen.getByLabelText('На сцену: Резерв'));
    expect(sentScene.at(-1)).toEqual({ roomId: 'к', scene: { cast: [{ sheet: 'г', as: 'npc', hidden: true }, { sheet: 'р', as: 'foe' }] } });
    fireEvent.click(screen.getByText('Разобрать сцену'));
    expect(sentScene).toHaveLength(5);
    fireEvent.click(screen.getByText('точно убрать'));
    expect(sentScene.at(-1)).toEqual({ roomId: 'к', scene: null });
  });

  it('здоровье: отметка шлёт правила, умолчание снимает ключ, «ничего» шлёт пустой набор', () => {
    open({ ...base('gm'), scene } as RoomState);
    openSettings('Здоровье');
    fireEvent.click(screen.getByLabelText('Враги: число'));
    expect(sentRules.at(-1)).toEqual({ roomId: 'к', rules: { health: { foe: ['number', 'words', 'dot'] } } });
    cleanup();
    open({ ...base('gm'), scene, rules: { payment: 'trust', health: { foe: ['number', 'words', 'dot'] } } } as RoomState);
    openSettings('Здоровье');
    fireEvent.click(screen.getByLabelText('Враги: число'));
    expect(sentRules.at(-1)).toEqual({ roomId: 'к', rules: { payment: 'trust' } });
    cleanup();
    open({ ...base('gm'), scene, rules: { health: { npc: ['dot'] } } } as RoomState);
    openSettings('Здоровье');
    fireEvent.click(screen.getByLabelText('NPC: точка'));
    expect(sentRules.at(-1)).toEqual({ roomId: 'к', rules: { health: { npc: [] } } });
  });

  it('две быстрые правки подряд: вторая содержит первую', () => {
    open({ ...base('gm'), scene } as RoomState);
    openSettings('Здоровье');
    fireEvent.click(screen.getByLabelText('Враги: число'));
    fireEvent.click(screen.getByLabelText('NPC: точка'));
    expect(sentRules.at(-1)).toEqual({ roomId: 'к', rules: { health: { foe: ['number', 'words', 'dot'], npc: ['words'] } } });
  });

  it('игроку раздела нет', () => {
    open({ ...base('player'), scene } as RoomState);
    expect(screen.queryByText('Собрать сцену')).toBeNull();
    expect(screen.queryByText('Что игроки видят о здоровье')).toBeNull();
  });
});

describe('сцена: что игрок видит о враге', () => {
  beforeEach(() => { useSession.setState(state => ({ ...state, userId: 'u' })); });
  afterEach(() => { cleanup(); useSession.setState(state => ({ ...state, userId: '' })); });
  const player = (health: object | undefined, withScene = true) => ({ ...base('player'), ...(withScene ? { scene } : {}), ...(health ? { health } : {}) }) as unknown as RoomState;
  const token = (name: string) => screen.getAllByText(name)[0]!.closest('button')!;

  it('число, полоса, точка со словом и пустая сводка', () => {
    useRoom.setState(state => ({ ...state, room: player({ о: { value: 59, max: 80 }, г: { share: 40 }, р: {} }), log: [], error: null, mySheetId: 'а' }));
    renderOpen(<TableScreen />);
    expect(token('Огр').querySelector('.token__hp')?.textContent).toBe('59');
    expect(token('Гоблин').querySelector('.token__bar-fill')).toBeTruthy();
    expect(token('Гоблин').querySelector('.token__hp')).toBeNull();
    cleanup();
    useRoom.setState(state => ({ ...state, room: player({ о: { step: { key: 'hurt', label: 'ранен', at: 2 } }, г: {} }) }));
    renderOpen(<TableScreen />);
    expect(token('Огр').querySelector('.health-dot--warn')).toBeTruthy();
    expect(token('Огр').textContent).toContain('ранен');
    expect(token('Огр').title).toContain('ранен');
    expect(token('Гоблин').querySelector('.health-dot, .token__bar, .token__hp, .token__step')).toBeNull();
  });

  it('без сцены фишка прежняя: сводки нет', () => {
    useRoom.setState(state => ({ ...state, room: player({ о: { step: { key: 'hurt', label: 'ранен', at: 2 } } }, false), log: [], error: null }));
    renderOpen(<TableScreen />);
    expect(token('Огр').querySelector('.health-dot, .token__step')).toBeNull();
  });

  it('лист врага: закрытые поля не рисуются, здоровье словами над листом', () => {
    useRoom.setState(state => ({ ...state, room: player({ о: { step: { key: 'hurt', label: 'ранен', at: 2 } } }), log: [], error: null, mySheetId: 'о' }));
    renderOpen(<SheetScreen />);
    expect(screen.queryByText('Хиты')).toBeNull();
    expect(screen.queryByText('Максимум хитов')).toBeNull();
    expect(screen.getByText('Скорость')).toBeTruthy();
    expect(screen.getByText('Здоровье: ранен')).toBeTruthy();
  });

  it('свой лист не меняется: хиты на месте, строки здоровья нет', () => {
    useRoom.setState(state => ({ ...state, room: player(undefined), log: [], error: null, mySheetId: 'а' }));
    renderOpen(<SheetScreen />);
    expect(screen.getByText('Хиты')).toBeTruthy();
    expect(screen.queryByText(/^Здоровье:/)).toBeNull();
  });

  it('«играю этим листом» — только свободному союзнику', () => {
    const free = { ...base('player', { scene: { cast: [{ sheet: 'о', as: 'foe' }, { sheet: 'р', as: 'pc' }] } }), members: [{ userId: 'u', name: 'Я', role: 'player' }] } as unknown as RoomState;
    useRoom.setState(state => ({ ...state, room: free, log: [], error: null, mySheetId: 'о' }));
    renderOpen(<SheetScreen />);
    expect(screen.queryByText('играю этим листом')).toBeNull();
    cleanup();
    useRoom.setState(state => ({ ...state, mySheetId: 'р' }));
    renderOpen(<SheetScreen />);
    expect(screen.getByText('играю этим листом')).toBeTruthy();
  });
});

describe('стор: сводка здоровья', () => {
  it('дельта со сводкой заменяет её целиком, без сводки — оставляет', () => {
    listenToRoom();
    const deliver = (message: unknown) => {
      for (const listener of (tableSocket as unknown as { listeners: Set<(m: ServerMessage) => void> }).listeners) listener(message as ServerMessage);
    };
    deliver({ type: 'room:state', state: { ...base('player'), scene, health: { о: { share: 90 } }, log: [] } });
    deliver({ type: 'room:delta', delta: { sheets: [], log: [], health: { о: { share: 40 } } } });
    expect(useRoom.getState().room?.health).toEqual({ о: { share: 40 } });
    deliver({ type: 'room:delta', delta: { sheets: [], log: [] } });
    expect(useRoom.getState().room?.health).toEqual({ о: { share: 40 } });
    expect(useRoom.getState().room?.scene).toEqual(scene);
  });
});
