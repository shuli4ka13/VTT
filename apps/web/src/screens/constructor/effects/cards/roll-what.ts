import { isSingle, columnChoices, tableColumnsOf } from '@vtt/engine';
import type { Effect, System } from '@vtt/schema';
import { t } from '../../../../i18n/author.ts';

export interface Rollable { tail: string; label: string; group: string; rule: string; roll: string }

const byInput = (): string => t('rollCards:what.group.byInput');
const onSheet = (): string => t('rollCards:what.group.onSheet');

export function rollableFields(system: System, effect: Effect): Rollable[] {
  const inputs: Rollable[] = [];
  const singles: Rollable[] = [];
  const rows: Rollable[] = [];
  for (const [key, roll] of Object.entries(system.rolls ?? {})) {
    const rule = roll.label || key;
    for (const one of roll.fields) {
      const table = system.tables?.[one.table];
      if (!table) continue;
      const name = tableColumnsOf(system, table)?.find(column => column.key === one.column)?.label || one.column;
      if (isSingle(table)) { singles.push({ tail: one.column, label: name, group: onSheet(), rule, roll: key }); continue; }
      for (const param of effect.params ?? []) {
        if (param.kind === 'choice' && param.from === one.table) inputs.push({ tail: `${param.key}.${one.column}`, label: `${param.label || param.key} → ${name}`, group: byInput(), rule, roll: key });
      }
      for (const row of (table.rows ?? []).filter(one => /^[\p{L}\p{N}_]+$/u.test(String(one.value)))) rows.push({ tail: `${one.table}.${row.value}.${one.column}`, label: `${row.label || row.value} → ${name}`, group: table.label || one.table, rule, roll: key });
    }
  }
  return [...inputs, ...singles, ...rows];
}

export const DIE = 'die:';
export const EXPR = 'expr:';
export const FIELD = 'field:';
export const OWN_DIE = 'own-die';
export const OWN_FIELD = 'own-field';

export type WhatOption = readonly [string, string, string];

const fromInput = (): string => t('rollCards:what.fromInput');

export function inputDice(system: System, effect: Effect): WhatOption[] {
  return (effect.params ?? []).flatMap((param): WhatOption[] => {
    const label = param.label || param.key;
    if (param.kind === 'dice') return [[`${EXPR}@${param.key}`, label, fromInput()]];
    if ((param.kind !== 'record' && param.kind !== 'choice') || !param.from || param.many) return [];
    return columnChoices(system, param.from)
      .filter(one => one.kind === 'dice')
      .map(one => [`${EXPR}@${param.key}${one.path}`, `${label} → ${one.label}`, fromInput()]);
  });
}

export function whatOptions(system: System, effect: Effect): WhatOption[] {
  const fields = rollableFields(system, effect);
  const lead = fields.filter(one => one.group === byInput() || one.group === onSheet());
  const rows = fields.filter(one => !lead.includes(one));
  const dice = Object.entries(system.constants ?? {}).filter(([, constant]) => constant.kind === 'die');
  return [
    ...lead.map(one => [`${FIELD}${one.tail}`, one.label, one.group] as const),
    ...dice.map(([key, constant]) => [`${DIE}${key}`, constant.label || key, t('rollCards:what.group.dice')] as const),
    ...inputDice(system, effect),
    ...rows.map(one => [`${FIELD}${one.tail}`, one.label, one.group] as const),
    [OWN_DIE, t('rollCards:what.ownDie'), t('rollCards:what.group.other')] as const,
    ...(fields.length ? [[OWN_FIELD, t('rollCards:what.ownField'), t('rollCards:what.group.other')] as const] : []),
  ];
}

const exprOf = (value: unknown): string => String((value as { expr?: unknown } | undefined)?.expr ?? '');

const TAIL = /^\s*@[\p{L}\p{N}_]+\.(.+?)\s*$/u;
const HEAD = /^\s*(@[\p{L}\p{N}_]+)/u;

export const tailOf = (address: string): string => TAIL.exec(address)?.[1] ?? '';
export const headOf = (address: string): string => HEAD.exec(address)?.[1] ?? '';

export function whatOf(step: Record<string, unknown>, options: readonly WhatOption[]): string {
  const has = (value: string): boolean => options.some(([key]) => key === value);
  if (step.field !== undefined) {
    const tail = tailOf(exprOf(step.field));
    if (!tail) return '';
    return has(`${FIELD}${tail}`) ? `${FIELD}${tail}` : OWN_FIELD;
  }
  if (typeof step.die === 'string') return `${DIE}${step.die}`;
  if (step.die && typeof step.die === 'object') {
    const text = exprOf(step.die).trim();
    return has(`${EXPR}${text}`) ? `${EXPR}${text}` : OWN_DIE;
  }
  return '';
}

export function setDie(step: Record<string, unknown>, die: unknown): void {
  if (step.field !== undefined) {
    const head = headOf(exprOf(step.field));
    delete step.field;
    delete step.second;
    delete step.shift;
    if (head) step.by = { expr: head };
  }
  delete step.fixed;
  step.die = die;
}

export function setAddendDie(item: Record<string, unknown>, die: unknown): void {
  delete item.value;
  item.die = die;
}

export function setField(step: Record<string, unknown>, tail: string, firstSheet: string | undefined): void {
  const head = step.field !== undefined ? headOf(exprOf(step.field)) : headOf(exprOf(step.by)) || (firstSheet ? `@${firstSheet}` : '');
  if (!head && !tail) return;
  delete step.die;
  delete step.count;
  delete step.bonus;
  delete step.fixed;
  delete step.by;
  step.field = { expr: tail ? `${head}.${tail}` : head };
}

export function setSecond(step: Record<string, unknown>, tail: string): void {
  const head = headOf(exprOf(step.field));
  if (!tail || !head) delete step.second;
  else step.second = { expr: `${head}.${tail}` };
}

export function isPair(system: System, effect: Effect, tail: string): boolean {
  const picked = rollableFields(system, effect).find(one => one.tail === tail);
  return picked ? system.rolls?.[picked.roll]?.pair === true : false;
}

export const anyPair = (system: System): boolean => Object.values(system.rolls ?? {}).some(roll => roll.pair === true);

export function setWho(step: Record<string, unknown>, who: string): void {
  if (step.field !== undefined) {
    const tail = tailOf(exprOf(step.field));
    const second = tailOf(exprOf(step.second));
    if (second) step.second = { expr: `${who}.${second}` };
    step.field = { expr: tail ? `${who}.${tail}` : who };
    return;
  }
  if (who) step.by = { expr: who }; else delete step.by;
}
