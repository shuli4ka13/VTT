import { useState } from 'react';
import { noBlockLabel, blockLabel, fieldsOf, fieldOf, holderOf, isSingle, tableColumnsOf } from '@vtt/engine';
import type { System } from '@vtt/schema';
import { useWorld } from '../../store/world.ts';
import { Input, Popover } from '../../ui/primitives.tsx';
import { useFieldDrag } from '../../ui/field-drag.tsx';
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
    const spec = system.tables?.[field.home]?.columns?.find(c => c.key === column);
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

export function hintOf(system: System, block: string, target?: string, after = true): string {
  const name = blockLabel(system, block);
  const near = target ? fieldOf(system, target)?.label : undefined;
  if (!near) return tPlain('sheetTab:outline.hint.end', { block: name });
  return tPlain(after ? 'sheetTab:outline.hint.after' : 'sheetTab:outline.hint.before', { block: name, field: near });
}

const tableName = (system: System, id: string): string => system.tables?.[id]?.label ?? '';

export function LooseGroup({ system }: { system: System }) {
  const t = useT('sheetTab');
  const pick = useWorld(s => s.pick);
  const editSystem = useWorld(s => s.editSystem);
  const dragged = useFieldDrag(s => s.field);
  const begin = useFieldDrag(s => s.begin);
  const say = useFieldDrag(s => s.say);
  const end = useFieldDrag(s => s.end);
  const [into, setInto] = useState(false);
  const [open, setOpen] = useState<{ item: LooseField; anchor: HTMLElement } | null>(null);
  const [query, setQuery] = useState('');
  const items = looseFields(system);
  const tables = looseTables(system, items);
  const removing = dragged?.origin === 'sheet' && Boolean(dragged.block);
  if (!items.length && !tables.length && !removing) return null;

  const openField = (item: LooseField) => pick({ activeBlock: null, activeRow: null, activeSheetTable: null, activeIn: null, activeFieldTag: item.single ? item.column : null, activeColumn: item.single ? null : { table: item.table, column: item.column } });
  const blocks = system.blocks ?? [];
  const home = (item: LooseField) => blocks.filter(b => b.parts.some(p => p.table === item.table)).map(b => b.key);
  const choices = (item: LooseField) => {
    const first = home(item);
    const found = blocks.map(b => b.key).filter(key => blockLabel(system, key).toLowerCase().includes(query.trim().toLowerCase()));
    return [...found.filter(key => first.includes(key)), ...found.filter(key => !first.includes(key))];
  };
  const close = () => { setOpen(null); setQuery(''); };

  return (
    <div className={`outline__group${into ? ' outline__group--into' : ''}`}
      onDragOver={event => {
        if (!removing) return;
        event.preventDefault();
        setInto(true);
        say(t('outline.hint.remove'));
      }}
      onDragLeave={() => setInto(false)}
      onDrop={event => {
        if (!removing || !dragged?.block) return;
        event.preventDefault();
        const { block, table, column } = dragged;
        setInto(false);
        end();
        editSystem(draft => removeFieldFrom(draft, block, table, column));
      }}>
      <div className="outline__head"><span>{noBlockLabel()}</span><span className="outline__sub">{t('outline.looseSub')}</span></div>
      {items.map(item => (
        <div key={`${item.table}.${item.column}`} className="outline__row outline__row--loose" draggable
          onDragStart={event => {
            event.dataTransfer.setData('application/x-vtt-field', `${item.table}.${item.column}`);
            event.dataTransfer.effectAllowed = 'move';
            begin({ table: item.table, column: item.column, label: item.label, origin: 'outline' });
          }}
          onDragEnd={end}>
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
      <Popover anchor={open?.anchor ?? null} open={Boolean(open)} onClose={close} title={t('outline.put.title')} sub={open?.item.label}>
        {open ? (
          <div className="outline-put">
            <Input value={query} onChange={setQuery} placeholder={t('outline.put.search')} autoFocus />
            <div className="outline-put__list">
              {choices(open.item).map(key => {
                const mine = home(open.item).includes(key);
                return (
                  <button key={key} type="button" className="outline-put__row"
                    onClick={() => { const { table, column } = open.item; close(); editSystem(draft => addColumnToBlock(draft, key, table, column)); }}>
                    <span className="outline-put__name">{blockLabel(system, key)}</span>
                    {mine && tableName(system, open.item.table) ? <span className="outline-put__note">{t('outline.put.has', { table: tableName(system, open.item.table) })}</span> : null}
                  </button>
                );
              })}
              {choices(open.item).length ? null : <span className="faint">{t('outline.put.nothing')}</span>}
            </div>
            <button type="button" className="outline__link" onClick={() => { const item = open.item; close(); openField(item); }}>{t('outline.put.props')}</button>
          </div>
        ) : null}
      </Popover>
    </div>
  );
}
