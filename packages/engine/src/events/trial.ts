import type { Inputs } from '../model/asks.ts';
import { deskOf, hasDesk, blankDesk } from './desk.ts';
import { act, payOnly, stage } from '../core/act.ts';
import { emptyJournal } from '../core/external.ts';
import type { Report } from '../core/log.ts';
import { isPipeline } from '../engine/effects.ts';
import { EngineError, ActRefused } from '../engine/errors.ts';
import { registry } from '../engine/steps/index.ts';
import { listOf } from '../model/lists.ts';
import { fieldsOf } from '../model/sheet-columns.ts';
import { isUnder } from '../model/owned.ts';
import { freshSheet } from '../model/fresh.ts';
import type { System, Compendium, Sheet, Die, Effect, WornEffect } from '../model/types.ts';
import type { Clock } from '../engine/clock.ts';
import { tr, live } from '../words/tongue.ts';
import { compile } from '../formula/index.ts';
import type { Node } from '../formula/index.ts';
import { contractsOf, heardNames, listenerOf, HOLDER } from '../model/references.ts';
import { namesAt } from '../model/names-at.ts';
import { inSystemTongue } from '../model/localize.ts';
import { HOOK_WORDS } from './lifecycle.ts';
import type { Turn } from './lifecycle.ts';
import { columnsOf } from '../model/tables.ts';
import { bookView } from '../model/book-view.ts';

export type DiceMode = 'min' | 'avg' | 'max' | 'random';

export const DICE_MODES: Record<DiceMode, { label: string; hint: string }> = live({
  min: { label: 'минимум', hint: 'на каждой кости единица' },
  avg: { label: 'среднее', hint: 'на каждой кости середина, округлённая вверх' },
  max: { label: 'максимум', hint: 'на каждой кости старшая грань' },
  random: { label: 'случайно', hint: 'как за столом' },
});

export function dieOf(mode: DiceMode, random?: () => number): Die {
  if (mode === 'min') return () => 1;
  if (mode === 'max') return sides => sides;
  if (mode === 'avg') return sides => Math.ceil((sides + 1) / 2);
  if (!random) throw new EngineError(tr`проба «случайно»: источник случайности не передан — движок сам костей не выдумывает`);
  return sides => 1 + Math.floor(random() * sides);
}

export function sampleArg(
  kind: string | undefined, system: System, effect?: Effect, key?: string, from?: string,
): unknown {
  const list = listOf(system, from);
  if (list?.length) return list[0]!.value;
  if (kind === 'dice') return '1d6';
  if (kind === 'number') return 1;
  if (kind === 'text') return tr`проба`;
  if (kind === 'effect') return Object.keys(system.effects)[0] ?? '';
  if (kind === 'choice' && effect && key) return firstChoice(effect, key) ?? '';
  return '';
}

const sampleCell = (system: System, sheet: string): unknown => {
  const field = fieldsOf(system).find(one => !one.lives && !one.cell && one.value.kind === 'stored' && one.value.type === 'number' && typeof one.value.default === 'number');
  return field ? { sheet, tag: field.tag } : '';
};

function firstChoice(effect: Effect, key: string): string | null {
  for (const step of effect.steps ?? []) {
    const slots = (registry.get(step.type)?.slots ?? []) as { key: string; options?: readonly string[] }[];
    for (const slot of slots) {
      const value = (step as Record<string, unknown>)[slot.key];
      if (value && typeof value === 'object' && String((value as { expr?: unknown }).expr ?? '').trim() === `@${key}` && slot.options?.length) {
        return String(slot.options[0]);
      }
    }
  }
  return null;
}

export function mannequin(system: System, id: string, name: string): Sheet {
  return { ...freshSheet(system, { id, name }), systemId: system.id ?? 'system' };
}

export interface TrialArgs {
  system: System;
  compendium?: Compendium;
  effectId: string;
  from: Sheet;
  to: Sheet;
  args?: Record<string, unknown>;
  dice?: DiceMode;
  random?: () => number;
  handler?: number;
  heard?: Record<string, unknown>;
  hook?: Turn;
}

export interface TrialResult {
  sheets: Sheet[];
  reports: { fromId: string; toId: string; report: Report }[];
  lines: string[];
}

const TRIAL_KIND = '__проба';
const TRIAL_RECORD = '__проба';

export function trial(given: TrialArgs): TrialResult {
  return inSystemTongue(given.system, () => trialIn(given));
}

