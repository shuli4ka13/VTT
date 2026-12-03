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

const fresh = (system: System): System => { forgetFields(system); return system; };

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

export type ConstructorTab = 'sheet' | 'dictionaries' | 'effects' | 'records';

export interface WorldState {
  system: System;
  compendium: Compendium;
  sheets: Sheet[];
  origin: Origin;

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
  editColumn: (table: string, key: string, edit: (draft: Column) => void) => void;
  editRules: (edit: (draft: System) => void) => void;
  editCompendium: (edit: (draft: Compendium) => void) => void;
  editSheets: (edit: (draft: Sheet[]) => void) => void;

  replaceWorld: (world: { system: System; compendium: Compendium; sheets: Sheet[] }) => void;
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

let restoreProblem: string | null = null;

const worldStorage = lazyStorage(() => localStorage);

export const useWorld = create<WorldState>()(persist(set => ({
  system: emptySystem(),
  compendium: { records: [] },
  sheets: [],
  origin: { mode: 'system' },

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
    const draft = structuredClone(state.system);
    inSystemTongue(draft, () => edit(draft));
    tidyLayout(draft);
    return { system: fresh(draft) };
  }),

  editEffect: (id, edit) => {
    useFormulaBar.getState().flush();
    set(state => {
      const current = state.system.effects[id];
      if (!current) return {};
      const draft = structuredClone(current);
      inSystemTongue(state.system, () => edit(draft));
      return { system: { ...state.system, effects: { ...state.system.effects, [id]: draft } } };
    });
  },

  editColumn: (table, key, edit) => set(state => {
    const home = state.system.tables?.[table];
    const at = tableColumnsOf(state.system, home).findIndex(c => c.key === key);
    if (!home || at < 0) return {};
    const draft = structuredClone(tableColumnsOf(state.system, home)[at]!);
    inSystemTongue(state.system, () => edit(draft));
    const columns = [...tableColumnsOf(state.system, home)];
    columns[at] = draft;
    return { system: { ...state.system, tables: { ...state.system.tables, [table]: { ...home, columns } } } };
  }),

  editRules: edit => set(state => {
    const { effects, ...rest } = state.system;
    const draft = { ...structuredClone(rest), effects } as System;
    inSystemTongue(draft, () => edit(draft));
    if (draft.effects !== effects) {
      throw new Error('editRules edits dictionaries and tables; effects are edited by editEffect');
    }
    return { system: fresh(draft) };
  }),

  editCompendium: edit => set(state => {
    const draft = structuredClone(state.compendium);
    inSystemTongue(state.system, () => edit(draft));
    return { compendium: draft };
  }),

  editSheets: edit => set(state => {
    const draft = structuredClone(state.sheets);
    inSystemTongue(state.system, () => edit(draft));
    return { sheets: draft };
  }),

  setOrigin: patch => set(state => ({ origin: { ...state.origin, ...patch } })),

  replaceWorld: world => {
    useLookup.getState().close();
    set({
      ...world,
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
      activeSheetId: world.sheets[0]?.id ?? null,
    });
  },
}), {
  name: 'vtt.world',
  storage: createJSONStorage(() => worldStorage),
  partialize: state => ({
    system: state.system,
    compendium: state.compendium,
    sheets: state.sheets,
    origin: state.origin,
  }),

  merge: (saved, current) => {
    if (saved == null) return current;
    const { origin, ...kept } = saved as { origin?: Origin } & Record<string, unknown>;
    const parsed = W.world.safeParse(kept);
    if (parsed.success) return { ...current, ...parsed.data, ...(origin ? { origin } : {}) };

    const first = parsed.error.issues[0];
    restoreProblem = first
      ? `${first.path.join('.')}: ${first.message}`
      : t('constructor:restore.unknown');
    try { localStorage.setItem(BROKEN_KEY, JSON.stringify(saved)); } catch { restoreProblem += t('constructor:restore.noCopy'); }
    return current;
  },
}));

export const brokenDraft = (): string | null => localStorage.getItem(BROKEN_KEY);

export const forgetBrokenDraft = (): void => { localStorage.removeItem(BROKEN_KEY); };

export const useStaleDraft = create<{ stale: boolean; set: (stale: boolean) => void }>()(set => ({
  stale: false,
  set: stale => set({ stale }),
}));

export function keepStaleDraft(saved: unknown): boolean {
  try { localStorage.setItem(BROKEN_KEY, JSON.stringify(saved)); } catch { return false; }
  useStaleDraft.getState().set(true);
  return true;
}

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
