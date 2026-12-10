import { useMemo, useState } from 'react';
import { editPalette, cancels, fieldsOf, mannequin, perform } from '@vtt/engine';
import { editReadback, joinReadback } from '../readback.ts';
import { Button, Dialog, DialogStep, DangerButton, Segmented, SettingRow, Select } from '../../../ui/primitives.tsx';
import { AddCombo } from '../../../ui/combo.tsx';
import { RollsPick } from '../rolls-pick.tsx';
import { AddendPick } from '../effects/cards/die-pick.tsx';
import { BoundField } from '../bound-field.tsx';
import { usersOf, usageKey } from '../usage.ts';
import type { UsageIndex } from '../usage.ts';
import { useWorld } from '../../../store/world.ts';
import type { WorldState } from '../../../store/world.ts';
import type { System, RollEdit, RollEditOp, Sheet } from '@vtt/schema';
import { useT } from '../../../i18n/author.ts';

type EditSystem = WorldState['editSystem'];
type Op = Record<string, unknown>;

export type Action = 'reroll' | 'addDie' | 'dieStep' | 'plus' | 'shiftVersus' | 'shiftDegree' | 'flip' | 'dropDie';

export const ACTIONS: readonly Action[] = ['reroll', 'addDie', 'dieStep', 'plus', 'shiftVersus', 'shiftDegree', 'flip', 'dropDie'];

const LACKING: readonly Action[] = ['dropDie'];

const only = (op: Op | undefined, keys: readonly string[]): boolean => Boolean(op) && Object.keys(op!).every(key => key === 'op' || keys.includes(key));

export function actionOf(ops: readonly Op[]): Action | null {
  const [first, second] = ops;
  if (ops.length === 2 && first?.op === 'addDie' && (second?.op === 'keepBest' || second?.op === 'keepWorst')) {
    const samePart = (first.part ?? '') === (second.part ?? '');
    return samePart && only(first, ['part']) && only(second, ['n', 'part']) && Number(second.n ?? 1) === 1 ? 'reroll' : null;
  }
  if (ops.length !== 1 || !first) return null;
  const kind = String(first.op);
  if (kind === 'reroll') return only(first, ['n', 'part']) ? 'reroll' : null;
  if (kind === 'addDie') return only(first, ['count', 'part']) ? 'addDie' : null;
  if (kind === 'dieStep') return only(first, ['by', 'part']) ? 'dieStep' : null;
  if (kind === 'shiftVersus' || kind === 'shiftDegree') return only(first, ['by']) ? kind : null;
  if (kind === 'flip') return only(first, ['prefer', 'part']) ? 'flip' : null;
  if (kind === 'plus') return 'plus';
  return null;
}

const template = (key: string): Op => JSON.parse(JSON.stringify(editPalette().find(p => p.key === key)?.op ?? { op: key })) as Op;

export function opsFor(action: Action): Op[] {
  if (action === 'reroll') return [template('addDie'), template('keepBest')];
  if (action === 'flip') return [{ op: 'flip' }];
  return [template(action)];
}

type Take = 'best' | 'worst' | 'fresh';
const takeOf = (ops: readonly Op[]): Take => (ops[0]?.op === 'reroll' ? 'fresh' : ops[1]?.op === 'keepWorst' ? 'worst' : 'best');

export interface Parts { name: string; label: string }

function PartSelect({ value, parts, onChange }: { value: string; parts: readonly Parts[]; onChange: (part: string) => void }) {
  const t = useT('rolls');
  if (!parts.length) return <span className="edit-how__word">{t('edits.how.whole')}</span>;
  return <Select label={t('edits.chip.whichPart')} value={value} options={[['', t('edits.how.whole')], ...parts.map(p => [p.name, p.label] as const)] as never} onChange={onChange} />;
}

function Num({ value, label, onCommit }: { value: number; label: string; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input className="input input--num edit-how__num" aria-label={label} placeholder={String(value)} value={draft ?? String(value)}
      onChange={e => { setDraft(e.target.value); const n = Number(e.target.value); if (Number.isFinite(n) && e.target.value.trim() !== '') onCommit(n); }}
      onBlur={() => setDraft(null)} />
  );
}

