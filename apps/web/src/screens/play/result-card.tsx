import type { LogEntry, LogCardRow } from '@vtt/schema';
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

const signed = (value: number): string => (value < 0 ? `\u2212${-value}` : `+${value}`);

type RollRow = Extract<LogCardRow, { kind: 'roll' }>;

function RollRows({ row }: { row: RollRow }) {
  const t = useT('play');
  const lead = row.kept !== undefined && row.dice.length > 1 ? row.dice.findIndex(die => die.value === row.kept) : -1;
  return (
    <div className="result__roll">
      <div className="result__roll-title">{row.title}</div>
      <div className="result__dice">
        {row.dice.map((die, i) => {
          const mode = lead < 0 ? '' : i === lead ? ' result__die--lead' : ' result__die--dim';
          return (
            <span key={i} className={`result__die${mode}`} aria-label={i === lead ? t('sheet.solo.cardKept') : undefined}>
              {die.value}
              {die.was !== undefined ? <small>{`${die.was} \u2192 ${die.value}`}</small> : null}
            </span>
          );
        })}
        {row.hits !== undefined ? <span className="result__hits">{t('sheet.solo.cardHits', { n: row.hits })}</span> : null}
      </div>
      {row.edits.length ? <div className="result__edits">{row.edits.join(', ')}</div> : null}
      <div className="result__adds">
        {row.adds.map((add, i) => (
          <div key={i} className="result__add">
            <span>{add.label}</span>
            <span>{signed(add.value)}{add.dice?.length ? <small>{` (${add.dice.map(die => die.value).join(', ')})`}</small> : null}</span>
          </div>
        ))}
        {row.bonus ? (
          <div className="result__add">
            <span>{row.bonus.label ?? t('sheet.solo.cardBonus')}</span>
            <span>{signed(row.bonus.value)}</span>
          </div>
        ) : null}
      </div>
      <div className="result__total">{`= ${row.total}`}</div>
      {row.parts.length ? <div className="result__parts">{row.parts.map(part => `${part.label}: ${part.value}`).join(', ')}</div> : null}
      {row.verdict ? <div className="result__verdict">{row.verdict.trim()}</div> : null}
      {row.gone ? <div className="result__verdict">{row.gone.trim()}</div> : null}
    </div>
  );
}

function CardRows({ entry }: { entry: LogEntry }) {
  const t = useT('play');
  const dice = useDiceText(entry);
  const rows = entry.card!.rows;
  const head = entry.lines?.[0] ?? entry.text;
  return (
    <>
      <div className="result__head">{head}</div>
      {rows.map((row, i) => {
        if (row.kind === 'roll') return <RollRows key={i} row={row} />;
        if (row.kind === 'text') return <div key={i} className={row.outcome ? 'result__outcome' : 'result__line'}>{dice(row.text)}</div>;
        return (
          <div key={i} className="result__landed">
            <div className="result__landed-title">{t('sheet.solo.cardLanded')}</div>
            {row.items.map((item, j) => (
              <div key={j}>{[`${item.label}${item.amount ? ` ${item.amount}` : ''}`, ...(item.details.length ? [item.details.join(' \u00b7 ')] : [])].join(' ')}</div>
            ))}
          </div>
        );
      })}
    </>
  );
}

export function ResultBody({ entry }: { entry: LogEntry }) {
  const shown = resultOf(entry);
  const dice = useDiceText(entry);
  if (entry.card) return <CardRows entry={entry} />;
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
