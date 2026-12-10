import type { SheetNames } from '../ui/formula-chips.tsx';
import { create } from 'zustand';
import type { ReactNode } from 'react';
import type { System } from '@vtt/schema';
import { choiceMiss } from '../ui/formula-values.ts';
import { tablesOf } from '../ui/formula-words.ts';

export interface BarApi {
  write: (text: string) => void;
  dismiss: () => void;
}

export interface BarOption {
  group: string;
  label: string;
  name?: string;
  onPick: (insert: (piece: string) => string, bar: BarApi) => void;
}

export interface FormulaTarget {
  id: string;
  where: string;
  table?: string;
  value: string;
  system: System;
  names?: Record<string, ReactNode>;
  extraNames?: Map<string, string>;
  meanings?: Map<string, string>;
  badges?: Map<string, string>;
  sheets?: SheetNames;
  whole?: boolean;
  placeholder?: string;
  options?: BarOption[];
  onChange?: (text: string) => void;
  onCommit?: (text: string) => void;
  onCancel?: () => void;
}

type Opened = FormulaTarget & { initial: string; final?: string };

let busy = 0;

const quiet = (run: () => void): void => {
  busy++;
  try { run(); } finally { busy--; }
};

const settle = (target: Opened | null) => {
  if (!target) return;
  const value = target.final ?? target.value;
  if (value === target.initial) return;
  quiet(() => {
    target.onChange?.(value);
    target.onCommit?.(value);
  });
};

const missing = (target: Opened | null): boolean =>
  Boolean(target && choiceMiss(target.system, target.final ?? target.value, tablesOf(target.extraNames)));

export interface FormulaBarState {
  target: Opened | null;
  hosts: number;
  refused: boolean;
  open: (target: FormulaTarget) => void;
  write: (text: string) => void;
  settleAs: (text: string) => void;
  commit: () => boolean;
  flush: () => void;
  cancel: () => void;
  dismiss: () => void;
  host: () => () => void;
}

export const useFormulaBar = create<FormulaBarState>()((set, get) => ({
  target: null,
  hosts: 0,
  refused: false,
  open: target => {
    const previous = get().target;
    if (previous?.id === target.id) return;
    if (missing(previous)) { set({ refused: true }); return; }
    set({ target: { ...target, initial: target.value }, refused: false });
    settle(previous);
  },
  write: text => {
    const target = get().target;
    if (!target) return;
    const { final: _final, ...rest } = target;
    set({ target: { ...rest, value: text }, refused: false });
  },
  settleAs: text => {
    const target = get().target;
    if (target) set({ target: { ...target, final: text } });
  },
  commit: () => {
    const target = get().target;
    if (missing(target)) { set({ refused: true }); return false; }
    set({ target: null, refused: false });
    settle(target);
    return true;
  },
  flush: () => {
    if (busy) return;
    get().commit();
  },
  cancel: () => {
    const target = get().target;
    set({ target: null, refused: false });
    quiet(() => target?.onCancel?.());
  },
  dismiss: () => set({ target: null, refused: false }),
  host: () => {
    set(state => ({ hosts: state.hosts + 1 }));
    return () => set(state => ({ hosts: state.hosts - 1, target: state.hosts <= 1 ? null : state.target }));
  },
}));
