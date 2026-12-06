import { useState } from 'react';
import type { ReactNode } from 'react';
import type { Step } from '@vtt/schema';
import { Button, DangerButton, Input } from '../../../../ui/primitives.tsx';
import { ConditionField } from '../../condition-field.tsx';
import { namesOf } from '../../slots.tsx';
import type { SlotContext, EarlierStep } from '../../slots.tsx';
import { quickOf } from './condition-fold.tsx';
import { TrialText } from './trial-text.tsx';
import { Select } from '../../../../ui/primitives.tsx';
import { readGuard, writeGuard } from '../../guard-expr.ts';
import { yesNo } from '../../condition-field.tsx';
import type { QuickRef } from '../../condition-field.tsx';
import { functionSpec, compile } from '@vtt/engine';
import { formulaWords } from '../../../../ui/formula-words.ts';
import { StepRow, StepFrame } from './step-shell.tsx';
import { BodyRow } from './body-parts.tsx';
import { useT } from '../../../../i18n/author.ts';

const quoted = (text: string): string => (text.includes('"') ? `'${text}'` : `"${text}"`);

const isFormula = (text: string): boolean => {
  if (text.startsWith('@')) return true;
  const call = /^([\p{L} ]+?)\s*\(/u.exec(text);
  return Boolean(call && functionSpec(call[1]!.trim()));
};

export function NoteField({ value, onChange, placeholder }: {
  value: unknown;
  onChange: (next: { expr: string } | null) => void;
  placeholder?: string;
}) {
  const t = useT('stepCards');
  const expr = value && typeof value === 'object' ? String((value as { expr?: unknown }).expr ?? '') : '';
  const literal = /^(["'])(.*)\1$/su.exec(expr.trim());
  const shown = literal ? literal[2]! : expr;
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const text = draft.trim();
    setDraft(null);
    if (!text) { onChange(null); return; }
    if (text === shown.trim()) return;
    if (isFormula(text)) { onChange({ expr: text }); return; }
    if (text.includes('"') && text.includes("'")) { onChange({ expr: quoted(text.replace(/"/g, '«').replace(/'/g, '»')) }); return; }
    onChange({ expr: quoted(text) });
  };
  return <Input value={draft ?? shown} placeholder={placeholder ?? t('note.placeholder')} onChange={setDraft} onBlur={commit} />;
}

export function HeadFrame({ word, bad = false, actions, children, guide, trial }: {
  trial?: string | undefined;
  word: string;
  bad?: boolean;
  guide?: string;
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={`flow-head${bad ? ' flow-head--bad' : ''}`}>
      <span className="flow-head__word">{word}</span>
      <div className="flow-head__cond" {...(guide ? { 'data-guide': guide } : {})}>{children}</div>
      {trial !== undefined ? <span className="step-row__trial"><TrialText text={trial} /></span> : null}
      <div className="flow-head__actions">{actions}</div>
    </div>
  );
}

export interface HeadOps {
  onUp?: (() => void) | undefined;
  onDown?: (() => void) | undefined;
  upTitle?: string | undefined;
  downTitle?: string | undefined;
  onDelete: () => void;
  keep?: { label: string; run: () => void } | undefined;
  deleteLabel?: string;
  noMove?: boolean;
}

const compiles = (text: string): boolean => {
  try { compile(text); return true; } catch { return false; }
};

export function FlowHead({ word, step, context, earlier, required, edit, problem, tail, trial, foldKey, folded, onFold, ops, arms }: {
  trial?: string | undefined;
  word: string;
  step: Step;
  context: SlotContext;
  earlier: EarlierStep[];
  required: boolean;
  edit: (change: (draft: Step) => void) => void;
  problem: string | null;
  tail?: string;
  foldKey: string;
  folded: boolean;
  onFold: (() => void) | undefined;
  ops: HeadOps;
  arms?: ReactNode;
}) {
  const t = useT('stepCards');
  const written = (step as { if?: { expr?: string } }).if?.expr;
  const bare = !required && written === undefined;
  const names = namesOf(context);
  const spoken = written?.trim() && compiles(written) ? `${formulaWords(context.system, written, names, context.tables)}${tail ? ` — ${tail}` : ''}` : (written?.trim() || t('head.blank'));
  const plate = { word, tone: 'plain' };
  const wrap = (node: ReactNode) => <div className={`flow-head flow-head--card${problem ? ' flow-head--bad' : ''}`}>{node}</div>;
  if (folded) {
    return wrap(<StepRow foldKey={foldKey} plate={plate} title={spoken} trial={trial} bad={Boolean(problem)} name={word} onOpen={onFold} wordClass="flow-head__word" titleClass="flow-head__words" />);
  }
  return wrap(
    <StepFrame
      called={word} foldKey={foldKey} tone={problem ? 'bad' : 'flat'} plate={plate} title={spoken} said="" trial={trial} label={t('group.card.label', { name: word })}
      body={(
        <>
          <BodyRow label={t('head.cond')}>
            <div className="flow-head__cond" data-guide="if-condition">
              {bare ? null : (
                <ConditionField
                  bare required spoken={!problem}
                  value={written || undefined}
                  onChange={expr => edit(draft => {
                    const d = draft as { if?: { expr: string } };
                    d.if = { expr: expr ?? '' };
                  })}
                  system={context.system}
                  quick={quickOf(context, earlier)}
                  names={names}
                  {...(context.tables ? { tables: context.tables } : {})}
                  {...(context.sheets ? { sheets: context.sheets } : {})}
                  {...(tail ? { tail } : {})}
                  where={t('head.where', { word: word.toLowerCase() })}
                  placeholder={t('head.placeholder')}
                />
              )}
              {problem ? <span className="field__error">{problem}</span> : null}
            </div>
          </BodyRow>
          {arms ? <BodyRow label={t('head.else')}><div className="inline inline--tight">{arms}</div></BodyRow> : null}
        </>
      )}
      gives={null} onUp={ops.onUp} onDown={ops.onDown} upTitle={ops.upTitle} downTitle={ops.downTitle}
      onDelete={ops.onDelete} keep={ops.keep} {...(ops.deleteLabel ? { deleteLabel: ops.deleteLabel } : {})} {...(ops.noMove ? { noMove: true } : {})}
      onClose={onFold} extra={null} wordClass="flow-head__word" titleClass="flow-head__words"
    />,
  );
}

const BY_FORMULA = ':formula';

export function OutcomePick({ quick, value, onPick, onFormula }: {
  quick: readonly QuickRef[];
  value: string;
  onPick: (expr: string) => void;
  onFormula: () => void;
}) {
  const t = useT('stepCards');
  const when = readGuard(value);
  const current = when ? writeGuard({ ref: when.ref, ...(when.not ? { not: true } : {}) }) : '';
  const own = (one: QuickRef) => writeGuard({ ref: one.ref, ...(when?.ref === one.ref && when.not ? { not: true } : {}) });
  return (
    <Select<string>
      value={current}
      options={[['', t('outcome.blank')],
        ...quick.map(one => [own(one), yesNo(one).join(' / ')] as const),
        [BY_FORMULA, t('outcome.formula')]]}
      onChange={next => { if (next === BY_FORMULA) onFormula(); else if (next) onPick(next); }}
    />
  );
}

export function StepHead({ position, words, word, open, onToggle, problem, actions, cond, foldKey, trial }: {
  foldKey?: string;
  trial?: string | undefined;
  position: number;
  words: string;
  word?: string;
  cond?: ReactNode;
  open: boolean;
  onToggle?: (() => void) | undefined;
  problem: string | null;
  actions: ReactNode;
}) {
  const t = useT('stepCards');
  return (
    <HeadFrame word={`${position} · ${word ?? t('head.if')}`} bad={Boolean(problem)} actions={actions} trial={trial}>
      {cond ? (
        <>
          {cond}
          <button type="button" className="step-fold" {...(foldKey ? { 'data-fold-key': foldKey, 'data-folded': String(!open) } : {})} aria-expanded={open} title={open ? t('head.hide') : t('head.show')} onClick={onToggle}>
            {open ? '▾' : '▸'} {t('head.step')}
          </button>
        </>
      ) : <button type="button" className="step-fold flow-head__words" {...(foldKey ? { 'data-fold-key': foldKey, 'data-folded': String(!open) } : {})} aria-expanded={open} title={open ? t('head.hide') : t('head.show')} onClick={onToggle}>
        {words}
      </button>}
      {problem && !open ? <span className="field__error">{problem}</span> : null}
    </HeadFrame>
  );
}

export function ArmLabel({ word, actions }: { word: string; actions: ReactNode }) {
  return (
    <div className="flow-head flow-head--label">
      <span className="flow-head__word">{word}</span>
      <span className="spacer" />
      {actions}
    </div>
  );
}

export function FlowActions({ onUp, onDown, onDelete, onKeep, extra, deleteLabel, upTitle, downTitle }: {
  onUp?: (() => void) | undefined;
  onDown?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
  onKeep?: (() => void) | undefined;
  extra?: ReactNode;
  deleteLabel?: string;
  upTitle?: string | undefined;
  downTitle?: string | undefined;
}) {
  const t = useT('stepCards');
  const up = upTitle ?? t('group.up');
  const down = downTitle ?? t('group.down');
  return (
    <>
      {extra}
      {onUp || onDown ? (
        <>
          <Button size="sm" variant="ghost" title={up} disabled={!onUp} onClick={onUp}>↑</Button>
          <Button size="sm" variant="ghost" title={down} disabled={!onDown} onClick={onDown}>↓</Button>
        </>
      ) : null}
      {onDelete ? <DangerButton size="sm" onConfirm={onDelete} keep={onKeep ? { label: t('actions.keep'), run: onKeep } : undefined}>{deleteLabel ?? t('common:delete')}</DangerButton> : null}
    </>
  );
}
