import { ButtonEditor } from './button-editor.tsx';
import { IconPick } from '../../ui/icon-pick.tsx';
import { useWorld, useBook, freeId } from '../../store/world.ts';
import { ModifiersEditor } from './modifiers.tsx';
import { newRecordKind, newBinding, newProp } from './factory.ts';
import { Columns } from '../../ui/layout.tsx';
import { useLookupPane } from './lookup-panel.tsx';
import { RecordsOverview } from './records-overview.tsx';
import {
  Card, CardHead, Field, Input, Select, Button, Verdict, Chip, DangerButton, LabelInput, Fold,
} from '../../ui/primitives.tsx';
import type { System, SheetKind, Table } from '@vtt/schema';
import { argsWithProps, propKeysOf, recordKinds, sheetKinds, recordsOf, DESK_ID, kindWord, blockOf, labelBlock, GEAR_BLOCK, gearBlockLabel, blockLabel, makerOf, tableColumnsOf } from '@vtt/engine';
import type { RecordKind, AnyKind } from '@vtt/engine';
import { TableColumnCard } from './rules/tables-section.tsx';
import { useState } from 'react';
import { BlockPick } from './block-pick.tsx';
import { GrantsEditor } from './grants-editor.tsx';
import { createEffect } from './effects/factory.ts';
import { focusNew } from '../../ui/focus-new.ts';
import { useT, t as tr } from '../../i18n/author.ts';

const SUMMARY_LENGTH = 40;

const moreSummary = (kind: { icon?: string; hint?: string }): string | undefined => {
  const letters = Array.from(kind.hint ?? '');
  const hint = letters.length > SUMMARY_LENGTH ? `${letters.slice(0, SUMMARY_LENGTH).join('').trimEnd()}…` : kind.hint;
  return [kind.icon, hint].filter(Boolean).join(' · ') || undefined;
};

const basis = () => [
  ['item', tr('records:basis.item')],
  ['action', tr('records:basis.action')],
] as const;

function SheetKindCards({ id, kind, system, edit }: {
  id: string;
  kind: SheetKind;
  system: System;
  edit: (change: (draft: SheetKind) => void) => void;
}) {
  const t = useT('records');
  const editSystem = useWorld(s => s.editSystem);
  const common = (system.grants ?? []).map(key => system.effects[key]?.label || key);
  return (
    <>
      <Card>
        <CardHead
          title={t('sheetKind.grants.title')}
          sub={t('sheetKind.grants.sub')}
        />
        <GrantsEditor system={system} value={kind.grants}
          onCreate={() => createEffect('passive', (draft, key) => {
            const own = draft.sheets?.[id];
            if (own) own.grants = [...(own.grants ?? []), key];
          })}
          onChange={next => edit(draft => { if (next) draft.grants = next; else delete draft.grants; })} />
      </Card>
      {common.length ? <span className="faint">{t('sheetKind.grants.common', { names: common.map(name => `«${name}»`).join(', ') })}</span> : null}
      <Card>
        <CardHead title={t('sheetKind.fields.title')} />
        <ModifiersEditor
          empty={{ title: t('sheetKind.fields.emptyTitle'), hint: t('sheetKind.fields.emptyHint') }}
          fieldsOnly
          fieldLabel={t('sheetKind.fields.add')}
          system={system}
          editSystem={editSystem}
          title=""
          modifiers={kind.modifiers ?? []}
          onEdit={change => edit(draft => { change(draft.modifiers ??= []); if (!draft.modifiers.length) delete draft.modifiers; })}
        />
      </Card>
    </>
  );
}

const onSheet = () => [
  ['sheet', tr('records:onSheet.sheet')],
  ['service', tr('records:onSheet.service')],
] as const;

