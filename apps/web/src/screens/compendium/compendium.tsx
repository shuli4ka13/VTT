import { useMemo, useState } from 'react';
import type { CellValue } from '@vtt/schema';
import { ButtonEditor, namesOf } from '../constructor/button-editor.tsx';
import { newBinding, newEffect } from '../constructor/factory.ts';
import { chainOf, bookView, bindingsOf, bindingsShown, recordsOf, isItem, propsNeeded, recordKindOf, recordKinds, flattenSystem, tableColumnsOf, blockLabel, launchOf } from '@vtt/engine';
import type { RecordKind, LaunchKind } from '@vtt/engine';
import { EffectEditor } from '../constructor/effects/effect-editor.tsx';
import { TrialAside } from '../constructor/effects/trial-aside.tsx';
import { roleOf, plateOf, plateWord } from '../constructor/effects/roles.ts';
import { GrantsEditor } from '../constructor/grants-editor.tsx';
import { CallSummary } from '../constructor/call-editor.tsx';
import { TABS } from '../../words.ts';
import { useWorld, freeId, randomTag } from '../../store/world.ts';
import { Columns } from '../../ui/layout.tsx';
import { blockTree, type BlockNode } from '../constructor/block-tree.tsx';
import {
  Field, Empty, Verdict, DangerButton, LabelInput, Button, Select, Fold,
} from '../../ui/primitives.tsx';
import { ModifiersEditor } from '../constructor/modifiers.tsx';
import { RecordView, recordDetails } from '../../sheet/record-view.tsx';
import { ValueEditor } from '../../ui/value-editor.tsx';
import { useTableTools } from '../constructor/table-tools.ts';
import type { CompendiumRecord, System, Compendium, Effect } from '@vtt/schema';
import { Trans, dataT, useT } from '../../i18n/author.ts';
import { useEffectView } from '../../store/effect-view.ts';
import '../constructor/effects/effects.css';
import './book.css';

type Entry = { record: CompendiumRecord; basis: 'item' | 'action' };
type Shelf = { key: string; title: string; rows: Entry[] };

const shelvesOf = (nodes: BlockNode<Entry>[], trail: string[] = []): Shelf[] => nodes.flatMap(node => {
  const path = [...trail, node.label];
  return [
    ...(node.items.length ? [{ key: node.name, title: path.join(' › '), rows: node.items }] : []),
    ...shelvesOf(node.children, path),
  ];
});

const BRIEF_CELLS = 2;

function briefOf(record: CompendiumRecord, system: System, compendium: Compendium, kindLabel: string): string {
  const lines = recordDetails(record, system, compendium)
    .filter(line => line.value !== '')
    .slice(0, BRIEF_CELLS)
    .map(line => /^-?\d+([.,]\d+)?$/.test(line.value) ? `${line.label.toLowerCase()} ${line.value}` : line.value);
  return [kindLabel, ...lines].join(' · ');
}

