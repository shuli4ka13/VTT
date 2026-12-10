import { useMemo } from 'react';
import type { RoomState } from '@vtt/schema';
import { useActive, elementsOf, pathUrl } from '../../store/modules.ts';
import type { Active, Found } from '../../store/modules.ts';

export interface TokenStyle {
  frame: string | null;
  barColor: string | null;
  barHeight: number | null;
  icons: Record<string, string>;
}

export const NO_STYLE: TokenStyle = { frame: null, barColor: null, barHeight: null, icons: {} };

export function tokenStyleOf(actives: Active[], room: RoomState, sheetId: string): TokenStyle {
  const owner = room.members.find(member => member.sheetId === sheetId)?.userId;
  const fits = (found: Found): boolean => found.active.level !== 'personal' || (owner !== undefined && found.active.by === owner);
  const list = elementsOf(actives, 'token-style').filter(fits)
    .sort((a, b) => Number(b.active.level === 'personal') - Number(a.active.level === 'personal'));
  const out: TokenStyle = { frame: null, barColor: null, barHeight: null, icons: {} };
  for (const found of list) {
    out.frame ??= pathUrl(found, found.element.frame);
    const bar = found.element.bar as { color?: string; height?: number } | undefined;
    out.barColor ??= bar?.color ?? null;
    out.barHeight ??= bar?.height ?? null;
    const icons = found.element.icons as Record<string, string> | undefined;
    for (const [key, path] of Object.entries(icons ?? {})) {
      const url = pathUrl(found, path);
      if (url && !(key in out.icons)) out.icons[key] = url;
    }
  }
  return out;
}

export function useTokenStyle(room: RoomState, sheetId: string): TokenStyle {
  const actives = useActive();
  return useMemo(() => (actives.length ? tokenStyleOf(actives, room, sheetId) : NO_STYLE), [actives, room.members, sheetId]);
}