function trialIn({ system: raw, compendium, effectId, from, to, args, dice = 'avg', random, handler, heard, hook }: TrialArgs): TrialResult {
  const system = bookView(raw, compendium);
  const effect: Effect | undefined = system.effects[effectId];
  if (!effect) throw new EngineError(tr`пробный прогон: система не объявляет эффекта «${effectId}»`);
  const turn: Turn | undefined = hook ?? (isPipeline(effect) || handler !== undefined || effect.on?.length
    ? undefined
    : effect.attach?.length ? 'attach' : effect.detach?.length ? 'detach' : undefined);
  if (turn) return trialHook({ system, compendium, effectId, from, to, dice, random, ...(args ? { args } : {}) }, effect, turn);
  if (!isPipeline(effect)) return trialHandler({ system, compendium, effectId, from, to, dice, random, ...(handler === undefined ? {} : { handler }), ...(heard ? { heard } : {}) }, effect);
  const filled: Record<string, unknown> = {};
  for (const param of effect.params ?? []) {
    if (args?.[param.key] === undefined && (param.default !== undefined || (param.optional && param.kind === 'effect'))) continue;
    filled[param.key] = args?.[param.key] !== undefined
      ? args[param.key]
      : param.kind === 'field' ? sampleCell(system, from.id) : sampleArg(param.kind, system, effect, param.key, param.from);
  }
  const type = (effect.params ?? []).find(param => param.kind === 'record' && typeof param.from === 'string')?.from as string | undefined;
  const sample = type ? (compendium?.records ?? []).find(record => isUnder(system, record.table, type)) : undefined;
  const kind = sample ? system.tables?.[sample.table ?? ''] : undefined;
  const probe: System = {
    ...system,
    tables: {
      ...(system.tables ?? {}),
      [TRIAL_KIND]: { shape: 'book', use: kind?.use ?? 'action', label: tr`Проба`, columns: columnsOf(system, kind), bindings: [{ label: effect.label ?? effectId, effect: effectId, args: filled }] },
    },
  } as System;
  const book: Compendium = {
    records: [...(compendium?.records ?? []), { id: TRIAL_RECORD, table: TRIAL_KIND, label: effect.label ?? effectId, cells: sample?.cells ?? {} }],
  };
  const sender: Sheet = { ...from, has: [...(from.has ?? []), { of: TRIAL_RECORD }] };
  const people = from.id === to.id ? [sender] : [sender, to];
  const sheets = hasDesk(system) && !deskOf(people) ? [...people, blankDesk(system)] : people;
  const result = act({
    system: probe, compendium: book, clock: null, sheets, die: dieOf(dice, random), journal: emptyJournal(), mode: 'trial',
  }, { actionId: `${TRIAL_RECORD}:0`, fromId: sender.id, toIds: [to.id] });
  const reports = result.entries.filter((entry): entry is TrialResult['reports'][number] => !('text' in entry));
  return { sheets: result.sheets, reports, lines: result.log };
}

const tiedToHolder = (source: string | undefined): Set<string> => {
  const out = new Set<string>();
  if (!source) return out;
  let ast: Node;
  try { ast = compile(source).ast; } catch { return out; }
  const visit = (node: Node): void => {
    if (node.kind === 'Binary') {
      if (node.op === '==' && node.left.kind === 'Ref' && node.right.kind === 'Ref') {
        if (node.left.tag === HOLDER) out.add(node.right.tag);
        if (node.right.tag === HOLDER) out.add(node.left.tag);
      }
      visit(node.left);
      visit(node.right);
    } else if (node.kind === 'Unary') visit(node.operand);
    else if (node.kind === 'Call') node.args.forEach(visit);
    else if (node.kind === 'Conditional') { visit(node.test); visit(node.then); visit(node.otherwise); }
  };
  visit(ast);
  return out;
};

export function sampleHeard(system: System, effectId: string, handler: number, holderId: string, otherId: string): Record<string, unknown> {
  const subscribed = system.effects[effectId]?.on?.[handler];
  if (!subscribed) return {};
  const heard = heardNames(system, listenerOf(subscribed));
  const known = new Map(namesAt(system, effectId, { part: 'handler-if', handler }).map(one => [one.name, one] as const));
  const tied = tiedToHolder(subscribed.if?.expr);
  const listener = listenerOf(subscribed);
  const lists = new Set(listener.kind === 'call'
    ? [
      ...contractsOf(system, listener.key).flatMap(contract => (contract.inputs ?? []).filter(input => input.many).map(input => input.key)),
      ...(system.effects[listener.key]?.params ?? []).filter(param => param.many).map(param => param.key),
    ]
    : []);
  const out: Record<string, unknown> = {};
  const listed = (key: string): boolean => lists.has(key) || Boolean(known.get(key)?.many);
  for (const key of heard.sheets) if (!listed(key)) out[key] = tied.has(key) || !tied.size ? holderId : otherId;
  const each = listener.kind === 'call' ? contractsOf(system, listener.key).find(contract => contract.each)?.each : undefined;
  for (const key of heard.sheets) if (listed(key)) out[key] = [each && typeof out[each] === 'string' ? out[each] : otherId];
  for (const key of heard.seeds) {
    const kind = known.get(key)?.kind;
    if (kind === 'boolean') out[key] = true;
    else if (kind === 'number') out[key] = 1;
  }
  return out;
}

