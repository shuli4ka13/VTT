import { rulesOf } from '@vtt/engine';
import type { ActingRules } from '@vtt/engine';
import type { RoomState, System, TableRules } from '@vtt/schema';

let last: { system: unknown; own: unknown; solo: boolean; rules: ActingRules } | null = null;

export function actingRules(room: Pick<RoomState, 'system' | 'rules' | 'solo'>): ActingRules {
  const solo = Boolean(room.solo);
  if (last && last.system === room.system && last.own === room.rules && last.solo === solo) return last.rules;
  const rules = rulesOf(room.system as System, room.rules ?? null, { solo });
  last = { system: room.system, own: room.rules, solo, rules };
  return rules;
}

export const ownRules = (room: Pick<RoomState, 'rules'>): TableRules => room.rules ?? {};

export const secretNow = (room: Pick<RoomState, 'system' | 'rules' | 'solo'>, manual: boolean | null): boolean => manual ?? actingRules(room).secret;
