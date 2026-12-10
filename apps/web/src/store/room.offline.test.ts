// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useRoom, listenToRoom, savedSolo } from './room.ts';
import { tableSocket } from '../api/socket.ts';
import type { RoomState, ServerMessage } from '@vtt/schema';

const deliver = (message: unknown) => {
  for (const listener of (tableSocket as unknown as { listeners: Set<(m: ServerMessage) => void> }).listeners) listener(message as ServerMessage);
};

const link = (up: boolean) => {
  for (const listener of (tableSocket as unknown as { links: Set<(up: boolean) => void> }).links) listener(up);
};

const room = (id: string, solo: boolean): RoomState => ({
  id, title: 'Лист', ...(solo ? { solo: true } : {}), members: [], system: { id: 'x', name: 'x', tables: {}, effects: {} },
  compendium: { records: [] }, sheets: [{ id: 'а', name: 'Арвен' }], log: [],
} as unknown as RoomState);

describe('стор комнаты: без сети', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    link(true);
    useRoom.setState({ room: null, log: [], error: null, offline: false });
  });

  it('состояние личной комнаты сохраняется после состояния и после дельты; стол — нет', () => {
    listenToRoom();
    deliver({ type: 'room:state', state: room('л', true) });
    expect(savedSolo('л')?.sheets).toHaveLength(1);

    deliver({ type: 'room:delta', delta: { sheets: [{ id: 'б', name: 'Новый' }], log: [{ id: '1', at: 'x', text: 'ход' }] } });
    const saved = savedSolo('л')!;
    expect(saved.sheets.map(sheet => sheet.id)).toEqual(['а', 'б']);
    expect(saved.log.map(entry => entry.id)).toEqual(['1']);

    deliver({ type: 'room:state', state: room('с', false) });
    expect(localStorage.getItem('vtt.solo.с')).toBeNull();
  });

  it('отказ хранилища не роняет приём состояния', () => {
    listenToRoom();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(() => deliver({ type: 'room:state', state: room('л', true) })).not.toThrow();
    expect(useRoom.getState().room?.id).toBe('л');
  });

  it('без связи сообщения не копятся: ничего не уходит потом, стор говорит «нет сети»', () => {
    listenToRoom();
    const sent: string[] = [];
    const fake = { readyState: 1, send: (m: string) => { sent.push(m); }, close: () => {}, addEventListener: () => {} };
    const inner = tableSocket as unknown as { socket: unknown };
    const before = inner.socket;
    inner.socket = null;
    const connect = vi.spyOn(tableSocket, 'connect').mockImplementation(() => {});
    tableSocket.act({ roomId: 'л', actionId: 'a', fromId: 'а', toIds: [] } as never);
    expect(useRoom.getState().error).toBe('Нет сети — ничего не отправлено');
    expect(connect).toHaveBeenCalled();
    inner.socket = fake;
    link(true);
    expect(sent).toEqual([]);
    inner.socket = before;
  });

  it('канал закрылся — «нет сети» и лист из сохранённого; связь вернулась — подпись уходит и шлётся вход', () => {
    listenToRoom();
    localStorage.setItem('vtt.room', 'л');
    deliver({ type: 'room:state', state: room('л', true) });
    useRoom.setState({ room: null, log: [] });
    link(false);
    expect(useRoom.getState().offline).toBe(true);
    expect(useRoom.getState().room?.id).toBe('л');

    const sent: string[] = [];
    const inner = tableSocket as unknown as { socket: unknown; joined: unknown };
    inner.joined = { roomId: 'л', token: 't', lang: 'ru' };
    inner.socket = { readyState: 1, send: (m: string) => { sent.push(m); }, close: () => {}, addEventListener: () => {} };
    link(true);
    window.dispatchEvent(new Event('online'));
    expect(useRoom.getState().offline).toBe(false);
    expect(sent.some(m => m.includes('room:join'))).toBe(true);
    inner.socket = null;
    inner.joined = null;
  });
});
