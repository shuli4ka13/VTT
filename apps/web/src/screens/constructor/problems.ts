import { useEffect, useMemo, useState } from 'react';
import { lintSystem, describeWhere, flattenSystem, foreignKeysText, isSingle, isBook, tableColumnsOf } from '@vtt/engine';
import type { Problem, Where } from '@vtt/engine';
import type { System } from '@vtt/schema';
import { useWorld, useBook } from '../../store/world.ts';
import type { WorldState } from '../../store/world.ts';
import { STEP } from '../../words.ts';
import { t } from '../../i18n/author.ts';

export type { Problem };

export const PROBLEMS_PAUSE = 400;

function useSettled<T>(value: T, wait: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (wait <= 0) return undefined;
    const timer = setTimeout(() => setSettled(value), wait);
    return () => clearTimeout(timer);
  }, [value, wait]);
  return wait <= 0 ? value : settled;
}

export function useProblems(wait: number = PROBLEMS_PAUSE): Problem[] {
  const live = useWorld(s => s.system);
  const system = useSettled(live, wait);
  const liveBook = useBook();
  const compendium = useSettled(liveBook, wait);
  const mode = useWorld(s => s.origin.mode);
  const book = mode === 'compendium' || compendium.records?.length
    ? compendium : undefined;
  return useMemo(() => {
    const found = lintSystem(flattenSystem(system, true), book);
    const foreign = foreignKeysText(system);
    return foreign ? [...found, { where: { tab: 'rules' as const }, level: 'warn' as const, text: foreign }] : found;
  }, [system, book]);
}

export interface ProblemGroup { problem: Problem; count: number }

const sameSpot = (a: Where, b: Where): boolean => a.tab === b.tab && a.section === b.section && a.key === b.key && a.effect === b.effect && a.field === b.field && a.kind === b.kind && a.record === b.record;

export function groupProblems(problems: readonly Problem[]): ProblemGroup[] {
  const out: ProblemGroup[] = [];
  for (const problem of problems) {
    const last = out[out.length - 1];
    if (last && last.problem.text === problem.text && last.problem.level === problem.level && sameSpot(last.problem.where, problem.where)) last.count++;
    else out.push({ problem, count: 1 });
  }
  return out;
}

export const whereLabel = (where: Where, system: System): string => describeWhere(where, system);

type Pick = Parameters<WorldState['pick']>[0];

const RULES_SECTION: Record<string, string> = {
  desk: 'desk', vitals: 'desk', langs: 'langs', tables: 'tables', tags: 'tags',
  roll_edits: 'rolls', rolls: 'rolls', constants: 'rolls',
  initiative: 'combat', combat: 'combat', toggles: 'toggles',
};

export const rulesSectionOf = (section: string): string => RULES_SECTION[section] ?? section;

export function pickFor(where: Where, system?: System): Pick {
  if (where.tab === 'sheet') return { activeTab: 'sheet', activeFieldTag: where.field ?? null, activeStepIndex: null };
  if (where.tab === 'effects') {
    return { activeTab: 'effects', activeEffectId: where.effect ?? null, activeStepIndex: where.step ?? null };
  }
  if (where.tab === 'records' && where.kind && system?.sheets?.[where.kind]) return { activeTab: 'sheet', activeSheetKind: where.kind, activeFieldTag: null, activeStepIndex: null };
  if (where.tab === 'records') return { activeTab: 'records', activeRecordKind: where.kind ?? null, activeStepIndex: null };
  if (where.tab === 'rules') return { activeTab: 'dictionaries', activeStepIndex: where.step ?? null, ...(where.section ? { activeRulesSection: RULES_SECTION[where.section] ?? 'tables' } : {}) };
  return { activeRecordId: where.record ?? null, activeStepIndex: null };
}

const LEAF_KEYS = new Set(['on', 'effect', 'target', 'value', 'edit', 'expr', 'tag', 'label', 'default', 'die', 'constant', 'event', 'dice', 'bonus', 'versus', 'roll', 'type', 'kind', 'args', 'props', 'ops', 'ranges']);

const leafWord = (key: string): string => (LEAF_KEYS.has(key) ? t(`phrases:problems.leaf.${key}`) : key);

const messages = (): [RegExp, string][] => [
  [/required|undefined/i, t('phrases:problems.msg.required')],
  [/too small|at least|>=1 character|empty/i, t('phrases:problems.msg.empty')],
  [/invalid input|expected .* received|invalid literal|invalid enum|invalid discriminator|invalid_union|invalid option/i, t('phrases:problems.msg.invalid')],
  [/unrecognized key/i, t('phrases:problems.msg.extra')],
];

const labelOf = (list: Record<string, { label?: string }> | undefined, id: string): string =>
  `«${list?.[id]?.label || id}»`;

export function pathWords(issue: string, system: System): string {
  const at = issue.indexOf(': ');
  if (at < 0) return issue;
  const path = issue.slice(0, at).split('.').filter(Boolean);
  const message = issue.slice(at + 2);
  const words: string[] = [];
  for (let i = 0; i < path.length; i++) {
    const key = path[i]!;
    const next = path[i + 1];
    const index = next !== undefined && /^\d+$/.test(next) ? Number(next) : null;
    const named = next !== undefined && index === null ? next : null;
    if (key === 'effects' && named) { words.push(t('phrases:problems.path.effect', { name: labelOf(system.effects, named) })); i++; continue; }
    if (key === 'sheets' && named) { words.push(t('phrases:problems.path.sheetType', { name: labelOf(system.sheets, named) })); i++; continue; }
    if (key === 'constants' && named) { words.push(t('phrases:problems.path.die', { name: labelOf(system.constants, named) })); i++; continue; }
    if (key === 'roll_edits' && named) { words.push(t('phrases:problems.path.rollEdit', { name: labelOf(system.roll_edits, named) })); i++; continue; }
    if (key === 'tables' && named) {
      const table = system.tables?.[named];
      const at = path[i + 2] === 'columns' && /^\d+$/.test(path[i + 3] ?? '') ? Number(path[i + 3]) : null;
      const column = at === null ? undefined : tableColumnsOf(system, table)?.[at];
      if (!isSingle(table)) words.push(t(isBook(table) ? 'phrases:problems.path.recordType' : 'phrases:problems.path.table', { name: labelOf(system.tables, named) }));
      i++;
      if (at !== null) { words.push(t(isSingle(table) ? 'phrases:problems.path.field' : isBook(table) ? 'phrases:problems.path.property' : 'phrases:problems.path.column', { name: column?.label || column?.key || at + 1 })); i += 2; }
      continue;
    }
    if ((key === 'steps' || key === 'receive') && index !== null) { words.push(`${STEP.one} ${index + 1}`); i++; continue; }
    if (key === 'bindings' && index !== null) { words.push(t('phrases:problems.path.button', { n: index + 1 })); i++; continue; }
    if (key === 'modifiers' && index !== null) { words.push(t('phrases:problems.path.modifier', { n: index + 1 })); i++; continue; }
    if (key === 'params' && index !== null) { words.push(t('phrases:problems.path.input', { n: index + 1 })); i++; continue; }
    if (key === 'on' && index !== null) { words.push(t('phrases:problems.path.when', { n: index + 1 })); i++; continue; }
    if (/^\d+$/.test(key)) { words.push(t('phrases:problems.path.number', { n: Number(key) + 1 })); continue; }
    words.push(leafWord(key));
  }
  const said = messages().find(([rx]) => rx.test(message))?.[1] ?? message;
  return t('phrases:problems.path.said', { path: words.join(' · '), said });
}
