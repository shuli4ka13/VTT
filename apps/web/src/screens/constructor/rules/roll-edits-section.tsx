import { BoundField } from '../bound-field.tsx';
import type { Bound } from '../bound-field.tsx';
import { useState } from 'react';
import { editPalette, paletteKeyOf, fitsPlace, dieKindsOf as kindsOf, placesOf, ROLL_KIND_WORDS, ADVANTAGE_METHODS, installMethod } from '@vtt/engine';
import { editNotation, editReadback, joinReadback } from '../readback.ts';
import { Card, CardHead, Select, Dialog, SummaryRow, AddDashed } from '../../../ui/primitives.tsx';
import { RollEditDialog } from './roll-edit-dialog.tsx';
import { AddendPick } from '../effects/cards/die-pick.tsx';
import { newRollEdit } from '../factory.ts';
import { inUse as isUsed } from '../usage.ts';
import type { UsageIndex } from '../usage.ts';
import type { System, RollEdit, RollEditOp } from '@vtt/schema';
import type { WorldState } from '../../../store/world.ts';
import { useT, t } from '../../../i18n/author.ts';

type EditSystem = WorldState['editSystem'];
interface Props { system: System; editSystem: EditSystem; usage: UsageIndex }

const PART_ABLE = ['addDie', 'keepBest', 'keepWorst', 'dieStep', 'explode', 'flip', 'reroll'];

const PLUS = 'plus';

const addRollEdit = (editSystem: EditSystem): string | null => {
  let key: string | null = null;
  editSystem(draft => {
    const made = newRollEdit(draft);
    (draft.roll_edits ??= {})[made.key] = made.value;
    key = made.key;
  });
  return key;
};

const addFromCatalog = (editSystem: EditSystem, methodId: string) => editSystem(draft => {
  installMethod(draft, methodId);
});

function opWord(op: { op: string; [k: string]: unknown }): string {
  const key = paletteKeyOf(op);
  return editPalette().find(p => p.key === key)?.label ?? op.op;
}

function addOptions(system: System): (readonly [string, string] | readonly [string, string, string])[] {
  const palette = editPalette();
  const places = placesOf(system).filter(place => place.kind !== null);
  const kinds = kindsOf(system);
  if (!places.length) return palette.map(p => [p.key, p.label] as const);
  const out: (readonly [string, string, string])[] = [];
  const placed = new Set<string>();
  for (const kind of kinds) {
    for (const entry of palette) {
      if (!places.some(place => place.kind === kind && fitsPlace(entry.op, place))) continue;
      placed.add(entry.key);
      out.push([`${kind}:${entry.key}`, entry.label, ROLL_KIND_WORDS[kind]] as const);
    }
  }
  for (const entry of palette) if (!placed.has(entry.key)) out.push([`other:${entry.key}`, entry.label, t('rolls:edits.other')] as const);
  return out;
}

function partsOf(system: System): { name: string; label: string }[] {
  const seen = new Map<string, string>();
  for (const constant of Object.values(system.constants ?? {})) {
    for (const term of constant.dice ?? []) {
      if (term.name && !seen.has(term.name)) seen.set(term.name, term.label || term.name);
    }
  }
  return [...seen].map(([name, label]) => ({ name, label }));
}

