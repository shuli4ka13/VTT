import { tidyLayout, withLibrary, forgetFields, keyFrom, latinOf, MAIN_LANG, inSystemTongue, tableColumnsOf } from '@vtt/engine';
import { useMemo } from 'react';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { world as W } from '@vtt/schema';
import type { System, Compendium, Sheet, Effect, Column } from '@vtt/schema';
import { lazyStorage } from './lazy-storage.ts';
import { useFormulaBar } from './formula-bar.ts';
import { useLookup } from './lookup.ts';
import { useLocale } from './locale.ts';
import { dataT, t } from '../i18n/author.ts';
import { onOtherUser } from './session.ts';
import { useHistory } from './history.ts';

const fresh = (system: System): System => { forgetFields(system); return system; };

let clock: () => number = () => Date.now();
export const setHistoryClock = (now: () => number): void => { clock = now; };

const alike = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

const noted = (state: { system: System; compendium: Compendium }, patch: { system?: System; compendium?: Compendium }, unchanged?: boolean): void => {
  const system = patch.system ?? state.system;
  const compendium = patch.compendium ?? state.compendium;
  if (system === state.system && compendium === state.compendium) return;
  if (unchanged ?? (alike(system, state.system) && alike(compendium, state.compendium))) return;
  useHistory.getState().record(
    { system: state.system, compendium: state.compendium },
    { system, compendium },
    clock(),
  );
};

export type WorkMode = 'system' | 'compendium';

export type Publication = 'draft' | 'live' | 'behind';

export const publicationOf = (behind?: boolean): Publication =>
  behind === undefined ? 'draft' : behind ? 'behind' : 'live';

export interface Origin {
  mode: WorkMode;
  systemId?: string;
  systemTitle?: string;
  systemMine?: boolean;
  publication?: Publication;
  compendiumId?: string;
  compendiumTitle?: string;
  lesson?: string;
  systemVersion?: string;
  compendiumVersion?: string;
}

export interface Viewing {
  id: string;
  title: string;
}

export type ConstructorTab = 'sheet' | 'dictionaries' | 'effects' | 'records';

export interface WorldState {
  system: System;
  compendium: Compendium;
  sheets: Sheet[];
  origin: Origin;
  viewing: Viewing | null;

  activeFieldTag: string | null;
  activeGroupName: string | null;
  activeEffectId: string | null;
  activeRecordKind: string | null;
  activeSheetKind: string | null;
  activeRecordId: string | null;
  activeSheetId: string | null;
  activeTab: ConstructorTab;
  activeStepIndex: number | null;
  activeTableId: string | null;
  activeColumn: { table: string; column: string } | null;
  activeIn: string | null;
  activeBlock: string | null;
  activePage: string | null;
  activeThing: string | null;
  activeRow: { table: string; row: string } | null;
  activeSheetTable: string | null;
  activeRulesSection: string | null;

  pick: (what: Partial<Pick<WorldState,
    'activeFieldTag' | 'activeGroupName' | 'activeEffectId' | 'activeRecordKind' | 'activeSheetKind' | 'activeRecordId' | 'activeSheetId'
    | 'activeTab' | 'activeStepIndex' | 'activeTableId' | 'activeColumn' | 'activeBlock' | 'activePage' | 'activeThing' | 'activeRow' | 'activeIn' | 'activeSheetTable' | 'activeRulesSection'>>) => void;

  editSystem: (edit: (draft: System) => void) => void;
  editEffect: (id: string, edit: (draft: Effect) => void) => void;
  rekeyEffect: (id: string, next: string) => void;
  removeEffect: (id: string) => void;
  editColumn: (table: string, key: string, edit: (draft: Column) => void) => void;
  editRules: (edit: (draft: System) => void) => void;
  editCompendium: (edit: (draft: Compendium) => void) => void;
  editSheets: (edit: (draft: Sheet[]) => void) => void;

  replaceWorld: (world: { system: System; compendium: Compendium; sheets: Sheet[] }) => void;
  viewWorld: (world: { system: System; compendium: Compendium; sheets: Sheet[] }, viewing: Viewing, origin: Origin) => void;
  setOrigin: (patch: Partial<Origin>) => void;
}

