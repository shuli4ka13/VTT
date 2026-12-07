import { compile } from '../formula/index.ts';
import { calc } from '../engine/calc.ts';
import { fieldsOf } from '../model/sheet-columns.ts';
import { rolesOf } from '../model/buttons.ts';
import { exprsOf } from '../model/variants.ts';
import { listOf } from '../model/lists.ts';
import { bookView } from '../model/book-view.ts';
import { inSystemTongue } from '../model/localize.ts';
import { describeParts } from './describe.ts';
import { tr } from '../words/tongue.ts';
import { mannequin, sampleArg } from './trial.ts';
import type { TrialResult } from './trial.ts';
import type { System, Compendium, Sheet, Effect, Field, Param, Step } from '../model/types.ts';

export type TrialRole = 'actor' | 'target';

export interface TrialField { key: string; role: TrialRole; tag: string; label: string; low: number; high: number; value: number }

export interface TrialInput {
  key: string;
  label: string;
  kind: string;
  value: unknown;
  low?: number | { tag: string; value?: number };
  high?: number | { tag: string; value?: number };
  options?: { value: unknown; label: string }[];
}

export interface TrialPlan { fields: TrialField[]; inputs: TrialInput[] }

export type TrialValues = Record<string, unknown>;

export interface TrialStepSaid { part: 'cost' | 'steps'; index: number; sheetId: string; text: string; skipped?: true }

const BARE = /^@([\p{L}\p{N}_]+(?:\.[\p{L}\p{N}_]+)*)$/u;

const depsOf = (source: string): readonly string[] => {
  try { return compile(source).deps; } catch { return []; }
};

const bareOf = (value: unknown): string | null => {
  const source = value && typeof value === 'object' ? (value as { expr?: unknown }).expr : value;
  return typeof source === 'string' ? (BARE.exec(source.trim())?.[1] ?? null) : null;
};

function readsOf(system: System, effectId: string, roles: Map<string, TrialRole>, out: Map<string, TrialRole>, seen: Set<string>): void {
  const effect: Effect | undefined = system.effects?.[effectId];
  if (!effect) return;
  const mark = `${effectId}|${[...roles].map(pair => pair.join('=')).join(',')}`;
  if (seen.has(mark)) return;
  seen.add(mark);
  const own = rolesOf(effect);
  const acting = own.actor ? roles.get(own.actor) : undefined;
  const aimed = own.targets ? roles.get(own.targets) ?? roles.get((effect.params ?? []).find(param => param.key === own.targets)?.item?.key ?? '') : undefined;
  const bounds = new Set(exprsOf((effect.params ?? []).map(param => [param.min, param.max])));
  for (const source of exprsOf([effect.steps, effect.cost, effect.returns, effect.params])) {
    for (const dep of depsOf(source)) {
      const dot = dep.indexOf('.');
      if (dot < 0) {
        if (acting && bounds.has(source) && !out.has(`${acting}:${dep}`)) out.set(`${acting}:${dep}`, acting);
        continue;
      }
      const role = roles.get(dep.slice(0, dot));
      const tag = dep.slice(dot + 1);
      if (role && !out.has(`${role}:${tag}`)) out.set(`${role}:${tag}`, role);
    }
  }
  for (const step of [...(effect.cost ?? []), ...(effect.steps ?? [])] as (Step & { effect?: unknown; args?: Record<string, unknown> })[]) {
    if (step.type !== 'emit' || typeof step.effect !== 'string') continue;
    const callee = system.effects?.[step.effect];
    const passed = new Map<string, TrialRole>();
    for (const param of callee?.params ?? []) {
      if (param.kind !== 'sheet') continue;
      const given = step.args?.[param.key];
      const name = bareOf(given);
      const role = name ? roles.get(name)
        : given !== undefined ? undefined
          : param.role === 'actor' ? acting
            : param.role === 'target' ? aimed
              : roles.get(param.key);
      if (!role) continue;
      passed.set(param.key, role);
      if (param.item?.key) passed.set(param.item.key, role);
    }
    readsOf(system, step.effect, passed, out, seen);
  }
}