function trialHandler({ system, compendium, effectId, from, to, dice = 'avg', random, handler = 0, heard }: TrialArgs, effect: Effect): TrialResult {
  if (!effect.on?.[handler]) {
    throw new EngineError(tr`пробный прогон: у «${effect.label ?? effectId}» нет подписки — он только правит цифры, пока висит, прогонять нечего`);
  }
  const holder: Sheet = { ...from, effects: [...(from.effects ?? []), { effectId }] };
  const people = from.id === to.id ? [holder] : [holder, to];
  const sheets = hasDesk(system) && !deskOf(people) ? [...people, blankDesk(system)] : people;
  const result = stage({
    system, compendium: compendium ?? {}, clock: null, sheets, die: dieOf(dice, random), journal: emptyJournal(), mode: 'trial',
  }, { holderId: holder.id, effectId, handler, heard: heard ?? sampleHeard(system, effectId, handler, holder.id, to.id) });
  const reports = result.entries.filter((entry): entry is TrialResult['reports'][number] => !('text' in entry));
  return { sheets: result.sheets, reports, lines: result.log };
}

function trialHook({ system, compendium, effectId, from, to, args, dice = 'avg', random }: TrialArgs, effect: Effect, hook: Turn): TrialResult {
  const filled: NonNullable<WornEffect['args']> = {};
  for (const param of effect.params ?? []) {
    if (args?.[param.key] !== undefined) filled[param.key] = args[param.key] as never;
    else if (param.kind === 'field') continue;
    else if (param.kind === 'sheet') filled[param.key] = param.role === 'actor' ? to.id : from.id;
    else if (param.default === undefined && !param.optional) filled[param.key] = sampleArg(param.kind, system, effect, param.key, param.from) as never;
  }
  const rest = (from.effects ?? []).filter(entry => entry.effectId !== effectId);
  const worn = { effectId, ...(Object.keys(filled).length ? { args: filled } : {}) };
  const holder: Sheet = { ...from, effects: hook === 'attach' ? rest : [...rest, worn] };
  const people = from.id === to.id ? [holder] : [holder, to];
  const sheets = hasDesk(system) && !deskOf(people) ? [...people, blankDesk(system)] : people;
  const result = stage({
    system, compendium: compendium ?? {}, clock: null, sheets, die: dieOf(dice, random), journal: emptyJournal(), mode: 'trial',
  }, { holderId: holder.id, effectId, hook, args: filled });
  const reports = result.entries.filter((entry): entry is TrialResult['reports'][number] => !('text' in entry));
  if (!reports.some(entry => entry.report.effect === effectId)) {
    throw new EngineError(tr`пробный прогон: «${effect.label ?? effectId}» действует на этот лист и без наложения (выдан системой или типом листа) — «${HOOK_WORDS[hook]}» не случается`);
  }
  return { sheets: result.sheets, reports, lines: result.log };
}

export interface Expected { lines: string[]; trouble: string | null }

export function expectAction(
  world: { system: System; compendium: Compendium; clock: Clock | null },
  sheets: Sheet[],
  intent: { actionId: string; fromId: string; toIds: string[]; inputs?: Inputs; claims?: Record<string, string[]> },
): Expected {
  try {
    const out = act({ ...world, sheets, die: dieOf('avg'), journal: emptyJournal(), mode: 'preview' }, intent);
    return { lines: out.log, trouble: null };
  } catch (err) {
    return { lines: [], trouble: (err as Error).message };
  }
}

export function costRefusal(
  world: { system: System; compendium: Compendium; clock: Clock | null },
  sheets: Sheet[],
  intent: { actionId: string; fromId: string; toIds: string[]; inputs?: Inputs },
): string | null {
  try {
    payOnly({ ...world, sheets, die: dieOf('avg'), journal: emptyJournal() }, intent);
    return null;
  } catch (err) {
    return err instanceof ActRefused ? err.why : null;
  }
}
