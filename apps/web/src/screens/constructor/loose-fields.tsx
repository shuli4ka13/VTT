import { useState } from 'react';
import type { DragEvent } from 'react';
import { noBlockLabel, blockLabel, fieldsOf, fieldOf, holderOf, isSingle, tableColumnsOf, pageOfBlock, pageLabel } from '@vtt/engine';
import type { System } from '@vtt/schema';
import { useWorld } from '../../store/world.ts';
import { Input, Popover } from '../../ui/primitives.tsx';
import { DragHint, useFieldDrag } from '../../ui/field-drag.tsx';
import { useT, t as tPlain } from '../../i18n/author.ts';
import { addColumnToBlock, moveColumnTo } from './block-panel.tsx';

export interface LooseField { table: string; column: string; label: string; single: boolean }

export function looseFields(system: System): LooseField[] {
  const fields = fieldsOf(system);
  const placed = new Set(fields.filter(f => f.placements?.length).map(f => `${f.home}.${f.cell?.column ?? f.tag}`));
  const out: LooseField[] = [];
  for (const field of fields) {
    const column = field.cell?.column ?? field.tag;
    const id = `${field.home}.${column}`;
    if (placed.has(id) || out.some(l => `${l.table}.${l.column}` === id)) continue;
    const spec = tableColumnsOf(system, system.tables?.[field.home]).find(c => c.key === column);
    out.push({ table: field.home, column, label: spec?.label || field.label, single: !field.cell });
  }
  return out;
}

export function looseTables(system: System, fields: LooseField[]): string[] {
  const stood = new Set((system.blocks ?? []).flatMap(block => block.parts.map(part => part.table)));
  const named = new Set(fields.map(f => f.table));
  return Object.entries(system.tables ?? {})
    .filter(([id, table]) => holderOf(table) === 'sheet' && table.shape !== 'book' && !stood.has(id) && !named.has(id))
    .map(([id]) => id);
}

export function putFieldIn(draft: System, name: string, table: string, column: string, target?: string, after = true): void {
  const block = (draft.blocks ?? []).find(b => b.key === name);
  if (!block) return;
  const part = target ? block.parts.find(p => p.table === table && !p.rows && p.columns?.includes(target)) : undefined;
  if (part?.columns && target) { moveColumnTo(part, part.columns, column, target, after); return; }
  addColumnToBlock(draft, name, table, column);
}

export function removeFieldFrom(draft: System, name: string, table: string, column: string): void {
  const block = (draft.blocks ?? []).find(b => b.key === name);
  if (!block) return;
  const part = block.parts.find(p => p.table === table && !p.rows && (!p.columns || p.columns.includes(column)));
  if (!part) return;
  const shown = part.columns ?? fieldsOf(draft).filter(f => f.home === table).map(f => f.cell?.column ?? f.tag);
  const rest = shown.filter(key => key !== column);
  if (rest.length) part.columns = rest; else block.parts.splice(block.parts.indexOf(part), 1);
}

export function hintOf(system: System, block: string, target?: string, after = true, table?: string): string {
  const name = blockLabel(system, block);
  const near = target ? fieldOf(system, target)?.label : undefined;
  if (near) return tPlain(after ? 'sheetTab:outline.hint.after' : 'sheetTab:outline.hint.before', { block: name, field: near });
  const part = table ? (system.blocks ?? []).find(b => b.key === block)?.parts.find(p => p.table === table && !p.rows) : undefined;
  if (part && !isSingle(system.tables?.[table!])) return tPlain('sheetTab:outline.hint.column', { block: name });
  return tPlain('sheetTab:outline.hint.end', { block: name });
}

const tableName = (system: System, id: string): string => system.tables?.[id]?.label ?? '';

type Opened = { item: LooseField; anchor: HTMLElement } | null;

const stems = (label: string): string[] => label.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word => word.length >= 4).map(word => word.slice(0, 4));

