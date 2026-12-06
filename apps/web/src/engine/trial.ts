import { useMemo } from 'react';
import { create } from 'zustand';
import { trial, trialPlan, drawTrial, trialSheets, trialSteps } from '@vtt/engine';
import type { TrialPlan, TrialValues, TrialStepSaid } from '@vtt/engine';
import type { System, Compendium, Sheet } from '@vtt/schema';
import { mannequinsOf } from './dry-run.ts';
import type { DiceMode } from './dry-run.ts';

export interface TrialState { seed: number; dice: DiceMode; kept: TrialValues; hidden: boolean }

const FRESH: TrialState = { seed: 1, dice: 'random', kept: {}, hidden: false };

interface TrialStore {
  of: Record<string, TrialState>;
  again: (effectId: string) => void;
  keep: (effectId: string, key: string, value: unknown) => void;
  free: (effectId: string, key: string) => void;
  setDice: (effectId: string, dice: DiceMode) => void;
  setHidden: (effectId: string, hidden: boolean) => void;
}

const patch = (of: Record<string, TrialState>, effectId: string, change: (state: TrialState) => Partial<TrialState>): Record<string, TrialState> => {
  const now = of[effectId] ?? FRESH;
  return { ...of, [effectId]: { ...now, ...change(now) } };
};

export const useTrialStore = create<TrialStore>()(set => ({
  of: {},
  again: effectId => set(state => ({ of: patch(state.of, effectId, now => ({ seed: now.seed + 1 })) })),
  keep: (effectId, key, value) => set(state => ({ of: patch(state.of, effectId, now => ({ kept: { ...now.kept, [key]: value } })) })),
  free: (effectId, key) => set(state => ({
    of: patch(state.of, effectId, now => {
      const kept = { ...now.kept };
      delete kept[key];
      return { kept };
    }),
  })),
  setDice: (effectId, dice) => set(state => ({ of: patch(state.of, effectId, () => ({ dice })) })),
  setHidden: (effectId, hidden) => set(state => ({ of: patch(state.of, effectId, () => ({ hidden })) })),
}));

export const seeded = (start: number): (() => number) => {
  let seed = (start * 2654435761) >>> 0;
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), seed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
};

export type TrialReport = ReturnType<typeof trial>['reports'][number];

export interface TrialChange { tag: string; from: unknown; to: unknown }

export interface TrialOutcome {
  plan: TrialPlan;
  values: TrialValues;
  sheets: { actor: Sheet; target: Sheet };
  steps: TrialStepSaid[];
  changes: { actor: TrialChange[]; target: TrialChange[] };
  lines: string[];
  reports: TrialReport[];
  trouble: string | null;
}

const TRIES = 8;

export function trialOutcome(
  system: System, compendium: Compendium | undefined, samples: readonly Sheet[], effectId: string, state: TrialState,
): TrialOutcome {
  const out = trialOnce(system, compendium, samples, effectId, state, state.seed);
  for (let at = 1; out.trouble && at < TRIES && Object.keys(out.values).some(key => !(key in state.kept)); at += 1) {
    const next = trialOnce(system, compendium, samples, effectId, state, state.seed + at * 104729);
    if (!next.trouble) return next;
  }
  return out;
}

function trialOnce(
  system: System, compendium: Compendium | undefined, samples: readonly Sheet[], effectId: string, state: TrialState, seed: number,
): TrialOutcome {
  const [a, b] = mannequinsOf(system) as [Sheet, Sheet];
  let plan: TrialPlan = { fields: [], inputs: [] };
  let values: TrialValues = {};
  let put = { from: a, to: b, args: {} as Record<string, unknown> };
  const empty = { actor: [] as TrialChange[], target: [] as TrialChange[] };
  try {
    plan = trialPlan(system as never, compendium as never, samples as never, effectId);
    values = drawTrial(plan, seeded(seed), state.kept);
    put = trialSheets(plan, values, a as never, b as never) as unknown as typeof put;
    const out = trial({
      system: system as never, compendium: compendium as never, effectId, from: put.from as never, to: put.to as never,
      args: put.args, dice: state.dice, random: seeded(seed * 7919 + 1),
    });
    const changes = { actor: [] as TrialChange[], target: [] as TrialChange[] };
    for (const entry of out.reports) {
      for (const change of (entry.report.changes ?? []) as (TrialChange & { sheetId?: string })[]) {
        const id = change.sheetId ?? entry.toId;
        const side = id === put.from.id ? changes.actor : id === put.to.id ? changes.target : null;
        side?.push({ tag: change.tag, from: change.from, to: change.to });
      }
    }
    return {
      plan, values, sheets: { actor: put.from, target: put.to }, steps: trialSteps(system as never, compendium as never, effectId, out),
      changes, lines: out.lines, reports: out.reports, trouble: null,
    };
  } catch (err) {
    return { plan, values, sheets: { actor: put.from, target: put.to }, steps: [], changes: empty, lines: [], reports: [], trouble: (err as Error).message };
  }
}

export function useTrial(system: System, compendium: Compendium | undefined, samples: readonly Sheet[], effectId: string): TrialOutcome & { state: TrialState } {
  const state = useTrialStore(store => store.of[effectId]) ?? FRESH;
  const outcome = useMemo(() => trialOutcome(system, compendium, samples, effectId, state), [system, compendium, samples, effectId, state]);
  return { ...outcome, state };
}