function HowRow({ action, ops, system, parts, setOps }: { action: Action; ops: Op[]; system: System; parts: readonly Parts[]; setOps: (change: (ops: Op[]) => void) => void }) {
  const t = useT('rolls');
  const first = ops[0] ?? {};
  const part = String(first.part ?? '');
  const setPart = (next: string) => setOps(list => { for (const op of list) { if (next) op.part = next; else delete op.part; } });
  const label = t(`edits.action.${action}.title`);
  if (action === 'reroll') {
    const take = takeOf(ops);
    return (
      <div className="edit-how">
        <span className="edit-how__word">{label}</span>
        <PartSelect value={part} parts={parts} onChange={setPart} />
        <span className="edit-how__word">{t('edits.how.andTake')}</span>
        <Segmented value={take} options={(['best', 'worst', 'fresh'] as const).map(key => ({ key, label: t(`edits.how.take.${key}`), title: t(`edits.how.takeTip.${key}`) }))}
          onChange={next => setOps(list => {
            const keep = part ? { part } : {};
            if (next === 'fresh') list.splice(0, list.length, { ...template('rerollLow'), ...keep });
            else list.splice(0, list.length, { ...template('addDie'), ...keep }, { ...template(next === 'best' ? 'keepBest' : 'keepWorst'), ...keep });
          })} />
        {take === 'fresh' ? (
          <>
            <span className="edit-how__word">{t('edits.how.upTo')}</span>
            <Num value={Number(first.n ?? 1)} label={t('edits.how.upTo')} onCommit={n => setOps(list => { list[0]!.n = n; })} />
          </>
        ) : null}
      </div>
    );
  }
  if (action === 'addDie') {
    return (
      <div className="edit-how">
        <span className="edit-how__word">{label}</span>
        <span className="edit-how__count"><BoundField value={(first.count as never) ?? ''} placeholder={t('edits.chip.howMany')}
          onChange={value => setOps(list => { if (value === null || value === 1) delete list[0]!.count; else list[0]!.count = value; })} /></span>
        <span className="edit-how__word">{t('edits.how.into')}</span>
        <PartSelect value={part} parts={parts} onChange={setPart} />
      </div>
    );
  }
  if (action === 'plus') {
    return (
      <div className="edit-how">
        <span className="edit-how__word">{label}</span>
        <AddendPick source={first} system={system} where={t('edits.chip.plusWhere')} dieOnly onChange={change => setOps(list => change(list[0]!))} />
      </div>
    );
  }
  if (action === 'flip') {
    return (
      <div className="edit-how">
        <span className="edit-how__word">{label}</span>
        <Segmented value={String(first.prefer ?? 'low')} options={(['low', 'high'] as const).map(key => ({ key, label: t(`edits.how.prefer.${key}`) }))}
          onChange={next => setOps(list => { if (next === 'low') delete list[0]!.prefer; else list[0]!.prefer = next; })} />
        <PartSelect value={part} parts={parts} onChange={setPart} />
      </div>
    );
  }
  const by = Number(first.by ?? 0);
  return (
    <div className="edit-how">
      <span className="edit-how__word">{label}</span>
      <span className="edit-how__word">{t('edits.how.by')}</span>
      <Num value={by} label={t('edits.how.by')} onCommit={n => setOps(list => { list[0]!.by = n; })} />
      {action === 'dieStep' ? <PartSelect value={part} parts={parts} onChange={setPart} /> : null}
      <span className="faint">{t(`edits.how.byHint.${action}`)}</span>
    </div>
  );
}

const dropped = (card: { dice: { value: number }[]; kept?: number }, at: number): boolean => {
  if (card.kept === undefined || card.dice.length < 2) return false;
  return card.dice.findIndex(die => die.value === card.kept) !== at;
};

const queue = (numbers: number[]) => { let at = 0; return (sides: number) => { const n = numbers[at++ % numbers.length]!; return 1 + (n % sides); }; };