export const emptySystem = (): System => {
  const lang = useLocale.getState().lang;
  const langs = lang === MAIN_LANG ? {} : { langs: [lang] };
  return {
    id: 'new-system',
    name: dataT(langs)('data:system.new'),
    ...langs,
    effects: {},
    grants: [],
    constants: {},
    tables: {},
  };
};

const BROKEN_KEY = 'vtt.world.broken';
const COPIES = 4;

function keepCopy(saved: unknown): boolean {
  let held: unknown[] = [];
  try {
    const raw = localStorage.getItem(BROKEN_KEY);
    const was = raw ? JSON.parse(raw) as { copies?: unknown } : null;
    held = was == null ? [] : Array.isArray(was.copies) ? was.copies : [was];
  } catch { held = []; }
  const all = [...held, saved].slice(-COPIES);
  try { localStorage.setItem(BROKEN_KEY, JSON.stringify(all.length > 1 ? { copies: all } : saved)); return true; } catch { held = []; }
  try { localStorage.setItem(BROKEN_KEY, JSON.stringify(saved)); return true; } catch { return false; }
}

let restoreProblem: string | null = null;

const worldStorage = lazyStorage(() => localStorage);

const cleared = (sheets: Sheet[]) => ({
  activeFieldTag: null,
  activeColumn: null,
  activeBlock: null,
  activePage: null,
  activeThing: null,
  activeRow: null,
  activeIn: null,
  activeGroupName: null,
  activeEffectId: null,
  activeRecordKind: null,
  activeSheetKind: null,
  activeRecordId: null,
  activeSheetTable: null,
  activeSheetId: sheets[0]?.id ?? null,
});

