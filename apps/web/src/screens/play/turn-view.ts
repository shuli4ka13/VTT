import type { RoomState } from '@vtt/schema';
import { isDesk, isGroup, turnMarks } from '@vtt/engine';
import type { System } from '@vtt/schema';

export interface TurnAudience {
  table: string[];
  mine: string | null;
}

export const NOBODY: TurnAudience = { table: [], mine: null };

export const inFight = (room: RoomState, sheetId: string): boolean =>
  Boolean(room.clock && room.clock.round > 0 && room.clock.order.includes(sheetId));

export const hasTurnMarks = (room: RoomState): boolean => turnMarks(room.system as System).length > 0;

export function turnAudience(room: RoomState, userId: string): TurnAudience {
  if (!room.clock || room.clock.round <= 0 || !hasTurnMarks(room)) return NOBODY;
  const me = room.members.find(member => member.userId === userId);
  const order = room.clock.order.filter(id => {
    const sheet = room.sheets.find(one => one.id === id);
    return sheet !== undefined && !isDesk(sheet) && !isGroup(sheet, room.sheets);
  });
  if (me?.role === 'gm') return { table: order, mine: null };
  const own = me?.sheetId ?? null;
  return { table: [], mine: own && order.includes(own) ? own : null };
}

export const flipBy = (mark: { left: number | null; spent: boolean }): number | null =>
  mark.left === null ? null : mark.spent ? 1 : -1;

export const shortWord = (label: string): string => label.trim().split(/\s+/)[0] ?? label;