function leavesOf(fields: ReadonlyMap<string, Field>, tag: string, out: Set<string>, seen: Set<string>): void {
  if (seen.has(tag)) return;
  seen.add(tag);
  const field = fields.get(tag);
  if (!field || field.lives) return;
  if (field.value.kind === 'stored') {
    if (field.value.type === 'number') out.add(tag);
    return;
  }
  for (const dep of depsOf(field.value.expr)) if (fields.has(dep)) leavesOf(fields, dep, out, seen);
}

export function effectReads(system: System, effectId: string): { role: TrialRole; tag: string }[] {
  const effect = system.effects?.[effectId];
  if (!effect) return [];
  const { actor, targets } = rolesOf(effect);
  const roles = new Map<string, TrialRole>();
  if (actor) roles.set(actor, 'actor');
  if (targets) {
    roles.set(targets, 'target');
    const item = (effect.params ?? []).find(param => param.key === targets)?.item?.key;
    if (item) roles.set(item, 'target');
  }
  const read = new Map<string, TrialRole>();
  readsOf(system, effectId, roles, read, new Set());
  const fields = new Map(fieldsOf(system).map(field => [field.tag, field] as const));
  const out: { role: TrialRole; tag: string }[] = [];
  for (const role of ['actor', 'target'] as const) {
    const leaves = new Set<string>();
    for (const [key, at] of read) if (at === role) leavesOf(fields, key.slice(role.length + 1), leaves, new Set());
    for (const tag of leaves) out.push({ role, tag });
  }
  return out;
}

const literal = (value: unknown): number | undefined => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return undefined;
};

const sheetBound = (system: System, samples: readonly Sheet[], value: unknown, pick: (values: number[]) => number): number | undefined => {
  const plain = literal(value);
  if (plain !== undefined) return plain;
  const tag = bareOf(value);
  if (!tag) return undefined;
  const found = samples.flatMap(sheet => {
    try {
      const got = calc(system, sheet, tag);
      return typeof got === 'number' ? [got] : [];
    } catch { return []; }
  });
  return found.length ? pick(found) : undefined;
};

function spreadOf(system: System, field: Field, samples: readonly Sheet[], bounds: readonly Sheet[]): { low: number; high: number; value: number } {
  const stored = field.value.kind === 'stored' ? field.value : null;
  const fallback = typeof stored?.default === 'number' ? stored.default : 0;
  const seen = samples.map(sheet => (sheet.values ?? {})[field.tag]).filter((value): value is number => typeof value === 'number');
  const value = seen[0] ?? fallback;
  let low = Math.min(0, 2 * value);
  let high = Math.max(0, 2 * value);
  if (new Set(seen).size > 1) {
    low = Math.min(...seen);
    high = Math.max(...seen);
  }
  const floor = sheetBound(system, bounds, stored?.min, found => Math.min(...found));
  const ceil = sheetBound(system, bounds, stored?.max, found => Math.max(...found));
  if (floor !== undefined) low = Math.max(low, floor);
  if (ceil !== undefined) high = Math.min(high, ceil);
  return { low, high: Math.max(low, high), value };
}

const boundOf = (system: System, bounds: readonly Sheet[], value: unknown, pick: (values: number[]) => number): number | { tag: string; value?: number } | undefined => {
  const plain = literal(value);
  if (plain !== undefined) return plain;
  const name = bareOf(value);
  if (!name) return undefined;
  const seen = sheetBound(system, bounds, value, pick);
  return { tag: name, ...(seen === undefined ? {} : { value: seen }) };
};

function inputOf(system: System, bounds: readonly Sheet[], effect: Effect, param: Param): TrialInput | null {
  if (param.kind === 'sheet' || param.kind === 'field' || param.kind === 'effect' || param.kind === 'record') return null;
  const label = param.label ?? param.key;
  const value = param.default !== undefined ? param.default : sampleArg(param.kind, system, effect, param.key, param.from as string | undefined);
  const base = { key: param.key, label, kind: String(param.kind ?? 'number'), value };
  const list = listOf(system, param.from as string | undefined);
  if (list?.length && !param.many) return { ...base, options: list.map(row => ({ value: row.value, label: String(row.label ?? row.value) })) };
  if (param.kind === 'boolean') return { ...base, options: [{ value: true, label: tr`да` }, { value: false, label: tr`нет` }] };
  if (param.kind !== 'number') return base;
  const low = boundOf(system, bounds, param.min, found => Math.min(...found));
  const high = boundOf(system, bounds, param.max, found => Math.max(...found));
  const plain = literal(value) ?? 0;
  return { ...base, low: low ?? Math.min(0, 2 * plain), high: high ?? Math.max(0, 2 * plain) };
}

