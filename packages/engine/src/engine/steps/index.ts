import { EngineError } from '../errors.ts';
import * as roll from './roll.ts';
import * as check from './check.ts';
import * as apply from './apply.ts';
import * as status from './status.ts';
import * as emit from './emit.ts';
import * as table from './table.ts';
import * as each from './each.ts';
import * as ask from './ask.ts';
import * as rollAdd from './roll-add.ts';
import * as rollReroll from './roll-reroll.ts';
import * as rollPlus from './roll-plus.ts';
import * as rollBump from './roll-bump.ts';
import * as show from './show.ts';
import { branch, orElse, end, stop } from './flow.ts';
import type { Step, System, Die, StoredValue } from '../../model/types.ts';
import type { EmittedEvent, NestedRun } from '../rule.ts';
import type { Pass } from '../calc.ts';
import type { Roll, RollResult, Spec } from '../../core/dice.ts';
import type { Thrown } from '../../core/roll.ts';
import type { Faced } from '../../core/against.ts';
import type { Check, FieldThrow } from '../check.ts';
import { tr } from '../../words/tongue.ts';
import type { Unknown } from '../../formula/index.ts';
import type { Would, Show } from '../../core/log.ts';
import { STEP_WORDS } from '../../words/steps.ts';
import type { StepWords } from '../../words/steps.ts';

export type StepData = Step & Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface StepContext {
  system: System;
  owner: string;
  label: string;
  die: Die;
  here: Pass;
  value(ref: unknown): unknown;
  known(ref: unknown): boolean;
  number(ref: unknown, what: string): number;
  optional(ref: unknown, what: string): number | null;
  holds(guard: unknown): boolean;
  truth(guard: unknown): boolean | Unknown;
  absent(ref: unknown): boolean;
  land(would: Would): void;
  show(one: Show): void;
  verdict(stepId: string, total: number): boolean | Unknown;
  said(stepId: string): { yes: string; no: string };
  fork(outcomes: readonly { id: string; label: string }[]): string | null;
  sheet(ref: unknown, what: string): string | null;
  numberOn(sheetId: string, ref: unknown, what: string): number;
  field(ref: unknown): FieldRef;
  view(sheetId: string): Pass;
  rolled(name: string): Record<string, unknown> | null;
  roll(spec: Spec, tags: string[], by: string | null, against: string | null, bonus?: { ref: unknown; value: number }, values?: Record<string, unknown>): Thrown;
  fieldRoll(sheetId: string, check: Check, extra: { shift: number; tags: readonly string[]; against: string | null; versus?: number | null }): FieldThrow;
  ahead?(): string | null;
  faced?(name: string, other: unknown): Faced | null;
  read(sheetId: string, tag: string): unknown;
  write(sheetId: string, tag: string, value: StoredValue): void;
  attach(sheetId: string, effectId: string, args: Record<string, StoredValue>, unbound?: boolean): void;
  detach(sheetId: string, effectId: string, pick?: { where?: unknown; one?: boolean }): void;
  edited(call: string, param: string, base: number, tags: string[], args: Record<string, unknown>): number;
  call(event: string, args: Record<string, unknown>, payload: EmittedEvent): NestedRun;
  question(sheetId: string | null, label: string, offers: readonly { id: string; label: string }[]): string | null;
  seenRoll?: { value: Roll; bonus?: number };
  inCost?: boolean;
  using(die: Die): StepContext;
  naming(extra: Record<string, unknown>): StepContext;
}

export interface FieldRef {
  sheet: string;
  tag: string;
}

export interface StepResult {
  value?: unknown;
  trace: Record<string, unknown>;
  break?: { reason: string; note?: string; soft?: boolean } | null;
  roll?: RollResult;
}

export interface StepModule {
  type: string;
  label?: string;

  slots?: unknown;
  outputs?: unknown;

  finish(step: StepData, ctx: StepContext): StepResult;
  lint?: (...args: never[]) => unknown;
  problems?: (step: StepData) => string | null;
  traceLine?: (...args: never[]) => unknown;

  reasonWord?: (reason: string) => string | null;

  mayBreak?: boolean;

  lazy?: (step: StepData) => boolean;

  loops?: boolean;
  asks?: boolean;

  splits?: (step: StepData) => boolean;

  rows?: (step: StepData) => { table: string; as: string } | null;

  compares?: (step: StepData) => { value: unknown; versus: unknown } | null;

  calls?: (step: StepData) => string | null;

  idle?: (trace: Record<string, unknown>, system: System) => boolean;

  slotNames?: (step: StepData, slot: string, system: System) => readonly string[];

  slotRefers?: (step: StepData, slot: string) => string | null;

  thrownBy?: (step: StepData) => unknown;

  stage?: (step: StepData) => string;
  halts?: (step: StepData, inCost: boolean) => { kind: 'ask' | 'stop'; note: unknown };
  writes?: string;
  dice?: (step: StepData) => boolean;

  flow?: 'open' | 'alt' | 'close';

  seen?: boolean;
  [k: string]: unknown;
}

export function breakReasonWord(type: string, reason: string): string {
  const mod = registry.get(type);
  return mod?.reasonWord?.(reason) ?? reason;
}

export const registry = new Map<string, StepModule>();

export function registerStepType(mod: StepModule): StepModule {
  for (const part of ['type', 'finish']) {
    if (!mod || (mod as Record<string, unknown>)[part] === undefined) {
      throw new EngineError(
        tr`тип шага «${mod && mod.type ? mod.type : '?'}» не годится в реестр: не хватает «${part}»`);
    }
  }
  const words = (STEP_WORDS as Record<string, StepWords | undefined>)[mod.type];
  const entry: StepModule = words
    ? Object.defineProperties({ ...mod }, {
      label: { get: () => words.label, enumerable: true },
      hint: { get: () => words.hint, enumerable: true },
    })
    : mod;
  registry.set(mod.type, entry);
  return entry;
}

for (const mod of [roll, check, apply, status, emit, table, each, ask, rollAdd, rollReroll, rollPlus, rollBump, show]) {
  registerStepType(mod as unknown as StepModule);
}
for (const mod of [branch, orElse, end, stop]) registerStepType(mod);

export function stepModule(type: string): StepModule {
  const mod = registry.get(type);
  if (!mod) {
    throw new EngineError(
      tr`неизвестный тип шага «${type}» — реестр знает: ${[...registry.keys()].join(', ')}`);
  }
  return mod;
}

export const loopsAt = (step: { type?: string }): boolean => Boolean(registry.get(String(step.type))?.loops);

export const splitsTargets = (step: { type?: string }): boolean =>
  Boolean(registry.get(String(step.type))?.splits?.(step as StepData));

export const rowsLoop = (step: { type?: string }): { table: string; as: string } | null =>
  registry.get(String(step.type))?.rows?.(step as StepData) ?? null;