export function CompendiumScreen() {
  const t = useT('book');
  const authored = useWorld(s => s.system);
  const system = useMemo(() => flattenSystem(authored, true), [authored]);
  const origin = useWorld(s => s.origin);
  const compendium = useWorld(s => s.compendium);
  const activeId = useWorld(s => s.activeRecordId);
  const effectId = useWorld(s => s.activeEffectId);
  const pick = useWorld(s => s.pick);
  const editCompendium = useWorld(s => s.editCompendium);
  const [choosing, setChoosing] = useState(false);
  const [shelfOpen, setShelfOpen] = useState(false);

  const kinds = recordKinds(system);
  const all: Entry[] = recordsOf(compendium).map(r => ({ record: r, basis: isItem(system, r) ? 'item' as const : 'action' as const }));
  const active = all.find(entry => entry.record.id === activeId) ?? null;

  const add = (rk: string, kind: RecordKind) => {
    const td = dataT(system);
    const taken = all.map(e => e.record.id);
    const id = freeId(taken, `${kind.label ?? rk}_${randomTag()}`);
    editCompendium(draft => {
      (draft.records ??= []).push({ id, table: rk, label: td('book:new.record', { name: kind.label ?? rk }), cells: {} });
    });
    pick({ activeRecordId: id, activeEffectId: null });
    setShelfOpen(false);
    setChoosing(false);
  };

  const shelves = shelvesOf(blockTree(system, all, entry => recordKindOf(system, entry.record.table)?.block));
  const kindOf = (record: CompendiumRecord) => recordKindOf(system, record.table);

  const adder = kinds.length === 0 ? null : (
    <div className="book-list__add">
      {choosing && kinds.length > 1 ? (
        <div className="book-list__kinds" role="group" aria-label={t('add.head')}>
          {kinds.map(([rk, kind]) => (
            <button key={rk} type="button" className="book-list__kind" onClick={() => add(rk, kind)}>
              <b>{kind.label ?? rk}</b>
              <span className="faint">{kind.hint ?? t('add.asks', { n: tableColumnsOf(system, kind)?.length ?? 0 })}</span>
            </button>
          ))}
        </div>
      ) : null}
      <button type="button" className="book-list__new" onClick={() => { if (kinds.length === 1) add(kinds[0]![0], kinds[0]![1]); else setChoosing(open => !open); }}>{t('add.button')}</button>
    </div>
  );

  const list = kinds.length === 0
    ? <Empty
        title={t('noBooks.title')}
        hint={origin.systemMine
          ? t('noBooks.mine', { tab: TABS.records })
          : t('noBooks.foreign', { name: origin.systemTitle ?? system.name })}
      />
    : (
      <div className="book-list">
        {all.length === 0 ? <Empty title={t('list.emptyTitle')} hint={t('list.emptyHint')} /> : null}
        {shelves.map(shelf => (
          <div key={shelf.key} role="group" aria-label={shelf.title}>
            <div className="book-list__shelf">{shelf.title}</div>
            {shelf.rows.map(({ record }) => (
              <button
                key={record.id}
                type="button"
                className={`book-list__item${record.id === activeId ? ' book-list__item--on' : ''}`}
                aria-current={record.id === activeId ? 'true' : undefined}
                onClick={() => { pick({ activeRecordId: record.id, activeEffectId: null }); setShelfOpen(false); }}
              >
                <b className="book-list__name">{record.label ?? record.id}</b>
                <span className="book-list__meta">{briefOf(record, system, compendium, kindOf(record)?.label ?? t('list.unknownKind'))}</span>
              </button>
            ))}
          </div>
        ))}
        <div role="group" aria-label={t('shelf.title')}>
          <div className="book-list__shelf">{t('shelf.head')}</div>
          <button
            type="button"
            className={`book-list__item${shelfOpen ? ' book-list__item--on' : ''}`}
            aria-current={shelfOpen ? 'true' : undefined}
            onClick={() => { setShelfOpen(true); pick({ activeRecordId: null, activeEffectId: null }); }}
          >
            <b className="book-list__name">{t('shelf.title')}</b>
            <span className="book-list__meta">{t('shelf.count', { count: Object.keys(compendium.effects ?? {}).length })}</span>
          </button>
        </div>
        {adder}
      </div>
    );

  const kind = active ? kindOf(active.record) : undefined;
  const block = kind?.block ? blockLabel(system, kind.block) : null;
  const shown = active ? bookView(system, { ...(compendium.effects ? { effects: compendium.effects } : {}), ...(compendium.tags ? { tags: compendium.tags } : {}), records: [active.record] }) : system;
  const screen = effectId && shelfOpen && compendium.effects?.[effectId]
    ? <BookEffectScreen id={effectId} effect={compendium.effects[effectId]!} system={system} compendium={compendium} back={t('shelf.head')} group={t('shelf.title')} />
    : effectId && active?.record.effects?.[effectId]
    ? <BookEffectScreen id={effectId} effect={active.record.effects[effectId]!} system={system} compendium={compendium} record={active.record} back={active.record.label ?? active.record.id} group={t('record.effects.title')} />
    : null;

  return (
    <Columns
      left={screen ? undefined : { head: t('list.head'), pinned: true, body: list }}
      main={{
        body: screen ?? (shelfOpen
          ? <ShelfEditor system={system} compendium={compendium} />
          : active
          ? (
            <div className="book-split">
              <RecordEditor record={active.record} system={system} compendium={compendium} />
              {kind ? (
                <aside className="book-split__aside">
                  <section className="book-aside">
                    <div className="book-aside__title">{t('record.preview.title')}</div>
                    <div className="book-aside__sub">{block ? t('record.preview.block', { name: block }) : t('record.preview.sub')}</div>
                    <RecordView record={active.record} system={shown} compendium={compendium} />
                  </section>
                  <section className="book-aside book-aside--note">
                    <Trans i18nKey="book:record.kindNote" values={{ name: kind.label ?? active.record.table }} components={{ b: <b /> }} />
                  </section>
                </aside>
              ) : null}
            </div>
          )
          : <Empty title={t('pick.title')} hint={t('pick.hint')} />),
      }}
    />
  );
}

