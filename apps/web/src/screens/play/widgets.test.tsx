// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { screen, cleanup, fireEvent, act } from '@testing-library/react';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import type { RoomState, ServerMessage, System } from '@vtt/schema';
import { renderOpen } from '../../testing/render-open.tsx';
import { forbiddenKeys, shownText, leaks } from '../../testing/no-keys.tsx';
import { useRoom, listenToRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { tableSocket } from '../../api/socket.ts';
import { TableScreen } from './table.tsx';

const world = SAMPLE_WORLDS.find(one => one.system.name === 'Daggerheart')!;

const deliver = (message: unknown) => {
  act(() => {
    for (const listener of (tableSocket as unknown as { listeners: Set<(m: ServerMessage) => void> }).listeners) listener(message as ServerMessage);
  });
};

const roomFor = (role: 'gm' | 'player', change?: (system: System) => void): RoomState => {
  const system = structuredClone(world.system) as unknown as System;
  change?.(system);
  const sheets = structuredClone((world as unknown as { sheets: { id: string }[] }).sheets);
  return {
    id: 'к', title: 'Стол',
    members: [{ userId: 'u', name: 'Я', role, ...(role === 'player' ? { sheetId: 'bran' } : {}) }],
    system, compendium: structuredClone(world.compendium), sheets, log: [],
  } as unknown as RoomState;
};

const open = (room: RoomState) => {
  useSession.setState(state => ({ ...state, userId: 'u' }));
  useRoom.setState(state => ({ ...state, room, log: [], error: null }));
  renderOpen(<TableScreen />);
};

const fear = () => document.querySelector<HTMLElement>('.widgets [data-widget="fear"]');
const pips = () => [...fear()!.querySelectorAll<HTMLButtonElement>('.v-pip')];

describe('виджеты над сценой: Daggerheart', () => {
  beforeEach(() => { listenToRoom(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('«Страх ведущего» стоит над сценой точками у ведущего и у игрока, в блоке «Стол» его нет', () => {
    for (const role of ['gm', 'player'] as const) {
      open(roomFor(role));
      expect(fear()).toBeTruthy();
      expect(fear()!.textContent).toContain('Страх ведущего');
      expect(pips()).toHaveLength(12);
      expect(screen.queryByText('общий для всех — правите вы')).toBeNull();
      expect(screen.queryByText('общий для всех — правит ведущий')).toBeNull();
      cleanup();
    }
  });

  it('виджет стоит выше сцены', () => {
    open(roomFor('gm'));
    const strip = document.querySelector('.widgets--top')!;
    const scene = document.querySelector('.tokens')!;
    expect(strip.compareDocumentPosition(scene) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('ведущий правит, игрок только смотрит', () => {
    const set = vi.spyOn(tableSocket, 'setValue').mockImplementation(() => undefined);
    open(roomFor('player'));
    expect(pips().every(pip => pip.disabled)).toBe(true);
    fireEvent.click(pips()[2]!);
    expect(set).not.toHaveBeenCalled();
    cleanup();
    open(roomFor('gm'));
    expect(pips().every(pip => !pip.disabled)).toBe(true);
    fireEvent.click(pips()[2]!);
    expect(set).toHaveBeenCalledWith('к', 'desk', 'fear', 3);
  });

  it('ведущий меняет — у игрока новое значение приходит дельтой', () => {
    const room = roomFor('player');
    open(room);
    expect(pips().filter(pip => pip.getAttribute('aria-pressed') === 'true')).toHaveLength(0);
    const desk = room.sheets.find(one => one.id === 'desk')!;
    deliver({ type: 'room:delta', delta: { sheets: [{ ...desk, values: { ...desk.values, fear: 5 } }], log: [] } });
    expect(pips().filter(pip => pip.getAttribute('aria-pressed') === 'true')).toHaveLength(5);
  });

  it('поле с «видит: ведущий» игрок не видит', () => {
    const hide = (system: System) => { system.tables!.stol!.columns!.find(c => c.key === 'fear')!.sees = 'gm'; };
    open(roomFor('player', hide));
    expect(fear()).toBeNull();
    cleanup();
    open(roomFor('gm', hide));
    expect(fear()).toBeTruthy();
  });

  it('«сбоку» ставит полосу рядом со сценой', () => {
    const side = (system: System) => { system.tables!.stol!.columns!.find(c => c.key === 'fear')!.widget = { at: 'side', view: { kind: 'pips' } }; };
    open(roomFor('gm', side));
    expect(document.querySelector('.scene-side .widgets--side [data-widget="fear"]')).toBeTruthy();
    expect(document.querySelector('.widgets--top')).toBeNull();
  });

  it('иконки у вида стола рисуются в виджете', () => {
    const hearts = (system: System) => { system.tables!.stol!.columns!.find(c => c.key === 'fear')!.widget = { view: { kind: 'pips', icons: 'skull' } }; };
    open(roomFor('gm', hearts));
    expect(fear()!.querySelectorAll('.v-pip--icon svg')).toHaveLength(12);
  });

  it('на экране стола нет ключей', () => {
    open(roomFor('gm'));
    expect(leaks(shownText(document.querySelector('.widgets')!), forbiddenKeys(world))).toEqual([]);
    expect(fear()!.textContent).not.toMatch(/pips|fear/);
  });
});
