import type { ReactNode } from 'react';
import { STEP_WORDS } from '@vtt/engine';
import type { Step } from '@vtt/schema';
import { Select, Verdict } from '../../../../ui/primitives.tsx';
import { useT } from '../../../../i18n/author.ts';
import { NoteField } from './flow-parts.tsx';
import { BodyRow } from './body-parts.tsx';
import { StepRow, StepFrame } from './step-shell.tsx';

const LITERAL = /^(["'])(.*)\1$/su;

const noteText = (note: unknown): string => {
  const expr = note && typeof note === 'object' ? String((note as { expr?: unknown }).expr ?? '').trim() : '';
  const literal = LITERAL.exec(expr);
  return literal ? literal[2]! : '';
};

export function StopCard({ step, position, problem, edit, trial, foldKey, folded, onFold, onUp, onDown, upTitle, downTitle, onDelete }: {
  step: Step;
  position: number;
  problem: string | null;
  edit: (change: (draft: Step) => void) => void;
  trial: string | undefined;
  foldKey: string;
  folded: boolean;
  onFold: (() => void) | undefined;
  onUp: (() => void) | undefined;
  onDown: (() => void) | undefined;
  upTitle: string | undefined;
  downTitle: string | undefined;
  onDelete: () => void;
}) {
  const t = useT('stepCards');
  const note = (step as { note?: unknown }).note;
  const refusal = (step as { refusal?: string }).refusal;
  const text = noteText(note);
  const plate = { word: STEP_WORDS.stop.label, tone: 'plain' };
  const title = `${position} · ${text || t('stop.bare')}`;
  const guard = (node: ReactNode) => <div className={`flow-stop${problem ? ' flow-stop--bad' : ''}`}>{node}</div>;
  if (folded) {
    return guard(
      <StepRow foldKey={foldKey} plate={plate} title={title} trial={trial} bad={Boolean(problem)} name={plate.word} onOpen={onFold} titleClass="flow-stop__word" />,
    );
  }
  return guard(
    <StepFrame
      called={plate.word} foldKey={foldKey} tone={problem ? 'bad' : 'flat'} plate={plate} title={title}
      said={text ? t('stop.said', { note: text }) : t('stop.saidBare')} trial={trial} label={t('group.card.label', { name: plate.word })}
      body={(
        <>
          {problem ? <Verdict tone="bad">{problem}</Verdict> : null}
          <BodyRow label={t('stop.log')}>
            <span className="flow-stop__note">
              <NoteField value={note} placeholder={t('stop.note')} onChange={next => edit(draft => {
                const d = draft as { note?: unknown };
                if (next) d.note = next; else delete d.note;
              })} />
            </span>
          </BodyRow>
          <BodyRow label={t('stop.refusal.label')} hint={t('stop.hint')}>
            <Select<string>
              value={refusal ?? ''}
              label={t('stop.refusal.label')}
              title={t('stop.refusal.label')}
              options={[['', t('stop.refusal.place')], ['soft', t('stop.refusal.soft')], ['hard', t('stop.refusal.hard')]]}
              onChange={next => edit(draft => {
                const d = draft as { refusal?: string };
                if (next) d.refusal = next; else delete d.refusal;
              })}
            />
          </BodyRow>
        </>
      )}
      gives={null} onUp={onUp} onDown={onDown} upTitle={upTitle} downTitle={downTitle}
      onDelete={onDelete} onClose={onFold} extra={null} titleClass="flow-stop__word"
    />,
  );
}
