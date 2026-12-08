import { useState, useRef, useEffect } from 'react';
import { create } from 'zustand';
import { useWorld } from '../../store/world.ts';
import { Button, Input, Popover, Select } from '../../ui/primitives.tsx';
import { useDonorSide } from './donor-side.ts';
import { addSheetField, addSheetTable } from './rules/character-section.tsx';
import { partTableIds, placeTable } from './block-panel.tsx';
import { fieldsOf, isSingle, kindsFor, onSheet, tableColumnsOf } from '@vtt/engine';
import type { System } from '@vtt/schema';
import { useT } from '../../i18n/author.ts';
import './add-to-block.css';

function useDraftInView() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }, []);
  return ref;
}

type Draft = 'field' | 'table';

interface Addition {
  block: string | null;
  draft: Draft | null;
  serial: number;
  ask: { table: string; index?: number } | null;
  ready: boolean;
  open: (block: string, draft: Draft) => void;
  openReady: (block: string) => void;
  askAbout: (block: string, table: string, index?: number) => void;
  setAsk: (ask: { table: string; index?: number } | null) => void;
  clear: () => void;
}

export const useAddition = create<Addition>(set => ({
  block: null,
  draft: null,
  serial: 0,
  ask: null,
  ready: false,
  open: (block, draft) => set(now => ({ block, draft, ask: null, ready: false, serial: now.serial + 1 })),
  openReady: block => set({ block, draft: null, ask: null, ready: true }),
  askAbout: (block, table, index) => set({ block, draft: null, ask: { table, ...(index === undefined ? {} : { index }) } }),
  setAsk: ask => set({ ask }),
  clear: () => set({ block: null, draft: null, ask: null, ready: false }),
}));

const FIELD_KINDS = kindsFor('field');

const standsIn = (system: System, name: string): Set<string> =>
  new Set((system.blocks ?? []).find(b => b.key === name)?.parts.map(part => part.table) ?? []);

const labelOf = (system: System, id: string): string => system.tables?.[id]?.label || id;

const readyIds = (system: System, name: string): string[] => {
  const here = standsIn(system, name);
  return partTableIds(system).filter(id => !here.has(id));
};

export function AddToBlock({ name, system, look, onOpen }: { name: string; system: System; look: 'bar' | 'panel' | 'tab'; onOpen?: () => void }) {
  const t = useT('sheetTab');
  const open = useAddition(s => s.open);
  const askAbout = useAddition(s => s.askAbout);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [shown, setShown] = useState(false);
  const [view, setView] = useState<'menu' | 'tables'>('menu');
  const wanted = useAddition(s => s.block === name && s.ready);
  const ready = readyIds(system, name);
  const close = () => { setShown(false); setView('menu'); };
  useEffect(() => {
    if (!wanted || !anchor || look !== 'panel') return;
    useAddition.setState({ ready: false });
    setView('tables');
    setShown(true);
  }, [wanted, anchor, look]);

  const begin = (draft: Draft) => {
    close();
    open(name, draft);
    onOpen?.();
  };

  const take = (id: string) => {
    close();
    if (onSheet(system.tables?.[id])) placeTable(name, id);
    else {
      askAbout(name, id);
      onOpen?.();
    }
  };

  return (
    <>
      <button type="button" ref={setAnchor}
        className={look === 'bar' ? 'block-bar__btn' : look === 'tab' ? 'block-part-tab' : 'btn btn--ghost btn--sm'}
        aria-haspopup="dialog" aria-expanded={shown}
        onClick={() => { setView('menu'); setShown(on => !on); }}>
        {look === 'tab' ? t('win.moreTable') : <>{t('addTo.button')} <span aria-hidden>▾</span></>}
      </button>
      <Popover anchor={anchor} open={shown} onClose={close} title={view === 'menu' ? t('addTo.title') : t('addTo.ready.title')}>
        {view === 'menu' ? (
          <div className="add-menu">
            <button type="button" className="add-menu__item" onClick={() => begin('field')}>
              <span className="add-card__title">{t('addTo.field.title')}</span>
              <span className="add-card__hint">{t('addTo.field.hint')}</span>
            </button>
            <button type="button" className="add-menu__item" onClick={() => begin('table')}>
              <span className="add-card__title">{t('addTo.table.title')}</span>
              <span className="add-card__hint">{t('addTo.table.hint')}</span>
            </button>
            <button type="button" className="add-menu__item" disabled={!ready.length} onClick={() => setView('tables')}>
              <span className="add-card__title">{t('addTo.ready.title')}</span>
              <span className="add-card__hint">{ready.length ? `${ready.slice(0, 3).map(id => labelOf(system, id)).join(', ')}${ready.length > 3 ? '…' : ''}` : t('addTo.ready.none')}</span>
            </button>
            <button type="button" className="add-menu__item" onClick={() => { close(); useDonorSide.getState().setOpen(true); }}>
              <span className="add-card__title">{t('addTo.samples.title')}</span>
              <span className="add-card__hint">{t('addTo.samples.hint')}</span>
            </button>
          </div>
        ) : (
          <ReadyTables system={system} ids={ready} onBack={() => setView('menu')} onTake={take} />
        )}
      </Popover>
    </>
  );
}