export function nearField(system: System, fields: ReturnType<typeof fieldsOf>, item: LooseField, block: string): string | undefined {
  const inBlock = fields.filter(f => (f.cell?.column ?? f.tag) !== item.column && (f.placements ?? []).some(place => place.group === block));
  if (!item.single) {
    const kin = inBlock.find(f => f.home === item.table);
    if (kin) return tableColumnsOf(system, system.tables?.[item.table]).find(c => c.key === kin.cell?.column)?.label ?? kin.label;
  }
  const mine = new Set(stems(item.label));
  return inBlock.find(f => stems(f.label).some(stem => mine.has(stem)))?.label;
}

function PutInBlock({ system, open, onClose }: { system: System; open: Opened; onClose: () => void }) {
  const t = useT('sheetTab');
  const pick = useWorld(s => s.pick);
  const editSystem = useWorld(s => s.editSystem);
  const [query, setQuery] = useState('');
  const close = () => { setQuery(''); onClose(); };
  const item = open?.item;
  const blocks = system.blocks ?? [];
  const fields = fieldsOf(system);
  const near = (key: string): string | undefined => (item ? nearField(system, fields, item, key) : undefined);
  const found = blocks.map(b => b.key).filter(key => blockLabel(system, key).toLowerCase().includes(query.trim().toLowerCase()));
  const choices = [...found.filter(key => near(key)), ...found.filter(key => !near(key))];
  const where = (key: string): string | null => {
    const page = pageOfBlock(system, key);
    return page ? pageLabel(system, page) : null;
  };
  const openField = (it: LooseField) => pick({ activeBlock: null, activeRow: null, activeSheetTable: null, activeIn: null, activeFieldTag: it.single ? it.column : null, activeColumn: it.single ? null : { table: it.table, column: it.column } });
  return (
    <Popover anchor={open?.anchor ?? null} open={Boolean(open)} onClose={close} title={item ? t('outline.put.title', { name: item.label }) : ''}>
      {item ? (
        <div className="outline-put">
          <Input value={query} onChange={setQuery} placeholder={t('outline.put.search')} autoFocus />
          <div className="outline-put__list">
            {choices.map(key => {
              const by = near(key);
              const page = where(key);
              return (
                <button key={key} type="button" className={`outline-put__row${by ? ' outline-put__row--near' : ''}`}
                  onClick={() => { const { table, column } = item; close(); editSystem(draft => addColumnToBlock(draft, key, table, column)); }}>
                  <span className="outline-put__name">{blockLabel(system, key)}</span>
                  {by ? <span className="outline-put__note">{t('outline.put.near', { field: by })}</span> : page ? <span className="outline-put__note">{page}</span> : null}
                </button>
              );
            })}
            {choices.length ? null : <span className="faint">{t('outline.put.nothing')}</span>}
          </div>
          <span className="outline-put__foot">{t('outline.put.foot')}</span>
          <button type="button" className="outline__link" onClick={() => { const it = item; close(); openField(it); }}>{t('outline.put.props')}</button>
        </div>
      ) : null}
    </Popover>
  );
}

function useRemoveDrop(onInto: (on: boolean) => void) {
  const t = useT('sheetTab');
  const dragged = useFieldDrag(s => s.field);
  const say = useFieldDrag(s => s.say);
  const end = useFieldDrag(s => s.end);
  const editSystem = useWorld(s => s.editSystem);
  const removing = dragged?.origin === 'sheet' && Boolean(dragged.block);
  const props = removing ? {
    onDragOver: (event: DragEvent<HTMLElement>) => { event.preventDefault(); onInto(true); say(t('outline.hint.remove')); },
    onDragLeave: () => onInto(false),
    onDrop: (event: DragEvent<HTMLElement>) => {
      if (!dragged?.block) return;
      event.preventDefault();
      const { block, table, column } = dragged;
      onInto(false);
      end();
      editSystem(draft => removeFieldFrom(draft, block, table, column));
    },
  } : {};
  return { removing, props };
}

