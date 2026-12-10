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
  const hits = column.steps.filter(one => one.part === lane && !one.skipped && one.text && indices.includes(one.index));
  if (!hits.length) return '—';
  const sheets = new Set(hits.map(one => one.sheetId));
  const lines: string[] = [];
  for (const hit of hits) {
    const text = sheets.size > 1 ? `${column.names[hit.sheetId] ?? hit.sheetId}: ${hit.text}` : hit.text;
    if (text && !lines.includes(text)) lines.push(text);
  }
  return lines.join(' · ') || '—';
}

export interface ArmSpan { from: number; to: number }

export interface ArmVerdict { row: string; proof: string }

export type VerdictWord = 'yes' | 'no' | 'unchecked' | 'noOne' | 'noMany';

const spanIndices = (span: ArmSpan): number[] => Array.from({ length: Math.max(0, span.to - span.from) }, (_, k) => span.from + k);

export function armVerdicts(
  column: TrialColumn | null,
  lane: string,
  spans: readonly ArmSpan[],
  numbers: readonly (number | null)[],
  say: (word: VerdictWord, list?: string) => string,
): (ArmVerdict | undefined)[] {
  if (!column || column.hidden) return spans.map(() => undefined);
  const lists = spans.map(spanIndices);
  const inBlock = new Set(lists.flat());
  const hits = column.steps.filter(one => one.part === lane && inBlock.has(one.index));
  const sheets = [...new Set(hits.map(one => one.sheetId))];
  const dash: ArmVerdict = { row: '—', proof: '—' };
  if (!sheets.length) return spans.map(() => dash);
  const named = sheets.length > 1;
  return lists.map((indices, arm) => {
    if (!indices.length) return dash;
    const rows: string[] = [];
    const proofs: string[] = [];
    for (const sheetId of sheets) {
      const mine = hits.filter(one => one.sheetId === sheetId);
      const taken = lists.findIndex(list => mine.some(one => !one.skipped && list.includes(one.index)));
      let row: string;
      let proof: string;
      if (taken === arm) { row = say('yes'); proof = row; }
      else if (taken >= 0 && taken < arm) { row = say('unchecked'); proof = row; }
      else {
        row = say('no');
        const skipped = [...new Set(mine.filter(one => one.skipped && indices.includes(one.index)).map(one => numbers[one.index]).filter((n): n is number => typeof n === 'number'))].sort((a, b) => a - b);
        proof = skipped.length ? say(skipped.length > 1 ? 'noMany' : 'noOne', skipped.join(', ')) : row;
      }
      const name = named ? `${column.names[sheetId] ?? sheetId}: ` : '';
      if (!rows.includes(`${name}${row}`)) rows.push(`${name}${row}`);
      if (!proofs.includes(`${name}${proof}`)) proofs.push(`${name}${proof}`);
    }
    return { row: rows.join(' · '), proof: proofs.join(' · ') };
  });
}
