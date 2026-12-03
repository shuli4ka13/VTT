import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import { POINTS, settingValue, splitRef } from '@vtt/engine';
import type { RoomModule, RoomState } from '@vtt/schema';
import { loadModule, keyOf, forgetModules, assetUrl } from '../api/modules.ts';
import type { Loaded, Manifest } from '../api/modules.ts';
import { useRoom } from './room.ts';
import { useSession } from './session.ts';
import { provideModuleArt } from '../sheet/views/module-art.ts';

export interface Active {
  id: string;
  version: string;
  level: 'system' | 'room' | 'personal';
  by?: string;
  manifest: Manifest;
  values: Record<string, unknown>;
}

export interface Found {
  active: Active;
  element: Record<string, unknown>;
}

export interface Use {
  id: string;
  version: string;
  level: 'system' | 'room' | 'personal';
  by?: string;
  values?: Record<string, string | number | boolean> | undefined;
}

export const usesOf = (room: RoomState | null | undefined): Use[] => {
  if (!room) return [];
  const system = (room.system?.modules ?? []).map((one): Use => ({ id: one.id, version: one.version, level: 'system', values: one.values }));
  const rest = (room.modules ?? []).map((one: RoomModule): Use => ({ id: one.id, version: one.version, level: one.level, ...(one.by ? { by: one.by } : {}), values: one.values }));
  return [...system, ...rest];
};

export interface ModulesState {
  loaded: Record<string, Loaded>;
  ensure: (uses: { id: string; version: string }[]) => void;
  retry: (id: string, version: string) => void;
}

const asking = new Set<string>();
const triedAt = new Map<string, number>();
export const RETRY_AFTER_MS = 5000;

export const useModules = create<ModulesState>((set, get) => ({
  loaded: {},
  ensure: uses => {
    for (const use of uses) {
      const key = keyOf(use.id, use.version);
      const have = get().loaded[key];
      if (asking.has(key)) continue;
      if (have && !(have.transient && Date.now() - (triedAt.get(key) ?? 0) >= RETRY_AFTER_MS)) continue;
      asking.add(key);
      triedAt.set(key, Date.now());
      void loadModule(use.id, use.version).then(done => {
        asking.delete(key);
        set(current => ({ loaded: { ...current.loaded, [key]: done } }));
      });
    }
  },
  retry: (id, version) => {
    const key = keyOf(id, version);
    set(current => {
      const { [key]: _gone, ...rest } = current.loaded;
      return { loaded: rest };
    });
    forgetModules();
    get().ensure([{ id, version }]);
  },
}));

export function activeOf(room: RoomState | null | undefined, loaded: Record<string, Loaded>, viewer: string | undefined): Active[] {
  const uses = usesOf(room);
  const out: Active[] = [];
  for (const use of uses) {
    const found = loaded[keyOf(use.id, use.version)];
    if (!found?.manifest) continue;
    const manifest = found.manifest;
    if (use.level === 'personal' && !manifest.levels.includes('personal')) continue;
    const system = uses.find(one => one.level === 'system' && one.id === use.id)?.values;
    const inRoom = uses.find(one => one.level === 'room' && one.id === use.id)?.values;
    const own = use.level === 'personal' ? use.values : uses.find(one => one.level === 'personal' && one.id === use.id && one.by === viewer)?.values;
    const values: Record<string, unknown> = {};
    for (const setting of manifest.settings ?? []) {
      const one = settingValue(setting, {
        ...(own ? { personal: own } : {}), ...(inRoom ? { room: inRoom } : {}), ...(system ? { system } : {}),
      });
      if (one !== undefined) values[setting.key] = one;
    }
    out.push({ id: use.id, version: use.version, level: use.level, ...(use.by ? { by: use.by } : {}), manifest, values });
  }
  return out;
}

export function elementsOf(actives: Active[], point: string): Found[] {
  const spec = POINTS[point];
  if (!spec) return [];
  const out: Found[] = [];
  for (const active of actives) {
    if (!spec.levels.includes(active.level)) continue;
    for (const element of active.manifest.provides[point] ?? []) out.push({ active, element });
  }
  return out;
}

export function findRef(actives: Active[], point: string, ref: string | undefined): Found | null {
  const parts = ref ? splitRef(ref) : null;
  if (!parts) return null;
  return elementsOf(actives, point).find(one => one.active.id === parts.id && one.element.key === parts.key) ?? null;
}

export const pathUrl = (found: Found, path: unknown): string | null =>
  typeof path === 'string' ? assetUrl(found.active.manifest, path) : null;

export function resolve(found: Found, value: unknown): unknown {
  if (value && typeof value === 'object' && 'setting' in value) return found.active.values[String((value as { setting: unknown }).setting)];
  return value;
}

export function currentActive(): Active[] {
  const room = useRoom.getState().room;
  return activeOf(room, useModules.getState().loaded, useSession.getState().userId || undefined);
}

export function useActive(): Active[] {
  const room = useRoom(s => s.room);
  const loaded = useModules(s => s.loaded);
  const viewer = useSession(s => s.userId);
  const ensure = useModules(s => s.ensure);
  const uses = usesOf(room);
  const signature = uses.map(one => keyOf(one.id, one.version)).join('|');
  useEffect(() => { ensure(uses); }, [signature]);
  return useMemo(() => activeOf(room, loaded, viewer || undefined), [room, loaded, viewer]);
}

useRoom.subscribe((state, before) => {
  if (state.room === before.room) return;
  useModules.getState().ensure(usesOf(state.room));
});

const SOUND = 'vtt.fx.sound';

const savedSound = (): boolean => {
  try { return localStorage.getItem(SOUND) !== 'off'; } catch { return true; }
};

export const useSound = create<{ on: boolean; set: (on: boolean) => void }>(set => ({
  on: savedSound(),
  set: on => {
    try { localStorage.setItem(SOUND, on ? 'on' : 'off'); } catch { set({ on }); return; }
    set({ on });
  },
}));

function publishArt(): void {
  const actives = currentActive();
  provideModuleArt({
    icons: ref => {
      const found = findRef(actives, 'counter-icons', ref);
      const full = found ? pathUrl(found, found.element.full) : null;
      const empty = found ? pathUrl(found, found.element.empty) : null;
      const spend = found ? pathUrl(found, found.element.spend) : null;
      return full && empty ? { full, empty, ...(spend ? { spend } : {}) } : null;
    },
    anim: ref => {
      const found = findRef(actives, 'value-animation', ref);
      const src = found ? pathUrl(found, found.element.file) : null;
      const frames = found && Array.isArray(found.element.frames) ? found.element.frames as number[] : null;
      return src && frames ? { src, frames } : null;
    },
  });
}

useModules.subscribe(publishArt);
useRoom.subscribe((state, before) => { if (state.room !== before.room) publishArt(); });
useSession.subscribe(publishArt);
publishArt();