function BookEffects({ effects, system, compendium, none, onAdd }: {
  effects: [string, Effect][]; system: System; compendium: Compendium; none: string; onAdd?: (launch: LaunchKind) => void;
}) {
  const t = useT('book');
  const pick = useWorld(s => s.pick);
  return (
    <>
      {effects.length ? (
        <div className="book-effects">
          {effects.map(([id, effect]) => {
            const plate = plateOf(effect, roleOf(system, compendium, id));
            return (
              <div key={id} className="book-effects__item">
                <button type="button" className="book-effects__row" onClick={() => pick({ activeEffectId: id, activeStepIndex: null })}>
                  <span className="book-effects__name">{effect.label || t('common:name.effect')}</span>
                  <span className={`kind-plate kind-plate--${plate}`}>{plateWord(plate)}</span>
                  <span className="book-effects__go" aria-hidden>→</span>
                </button>
              </div>
            );
          })}
        </div>
      ) : <span className="faint">{none}</span>}
      {onAdd ? (
        <div className="book-effects__add">
          <button type="button" className="book-record__more" onClick={() => onAdd('manual')}>{t('record.effects.addButton')}</button>
          <button type="button" className="book-record__more" onClick={() => onAdd('passive')}>{t('record.effects.addWorn')}</button>
        </div>
      ) : null}
    </>
  );
}

function BookEffectScreen({ id, effect, system: rules, compendium, record, back, group }: {
  id: string; effect: Effect; system: System; compendium: Compendium; record?: CompendiumRecord; back: string; group: string;
}) {
  const t = useT('book');
  const pick = useWorld(s => s.pick);
  const system = useMemo(
    () => bookView(rules, { ...(compendium.effects ? { effects: compendium.effects } : {}), ...(compendium.tags ? { tags: compendium.tags } : {}), records: record ? [record] : [] }),
    [rules, compendium.effects, compendium.tags, record],
  );
  return (
    <>
      <div className="effects-crumbs">
        <button type="button" className="effects-crumbs__back" onClick={() => pick({ activeEffectId: null, activeStepIndex: null })}>{t('effect.back', { name: back })}</button>
        <span className="effects-crumbs__sep" aria-hidden>/</span>
        <span className="effects-crumbs__group">{group}</span>
        <span className="effects-crumbs__note">{record ? t('effect.own') : t('shelf.sub')}</span>
      </div>
      <div className="effect-split">
        <div className="effect-split__main">
          <EffectEditor key={id} id={id} effect={effect} system={system} />
        </div>
        {launchOf(effect).kind === 'manual' ? null : <TrialAside effectId={id} system={system} />}
      </div>
    </>
  );
}

function ShelfEditor({ system: rules, compendium }: { system: System; compendium: Compendium }) {
  const t = useT('book');
  const editCompendium = useWorld(s => s.editCompendium);
  const pick = useWorld(s => s.pick);
  const system = useMemo(
    () => bookView(rules, { ...(compendium.effects ? { effects: compendium.effects } : {}), ...(compendium.tags ? { tags: compendium.tags } : {}), records: [] }),
    [rules, compendium.effects, compendium.tags],
  );
  const add = (launch: LaunchKind) => {
    const made = newEffect(bookView(rules, compendium), launch);
    editCompendium(draft => { (draft.effects ??= {})[made.key] = made.value; });
    pick({ activeEffectId: made.key });
  };
  return (
    <section className="book-record">
      <div className="book-record__head">
        <span className="book-record__name">{t('shelf.title')}</span>
      </div>
      <div className="book-record__part">{t('shelf.title')} <span className="book-record__lead">{t('shelf.sub')}</span></div>
      <BookEffects effects={Object.entries(compendium.effects ?? {})} system={system} compendium={compendium} none={t('shelf.none')} onAdd={add} />
    </section>
  );
}

