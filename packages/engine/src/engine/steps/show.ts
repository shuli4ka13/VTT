import { hasUnknown } from '../../formula/index.ts';
import { isNobody } from '../owners.ts';
import { isBlank } from '../../model/blank.ts';
import type { StepContext, StepModule, StepData } from './index.ts';
import { STEP_WORDS, type StepWords } from '../../words/steps.ts';
import { tr } from '../../words/tongue.ts';

export const type = 'show';
const words: StepWords = STEP_WORDS.show;
export const { slots, outputs } = words;

export const BUILT_FX = ['hit', 'miss', 'crit', 'heal', 'bolt', 'burst', 'aura', 'spell'] as const;
export type BuiltFx = typeof BUILT_FX[number];

export const mayBreak = false;
export const icon = '✨';
export const stage = (): string => 'deliver';

export function traceLine(t: Record<string, unknown>) {
  return t.skipped ? tr`показ: некому показать` : tr`показ: «${String(t.label ?? t.fx)}»`;
}

const sheetsOf = (value: unknown): string[] => {
  if (isBlank(value) || hasUnknown(value)) return [];
  const list = Array.isArray(value) ? value : [value];
  return list.filter((one): one is string => typeof one === 'string' && one !== '' && !isNobody(one));
};

export const finish: StepModule['finish'] = (step: StepData, ctx: StepContext) => {
  const fx = String(step.fx ?? '');
  const label = (words.slots[0] as { choice: [string, string][] }).choice.find(([key]) => key === fx)?.[1] ?? fx;
  const fromValue = isBlank(step.from) ? null : ctx.value(step.from);
  const toValue = isBlank(step.to) ? null : ctx.value(step.to);
  const from = sheetsOf(fromValue)[0] ?? null;
  const to = toValue === null ? [] : sheetsOf(toValue);
  if (!from && !to.length) return { value: null, trace: { fx, label, skipped: true }, break: null };
  const own = typeof step.own === 'string' && step.own ? step.own : undefined;
  ctx.show({ fx, ...(own ? { own } : {}), from, to });
  return { value: null, trace: { fx, label, ...(from ? { from } : {}), ...(to.length ? { to } : {}) }, break: null };
};
