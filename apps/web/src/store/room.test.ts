// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { setToken } from '../api/client.ts';
import { useRoom, listenToRoom, sendRules, lastTable } from './room.ts';
import { tableSocket } from '../api/socket.ts';
import type { RoomState, ServerMessage } from '@vtt/schema';

const deliver = (message: unknown) => {
  for (const listener of (tableSocket as unknown as { listeners: Set<(m: ServerMessage) => void> }).listeners) listener(message as ServerMessage);
};

describe('стор комнаты: слияние дельт', () => {
  it('переносит строки журнала и итоги инициативы; повтор записи заменяет её, а не дублирует', () => {
    listenToRoom();
    const room = { id: 'к', title: 'Стол', members: [], system: { id: 'x', name: 'x', tables: {}, effects: {} }, compendium: { records: [] }, sheets: [], log: [] } as unknown as RoomState;
    deliver({ type: 'room:state', state: room });
    deliver({ type: 'room:delta', delta: {
      sheets: [], pending: null,
      clock: { round: 1, order: ['а', 'б'], active: 'а', scores: { а: 14, б: 9 } },
      log: [{ id: '1', at: 'x', text: 'Арен применяет «Удар» · Бросок: [5]', lines: ['Арен применяет «Удар»', 'Бросок: [5]'] }],
    } });
    deliver({ type: 'room:delta', delta: { sheets: [], log: [{ id: '1', at: 'x', text: 'Арен применяет «Удар»' }] } });
    const state = useRoom.getState();
    expect(state.room?.clock?.scores).toEqual({ а: 14, б: 9 });
    expect(state.log).toHaveLength(1);
    expect(state.log[0]!.text).toBe('Арен применяет «Удар»');

    deliver({ type: 'room:delta', delta: { sheets: [], log: [{ id: '2', at: 'x', text: 'т', lines: ['ш', 'п'] }] } });
    expect(useRoom.getState().log.map(entry => entry.lines ?? null)).toEqual([null, ['ш', 'п']]);
  });

  it('дельта с ушедшими листами убирает их и сбрасывает выбранный лист', () => {
    listenToRoom();
    const room = { id: 'к', title: 'Стол', members: [], system: { id: 'x', name: 'x', tables: {}, effects: {} }, compendium: { records: [] }, sheets: [{ id: 'а' }, { id: 'б' }], log: [] } as unknown as RoomState;
    deliver({ type: 'room:state', state: room });
    useRoom.getState().pickSheet('а');
    deliver({ type: 'room:delta', delta: { sheets: [], gone: ['а'], log: [] } });
    expect(useRoom.getState().room?.sheets.map(sheet => sheet.id)).toEqual(['б']);
    expect(useRoom.getState().mySheetId).toBeNull();
  });

  it('правила стола приходят сообщением и ложатся в комнату; чужой стол их не получает', () => {
    listenToRoom();
    const room = { id: 'к', title: 'Стол', members: [], system: { id: 'x', name: 'x', tables: {}, effects: {} }, compendium: { records: [] }, sheets: [], log: [] } as unknown as RoomState;
    deliver({ type: 'room:state', state: room });
    deliver({ type: 'room:rules', roomId: 'к', rules: { reactionRolls: true } });
    expect(useRoom.getState().room?.rules).toEqual({ reactionRolls: true });
    deliver({ type: 'room:rules', roomId: 'другой', rules: { reactionUseful: true } });
    expect(useRoom.getState().room?.rules).toEqual({ reactionRolls: true });
  });

  it('свой только что заведённый лист открывается и включает правку; чужой новый лист — нет', () => {
    listenToRoom();
    const room = { id: 'к', title: 'Стол', members: [], system: { id: 'x', name: 'x', tables: {}, effects: {} }, compendium: { records: [] }, sheets: [{ id: 'а', name: 'Арен' }], log: [] } as unknown as RoomState;
    deliver({ type: 'room:state', state: room });
    useRoom.getState().pickSheet('а');
    deliver({ type: 'room:delta', delta: { sheets: [{ id: 'ч', name: 'Чужой' }], log: [] } });
    expect(useRoom.getState().mySheetId).toBe('а');
    expect(useRoom.getState().filling).toBeNull();
    useRoom.getState().expectSheet('Торин', 'pc');
    deliver({ type: 'room:delta', delta: { sheets: [{ id: 'т', name: 'Торин', of: 'pc' }], log: [] } });
    expect(useRoom.getState().mySheetId).toBe('т');
    expect(useRoom.getState().filling).toBe('т');
    useRoom.getState().doneFilling();
    expect(useRoom.getState().filling).toBeNull();
  });

  it('после перевода на новую версию приходит полное состояние: система и листы заменены, сохранённый лист без стола переписан', () => {
    listenToRoom();
    const old = { id: 'п', title: 'Лист', solo: true, members: [], version: { n: 1, latest: 2 }, system: { id: 'x', name: 'старая', tables: {}, effects: {} }, compendium: { records: [] }, sheets: [{ id: 'а', values: { luck: 4 } }], log: [] } as unknown as RoomState;
    deliver({ type: 'room:state', state: old });
    const fresh = { ...old, version: { n: 2, latest: 2 }, system: { id: 'x', name: 'новая', tables: {}, effects: {} }, sheets: [{ id: 'а', values: {}, archive: [{ tag: 'luck', label: 'Удача', value: 4, why: 'removed' }] }] } as unknown as RoomState;
    deliver({ type: 'room:state', state: fresh });
    const now = useRoom.getState().room!;
    expect((now.system as { name: string }).name).toBe('новая');
    expect(now.sheets[0]!.values).toEqual({});
    expect(now.version).toEqual({ n: 2, latest: 2 });
    const saved = JSON.parse(localStorage.getItem('vtt.solo.п')!);
    expect(saved.system.name).toBe('новая');
    expect(saved.sheets[0].archive).toHaveLength(1);
  });

  it('сводка обликов заменяется целиком: новая заменяет прежнюю, пустая очищает, дельта без неё оставляет', () => {
    listenToRoom();
    const room = { id: 'к', title: 'Стол', members: [], system: { id: 'x', name: 'x', tables: {}, effects: {} }, compendium: { records: [] }, sheets: [{ id: 'а' }, { id: 'б' }], faces: { а: 'раненый' }, log: [] } as unknown as RoomState;
    deliver({ type: 'room:state', state: room });
    deliver({ type: 'room:delta', delta: { sheets: [], log: [] } });
    expect(useRoom.getState().room?.faces).toEqual({ а: 'раненый' });
    deliver({ type: 'room:delta', delta: { sheets: [], faces: { б: 'раненый' }, log: [] } });
    expect(useRoom.getState().room?.faces).toEqual({ б: 'раненый' });
    deliver({ type: 'room:delta', delta: { sheets: [], faces: {}, log: [] } });
    expect(useRoom.getState().room?.faces).toEqual({});
  });

  it('опережающие правила снимаются приходом правил и ошибкой стола', () => {
    listenToRoom();
    const room = { id: 'к', title: 'Стол', members: [], system: { id: 'x', name: 'x', tables: {}, effects: {} }, compendium: { records: [] }, sheets: [], log: [] } as unknown as RoomState;
    deliver({ type: 'room:state', state: room });
    const sent: unknown[] = [];
    const original = tableSocket.setRules;
    tableSocket.setRules = (_room: string, next: object) => { sent.push(next); };
    sendRules('к', { payment: 'trust' });
    sendRules('к', { payment: 'trust', secret: true });
    tableSocket.setRules = original;
    expect(sent).toEqual([{ payment: 'trust' }, { payment: 'trust', secret: true }]);
    expect(useRoom.getState().aheadRules).toEqual({ payment: 'trust', secret: true });
    deliver({ type: 'room:rules', roomId: 'к', rules: { payment: 'trust' } });
    expect(useRoom.getState().aheadRules).toBeNull();
    useRoom.setState({ aheadRules: { secret: true } });
    deliver({ type: 'error', message: 'нет' });
    expect(useRoom.getState().aheadRules).toBeNull();
  });

  it('ручное «втайне» сбрасывается, когда меняется правило стола', () => {
    listenToRoom();
    const room = { id: 'к', title: 'Стол', members: [], system: { id: 'x', name: 'x', tables: {}, effects: {} }, compendium: { records: [] }, sheets: [], log: [] } as unknown as RoomState;
    deliver({ type: 'room:state', state: room });
    useRoom.getState().setSecret(true);
    deliver({ type: 'room:rules', roomId: 'к', rules: { reactionRolls: true } });
    expect(useRoom.getState().secret).toBe(true);
    deliver({ type: 'room:rules', roomId: 'к', rules: { secret: true } });
    expect(useRoom.getState().secret).toBeNull();
  });

  it('«последний стол»: одиночная комната его не перезаписывает, а смена пользователя сбрасывает', () => {
    listenToRoom();
    localStorage.removeItem('vtt.lastTable');
    const base = { title: 'Стол', members: [], system: { id: 'x', name: 'x', tables: {}, effects: {} }, compendium: { records: [] }, sheets: [], log: [] };
    deliver({ type: 'room:state', state: { ...base, id: 'общий' } });
    deliver({ type: 'room:state', state: { ...base, id: 'лист', solo: true } });
    expect(lastTable()).toBe('общий');
    setToken('другой');
    expect(lastTable()).toBeNull();
    setToken(null);
  });
});
