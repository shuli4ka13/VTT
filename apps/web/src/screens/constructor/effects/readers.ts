import { stepLabel } from '@vtt/engine';
import type { Effect, System } from '@vtt/schema';
import { t } from '../../../i18n/author.ts';

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type Loose = { type?: unknown; label?: unknown; effect?: unknown };

export const readersOf = (effect: Pick<Effect, 'steps' | 'cost'>, key: string, system?: System): string[] => {
  const mention = new RegExp(`@${escape(key)}(?![\\p{L}\\p{N}_])`, 'u');
  const out: string[] = [];
  const nameOf = (step: Loose, paid: boolean): string => {
    if (paid) return t('readback:word.pay');
    if (typeof step.label === 'string' && step.label) return step.label;
    if (step.type === 'emit' && typeof step.effect === 'string') return system?.effects?.[step.effect]?.label ?? stepLabel('emit');
    return stepLabel(String(step.type ?? ''));
  };
  const look = (list: Loose[] | undefined, paid: boolean) => {
    for (const step of list ?? []) {
      const text = JSON.stringify(step);
      if (!mention.test(text) && !text.includes(`"of":"${key}"`)) continue;
      const name = nameOf(step, paid);
      if (name && !out.includes(name)) out.push(name);
    }
  };
  look(effect.cost as Loose[] | undefined, true);
  look(effect.steps as Loose[] | undefined, false);
  return out;
};
