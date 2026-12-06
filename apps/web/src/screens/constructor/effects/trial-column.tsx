import { createContext, useContext } from 'react';
import type { TrialStepSaid } from '@vtt/engine';

export interface TrialColumn {
  steps: TrialStepSaid[];
  hidden: boolean;
  names: Record<string, string>;
}

export const TrialColumnContext = createContext<TrialColumn | null>(null);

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
