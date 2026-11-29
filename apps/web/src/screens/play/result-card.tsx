import type { LogEntry } from '@vtt/schema';
import { Card, CardHead, Button } from '../../ui/primitives.tsx';
import { useT } from '../../i18n/play.ts';
import { useDiceText } from './dice-text.tsx';
import './solo.css';

export const resultOf = (entry: LogEntry): { head: string; outcome: string | null; rest: string[] } => {
  const lines = entry.lines?.length ? entry.lines : null;
  if (!lines) return { head: entry.text, outcome: null, rest: [] };
  const tail = lines.slice(1);
  return { head: lines[0]!, outcome: tail.at(-1) ?? null, rest: tail.slice(0, -1) };
};

export function ResultBody({ entry }: { entry: LogEntry }) {
  const shown = resultOf(entry);
  const dice = useDiceText(entry);
  return (
    <>
      <div className="result__head">{shown.head}</div>
      {shown.rest.map((line, i) => <div key={i} className="result__line">{dice(line)}</div>)}
      {shown.outcome ? <div className="result__outcome">{shown.outcome}</div> : null}
    </>
  );
}

export function ResultCard({ entry, onClose }: { entry: LogEntry; onClose: () => void }) {
  const t = useT('play');
  return (
    <Card className="result">
      <CardHead title={t('sheet.solo.resultTitle')} actions={<Button size="sm" variant="ghost" onClick={onClose}>{t('sheet.solo.resultClose')}</Button>} />
      <ResultBody entry={entry} />
    </Card>
  );
}