export function SheetKindEditor({ id, kind, system }: { id: string; kind: SheetKind; system: System }) {
  const t = useT('records');
  const editSystem = useWorld(s => s.editSystem);
  const edit = (change: (draft: SheetKind) => void) => editSystem(draft => {
    const target = draft.sheets?.[id];
    if (target) change(target);
  });
  const peers = sheetKinds(system).filter(([key]) => key !== id);
  return (
    <>
      <div className="row">
        <Field label={t('sheetKind.extends')} hint={t('sheetKind.extendsHint')}>
          <Select
            value={kind.extends ?? ''}
            options={[['', t('sheetKind.standalone')], ...peers.map(([key, other]) => [key, other.label ?? key] as const)] as never}
            onChange={next => edit(draft => {
              if (next) draft.extends = next; else delete draft.extends;
              if (draft.makes === (next ? makerOf(system, next) : 'all')) delete draft.makes;
            })}
          />
        </Field>
        {id === DESK_ID ? null : (
          <Field label={t('sheetKind.makes')} hint={t('sheetKind.makesHint')}>
            <Select<'all' | 'gm'>
              value={makerOf(system, id)}
              options={[['all', t('sheetKind.makesAll')], ['gm', t('sheetKind.makesGm')]]}
              onChange={next => edit(draft => {
                const inherited = kind.extends ? makerOf(system, kind.extends) : 'all';
                if (next === inherited) delete draft.makes; else draft.makes = next;
              })}
            />
          </Field>
        )}
      </div>
      <Fold title={t('common:more')} summary={moreSummary(kind)}>
        <div className="row">
          <Field label={t('sheetKind.icon')}>
            <IconPick value={kind.icon ?? ''} placeholder="🛡" onChange={next => edit(draft => { if (next.trim()) draft.icon = next.trim(); else delete draft.icon; })} />
          </Field>
          <Field label={t('sheetKind.hint')}>
            <Input value={kind.hint ?? ''} onChange={next => edit(draft => { if (next.trim()) draft.hint = next; else delete draft.hint; })} />
          </Field>
        </div>
      </Fold>
      <SheetKindCards id={id} kind={kind} system={system} edit={edit} />
    </>
  );
}

export function RecordsTab() {
  const t = useT('records');
  const system = useWorld(s => s.system);
  const activeKind = useWorld(s => s.activeRecordKind);
  const pick = useWorld(s => s.pick);
  const editSystem = useWorld(s => s.editSystem);

  const kinds = recordKinds(system) as [string, AnyKind][];
  const active = kinds.find(([key]) => key === activeKind)?.[1];

  const add = () => {
    focusNew(t('common:name.kind'));
    const made = newRecordKind(system);
    editSystem(draft => { (draft.tables ??= {})[made.key] = made.value; if (blockLabel(draft, GEAR_BLOCK) === GEAR_BLOCK) labelBlock(draft, GEAR_BLOCK, gearBlockLabel()); });
    pick({ activeRecordKind: made.key });
  };

  const lookup = useLookupPane();

  if (!active || !activeKind) return <Columns {...(lookup ? { right: lookup } : {})} main={{ body: <RecordsOverview onAdd={add} /> }} />;

  const block = blockOf(system, active);
  return (
    <Columns
      {...(lookup ? { right: lookup } : {})}
      main={{
        body: (
          <>
            <div className="effects-crumbs">
              <button type="button" className="effects-crumbs__back" onClick={() => pick({ activeRecordKind: null })}>{t('overview.back')}</button>
              {block ? <><span className="effects-crumbs__sep" aria-hidden>/</span><span className="effects-crumbs__group">{blockLabel(system, block)}</span></> : null}
            </div>
            <KindEditor key={activeKind} id={activeKind} kind={active} system={system} />
          </>
        ),
      }}
    />
  );
}