export function trialPlan(raw: System, compendium: Compendium | undefined, samples: readonly Sheet[], effectId: string): TrialPlan {
  return inSystemTongue(raw, () => {
    const system = bookView(raw, compendium);
    const effect = system.effects?.[effectId];
    if (!effect) return { fields: [], inputs: [] };
    const all = new Map(fieldsOf(system).map(field => [field.tag, field] as const));
    const bounds = samples.length ? samples : [mannequin(system, 'proba', '')];
    const fields = effectReads(system, effectId).flatMap(({ role, tag }) => {
      const field = all.get(tag);
      return field ? [{ key: `${role}:${tag}`, role, tag, label: field.label, ...spreadOf(system, field, samples, bounds) }] : [];
    });
    const inputs = (effect.params ?? []).flatMap(param => {
      const input = inputOf(system, bounds, effect, param);
      return input ? [input] : [];
    });
    return { fields, inputs };
  });
}

const within = (low: number, high: number, random: () => number): number => {
  const floor = Math.ceil(low);
  const ceil = Math.floor(high);
  return ceil < floor ? ceil : floor + Math.floor(random() * (ceil - floor + 1));
};

export function drawTrial(plan: TrialPlan, random: () => number, kept: TrialValues = {}): TrialValues {
  const out: TrialValues = {};
  for (const field of plan.fields) out[field.key] = field.key in kept ? kept[field.key] : within(field.low, field.high, random);
  const bound = (value: TrialInput['low']): number | undefined => {
    if (value === undefined || typeof value === 'number') return value;
    const drawn = out[`actor:${value.tag}`];
    if (typeof drawn === 'number') return drawn;
    return value.value ?? plan.fields.find(field => field.key === `actor:${value.tag}`)?.value;
  };
  for (const input of plan.inputs) {
    if (input.key in kept) out[input.key] = kept[input.key];
    else if (input.options?.length) out[input.key] = input.options[Math.floor(random() * input.options.length)]!.value;
    else if (input.kind === 'number') {
      const low = bound(input.low) ?? 0;
      out[input.key] = within(low, bound(input.high) ?? low, random);
    } else out[input.key] = input.value;
  }
  return out;
}

export function trialSheets(plan: TrialPlan, values: TrialValues, from: Sheet, to: Sheet): { from: Sheet; to: Sheet; args: Record<string, unknown> } {
  const put = (sheet: Sheet, role: TrialRole): Sheet => {
    const own = Object.fromEntries(plan.fields.filter(field => field.role === role && field.key in values).map(field => [field.tag, values[field.key]]));
    return { ...sheet, values: { ...(sheet.values ?? {}), ...own } as Sheet['values'] };
  };
  const args = Object.fromEntries(plan.inputs.filter(input => input.key in values).map(input => [input.key, values[input.key]]));
  return { from: put(from, 'actor'), to: put(to, 'target'), args };
}

export function trialSteps(raw: System, compendium: Compendium | undefined, effectId: string, result: TrialResult): TrialStepSaid[] {
  return inSystemTongue(raw, () => {
    const system = bookView(raw, compendium);
    const effect = system.effects?.[effectId];
    if (!effect) return [];
    const out: TrialStepSaid[] = [];
    for (const entry of result.reports) {
      if (entry.report.effect !== effectId || entry.report.reply || entry.report.kind === 'moment') continue;
      const part = entry.report.kind === 'cost' ? 'cost' : 'steps';
      const chain = (part === 'cost' ? effect.cost : effect.steps) ?? [];
      let last = -1;
      for (const { trace, text } of describeParts(entry, system, result.sheets, compendium).steps) {
        if (!trace.within) last = chain.findIndex((step, index) => String(step.id ?? index) === String(trace.step));
        if (last >= 0 && !trace.within && trace.skipped) out.push({ part, index: last, sheetId: entry.toId, text: '', skipped: true });
        else if (last >= 0 && (text || !trace.within)) out.push({ part, index: last, sheetId: entry.toId, text });
      }
    }
    return out;
  });
}
