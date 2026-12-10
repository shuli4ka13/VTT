import type { System, Effect, Step } from '../types.ts';
import { stepSaid } from '../names-at.ts';
import { type Where } from '../references.ts';


interface Chain { steps: Step[]; where: (step: number) => Where; part?: 'cost' }

export function chainsOf(id: string, effect: Effect): Chain[] {
  const out: Chain[] = [
    { steps: effect.steps ?? [], where: step => ({ tab: 'effects', effect: id, step }) },
    { steps: effect.cost ?? [], where: step => ({ tab: 'effects', effect: id, step, part: 'cost' }), part: 'cost' },
  ];
  (effect.on ?? []).forEach((handler, index) => {
    out.push({ steps: handler.steps ?? [], where: step => ({ tab: 'effects', effect: id, handler: index, step }) });
    out.push({ steps: handler.cost ?? [], where: step => ({ tab: 'effects', effect: id, handler: index, step, part: 'cost' }), part: 'cost' });
  });
  for (const turn of ['attach', 'detach'] as const) {
    out.push({ steps: effect[turn] ?? [], where: step => ({ tab: 'effects', effect: id, step, part: turn }) });
  }
  return out;
}

export function saidIn(system: System | undefined, effectId: string | undefined, key: string): string {
  const effect = effectId ? system?.effects?.[effectId] : undefined;
  if (!effect || !effectId) return key;
  const param = (effect.params ?? []).find(one => one.key === key);
  if (param) return param.label || key;
  for (const chain of chainsOf(effectId, effect)) {
    for (const step of chain.steps as (Step & { as?: unknown; asLabel?: unknown })[]) {
      if (step.id === key) return stepSaid(step);
      if (step.as === key) return typeof step.asLabel === 'string' && step.asLabel ? step.asLabel : key;
    }
  }
  const column = (effect.returns ?? []).find(one => one.key === key);
  return column?.label || key;
}

export interface Namer { (key: string, effectId?: string): string; effect?: (id: string) => string; address?: (key: string) => string }

export function exprsIn(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) exprsIn(item, out);
  } else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (key === 'expr' && typeof item === 'string') out.push(item);
      else exprsIn(item, out);
    }
  }
  return out;
}