export const useWorld = create<WorldState>()(persist((set, get) => ({
  system: emptySystem(),
  compendium: { records: [] },
  sheets: [],
  origin: { mode: 'system' },
  viewing: null,

  activeFieldTag: null,
  activeGroupName: null,
  activeEffectId: null,
  activeRecordKind: null,
  activeSheetKind: null,
  activeRecordId: null,
  activeSheetId: null,
  activeTab: 'sheet',
  activeStepIndex: null,
  activeTableId: null,
  activeColumn: null,
  activeBlock: null,
  activePage: null,
  activeThing: null,
  activeRow: null,
  activeIn: null,
  activeSheetTable: null,
  activeRulesSection: null,

  pick: what => set(what),

  editSystem: edit => set(state => {
    if (state.viewing) return {};
    const draft = structuredClone(state.system);
    inSystemTongue(draft, () => edit(draft));
    tidyLayout(draft);
    const patch = { system: fresh(draft) };
    noted(state, patch);
    return patch;
  }),

  editEffect: (id, edit) => {
    if (get().viewing) return;
    useFormulaBar.getState().flush();
    if (!get().system.effects[id] && bookHomeOf(get().compendium, id)) {
      get().editCompendium(draft => {
        const home = bookHomeOf(draft, id);
        if (home) edit(home[id]!);
      });
      return;
    }
    set(state => {
      if (state.viewing) return {};
      const current = state.system.effects[id];
      if (!current) return {};
      const draft = structuredClone(current);
      inSystemTongue(state.system, () => edit(draft));
      const patch = { system: { ...state.system, effects: { ...state.system.effects, [id]: draft } } };
      noted(state, patch, JSON.stringify(draft) === JSON.stringify(current));
      return patch;
    });
  },

  rekeyEffect: (id, next) => {
    const { system, compendium } = get();
    if (next === id || system.effects[next] || bookHomeOf(compendium, next)) return;
    const rename = (all: Record<string, Effect>): Record<string, Effect> =>
      Object.fromEntries(Object.entries(all).map(([key, value]) => [key === id ? next : key, value]));
    if (system.effects[id]) {
      get().editSystem(draft => { draft.effects = rename(draft.effects); });
      return;
    }
    get().editCompendium(draft => {
      if (draft.effects?.[id]) draft.effects = rename(draft.effects);
      for (const record of draft.records ?? []) if (record.effects?.[id]) record.effects = rename(record.effects);
    });
  },

  removeEffect: id => {
    if (get().system.effects[id]) {
      get().editSystem(draft => {
        delete draft.effects[id];
        draft.grants = (draft.grants ?? []).filter(x => x !== id);
      });
      return;
    }
    get().editCompendium(draft => {
      if (draft.effects?.[id]) {
        delete draft.effects[id];
        if (!Object.keys(draft.effects).length) delete draft.effects;
      }
      for (const record of draft.records ?? []) {
        if (!record.effects?.[id]) continue;
        delete record.effects[id];
        if (!Object.keys(record.effects).length) delete record.effects;
      }
    });
  },

  editColumn: (table, key, edit) => set(state => {
    if (state.viewing) return {};
    const home = state.system.tables?.[table];
    const at = tableColumnsOf(state.system, home).findIndex(c => c.key === key);
    if (!home || at < 0) return {};
    const draft = structuredClone(tableColumnsOf(state.system, home)[at]!);
    inSystemTongue(state.system, () => edit(draft));
    const columns = [...tableColumnsOf(state.system, home)];
    columns[at] = draft;
    const patch = { system: { ...state.system, tables: { ...state.system.tables, [table]: { ...home, columns } } } };
    noted(state, patch, JSON.stringify(draft) === JSON.stringify(tableColumnsOf(state.system, home)[at]));
    return patch;
  }),

  editRules: edit => set(state => {
    if (state.viewing) return {};
    const { effects, ...rest } = state.system;
    const draft = { ...structuredClone(rest), effects } as System;
    inSystemTongue(draft, () => edit(draft));
    if (draft.effects !== effects) {
      throw new Error('editRules edits dictionaries and tables; effects are edited by editEffect');
    }
    const patch = { system: fresh(draft) };
    noted(state, patch);
    return patch;
  }),

  editCompendium: edit => set(state => {
    if (state.viewing) return {};
    const draft = structuredClone(state.compendium);
    inSystemTongue(state.system, () => edit(draft));
    const patch = { compendium: draft };
    noted(state, patch);
    return patch;
  }),

  editSheets: edit => set(state => {
    if (state.viewing) return {};
    const draft = structuredClone(state.sheets);
    inSystemTongue(state.system, () => edit(draft));
    return { sheets: draft };
  }),

  setOrigin: patch => set(state => ({ origin: { ...state.origin, ...patch } })),

  replaceWorld: world => {
    useLookup.getState().close();
    useHistory.getState().clear();
    set({ ...world, ...cleared(world.sheets), viewing: null });
  },

  viewWorld: (world, viewing, origin) => {
    useLookup.getState().close();
    useHistory.getState().clear();
    set({ ...world, ...cleared(world.sheets), viewing, origin });
  },
}), {
  name: 'vtt.world',
  storage: createJSONStorage(() => worldStorage),
  partialize: state => ({
    system: state.system,
    compendium: state.compendium,
    sheets: state.sheets,
    origin: state.origin,
    viewing: state.viewing,
  }),

  merge: (saved, current) => {
    if (saved == null) return current;
    const { origin, viewing, ...kept } = saved as { origin?: Origin; viewing?: Viewing | null } & Record<string, unknown>;
    const parsed = W.world.safeParse(kept);
    if (parsed.success) {
      return {
        ...current, ...parsed.data, ...(origin ? { origin } : {}),
        viewing: viewing && typeof viewing.id === 'string' && typeof viewing.title === 'string' ? { id: viewing.id, title: viewing.title } : null,
      };
    }

    const first = parsed.error.issues[0];
    restoreProblem = first
      ? `${first.path.join('.')}: ${first.message}`
      : t('constructor:restore.unknown');
    if (!keepCopy(saved)) restoreProblem += t('constructor:restore.noCopy');
    return current;
  },
}));