export function AdvantagePalette({ system, editSystem, onAdded }: {
  system: System;
  editSystem: EditSystem;
  onAdded: () => void;
}) {
  const t = useT('rolls');
  return (
    <div className="palette">
      {ADVANTAGE_METHODS.map(method => {
        const already = method.recipes.every(recipe => Boolean(system.roll_edits?.[recipe.key]));
        const first = method.examples[0];
        const shut = already || !method.implemented;
        return (
          <button
            key={method.id}
            type="button"
            className="card card--pick"
            disabled={shut}
            title={t('edits.palette.title')}
            onClick={() => { addFromCatalog(editSystem, method.id); onAdded(); }}
          >
            <span className="card__title">{method.label}</span>
            <span className="card__sub">
              {!method.implemented ? t('edits.palette.none')
                : already ? t('edits.palette.already')
                  : first ? `${first.system}: ${first.example}` : ''}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const NUMBER_KEYS = ['n', 'by', 'sides', 'least'] as const;

const templateOf = (op: Record<string, unknown>): Record<string, unknown> =>
  (editPalette().find(entry => entry.key === paletteKeyOf(op as RollEditOp))?.op ?? {}) as Record<string, unknown>;

export const numberKeyOf = (op: Record<string, unknown>): string | null =>
  NUMBER_KEYS.find(key => key in op) ?? NUMBER_KEYS.find(key => key in templateOf(op)) ?? null;

function OpChip({ op, system, parts, onNumber, onCount, onPart, onChange, onRemove }: {
  op: Record<string, unknown>;
  system: System;
  parts: { name: string; label: string }[];
  onNumber: (value: number) => void;
  onCount: (value: Bound | null) => void;
  onPart: (part: string) => void;
  onChange: (change: (it: Record<string, unknown>) => void) => void;
  onRemove: () => void;
}) {
  const t = useT('rolls');
  if (op.op === PLUS) {
    return (
      <span className="chip chip--formula">
        {t('edits.chip.plus')}
        <span className="chip__formula">
          <AddendPick source={op} system={system} where={t('edits.chip.plusWhere')} dieOnly onChange={onChange} />
        </span>
        <button className="chip__x" type="button" title={t('common:removeLower')} onClick={onRemove}>×</button>
      </span>
    );
  }
  const numeric = numberKeyOf(op);
  const askPart = parts.length > 0 && PART_ABLE.includes(String(op.op));
  return (
    <span className="chip">
      {opWord(op as { op: string })}
      {numeric ? (
        <ChipNum value={Number(op[numeric] ?? templateOf(op)[numeric] ?? 0)} onCommit={onNumber} />
      ) : null}
      {op.op === 'addDie' ? (
        <span className="chip__count"><BoundField value={op.count ?? ''} placeholder={t('edits.chip.howMany')} onChange={onCount} /></span>
      ) : null}
      {op.op === 'explode' ? (
        <select
          className="chip__part"
          aria-label={t('edits.chip.howManyTimes')}
          value={Number(op.limit) === 1 ? 'once' : 'chain'}
          onChange={e => onChange(it => { if (e.target.value === 'once') it.limit = 1; else delete it.limit; })}
        >
          <option value="chain">{t('edits.chip.untilFalls')}</option>
          <option value="once">{t('edits.chip.once')}</option>
        </select>
      ) : null}
      {askPart ? (
        <select
          className="chip__part"
          aria-label={t('edits.chip.whichPart')}
          value={String(op.part ?? '')}
          onChange={e => onPart(e.target.value)}
        >
          <option value="">{t('edits.chip.wholeRoll')}</option>
          {parts.map(p => <option key={p.name} value={p.name}>{p.label}</option>)}
        </select>
      ) : null}
      <button className="chip__x" type="button" title={t('common:removeLower')} onClick={onRemove}>×</button>
    </span>
  );
}

function OpsRow({ wordKey, edit, system, editSystem, parts }: {
  wordKey: string;
  edit: RollEdit;
  system: System;
  editSystem: EditSystem;
  parts: { name: string; label: string }[];
}) {
  const t = useT('rolls');
  const ops = (edit.ops ?? []) as Record<string, unknown>[];
  const opAt = (i: number) => (draft: System) => draft.roll_edits?.[wordKey]?.ops?.[i] as Record<string, unknown> | undefined;
  return (
    <div className="dict-row dict-row--wrap roll-word__ops">
      {ops.map((op, i) => (
        <OpChip
          key={i}
          op={op}
          system={system}
          parts={parts}
          onNumber={value => editSystem(draft => {
            const target = opAt(i)(draft);
            const field = target ? numberKeyOf(target) : null;
            if (target && field) target[field] = value;
          })}
          onCount={value => editSystem(draft => {
            const target = opAt(i)(draft);
            if (!target) return;
            if (value === null || value === 1) delete target.count; else target.count = value;
          })}
          onPart={part => editSystem(draft => {
            const target = opAt(i)(draft);
            if (!target) return;
            if (part) target.part = part; else delete target.part;
          })}
          onChange={change => editSystem(draft => {
            const target = opAt(i)(draft);
            if (target) change(target);
          })}
          onRemove={() => editSystem(draft => {
            draft.roll_edits?.[wordKey]?.ops?.splice(i, 1);
          })}
        />
      ))}
      <Select
        value=""
        options={[['', t('edits.word.add')], ...addOptions(system)] as never}
        onChange={pick => {
          const chosen = editPalette().find(p => p.key === pick.slice(pick.indexOf(':') + 1));
          if (!chosen) return;
          editSystem(draft => {
            const cur = draft.roll_edits?.[wordKey];
            if (!cur) return;
            cur.ops ??= [];
            cur.ops.push(JSON.parse(JSON.stringify(chosen.op)));
          });
        }}
      />
    </div>
  );
}

function unlinkFrom(edit: RollEdit, key: string): void {
  if (!edit.cancels) return;
  edit.cancels = edit.cancels.filter(one => one !== key);
  if (!edit.cancels.length) delete edit.cancels;
}

export const editSaid = (edit: RollEdit, system: System): string => {
  const ops = (edit.ops ?? []) as Record<string, unknown>[];
  if (!ops.length) return '';
  const narrowed = Boolean(edit.tags?.length || edit.anyTags?.length);
  return (narrowed ? null : editNotation({ ops }, system)) ?? joinReadback(editReadback({ ops }, system));
};

export function RollEditsSection({ system, editSystem, usage }: Props) {
  const t = useT('rolls');
  const entries = Object.entries(system.roll_edits ?? {});
  const parts = partsOf(system);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<'empty' | 'ready' | null>(null);
  const opened = open ? entries.find(([key]) => key === open) : undefined;

  return (
    <Card>
      <CardHead
        title={<>{t('edits.section.title')}{entries.length ? <span className="card__count">{entries.length}</span> : null}</>}
        sub={t('edits.section.sub')}
      />
      {entries.length === 0 ? (
        <span className="faint">{t('edits.section.empty')}</span>
      ) : (
        <div className="summary-list">
          {entries.map(([key, edit]) => (
            <SummaryRow key={key} name={edit.label || t('edits.word.namePlaceholder')} said={editSaid(edit, system)}
              {...((edit.ops ?? []).length ? {} : { bad: t('edits.word.empty') })}
              onClick={() => setOpen(key)} />
          ))}
        </div>
      )}
      <AddDashed onClick={() => setAdding('empty')}>{t('edits.section.add')}</AddDashed>
      <Dialog open={adding !== null} title={t('edits.section.newTitle')} label={t('edits.section.newLabel')} onClose={() => setAdding(null)} wide>
        <div className="under-tabs" role="tablist">
          {(['empty', 'ready'] as const).map(key => (
            <button key={key} type="button" role="tab" aria-selected={adding === key}
              className={`under-tabs__tab${adding === key ? ' under-tabs__tab--on' : ''}`}
              onClick={() => setAdding(key)}>{t(`edits.section.tab.${key}`)}</button>
          ))}
        </div>
        {adding === 'ready' ? <AdvantagePalette system={system} editSystem={editSystem} onAdded={() => setAdding(null)} /> : (
          <div className="add-cards">
            <button type="button" className="add-card" onClick={() => { setAdding(null); setOpen(addRollEdit(editSystem)); }}>
              <span className="add-card__title">{t('edits.section.emptyTitle')}</span>
              <span className="add-card__hint">{t('edits.section.emptyHint')}</span>
            </button>
          </div>
        )}
      </Dialog>
      {opened ? (
        <RollEditDialog wordKey={opened[0]} edit={opened[1]} system={system} editSystem={editSystem} usage={usage} parts={parts} onClose={() => setOpen(null)}
          more={<OpsRow wordKey={opened[0]} edit={opened[1]} system={system} editSystem={editSystem} parts={parts} />}
          onDelete={isUsed(usage, 'rollEdit', opened[0]) ? null : () => {
            const key = opened[0];
            setOpen(null);
            editSystem(draft => {
              delete draft.roll_edits?.[key];
              for (const other of Object.values(draft.roll_edits ?? {})) unlinkFrom(other, key);
            });
          }} />
      ) : null}
    </Card>
  );
}

function ChipNum({ value, onCommit }: { value: number; onCommit: (n: number) => void }) {
  const t = useT('rolls');
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="chip__num"
      aria-label={t('edits.chip.howMany')}
      value={draft ?? String(value)}
      onChange={e => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (Number.isFinite(n) && e.target.value.trim() !== '') onCommit(n);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
