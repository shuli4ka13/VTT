import { useMemo, useState } from 'react';
import { useWorld, useBook } from '../../store/world.ts';
import { PickOrder, moveKey } from '../../ui/pick-order.tsx';
import { useDragList } from '../../ui/drag-list.ts';
import { Card, Select, Button, DangerButton, Input, Toggle } from '../../ui/primitives.tsx';
import { blockLabel, rowKeyOf, fieldsOf, fieldOf, optionsOf, kindWord, GRID, splitWords, perRowWords, tableColumnsOf } from '@vtt/engine';
import type { System, SheetPart, TableRow, Column, Sheet, StoredValue } from '@vtt/schema';
import { useT } from '../../i18n/author.ts';
import { useReader } from '../../engine/use-calc.ts';
import { BlockSample } from './block-sample.tsx';
import { sampleBase } from './sheet-sample.tsx';
import { AddToBlock } from './add-to-block.tsx';
import { Line, homesOf, moveColumnTo, dropMinor, dropPin, setMinor, setPin, pinApplies, sheetBlockList } from './block-panel.tsx';

const rawText = (system: System, column: Column, row: TableRow): string => {
  const cell = (row.cells as Record<string, unknown> | undefined)?.[column.key];
  if (typeof cell === 'number') return String(cell);
  if (typeof cell === 'boolean') return cell ? '✓' : '—';
  if (typeof cell !== 'string' || !cell) return '—';
  const from = column.from ? system.tables?.[column.from]?.rows?.find(r => rowKeyOf(r) === cell) : undefined;
  return from?.label ?? cell;
};

function useSampleText(system: System, table: string) {
  const t = useT('sheetTab');
  const compendium = useBook();
  const base = useMemo(() => sampleBase(system, ''), [system]);
  const sheet = useMemo<Sheet>(() => ({
    id: 'sample', systemId: system.id ?? '', name: t('sample.name'),
    values: { ...base, ...(system.sample ?? {}) } as Record<string, StoredValue>, has: [], effects: [],
  }), [system, base, t]);
  const reader = useReader(system, sheet, compendium);
  return (column: Column, row: TableRow): string => {
    const tag = `${table}.${rowKeyOf(row)}.${column.key}`;
    const field = fieldOf(system, tag);
    if (!field) return rawText(system, column, row);
    const stored = reader.storedOf ? reader.storedOf(tag) : undefined;
    const got = stored !== undefined ? { ok: true as const, value: stored } : reader.valueOf(tag);
    const value = got.ok ? got.value : undefined;
    if (value === undefined || value === null || value === '') return '—';
    if (typeof value === 'boolean') return value ? '✓' : '—';
    const option = optionsOf(system, field).find(one => String(one.value) === String(value));
    if (option) return option.label;
    if (column.from && typeof value === 'string') return system.tables?.[column.from]?.rows?.find(r => rowKeyOf(r) === value)?.label ?? value;
    return String(value);
  };
}