function EditTrial({ wordKey, edit, system }: { wordKey: string; edit: RollEdit; system: System }) {
  const t = useT('rolls');
  const compendium = useWorld(s => s.compendium);
  const [again, setAgain] = useState(0);
  const field = useMemo(() => {
    const all = fieldsOf(system);
    for (const roll of Object.values(system.rolls ?? {})) {
      for (const one of roll.fields) {
        const hit = all.find(f => f.home === one.table && (f.cell ? f.cell.column === one.column : f.tag === one.column));
        if (hit) return hit;
      }
    }
    return null;
  }, [system]);
  const sheet = useMemo(() => mannequin(system as never, 'proba_a', t('trial.sheet')) as Sheet, [system, t]);
  const tried = useMemo(() => {
    if (!field) return null;
    const go = (claims: string[], numbers: number[]) => {
      try {
        const out = perform({ system: system as never, compendium: compendium as never, clock: null, sheets: [sheet as never], die: queue(numbers) }, { op: 'roll', sheetId: sheet.id, tag: field.tag, claims });
        const card = out.cards.flatMap(one => one?.rows ?? []).find(row => row.kind === 'roll');
        return card && card.kind === 'roll' ? card : null;
      } catch {
        return null;
      }
    };
    let first: { plain: ReturnType<typeof go>; edited: ReturnType<typeof go> } | null = null;
    for (let tries = 0; tries < 24; tries++) {
      const numbers = Array.from({ length: 64 }, () => Math.floor(Math.random() * 10000));
      const pair = { plain: go([], numbers), edited: go([wordKey], numbers) };
      first ??= pair;
      if (pair.edited?.edits.length) return { ...pair, tries: tries + 1 };
    }
    return { ...(first ?? { plain: null, edited: null }), tries: 0 };
  }, [system, compendium, sheet, field, wordKey, again]);
  const name = edit.label || wordKey;
  const touched = Boolean(tried?.edited?.edits.length);
  return (
    <aside className="dialog-split__aside roll-trial">
      <div className="roll-trial__head">
        <span className="dialog-split__aside-title">{t('trial.title')}</span>
        <Button size="sm" onClick={() => setAgain(n => n + 1)} disabled={!field}>{t('trial.again')}</Button>
      </div>
      {field && tried?.plain ? (
        <>
          <span className="faint">{field.label}</span>
          <div className="roll-trial__card">
            <span className="roll-trial__sub">{t('edits.trial.plain')}</span>
            <div className="roll-trial__dice">
              {tried.plain.dice.map((die, at) => <span key={at} className="roll-trial__die roll-trial__die--plain">{die.value}</span>)}
              <span className="roll-trial__total">{t('edits.trial.total', { n: tried.plain.total })}</span>
            </div>
          </div>
          <div className={`roll-trial__card${touched ? ' roll-trial__card--on' : ''}`}>
            <span className="roll-trial__sub">{t('edits.trial.with', { name })}</span>
            {tried.edited && touched ? (
              <div className="roll-trial__dice">
                {tried.edited.dice.map((die, at) => (
                  <span key={at} className="roll-trial__pair">
                    {die.was !== undefined ? <s className="roll-trial__die roll-trial__die--gone">{die.was}</s> : null}
                    <span className={`roll-trial__die${dropped(tried.edited!, at) ? ' roll-trial__die--gone' : ''}`}>{die.value}</span>
                  </span>
                ))}
                <span className="roll-trial__total">{t('edits.trial.total', { n: tried.edited.total })}</span>
              </div>
            ) : <span className="faint">{t('edits.trial.notHere')}</span>}
          </div>
          {touched && tried.tries > 1 ? <span className="dialog-step__hint">{t('edits.trial.tries', { count: tried.tries })}</span> : null}
          <span className="roll-trial__sub">{t('edits.trial.knows')}</span>
          <table className="roll-trial__out">
            <tbody>
              <tr><td>{t('trial.edited')}</td><td>{touched ? t('trial.yes') : t('trial.no')}</td></tr>
              <tr><td>{t('edits.trial.which')}</td><td>{touched ? tried.edited!.edits.join(', ') : '—'}</td></tr>
            </tbody>
          </table>
        </>
      ) : <p className="faint">{t('edits.trial.noRoll')}</p>}
    </aside>
  );
}