function BuiltIn({ kindId, system }: { kindId: string; system: System }) {
  const t = useT('records');
  const editSystem = useWorld(s => s.editSystem);
  const records = (system.library ?? []).filter(record => record.table === kindId);
  const book = useWorld(s => s.compendium);
  const candidates = recordsOf(book).filter(record => record.table === kindId && !records.some(own => own.id === record.id));
  if (!records.length && !candidates.length) return null;

  return (
    <Fold title={t('builtIn.title')} count={records.length}>
      <span className="faint">{t('builtIn.note')}</span>
      <div className="inline inline--tight">
        {records.map(record => (
          <Chip
            key={record.id}
            {...(record.description ? { title: record.description } : {})}
            onRemove={() => editSystem(draft => {
              draft.library = (draft.library ?? []).filter(r => r.id !== record.id);
              if (!draft.library.length) delete draft.library;
            })}
          >
            {record.label ?? record.id}
          </Chip>
        ))}
        {candidates.length ? (
          <Select<string>
            value=""
            options={[['', t('builtIn.fromBook')], ...candidates.map(record => [record.id, record.label ?? record.id] as const)]}
            onChange={id => {
              const found = candidates.find(record => record.id === id);
              if (found) editSystem(draft => { draft.library = [...(draft.library ?? []), structuredClone(found)]; });
            }}
          />
        ) : null}
      </div>
    </Fold>
  );
}