function ReadyTables({ system, ids, onBack, onTake }: { system: System; ids: string[]; onBack: () => void; onTake: (id: string) => void }) {
  const t = useT('sheetTab');
  const [query, setQuery] = useState('');
  const found = ids.filter(id => labelOf(system, id).toLowerCase().includes(query.trim().toLowerCase()));
  const placed = new Set(fieldsOf(system).filter(f => (f.placements ?? []).length > 0).map(f => f.home));
  const own = found.filter(id => onSheet(system.tables?.[id]));
  const refs = found.filter(id => !onSheet(system.tables?.[id]));
  const count = (id: string): string => {
    const table = system.tables?.[id];
    const single = isSingle(table);
    const n = single ? tableColumnsOf(system, table).length : (table?.rows ?? []).length;
    return `${t(single ? 'addTo.fields' : 'addTo.rows', { count: n })}${placed.has(id) ? ` · ${t('addTo.onSheet')}` : ''}`;
  };
  const group = (title: string, list: string[]) => (list.length ? (
    <div className="add-tables__group">
      <span className="add-tables__head">{title}</span>
      {list.map(id => (
        <button key={id} type="button" className="add-tables__row" onClick={() => onTake(id)}>
          <span className="add-tables__name">{labelOf(system, id)}</span>
          <span className="add-tables__count">{count(id)}</span>
        </button>
      ))}
    </div>
  ) : null);

  return (
    <div className="add-tables">
      <button type="button" className="add-tables__back" onClick={onBack}>{t('addTo.back')}</button>
      <Input value={query} onChange={setQuery} placeholder={t('addTo.search')} autoFocus />
      <div className="add-tables__list">
        {group(t('addTo.group.sheet'), own)}
        {group(t('addTo.group.ref'), refs)}
        {found.length ? null : <span className="faint">{t('addTo.nothing')}</span>}
      </div>
    </div>
  );
}

export function BlockDraft({ name, onField }: { name: string; onField?: ((tag: string) => void) | undefined }) {
  const draft = useAddition(s => (s.block === name ? s.draft : null));
  const serial = useAddition(s => s.serial);
  if (draft === 'field') return <DraftField key={serial} name={name} onField={onField} />;
  if (draft === 'table') return <DraftTable key={serial} name={name} />;
  return null;
}

function DraftField({ name, onField }: { name: string; onField?: ((tag: string) => void) | undefined }) {
  const t = useT('sheetTab');
  const clear = useAddition(s => s.clear);
  const editSystem = useWorld(s => s.editSystem);
  const pick = useWorld(s => s.pick);
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState('number');
  const clean = label.trim();
  const make = () => {
    if (!clean) return;
    clear();
    const tag = addSheetField(useWorld.getState().system, editSystem, pick, name, { label: clean, kind });
    onField?.(tag);
  };
  return (
    <div ref={useDraftInView()} className="add-draft" data-guide="add-draft">
      <span className="add-draft__tag">{t('addTo.draft.field')}</span>
      <label className="add-draft__line">
        <span>{t('addTo.draft.name')}</span>
        <Input value={label} onChange={setLabel} placeholder={t('common:name.field')} autoFocus
          onKeyDown={event => { if (event.key === 'Enter') make(); }} />
      </label>
      <div className="add-draft__line">
        <span>{t('addTo.draft.kind')}</span>
        <Select<string> label={t('addTo.draft.kind')} value={kind} options={FIELD_KINDS} onChange={setKind} />
      </div>
      <div className="add-draft__foot">
        <Button size="sm" variant="ghost" onClick={clear}>{t('addTo.draft.cancel')}</Button>
        <Button size="sm" variant="primary" disabled={!clean} onClick={make}>{t('addTo.draft.create')}</Button>
      </div>
    </div>
  );
}

function DraftTable({ name }: { name: string }) {
  const t = useT('sheetTab');
  const clear = useAddition(s => s.clear);
  const editSystem = useWorld(s => s.editSystem);
  const pick = useWorld(s => s.pick);
  const [label, setLabel] = useState('');
  const [columns, setColumns] = useState<string[]>([]);
  const [column, setColumn] = useState('');
  const clean = label.trim();
  const add = () => {
    const next = column.trim();
    if (next && !columns.includes(next)) setColumns([...columns, next]);
    setColumn('');
  };
  const make = () => {
    if (!clean) return;
    clear();
    addSheetTable(useWorld.getState().system, editSystem, pick, name, { label: clean, columns: column.trim() && !columns.includes(column.trim()) ? [...columns, column.trim()] : columns });
  };
  return (
    <div ref={useDraftInView()} className="add-draft" data-guide="add-draft">
      <span className="add-draft__tag">{t('addTo.draft.table')}</span>
      <label className="add-draft__line">
        <span>{t('addTo.draft.name')}</span>
        <Input value={label} onChange={setLabel} placeholder={t('common:name.table')} autoFocus
          onKeyDown={event => { if (event.key === 'Enter') make(); }} />
      </label>
      <div className="add-draft__line">
        <span>{t('addTo.draft.columns')}</span>
        <div className="add-draft__chips">
          {columns.map(one => (
            <span key={one} className="add-draft__chip">
              {one}
              <button type="button" aria-label={t('addTo.draft.dropColumn', { name: one })} onClick={() => setColumns(columns.filter(other => other !== one))}>×</button>
            </span>
          ))}
          <Input value={column} onChange={setColumn} placeholder={t('addTo.draft.columnName')}
            onKeyDown={event => { if (event.key === 'Enter') { event.stopPropagation(); add(); } }} />
          <Button size="sm" variant="ghost" disabled={!column.trim()} onClick={add}>{t('addTo.draft.addColumn')}</Button>
        </div>
      </div>
      <span className="faint">{t('addTo.draft.note')}</span>
      <div className="add-draft__foot">
        <Button size="sm" variant="ghost" onClick={clear}>{t('addTo.draft.cancel')}</Button>
        <Button size="sm" variant="primary" disabled={!clean} onClick={make}>{t('addTo.draft.create')}</Button>
      </div>
    </div>
  );
}
