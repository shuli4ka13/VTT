import type { ReactNode } from 'react';
import { Button, Card, DangerButton, NamePill } from '../../../../ui/primitives.tsx';
import { useT } from '../../../../i18n/author.ts';
import { TrialText } from './trial-text.tsx';

const INTERACTIVE = 'button, input, select, textarea, a, [role="button"], [role="combobox"]';

export interface Plate { word: string; tone: string }

export function Named({ text }: { text: string }) {
  const parts = text.split(/(«[^»]*»)/u).filter(Boolean);
  return <>{parts.map((part, at) => (part.startsWith('«') ? <NamePill key={at}>{part}</NamePill> : <span key={at}>{part}</span>))}</>;
}

export function StepRow({ foldKey, plate, title, trial, bad, name, onOpen }: {
  foldKey: string;
  plate: Plate;
  title: string;
  trial: string | undefined;
  bad: boolean;
  name: string;
  onOpen: (() => void) | undefined;
}) {
  const t = useT('stepCards');
  return (
    <div
      className={`step-row step-fold__row${bad ? ' step-row--bad' : ''}`}
      data-fold-key={foldKey}
      data-folded="true"
      role="button"
      tabIndex={0}
      aria-label={t('shell.open', { name })}
      onClick={onOpen}
      onKeyDown={event => { if (event.key === 'Enter' && event.target === event.currentTarget) onOpen?.(); }}
    >
      <span className={`step-plate step-plate--${plate.tone}`} aria-hidden>{plate.word}</span>
      <b className="step-row__title" data-called={name}><Named text={title} /></b>
      {trial !== undefined ? <span className="step-row__trial"><TrialText text={trial} /></span> : null}
    </div>
  );
}

export function StepFrame({ called, foldKey, tone, plate, title, said, trial, label, body, gives, onUp, onDown, upTitle, downTitle, onDelete, onClose, extra }: {
  called: string;
  foldKey: string;
  tone: 'check' | 'change' | 'number' | 'table' | 'bad';
  plate: Plate;
  title: string;
  said: string;
  trial: string | undefined;
  label: string;
  body: ReactNode;
  gives: ReactNode;
  onUp: (() => void) | undefined;
  onDown: (() => void) | undefined;
  upTitle: string | undefined;
  downTitle: string | undefined;
  onDelete: () => void;
  onClose: (() => void) | undefined;
  extra: ReactNode;
}) {
  const t = useT('stepCards');
  const shown = trial !== undefined && trial !== '—' ? trial : '';
  return (
    <Card tone={tone} className="step-card step-frame" label={label}>
      <div className="step-frame__box" data-fold-key={foldKey} data-folded="false">
        <div
          className="step-frame__head step-fold__row"
          onClick={onClose ? event => { if (!(event.target as HTMLElement).closest(INTERACTIVE)) onClose(); } : undefined}
        >
          <span className={`step-plate step-plate--${plate.tone}`} aria-hidden>{plate.word}</span>
          <b className="step-row__title" data-called={called}><Named text={title} /></b>
          <span className="spacer" />
          {trial !== undefined ? <span className="step-row__trial"><TrialText text={trial} /></span> : null}
        </div>
        {said ? <p className="step-frame__said"><Named text={said} /></p> : null}
        {body}
        {shown ? (
          <div className="step-frame__trial">
            <span className="step-frame__trial-title">{t('shell.inTrial')}</span>
            <span className="step-frame__trial-text"><TrialText text={shown} /></span>
          </div>
        ) : null}
        {gives}
        <div className="step-frame__foot">
          <Button variant="ghost" title={upTitle ?? t('group.up')} disabled={!onUp} onClick={onUp}>{t('shell.up')}</Button>
          <Button variant="ghost" title={downTitle ?? t('group.down')} disabled={!onDown} onClick={onDown}>{t('shell.down')}</Button>
          <span className="spacer" />
          {extra}
          <DangerButton onConfirm={onDelete}>{t('shell.delete')}</DangerButton>
          {onClose ? <Button onClick={onClose}>{t('shell.close')}</Button> : null}
        </div>
      </div>
    </Card>
  );
}