function KindEditor({ id, kind, system }: { id: string; kind: AnyKind; system: System }) {
  const t = useT('records');
  const editSystem = useWorld(s => s.editSystem);
  const pick = useWorld(s => s.pick);
  const [picked, setPicked] = useState<string | null>(null);

  const edit = (change: (draft: RecordKind) => void) => {
    editSystem(draft => {
      const target = draft.tables?.[id];
      if (target) change(target);
    });
  };

  const props = tableColumnsOf(system, kind);
  const bindings = kind.bindings ?? [];
  const peers = recordKinds(system) as [string, { label?: string }][];
  const open = picked ? props.find(prop => prop.key === picked) : undefined;

  return (
    <>
      <div className="type-head">
        <div className="type-head__top">
          <span className="type-head__name"><LabelInput value={kind.label ?? ''} placeholder={t('common:name.kind')} onCommit={label => edit(draft => { draft.label = label; })} /></span>
          <span className="spacer" />
          <DangerButton size="sm" onConfirm={() => {
            editSystem(draft => { delete draft.tables?.[id]; });
            pick({ activeRecordKind: null });
          }}>{t('overview.delete')}</DangerButton>
        </div>
        <div className="type-head__fields">
          <Field label={t('kind.basis')}>
            <Select value={kind.use ?? 'item'} options={basis()} onChange={next => edit(draft => { draft.use = next; })} />
          </Field>
          <Field
            label={t('sheetKind.extends')}
            hint={t('kind.extendsHint')}
          >
            <Select
              value={kind.extends ?? ''}
              options={[['', t('sheetKind.standalone')],
                ...peers
                  .filter(([key]) => key !== id)
                  .map(([key, other]) => [key, other.label ?? key] as const)] as never}
              onChange={next => edit(draft => {
                if (next) draft.extends = next; else delete draft.extends;
              })}
            />
          </Field>
          <Field label={t('kind.block')}>
            <BlockPick
              of="records"
              system={system}
              value={kind.block}
              onChange={next => edit(draft => {
                if (next) draft.block = next; else delete draft.block;
              })}
            />
          </Field>
          <Field label={t('sheetKind.icon')}>
            <IconPick value={kind.icon ?? ''} placeholder="🎲" onChange={next => edit(draft => { if (next.trim()) draft.icon = next.trim(); else delete draft.icon; })} />
          </Field>
        </div>
        <div className="type-head__notes">
          <label className="type-note">
            <span className="type-note__head">{t('overview.hintHead')}</span>
            <Input value={kind.hint ?? ''} placeholder={t('sheetKind.hint')} onChange={next => edit(draft => { if (next.trim()) draft.hint = next; else delete draft.hint; })} />
          </label>
          <div className="type-note type-note--auto">
            <span className="type-note__head">{t('overview.madeHead')}</span>
            <span>{madeOf(system, kind)}</span>
          </div>
        </div>
      </div>

      <div className="type-split">
      <div className="type-split__main">
      <BuiltIn kindId={id} system={system} />

      <Card>
        <CardHead
          title={t('kind.props.title')}
          sub={t('kind.props.sub')}
          actions={
            <Button size="sm" onClick={() => {
              const made = newProp(id, kind, system);
              edit(draft => { (draft.columns ??= []).push(made); });
              setPicked(made.key);
            }}>{t('kind.props.add')}</Button>
          }
        />
        {props.length === 0
          ? <span className="faint">{t('kind.props.none')}</span>
          : (
            <div className="type-props" role="table">
              <div className="type-props__row type-props__row--head" role="row">
                <span>{t('overview.propCol.name')}</span>
                <span>{t('overview.propCol.kind')}</span>
                <span>{t('overview.propCol.where')}</span>
              </div>
              {props.map(prop => (
                <div key={prop.key} role="row" className={`type-props__row${prop.key === picked ? ' type-props__row--on' : ''}`}>
                  <button type="button" className="type-props__name" aria-pressed={prop.key === picked}
                    title={[propDestiny(system, kind, prop.key), prop.expr !== undefined ? t('kind.props.byFormula') : ''].filter(Boolean).join(' · ')}
                    onClick={() => setPicked(prop.key === picked ? null : prop.key)}>
                    {prop.label || prop.key}
                  </button>
                  <span className="type-props__cell">{propKind(system, prop)}</span>
                  <span className="type-props__cell">{prop.onSheet === false ? t('overview.where.service') : t('overview.where.sheet')}{prop.expr !== undefined ? ` · ${t('kind.props.byFormula')}` : ''}</span>
                </div>
              ))}
            </div>
          )}
        {open ? (
          <TableColumnCard id={id} table={kind as Table} column={open} system={system} edit={edit} onClose={() => setPicked(null)}
            extra={<>
              <Field label={t('kind.props.where')}>
                <Select
                  value={open.onSheet === false ? 'service' : 'sheet'}
                  options={onSheet()}
                  onChange={next => edit(draft => {
                    const target = tableColumnsOf(system, draft)?.find(p => p.key === open.key);
                    if (!target) return;
                    if (next === 'service') target.onSheet = false; else delete target.onSheet;
                  })}
                />
              </Field>
              <span className="faint">{propDestiny(system, kind, open.key)}</span>
            </>} />
        ) : null}
      </Card>


      <Card>
        <CardHead
          title={t('kind.buttons.title')}
          actions={
            <Button
              size="sm"
              disabled={Object.keys(system.effects).length === 0}
              onClick={() => edit(draft => {
                (draft.bindings ??= []).push(newBinding());
              })}
            >{t('kind.buttons.add')}</Button>
          }
        />
        {Object.keys(system.effects).length === 0 ? (
          <Verdict tone="warn">
            {t('kind.buttons.noEffects')}
          </Verdict>
        ) : null}

        {bindings.length === 0
          ? <span className="faint">{t('kind.buttons.none')}</span>
          : bindings.map((binding, index) => (
            <ButtonEditor
              key={index}
              binding={binding}
              system={system}
              recordKind={kind}
              kindId={id}
              onEdit={change => edit(draft => { change(draft.bindings![index]!); })}
              onDelete={() => edit(draft => { draft.bindings!.splice(index, 1); })}
              onFillWithProps={list => edit(draft => {
                draft.columns ??= [];
                const target = draft.bindings![index]!;
                for (const param of list) {
                  const label = param.label ?? param.key;
                  const taken = tableColumnsOf(system, draft).map(p => p.key);
                  const newKey = taken.includes(param.key) ? freeId(taken, label) : param.key;
                  draft.columns.push({
                    key: newKey, label, kind: param.kind ?? 'number',
                    ...(param.from ? { from: param.from } : {}),
                  });
                  target.args ??= {};
                  target.args[param.key] = { expr: `@${newKey}` };
                }
              })}
            />
          ))}
      </Card>

      <div className="type-pair">
      <Card>
        <CardHead title={t('kind.hanging.title')} sub={t('kind.hanging.sub')} />
        <GrantsEditor system={system} value={kind.grants} hanging withArgs kindId={id}
          onChange={next => edit(draft => { if (next) draft.grants = next; else delete draft.grants; })} />
      </Card>


      {kind.use === 'item' ? (
        <Card>
          <CardHead
            title={t('kind.mods.title')}
            sub={t('kind.mods.sub')}
          />
          <ModifiersEditor
            empty={{
              title: t('kind.mods.emptyTitle'),
              hint: t('kind.mods.emptyHint'),
            }}
            system={system}
            editSystem={editSystem}
            table={id}
            title=""
            modifiers={kind.modifiers ?? []}
            onEdit={change => edit(draft => { change(draft.modifiers ??= []); if (!draft.modifiers.length) delete draft.modifiers; })}
          />
        </Card>
      ) : null}
      </div>
      </div>
      <TypeBook kindId={id} kind={kind} system={system} />
      </div>
    </>
  );
}