export function BlockPartView({ name, system, index, onBack, onPart }: { name: string; system: System; index: number; onBack: () => void; onPart: (index: number) => void }) {
  const t = useT('sheetTab');
  const editSystem = useWorld(s => s.editSystem);
  const pick = useWorld(s => s.pick);
  const [query, setQuery] = useState('');
  const block = sheetBlockList(system).find(b => b.key === name);
  const part = block?.parts[index];
  const editPart = (change: (part: SheetPart) => void) => editSystem(draft => {
    const target = (draft.blocks ?? []).find(b => b.key === name)?.parts[index];
    if (target) change(target);
  });
  const table = part ? system.tables?.[part.table] : undefined;
  const columns = tableColumnsOf(system, table);
  const all = columns.map(c => c.key);
  const rows = table?.rows ?? [];
  const everyRow = rows.map(rowKeyOf);
  const chosenRows = part?.rows ?? everyRow;
  const placed = new Set(fieldsOf(system).filter(f => f.home === part?.table).map(f => f.cell?.column ?? f.tag));
  const pickable = all.filter(key => placed.has(key));
  const chosenCols = (part?.columns ?? all).filter(key => pickable.includes(key));
  const columnOrder = [...(part?.by && all.includes(part.by) && !chosenCols.includes(part.by) ? [part.by] : []), ...chosenCols, ...pickable.filter(key => !chosenCols.includes(key))];
  const colDrag = useDragList((key, to, after) => editPart(target => moveColumnTo(target, all, key, to, after)), 'y');
  const rowDrag = useDragList((key, to, after) => editPart(target => setRows(target, moveKey(chosenRows, key, to, after))), 'y');
  const textOf = useSampleText(system, part?.table ?? '');
  if (!block || !part) return null;
  const single = table?.shape === 'single';
  const tableName = table?.label || part.table;
  const partName = (one: SheetPart): string => {
    const label = system.tables?.[one.table]?.label || one.table;
    return system.tables?.[one.table]?.shape === 'single' ? t('win.partFields', { name: label }) : t('win.partTable', { name: label });
  };

  function setRows(target: SheetPart, next: string[]): void {
    if (!next.length) return;
    if (next.length === everyRow.length && next.every((key, at) => key === everyRow[at])) delete target.rows; else target.rows = next;
  }
  const setColumns = (target: SheetPart, next: string[]): void => {
    target.columns = [...next, ...(target.columns ?? all).filter(key => !pickable.includes(key))];
    dropMinor(target, target.columns);
    dropPin(target, target.columns);
  };
  const elsewhere = (key: string): string | undefined => {
    const home = homesOf(system, part.table, key).find(h => h !== name);
    return home ? t('block.group.elsewhere', { name: blockLabel(system, home) }) : undefined;
  };
  const needle = query.trim().toLowerCase();
  const labelOfRow = (row: TableRow): string => row.label ?? String(row.value ?? rowKeyOf(row));
  const rowOf = (key: string): TableRow | undefined => rows.find(one => rowKeyOf(one) === key);
  const rowOrder = [...chosenRows, ...everyRow.filter(key => !chosenRows.includes(key))]
    .filter(key => !needle || labelOfRow(rowOf(key)!).toLowerCase().includes(needle));
  const columnOf = (key: string): Column => columns.find(c => c.key === key)!;
  const shown = chosenCols.filter(key => key !== part.by).map(columnOf);
  const minors = part.minor ?? [];
  const kindOf = (column: Column): string => column.expr ? t('win.colFormula') : column.from ? t('win.colLink') : kindWord(column.kind);
  const everyOn = chosenRows.length === everyRow.length;
  const rowTemplate = `18px 18px minmax(0, 1fr) ${shown.map(() => '110px').join(' ')}`;

  const columnLine = (key: string) => {
    const column = columnOf(key);
    const grouping = key === part.by;
    const on = chosenCols.includes(key) && !grouping;
    const minor = minors.includes(key);
    const alone = !minor && chosenCols.filter(k => !minors.includes(k) && k !== part.by).length <= 1;
    return (
      <div key={key} className={`part-list__row part-list__row--cols${on ? ` drag-item${colDrag.mark(key)}` : ''}`} {...(on ? colDrag.props(key) : {})}>
        <input type="checkbox" aria-label={column.label || key} checked={on} disabled={grouping}
          onChange={() => editPart(target => setColumns(target, on ? chosenCols.filter(k => k !== key) : [...chosenCols, key]))} />
        <span className="part-list__name">
          <span className={on ? 'part-list__strong' : ''}>{column.label || key}</span>
          <span className="faint">{` · ${kindOf(column)}`}</span>
        </span>
        <span className={`part-list__phone${on ? '' : ' part-list__phone--off'}`}>
          <Toggle on={minor} label={t('block.minor')} disabled={!on || alone} onChange={next => editPart(target => setMinor(target, key, next))} />
          <span>{minor ? t('block.minorShort') : t('win.now')}</span>
        </span>
        <span className="faint part-list__where">{grouping ? t('win.groups') : elsewhere(key) ?? '—'}</span>
      </div>
    );
  };

  return (
    <Card>
      <div className="stack block-win block-win--part">
        <div>
          <div className="block-part-title">{t('win.partHead', { name: blockLabel(system, name) })}</div>
          <div className="block-win__sub">
            {single
              ? t('win.partSubFields', { name: tableName, count: pickable.length })
              : (
                <>
                  <button type="button" className="link-btn" aria-label={t('row.openTable', { name: tableName })}
                    onClick={() => pick({ activeSheetTable: part.table, activeBlock: null, activeFieldTag: null, activeColumn: null, activeRow: null })}>
                    {t('win.partLink', { name: tableName })}
                  </button>
                  {`: ${t('win.partRest', { count: everyRow.length, cols: columns.map(c => c.label || c.key).join(', ') })}`}
                </>
              )}
          </div>
        </div>
        <button type="button" className="link-btn block-part-back" onClick={onBack}>{`← ${blockLabel(system, name)}`}</button>
        <div className="block-part-tabs" role="tablist">
          {block.parts.map((one, at) => (
            <button key={`${one.table}-${at}`} type="button" role="tab" aria-selected={at === index}
              className={`block-part-tab${at === index ? ' block-part-tab--on' : ''}`} onClick={() => onPart(at)}>{partName(one)}</button>
          ))}
          <AddToBlock name={name} system={system} look="tab" />
        </div>
        <div className="block-part-body">
          <div className="stack block-part-main">
            {single ? (
              <PickOrder keys={pickable} chosen={chosenCols}
                labelOf={key => columns.find(c => c.key === key)?.label || key}
                note={elsewhere}
                extra={key => pinApplies(system, name) ? (
                  <label className="pick__mark faint" title={t('block.pin')}>
                    <input type="checkbox" checked={(part.pin ?? []).includes(key)} onChange={() => editPart(target => setPin(target, key, !(part.pin ?? []).includes(key)))} />
                    {t('block.pinShort')}
                  </label>
                ) : null}
                onChange={next => editPart(target => setColumns(target, next))} />
            ) : (
              <>
                <div className="block-part-cap">
                  <b>{t('win.colsTitle')}</b>
                  <span className="faint">{t('win.colsNote', { on: chosenCols.filter(k => k !== part.by).length, all: columnOrder.length })}</span>
                </div>
                <div className="part-list">
                  <div className="part-list__row part-list__row--cols part-list__row--head">
                    <span />
                    <span>{t('win.colHead')}</span>
                    <span>{t('win.phoneHead')}</span>
                    <span>{t('win.whereHead')}</span>
                  </div>
                  {columnOrder.map(columnLine)}
                </div>
                <div className="block-part-cap block-part-cap--gap">
                  <b>{t('win.rowsTitle')}</b>
                  <span className="faint">{t('win.rowsNote', { on: chosenRows.length, all: everyRow.length })}</span>
                </div>
                <div className="block-part-tools">
                  <span className="block-part-search"><Input value={query} onChange={setQuery} placeholder={`⌕ ${t('win.search')}`} /></span>
                  <button type="button" className="link-btn" disabled={everyOn} onClick={() => editPart(target => { delete target.rows; })}>{t('win.allRows')}</button>
                  <button type="button" className="link-btn" disabled={chosenRows.length <= 1} onClick={() => editPart(target => setRows(target, chosenRows.slice(0, 1)))}>{t('win.noRows')}</button>
                  <span className="faint block-part-tools__end">{t('win.orderNote')}</span>
                </div>
                <div className="part-list part-list--rows" ref={node => { node?.style.setProperty('--row-cols', rowTemplate); }}>
                  <div className="part-list__row part-list__row--head">
                    <span />
                    <input type="checkbox" aria-label={t('win.allRows')} checked={everyOn}
                      onChange={() => editPart(target => { if (everyOn) setRows(target, chosenRows.slice(0, 1)); else delete target.rows; })} />
                    <span>{t('win.rowHead')}</span>
                    {shown.map(column => <span key={column.key} className="part-list__cell">{column.label || column.key}</span>)}
                  </div>
                  {rowOrder.map(key => {
                    const row = rowOf(key)!;
                    const on = chosenRows.includes(key);
                    return (
                      <div key={key} className={`part-list__row${on ? '' : ' part-list__row--off'}`}>
                        {on ? <span className={`drag-grip drag-item${rowDrag.mark(key)}`} aria-hidden {...rowDrag.props(key)}>⋮⋮</span> : <span className="drag-grip drag-grip--still" aria-hidden>⋮⋮</span>}
                        <input type="checkbox" aria-label={labelOfRow(row)} checked={on}
                          onChange={() => editPart(target => setRows(target, on ? chosenRows.filter(k => k !== key) : [...chosenRows, key]))} />
                        <span className="part-list__name">{labelOfRow(row)}</span>
                        {shown.map(column => <span key={column.key} className="part-list__cell">{textOf(column, row)}</span>)}
                      </div>
                    );
                  })}
                  <div className="part-list__foot faint">{t('win.valuesNote')}</div>
                </div>
              </>
            )}
          </div>
          <aside className="block-part-side">
            <div className="block-part-cap"><b>{t('win.placeTitle')}</b></div>
            {single ? null : (
              <Line label={t('win.group')}>
                <span className="block-line__field">
                  <Select<string> label={t('block.by.aria')} value={part.by ?? ''}
                    options={[['', t('block.by.none')], ...columns.map(c => [c.key, t('win.byColumn', { name: c.label || c.key })] as const)]}
                    onChange={next => editPart(target => { if (next) target.by = next; else delete target.by; })} />
                </span>
              </Line>
            )}
            <Line label={t('win.inside')}>
              <span className="block-line__field">
                {single ? (
                  <Select<string> label={t('block.per.aria')} value={String(block.per ?? '')}
                    options={[['', t('block.per.auto')], ...Array.from({ length: GRID }, (_, at) => [String(at + 1), perRowWords(at + 1)] as const)]}
                    onChange={next => editSystem(draft => {
                      const target = (draft.blocks ?? []).find(b => b.key === name);
                      if (!target) return;
                      if (next) target.per = Number(next); else delete target.per;
                    })} />
                ) : (
                  <Select<string> label={t('block.split.aria')} value={String(block.split ?? 1)}
                    options={Array.from({ length: GRID }, (_, at) => [String(at + 1), splitWords(at + 1)] as const)}
                    onChange={next => editSystem(draft => {
                      const target = (draft.blocks ?? []).find(b => b.key === name);
                      if (!target) return;
                      if (Number(next) > 1) target.split = Number(next); else delete target.split;
                    })} />
                )}
              </span>
            </Line>
            <span className="block-win__cap block-part-side__cap">{t('win.sample')}</span>
            <div className="block-part-preview"><BlockSample system={system} name={name} /></div>
          </aside>
        </div>
        <div className="block-win__foot">
          <DangerButton size="sm" onConfirm={() => { editSystem(draft => { (draft.blocks ?? []).find(b => b.key === name)?.parts.splice(index, 1); }); onBack(); }}>{t('win.removeTable')}</DangerButton>
          <span className="block-win__grow" />
          <Button size="sm" variant="primary" onClick={onBack}>{t('win.done')}</Button>
        </div>
      </div>
    </Card>
  );
}