function useLooseDrag() {
  const begin = useFieldDrag(s => s.begin);
  const end = useFieldDrag(s => s.end);
  return (item: LooseField) => ({
    draggable: true,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      event.dataTransfer.setData('application/x-vtt-field', `${item.table}.${item.column}`);
      event.dataTransfer.effectAllowed = 'move';
      begin({ table: item.table, column: item.column, label: item.label, origin: 'outline' });
    },
    onDragEnd: end,
  });
}

export function LooseTray({ system }: { system: System }) {
  const t = useT('sheetTab');
  const [folded, setFolded] = useState(false);
  const [into, setInto] = useState(false);
  const [open, setOpen] = useState<Opened>(null);
  const drag = useLooseDrag();
  const { removing, props } = useRemoveDrop(setInto);
  const items = looseFields(system);
  if (!items.length && !removing) return null;
  return (
    <div className={`loose-tray${into ? ' loose-tray--into' : ''}`} role="region" aria-label={noBlockLabel()} {...props}>
      <DragHint only="field" />
      <b className="loose-tray__title">{noBlockLabel()}</b>
      <span className="loose-tray__sub">{t('tray.sub', { count: items.length })}</span>
      {folded ? null : (
        <span className="loose-tray__chips">
          {items.map(item => (
            <span key={`${item.table}.${item.column}`} className="loose-chip" {...drag(item)}>
              <span className="outline__grip" aria-hidden>⋮⋮</span>
              <button type="button" className="loose-chip__name" onClick={event => setOpen({ item, anchor: event.currentTarget })}>{item.label}</button>
              {tableName(system, item.table) ? <span className="loose-chip__meta">{tableName(system, item.table)}</span> : null}
            </span>
          ))}
        </span>
      )}
      <button type="button" className="outline__link loose-tray__fold" onClick={() => setFolded(on => !on)}>{t(folded ? 'tray.unfold' : 'tray.fold')}</button>
      <PutInBlock system={system} open={open} onClose={() => setOpen(null)} />
    </div>
  );
}

export function LooseGroup({ system }: { system: System }) {
  const t = useT('sheetTab');
  const pick = useWorld(s => s.pick);
  const [into, setInto] = useState(false);
  const [open, setOpen] = useState<Opened>(null);
  const drag = useLooseDrag();
  const { removing, props } = useRemoveDrop(setInto);
  const items = looseFields(system);
  const tables = looseTables(system, items);
  if (!items.length && !tables.length && !removing) return null;

  return (
    <div className={`outline__group${into ? ' outline__group--into' : ''}`} {...props}>
      <div className="outline__head outline__head--loose"><span>{noBlockLabel()}</span><span className="outline__sub">{t('outline.looseSub')}</span></div>
      {items.map(item => (
        <div key={`${item.table}.${item.column}`} className="outline__row outline__row--loose" {...drag(item)}>
          <span className="outline__grip" aria-hidden>⋮⋮</span>
          <button type="button" className="outline__name" onClick={event => setOpen({ item, anchor: event.currentTarget })}>{item.label}</button>
          {tableName(system, item.table) ? <span className="outline__meta">{tableName(system, item.table)}</span> : null}
        </div>
      ))}
      {tables.map(id => {
        const table = system.tables?.[id];
        const single = isSingle(table);
        const count = single ? tableColumnsOf(system, table).length : (table?.rows ?? []).length;
        return (
          <div key={id} className="outline__row outline__row--loose">
            <button type="button" className="outline__name"
              onClick={() => pick({ activeBlock: null, activeRow: null, activeIn: null, activeFieldTag: null, activeColumn: null, activeSheetTable: id })}>{tableName(system, id) || id}</button>
            <span className="outline__meta">{t('outline.table', { what: t(single ? 'addTo.fields' : 'addTo.rows', { count }) })}</span>
          </div>
        );
      })}
      {items.length ? <div className="outline__note">{t('outline.looseNote')}</div> : null}
      <PutInBlock system={system} open={open} onClose={() => setOpen(null)} />
    </div>
  );
}
