import { create } from 'zustand';
import type { System, Compendium } from '@vtt/schema';

export interface Snap { system: System; compendium: Compendium }

export const GLUE_MS = 700;
export const LIMIT = 50;

const strings = (before: unknown, after: unknown, path: string, out: string[]): boolean => {
  if (typeof before === 'string' && typeof after === 'string') {
    if (before !== after) out.push(path);
    return out.length <= 1;
  }
  if (before === after) return true;
  if (before === null || after === null || typeof before !== 'object' || typeof after !== 'object') return false;
  if (Array.isArray(before) !== Array.isArray(after)) return false;
  const left = before as Record<string, unknown>;
  const right = after as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  for (const key of keys) {
    if (!(key in right) || !strings(left[key], right[key], `${path}/${key}`, out)) return false;
  }
  return true;
};

export const typedPath = (before: unknown, after: unknown): string | null => {
  const out: string[] = [];
  return strings(before, after, '', out) && out.length === 1 ? out[0]! : null;
};

const same = (a: Snap | undefined, b: Snap): boolean =>
  Boolean(a) && a!.system === b.system && a!.compendium === b.compendium;

interface HistoryState {
  states: Snap[];
  at: number;
  last: { at: number; path: string } | null;
  record: (before: Snap, after: Snap, now: number) => void;
  back: (current: Snap) => Snap | null;
  forward: (current: Snap) => Snap | null;
  canBack: (current: Snap) => boolean;
  canForward: (current: Snap) => boolean;
  clear: () => void;
}

const settled = (state: HistoryState, current: Snap): { states: Snap[]; at: number } => {
  if (same(state.states[state.at], current)) return { states: state.states, at: state.at };
  const states = [...state.states.slice(0, state.at + 1), current];
  return { states, at: states.length - 1 };
};

const trimmed = (states: Snap[], at: number): { states: Snap[]; at: number } => {
  const extra = Math.max(0, states.length - 1 - LIMIT);
  return extra ? { states: states.slice(extra), at: at - extra } : { states, at };
};

export const useHistory = create<HistoryState>()((set, get) => ({
  states: [],
  at: 0,
  last: null,
  record: (before, after, now) => {
    const state = get();
    const path = typedPath(before.system, after.system) ?? '';
    const typing = path !== '' && before.compendium === after.compendium;
    const known = same(state.states[state.at], before);
    if (typing && known && state.at > 0 && state.last && state.last.path === path && now - state.last.at < GLUE_MS) {
      const states = state.states.slice();
      states[state.at] = after;
      set({ states, last: { at: now, path } });
      return;
    }
    const base = known ? state.states.slice(0, state.at + 1) : [...state.states.slice(0, state.at + 1), before];
    base.push(after);
    set({ ...trimmed(base, base.length - 1), last: typing ? { at: now, path } : null });
  },
  back: current => {
    const base = settled(get(), current);
    if (base.at === 0) return null;
    set({ states: base.states, at: base.at - 1, last: null });
    return base.states[base.at - 1]!;
  },
  forward: current => {
    const base = settled(get(), current);
    if (base.at >= base.states.length - 1) return null;
    set({ states: base.states, at: base.at + 1, last: null });
    return base.states[base.at + 1]!;
  },
  canBack: current => {
    const { states, at } = get();
    if (!states.length) return false;
    return same(states[at], current) ? at > 0 : true;
  },
  canForward: current => {
    const { states, at } = get();
    return same(states[at], current) && at < states.length - 1;
  },
  clear: () => set({ states: [], at: 0, last: null }),
}));