function TypeBook({ kindId, kind, system }: { kindId: string; kind: RecordKind; system: System }) {
  const t = useT('records');
  const book = useBook();
  const records = recordsOf(book).filter(record => record.table === kindId);
  const columns = tableColumnsOf(system, kind).filter(column => column.kind !== 'choice' && !column.from).slice(0, 3);
  const shown = (value: unknown): string => (value === null || value === undefined || typeof value === 'object' ? '' : String(value));
  return (
    <aside className="type-book" aria-label={t('overview.bookHead', { count: records.length })}>
      <div className="type-book__head">{t('overview.bookHead', { count: records.length })}</div>
      <div className="type-book__sub">{t('overview.bookSub')}</div>
      {records.length === 0 ? <p className="faint type-book__empty">{t('overview.bookEmpty')}</p> : null}
      {records.map(record => (
        <div key={record.id} className="type-book__row">
          <span className="type-book__name">{record.label ?? record.id}</span>
          <span className="type-book__cells">{columns.map(column => shown(record.cells?.[column.key])).filter(Boolean).join(' · ')}</span>
        </div>
      ))}
    </aside>
  );
}

function madeOf(system: System, kind: RecordKind): string {
  const props = tableColumnsOf(system, kind).map(prop => prop.label || prop.key);
  const buttons = (kind.bindings ?? []).map(binding => tr('records:overview.button', {
    name: binding.label || system.effects[binding.effect]?.label || binding.effect,
    effect: system.effects[binding.effect]?.label ?? binding.effect,
  }));
  return [
    tr('records:overview.made', { name: kind.label ?? '', use: tr(`records:overview.use.${kind.use ?? 'item'}`) }),
    props.length ? tr('records:overview.madeProps', { names: props.join(', ') }) : tr('records:overview.noProps'),
    buttons.length ? buttons.join(', ') : tr('records:overview.noButtons'),
  ].join(' · ');
}

function propKind(system: System, prop: { kind?: string; from?: string }): string {
  if (prop.kind === 'choice') return `«${(prop.from && system.tables?.[prop.from]?.label) || prop.from || tr('records:kind.props.table')}»`;
  return kindWord(prop.kind);
}

function propDestiny(system: System, kind: RecordKind, propKey: string): string {
  const buttons = (kind.bindings ?? [])
    .filter(b => Object.values(argsWithProps(system, b, propKeysOf(kind)) ?? {}).some(arg =>
      new RegExp(`[@#]${propKey}(?![\\p{L}\\p{N}_])`, 'u').test(String((arg as { expr?: string }).expr ?? ''))))
    .map(b => `«${b.label ?? tr('records:kind.props.defaultButton')}»`);
  return buttons.length
    ? tr('records:kind.props.toButtons', { buttons: buttons.join(', ') })
    : tr('records:kind.props.nowhere');
}