function RecordEditor({ record, system: rules, compendium }: { record: CompendiumRecord; system: System; compendium: Compendium }) {
  const t = useT('book');
  const editCompendium = useWorld(s => s.editCompendium);
  const pick = useWorld(s => s.pick);
  const setOpenEffect = (id: string | null) => pick({ activeEffectId: id });

  const system = useMemo(
    () => bookView(rules, { ...(compendium.effects ? { effects: compendium.effects } : {}), ...(compendium.tags ? { tags: compendium.tags } : {}), records: [record] }),
    [rules, compendium.effects, compendium.tags, record],
  );
  const kind = recordKindOf(system, record.table);
  const ownEffects = Object.entries(record.effects ?? {});

  const newOwn = (launch: LaunchKind): string => {
    const made = newEffect(bookView(rules, compendium), launch);
    edit(draft => { (draft.effects ??= {})[made.key] = made.value; });
    setOpenEffect(made.key);
    return made.key;
  };

  const edit = (change: (draft: CompendiumRecord) => void) => {
    editCompendium(draft => {
      const target = recordsOf(draft).find(r => r.id === record.id);
      if (target) change(target);
    });
  };

  const remove = () => {
    editCompendium(draft => {
      draft.records = recordsOf(draft).filter(r => r.id !== record.id);
    });
    pick({ activeRecordId: null });
  };

  const ts = useT('sunChain');
  const tableTools = useTableTools(record.label);
  const hasChain = (chainOf(system, compendium, record.id)?.buttons.length ?? 0) > 0;
  const own = new Set(record.bindings ?? []);
  const fromKind = bindingsOf(record, system).filter(binding => !own.has(binding));
  const shown = new Set(bindingsShown(record, system));
  const mustFill = propsNeeded(system, kind, bindingsShown(record, system));
  const columns = tableColumnsOf(system, kind) ?? [];
  const propKeys = new Set(columns.map(prop => prop.key));
  const apply = t('record.apply');
  const kindName = kind?.label ?? t('list.unknownKind');
  const emptyCell = (key: string) => {
    const value = record.cells?.[key];
    return value === undefined || value === '' || (Array.isArray(value) && !value.length);
  };

  return (
    <section className="book-record">
      <div className="book-record__head">
        <span className="book-record__name"><LabelInput value={record.label ?? ''} placeholder={t('common:name.record')} onCommit={label => edit(draft => { draft.label = label; })} /></span>
        <span className="kind-plate kind-plate--when">{kindName}</span>
        <span className="spacer" />
        {hasChain ? <Button size="sm" title={ts('enterHint')} onClick={() => useEffectView.getState().openChain(record.id)}>{ts('enter')}</Button> : null}
        <DangerButton size="sm" onConfirm={remove}>{t('record.delete')}</DangerButton>
      </div>

      <textarea
        className="textarea book-record__about"
        aria-label={t('record.description')}
        placeholder={t('record.description')}
        value={record.description ?? ''}
        onChange={e => edit(draft => { if (e.target.value) draft.description = e.target.value; else delete draft.description; })}
      />

      {!kind ? (
        <Verdict tone="bad">
          {t('record.missing', { name: String(record.table) })}
        </Verdict>
      ) : null}

      {columns.length ? (
        <div className="book-props">
          <div className="book-record__part">{t('record.props')} <span className="book-record__lead">{t('record.propsLead', { name: kindName })}</span></div>
          {columns.map(prop => {
            const needed = mustFill.has(prop.key);
            const lost = fromKind.filter(binding => !shown.has(binding) || needed).map(binding => binding.label ?? apply);
            return (
              <label key={prop.key} className={`book-props__row${needed && emptyCell(prop.key) ? ' field--needed' : ''}`}>
                <span className="book-props__name">{prop.label ?? prop.key}</span>
                <span className="book-props__value">
                  <ValueEditor
                    type={prop}
                    tableTools={tableTools}
                    value={record.cells?.[prop.key]}
                    system={system}
                    compendium={compendium}
                    onlyWorn
                    except={record.id}
                    onChange={next => edit(draft => {
                      if (next === undefined || next === '' || (Array.isArray(next) && !next.length)) {
                        if (draft.cells) delete draft.cells[prop.key];
                      } else (draft.cells ??= {})[prop.key] = next as CellValue;
                    })}
                  />
                  {needed && lost.length && emptyCell(prop.key) ? <span className="book-props__hint">{t('record.neededFor', { name: (prop.label ?? prop.key).toLowerCase(), list: lost.join(', ') })}</span> : null}
                </span>
              </label>
            );
          })}
        </div>
      ) : null}

      {kind ? (
        <>
          <div className="book-record__part">{t('record.buttons.title')}</div>
          {fromKind.length ? fromKind.map((binding, index) => (
            <div key={index} className="book-button">
              <span className="book-button__chip">{binding.label ?? apply}</span>
              <span className="book-button__said">
                {t('record.buttons.fromKind')}
                <CallSummary system={system} effect={binding.effect} args={binding.args as Record<string, unknown> | undefined}
                  props={propKeys} names={namesOf(system, record.table)} label={binding.label ?? apply} />
              </span>
            </div>
          )) : null}
          {(record.bindings ?? []).map((binding, index) => (
            <ButtonEditor
              key={index}
              binding={binding}
              system={system}
              recordKind={kind}
              {...(record.table ? { kindId: record.table } : {})}
              onNewEffect={() => newOwn('manual')}
              onEdit={change => edit(draft => { const mine = draft.bindings?.[index]; if (mine) change(mine); })}
              onDelete={() => edit(draft => {
                draft.bindings = (draft.bindings ?? []).filter((_, at) => at !== index);
                if (!draft.bindings.length) delete draft.bindings;
              })}
            />
          ))}
          {!fromKind.length && !(record.bindings ?? []).length ? <span className="faint">{t('record.buttons.none')}</span> : null}
          <button type="button" className="book-record__more" onClick={() => edit(draft => { (draft.bindings ??= []).push(newBinding()); })}>{t('record.buttons.add')}</button>

          <div className="book-record__pair">
            <div className="book-box">
              <b>{t('record.grants.title')}</b>
              <span className="faint">{t('record.grants.sub')}</span>
              <GrantsEditor system={system} value={record.grants} withArgs kindId={record.table}
                createLabel={t('record.grants.newOwn')}
                onCreate={() => { const key = newOwn('passive'); edit(draft => { draft.grants = [...(draft.grants ?? []), key]; }); }}
                onChange={next => edit(draft => { if (next) draft.grants = next; else delete draft.grants; })} />
            </div>
            <div className="book-box">
              <ModifiersEditor
                system={system}
                table={record.table}
                title={kind.use === 'item' ? t('record.modifiers.item') : t('record.modifiers.other')}
                empty={{
                  title: t('record.modifiers.emptyTitle'),
                  hint: t('record.modifiers.emptyHint'),
                }}
                modifiers={record.modifiers ?? []}
                onEdit={change => edit(draft => { change(draft.modifiers ??= []); if (!draft.modifiers.length) delete draft.modifiers; })}
              />
            </div>
          </div>

          {ownEffects.length ? (
            <>
              <div className="book-record__part">{t('record.effects.title')} <span className="book-record__lead">{t('record.effects.sub')}</span></div>
              <BookEffects effects={ownEffects} system={system} compendium={compendium} none={t('record.effects.none')} />
            </>
          ) : null}
        </>
      ) : null}

      <Fold title={t('common:more')} open={!kind}>
        <Field label={t('record.table.label')} hint={t('record.table.hint')}>
          <Select<string>
            value={String(record.table ?? '')}
            options={recordKinds(system).map(([key, other]) => [key, other.label || key] as const)}
            onChange={next => edit(draft => { draft.table = next; })}
          />
        </Field>
      </Fold>
    </section>
  );
}
