import { authorize, shows, holderOf } from '@vtt/engine';
import type { Room, TurnOp, Viewer, Field } from '@vtt/engine';
import type { RoomState, System } from '@vtt/schema';

const roomOf = (room: RoomState): Room => ({
  system: room.system as System,
  sheets: room.sheets,
  members: room.members.map(m => ({ userId: m.userId, role: m.role === 'gm' ? 'gm' : 'player', sheetId: m.sheetId ?? null, ...(m.editsItems ? { editsItems: true } : {}) })),
  clock: room.clock ?? null,
  ...(room.solo ? { solo: true } : {}),
  ...(room.scene ? { scene: room.scene } : {}),
  ...(room.rules?.payment ? { payment: room.rules.payment } : {}),
  ...(room.rules?.states ? { states: room.rules.states } : {}),
});

export const mayTurn = (room: RoomState, userId: string, turn: TurnOp): boolean =>
  authorize(roomOf(room), userId, { kind: 'world', op: { op: 'turn', turn } }) === null;

export const mayAnswer = (room: RoomState, userId: string, sheetId: string): boolean =>
  authorize(roomOf(room), userId, { kind: 'answer', sheetId }) === null;

export const mayCancel = (room: RoomState, userId: string): boolean =>
  authorize(roomOf(room), userId, { kind: 'cancel' }) === null;

export const maySheet = (room: RoomState, userId: string, sheetId: string): boolean =>
  authorize(roomOf(room), userId, { kind: 'world', op: { op: 'kind', sheetId, of: null } }) === null;

export const mayState = (room: RoomState, userId: string, sheetId: string, effectId: string, on: boolean, inst?: string): boolean =>
  authorize(roomOf(room), userId, { kind: 'world', op: { op: 'belonging', sheetId, list: 'effects', id: effectId, on, ...(inst ? { inst } : {}) } }) === null;

export const mayField = (room: RoomState, userId: string, sheetId: string, tag: string): boolean =>
  authorize(roomOf(room), userId, { kind: 'world', op: { op: 'set', sheetId, tag, value: null } }) === null;

export const mayAllowItems = (room: RoomState, userId: string, whoId: string): boolean =>
  authorize(roomOf(room), userId, { kind: 'items', userId: whoId }) === null;

export const viewerOf = (room: RoomState, userId: string): Viewer => {
  const me = room.members.find(member => member.userId === userId);
  return { gm: me?.role === 'gm', sheetId: me?.sheetId ?? null };
};

export const seesField = (room: RoomState, userId: string, sheetId: string, field: Field): boolean => {
  const table = (room.system as System).tables?.[field.home];
  const holder = holderOf(table) === 'group' ? room.sheets.find(sheet => sheet.id === sheetId)?.group ?? sheetId : sheetId;
  return shows(room.sheets, viewerOf(room, userId), { id: holder }, field);
};


export const mayLook = (room: RoomState, userId: string, sheetId: string): boolean =>
  authorize(roomOf(room), userId, { kind: 'world', op: { op: 'look', sheetId, looks: [] } }) === null;

export const mayArchive = (room: RoomState, userId: string, sheetId: string): boolean =>
  authorize(roomOf(room), userId, { kind: 'world', op: { op: 'archive', sheetId, tag: '' } }) === null;

export const mayKind = (room: RoomState, userId: string, sheetId: string, of: string | null): boolean =>
  authorize(roomOf(room), userId, { kind: 'world', op: { op: 'kind', sheetId, of } }) === null;

export const mayMake = (room: RoomState, userId: string, of: string | null): boolean =>
  authorize(roomOf(room), userId, { kind: 'world', op: { op: 'sheet', name: 'x', ...(of ? { of } : {}) } }) === null;