export function undoEdit(): boolean {
  if (useWorld.getState().viewing) return false;
  useFormulaBar.getState().flush();
  const { system, compendium } = useWorld.getState();
  const step = useHistory.getState().back({ system, compendium });
  if (!step) return false;
  useFormulaBar.getState().dismiss();
  useWorld.setState({ system: step.system, compendium: step.compendium });
  return true;
}

export function redoEdit(): boolean {
  if (useWorld.getState().viewing) return false;
  useFormulaBar.getState().flush();
  const { system, compendium } = useWorld.getState();
  const step = useHistory.getState().forward({ system, compendium });
  if (!step) return false;
  useFormulaBar.getState().dismiss();
  useWorld.setState({ system: step.system, compendium: step.compendium });
  return true;
}

export function useEditHistory(): { canUndo: boolean; canRedo: boolean } {
  const system = useWorld(s => s.system);
  const compendium = useWorld(s => s.compendium);
  const viewing = useWorld(s => s.viewing);
  const history = useHistory();
  if (viewing) return { canUndo: false, canRedo: false };
  const current = { system, compendium };
  return { canUndo: history.canBack(current), canRedo: history.canForward(current) };
}

export const brokenDraft = (): string | null => localStorage.getItem(BROKEN_KEY);

const STALE_KEY = 'vtt.world.stale';

const staleKept = (): boolean => {
  try { return localStorage.getItem(STALE_KEY) === '1' && localStorage.getItem(BROKEN_KEY) !== null; } catch { return false; }
};

export const forgetBrokenDraft = (): void => {
  localStorage.removeItem(BROKEN_KEY);
  localStorage.removeItem(STALE_KEY);
};

export const useStaleDraft = create<{ stale: boolean; set: (stale: boolean) => void }>()(set => ({
  stale: staleKept(),
  set: stale => {
    try { if (stale) localStorage.setItem(STALE_KEY, '1'); else localStorage.removeItem(STALE_KEY); } catch { set({ stale }); return; }
    set({ stale });
  },
}));

export function keepStaleDraft(saved: unknown): boolean {
  if (!keepCopy(saved)) return false;
  useStaleDraft.getState().set(true);
  return true;
}

const rawSetState = useWorld.setState;
useWorld.setState = ((patch: unknown, replace?: boolean) => {
  const resolved = typeof patch === 'function' ? (patch as (state: WorldState) => unknown)(useWorld.getState()) : patch;
  if (useWorld.getState().viewing && resolved && typeof resolved === 'object') {
    if (replace) return;
    const { system: _s, compendium: _c, sheets: _h, ...rest } = resolved as Partial<WorldState>;
    (rawSetState as (p: unknown, r?: boolean) => void)(rest, replace);
    return;
  }
  (rawSetState as (p: unknown, r?: boolean) => void)(resolved, replace);
}) as typeof useWorld.setState;

onOtherUser(() => {
  useWorld.getState().replaceWorld({ system: emptySystem(), compendium: { records: [] }, sheets: [] });
  useWorld.setState({ origin: { mode: 'system' } });
  useStaleDraft.getState().set(false);
});

export const takeRestoreProblem = (): string | null => {
  const problem = restoreProblem;
  restoreProblem = null;
  return problem;
};

export { latinOf };

export const slugOf = keyFrom;

export function freeId(taken: Iterable<string>, base: string): string {
  const used = new Set(taken);
  const slug = slugOf(base) || 'item';
  if (!used.has(slug)) return slug;
  for (let n = 2; ; n++) {
    const candidate = `${slug}_${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

export const randomTag = (): string => Math.random().toString(36).slice(2, 8);

export function useBook(): Compendium {
  const system = useWorld(s => s.system);
  const compendium = useWorld(s => s.compendium);
  return useMemo(() => withLibrary(system, compendium), [system, compendium]);
}

export function bookHomeOf(compendium: Compendium | null | undefined, id: string): Record<string, Effect> | null {
  if (compendium?.effects?.[id]) return compendium.effects;
  for (const record of compendium?.records ?? []) if (record.effects?.[id]) return record.effects;
  return null;
}