function unlinkFrom(edit: RollEdit, key: string): void {
  if (!edit.cancels) return;
  edit.cancels = edit.cancels.filter(one => one !== key);
  if (!edit.cancels.length) delete edit.cancels;
}

export function RollEditDialog({ wordKey, edit, system, editSystem, usage, parts, more, onClose, onDelete }: {
  wordKey: string; edit: RollEdit; system: System; editSystem: EditSystem; usage: UsageIndex; parts: readonly Parts[];
  more: React.ReactNode; onClose: () => void; onDelete: (() => void) | null;
}) {
  const t = useT('rolls');
  const tu = useT('ui');
  const ops = (edit.ops ?? []) as Op[];
  const action = actionOf(ops);
  const [own, setOwn] = useState(action === null && ops.length > 0);
  const change = (fn: (cur: RollEdit) => void) => editSystem(draft => { const cur = draft.roll_edits?.[wordKey]; if (cur) fn(cur); });
  const setOps = (fn: (list: Op[]) => void) => change(cur => { const list = (cur.ops ?? []) as Op[]; fn(list); cur.ops = list as RollEditOp[]; });
  const dict = system.roll_edits ?? {};
  const nameOf = (key: string) => dict[key]?.label || key;
  const linked = Object.keys(dict).filter(other => cancels(dict, wordKey, other));
  const dangling = (edit.cancels ?? []).filter(other => !dict[other]);
  const free = Object.keys(dict).filter(other => other !== wordKey && !linked.includes(other));
  const unlink = (other: string) => editSystem(draft => {
    const all = draft.roll_edits ?? {};
    if (all[wordKey]) unlinkFrom(all[wordKey]!, other);
    if (all[other]) unlinkFrom(all[other]!, wordKey);
  });
  const link = (other: string) => editSystem(draft => {
    const all = draft.roll_edits ?? {};
    if (!all[wordKey] || !all[other]) return;
    all[wordKey]!.cancels = [...new Set([...(all[wordKey]!.cancels ?? []), other])];
    all[other]!.cancels = [...new Set([...(all[other]!.cancels ?? []), wordKey])];
  });
  const users = [...new Set((usage.get(usageKey('rollEdit', wordKey)) ?? []).map(where =>
    (where.tab === 'effects' && where.effect ? system.effects?.[where.effect]?.label || null : null) ?? usersOf(new Map([[usageKey('rollEdit', wordKey), [where]]]), 'rollEdit', wordKey, system)[0] ?? ''))].filter(Boolean);
  const said = [
    ops.length ? joinReadback(editReadback({ ops: ops as never }, system)) : '',
    edit.stacks ? t('edits.said.stacks') : t('edits.said.once'),
    linked.length ? t('edits.said.cancels', { list: linked.map(other => `«${nameOf(other)}»`).join(', ') }) : '',
  ].filter(Boolean).join(' ');
  const title = (
    <input className="dialog__title-input" value={edit.label ?? ''} placeholder={t('edits.word.namePlaceholder')} aria-label={t('edits.word.name')}
      onChange={e => { const label = e.target.value; change(cur => { cur.label = label; }); }} />
  );
  const footer = (
    <>
      {onDelete ? <DangerButton onConfirm={onDelete}>{t('edits.word.delete')}</DangerButton>
        : <Button variant="danger" disabled title={t('edits.word.usedTitle')}>{t('edits.word.delete')}</Button>}
      <span className="spacer" />
      <span className="dialog__live">{tu('dialog.live')}</span>
      <Button variant="primary" onClick={onClose}>{tu('dialog.done')}</Button>
    </>
  );
  return (
    <Dialog open eyebrow={t('edits.eyebrow', { system: system.name ?? '' })} title={title} label={t('edits.dialog')} sub={said} wide onClose={onClose} footer={footer}>
      <div className="dialog-split">
        <div className="stack">
          <DialogStep n={1} title={t('edits.step.does')}>
            <div className="edit-actions" role="radiogroup" aria-label={t('edits.step.does')}>
              {ACTIONS.map(key => {
                const lacking = LACKING.includes(key);
                const on = !own && action === key;
                return (
                  <button key={key} type="button" role="radio" aria-checked={on} disabled={lacking}
                    className={`choice-card edit-actions__card${on ? ' edit-actions__card--on' : ''}`}
                    title={lacking ? t('edits.action.lacking') : undefined}
                    onClick={() => { setOwn(false); if (action !== key) setOps(list => { list.splice(0, list.length, ...opsFor(key)); }); }}>
                    <span className="choice-card__title">{t(`edits.action.${key}.title`)}</span>
                    <span className="choice-card__hint">{t(`edits.action.${key}.hint`)}</span>
                  </button>
                );
              })}
            </div>
            {!own && action ? <HowRow action={action} ops={ops} system={system} parts={parts} setOps={setOps} /> : null}
            <button type="button" className="linkish edit-own" aria-expanded={own} onClick={() => setOwn(on => !on)}>{t('edits.action.own')} {own ? '▾' : '▸'}</button>
            {own ? more : null}
          </DialogStep>
          <DialogStep n={2} title={t('edits.step.joins')}>
            <SettingRow label={t('edits.cancels.label')}>
              <div className="edit-join">
                {linked.map(other => (
                  <span key={other} className="chip chip--cancel">
                    {nameOf(other)}
                    <button className="chip__x" type="button" title={t('edits.cancels.unlink')} onClick={() => unlink(other)}>×</button>
                  </span>
                ))}
                {dangling.map(other => (
                  <span key={other} className="chip chip--bad">
                    {t('edits.cancels.missing', { name: other })}
                    <button className="chip__x" type="button" title={t('edits.cancels.dropLink')} onClick={() => unlink(other)}>×</button>
                  </span>
                ))}
                {free.length ? <AddCombo prompt={t('edits.cancels.addWord')} options={free.map(other => ({ value: other, label: nameOf(other) }))} onPick={link} /> : null}
                <span className="faint">{t('edits.cancels.both')}</span>
              </div>
            </SettingRow>
            <SettingRow label={t('edits.cancels.many')}>
              <Segmented value={edit.stacks ? 'every' : 'one'} options={[{ key: 'one', label: t('edits.cancels.stackOne'), title: t('edits.cancels.stackTip') }, { key: 'every', label: t('edits.cancels.stackEach'), title: t('edits.cancels.stackTip') }]}
                onChange={next => change(cur => { if (next === 'every') cur.stacks = true; else delete cur.stacks; })} />
            </SettingRow>
          </DialogStep>
          <DialogStep n={3} title={t('edits.step.where')}>
            <div className="edit-rolls">
              <RollsPick system={system} tips value={{ tags: edit.tags, anyTags: edit.anyTags, notTags: edit.notTags }}
                onChange={(key, list) => change(cur => { if (list.length) cur[key] = list; else delete cur[key]; })} />
            </div>
            <SettingRow label={t('edits.where.claim')}>
              <Segmented value={edit.once ? 'one' : 'all'} options={[
                { key: 'never', label: t('edits.where.claimNever'), title: t('edits.where.claimNeverTip'), dim: true, disabled: true },
                { key: 'one', label: t('edits.cancels.onceOne'), title: t('edits.cancels.onceTip') },
                { key: 'all', label: t('edits.cancels.onceAll'), title: t('edits.cancels.onceTip') },
              ]}
                onChange={next => change(cur => { if (next === 'one') cur.once = true; else delete cur.once; })} />
            </SettingRow>
            <SettingRow label={t('edits.where.users')}>
              <div className="edit-join">
                {users.length ? users.map(user => <span key={user} className="chip">{user}</span>) : <span className="faint">{t('edits.where.noUsers')}</span>}
              </div>
            </SettingRow>
          </DialogStep>
        </div>
        <EditTrial wordKey={wordKey} edit={edit} system={system} />
      </div>
    </Dialog>
  );
}
