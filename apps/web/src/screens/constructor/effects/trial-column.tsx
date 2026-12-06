import { createContext, useContext, useMemo } from 'react';
import type { TrialStepSaid } from '@vtt/engine';
import type { TrialView } from './trial-strip.tsx';

export interface TrialColumn {
  steps: TrialStepSaid[];
  hidden: boolean;
  names: Record<string, string>;
}

export const TrialColumnContext = createContext<TrialColumn | null>(null);

export const useColumnOf = (view: TrialView): TrialColumn => useMemo(() => ({
  steps: view.steps,
  hidden: view.state.hidden,
  names: { [view.sheets.actor.id]: view.sheets.actor.name, [view.sheets.target.id]: view.sheets.target.name },
}), [view.steps, view.state.hidden, view.sheets.actor, view.sheets.target]);

export const useTrialColumn = (): TrialColumn | null => useContext(TrialColumnContext);

export function trialText(column: TrialColumn | null, lane: string, indices: readonly number[]): string | undefined {
  if (!column || column.hidden) return undefined;
  const hits = column.steps.filter(one => one.part === lane && indices.includes(one.index));
  if (!hits.length) return '—';
  const sheets = new Set(hits.map(one => one.sheetId));
  const lines: string[] = [];
  for (const hit of hits) {
    const text = sheets.size > 1 ? `${column.names[hit.sheetId] ?? hit.sheetId}: ${hit.text}` : hit.text;
    if (text && !lines.includes(text)) lines.push(text);
  }
  return lines.join(' · ') || '—';
}
