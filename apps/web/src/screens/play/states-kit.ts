import type { Effect, Lasts, RoomState, Sheet, System } from '@vtt/schema';

export function hangable(system: System, sheet: Sheet): [string, Effect][] {
  const given = new Set([...(system.grants ?? []), ...((sheet.of ? system.sheets?.[sheet.of]?.grants : undefined) ?? [])]);
  return Object.entries(system.effects ?? {}).filter(([id, effect]) => effect.activation === 'passive' && !given.has(id));
}

export type LastsPick = 'rules' | 'forever' | 'turn' | 'rounds';

export const lastsOf = (pick: LastsPick, rounds: string): Lasts | undefined => {
  if (pick === 'rules') return undefined;
  if (pick === 'rounds') return { rounds: Math.min(99, Math.max(1, Math.floor(Number(rounds)) || 1)) };
  return pick;
};

export const inFight = (clock: RoomState['clock']): boolean => Boolean(clock && clock.round > 0);

export interface Folder { key: string; label: string; list: [string, Effect][] }

export const OTHER = '';

export function foldersOf(system: System, list: [string, Effect][], other: string): Folder[] {
  const by = new Map<string, [string, Effect][]>();
  for (const one of list) {
    const key = one[1].group ?? OTHER;
    by.set(key, [...(by.get(key) ?? []), one]);
  }
  return [...by.entries()].map(([key, items]) => ({ key, label: key === OTHER ? other : system.groups?.[key]?.label ?? other, list: items }));
}

export function biggest(folders: Folder[]): string {
  let best = folders[0]?.key ?? OTHER;
  let most = -1;
  for (const folder of folders) if (folder.list.length > most) { best = folder.key; most = folder.list.length; }
  return best;
}

const RECENT = 6;

const keyOf = (roomId: string): string => `vtt:states:${roomId}`;

export function readRecent(roomId: string): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(keyOf(roomId));
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((one): one is string => typeof one === 'string').slice(0, RECENT) : [];
  } catch {
    return [];
  }
}

export function pushRecent(roomId: string, was: string[], id: string): string[] {
  const next = [id, ...was.filter(one => one !== id)].slice(0, RECENT);
  try {
    globalThis.localStorage?.setItem(keyOf(roomId), JSON.stringify(next));
  } catch {
    return next;
  }
  return next;
}
