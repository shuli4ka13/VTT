import { useState, type ReactNode } from 'react';
import { useWorld } from '../../store/world.ts';
import { PickOrder, moveKey } from '../../ui/pick-order.tsx';
import { useDragList } from '../../ui/drag-list.ts';
import { Card, Select, Button, DangerButton, Input } from '../../ui/primitives.tsx';
import { blockLabel, rowKeyOf, fieldsOf, GRID, splitWords, perRowWords, tableColumnsOf } from '@vtt/engine';
import type { System, SheetPart, TableRow, Column } from '@vtt/schema';
import { useT } from '../../i18n/author.ts';
import { BlockSample } from './block-sample.tsx';
import { Line, homesOf, moveColumnTo, dropMinor, dropPin, setMinor, setPin, pinApplies, sheetBlockList } from './block-panel.tsx';

function cellText(system: System, column: Column, row: TableRow): string {
  const cell = (row.cells as Record<string, unknown> | undefined)?.[column.key];
  if (typeof cell === 'number') return String(cell);
  if (typeof cell === 'boolean') return cell ? '✓' : '—';
  if (typeof cell !== 'string' || !cell) return '—';
  const from = column.from ? system.tables?.[column.from]?.rows?.find(r => rowKeyOf(r) === cell) : undefined;
  return from?.label ?? cell;
}

export function BlockPartView({ name, system, index, onBack }: { name: string; system: System; index: number; onBack: () => void }) {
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
  const columnOrder = [...chosenCols, ...pickable.filter(key => !chosenCols.includes(key))];
  const colDrag = useDragList((key, to, after) => editPart(target => moveColumnTo(target, all, key, to, after)), 'x');
  const rowDrag = useDragList((key, to, after) => editPart(target => setRows(target, moveKey(chosenRows, key, to, after))), 'y');
  if (!block || !part) return null;
  const single = table?.shape === 'single';
  const tableName = table?.label || part.table;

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
  const heads = columnOrder.map(key => columns.find(c => c.key === key)!);
  const template = `18px 18px minmax(0, 1.3fr) ${heads.map(() => 'minmax(90px, 1fr)').join(' ')}`;
  const minors = part.minor ?? [];

  const minorMark = (key: string): ReactNode => {
    const marked = minors.includes(key);
    const alone = !marked && chosenCols.filter(k => !minors.includes(k)).length <= 1;
    return (
      <label className="pick__mark faint" title={t('block.minor')}>
        <input type="checkbox" checked={marked} disabled={alone} onChange={() => editPart(target => setMinor(target, key, !marked))} />
        {t('block.minorShort')}
      </label>
    );
  };

  return (
    <Card>
      <div className="stack block-win block-win--part">
        <div className="block-part-bar">
          <Button size="sm" variant="ghost" onClick={onBack}>{`← ${blockLabel(system, name)}`}</Button>
          <b className="block-part-bar__title">{single ? t('win.partFields', { name: tableName }) : t('win.partTable', { name: tableName })}</b>
          {single ? null : (
            <Button size="sm" variant="ghost" onClick={() => pick({ activeSheetTable: part.table, activeBlock: null, activeFieldTag: null, activeColumn: null, activeRow: null })}>
              {t('row.openTable', { name: tableName })}
            </Button>
          )}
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
                <div className="inline inline--tight">
                  <Input value={query} onChange={setQuery} placeholder={t('win.search')} />
                  <span className="faint">{t('win.count', { rows: chosenRows.length, allRows: everyRow.length, cols: chosenCols.length, allCols: pickable.length })}</span>
                  <Button size="sm" variant="ghost" disabled={!part.rows} onClick={() => editPart(target => { delete target.rows; })}>{t('win.allRows')}</Button>
                </div>
                <div className="block-grid" ref={node => { node?.style.setProperty('--grid-cols', template); }}>
                  <div className="block-grid__row block-grid__row--head">
                    <span />
                    <span />
                    <span className="block-grid__name">{t('win.rowHead')}</span>
                    {heads.map(column => {
                      const on = chosenCols.includes(column.key);
                      return (
                        <div key={column.key} className={`block-grid__col${on ? ` drag-item${colDrag.mark(column.key)}` : ''}`} {...(on ? colDrag.props(column.key) : {})}>
                          <label className="pick__name" title={column.label || column.key}>
                            <input type="checkbox" checked={on}
                              onChange={() => editPart(target => setColumns(target, on ? chosenCols.filter(k => k !== column.key) : [...chosenCols, column.key]))} />
                            <span>{column.label || column.key}</span>
                          </label>
                          <span className="block-grid__sub faint" title={elsewhere(column.key)}>{elsewhere(column.key) ?? ''}</span>
                          {on ? minorMark(column.key) : null}
                        </div>
                      );
                    })}
                  </div>
                  {rowOrder.map(key => {
                    const row = rowOf(key)!;
                    const on = chosenRows.includes(key);
                    return (
                      <div key={key} className={`block-grid__row${on ? '' : ' block-grid__row--off'}`}>
                        {on ? <span className={`drag-grip drag-item${rowDrag.mark(key)}`} aria-hidden {...rowDrag.props(key)}>⋮⋮</span> : <span />}
                        <input type="checkbox" aria-label={labelOfRow(row)} checked={on}
                          onChange={() => editPart(target => setRows(target, on ? chosenRows.filter(k => k !== key) : [...chosenRows, key]))} />
                        <span className="block-grid__name">{labelOfRow(row)}</span>
                        {heads.map(column => <span key={column.key} className="block-grid__cell">{cellText(system, column, row)}</span>)}
                      </div>
                    );
                  })}
                </div>
                <span className="faint">{t('win.gridNote')}</span>
                <Line label={t('block.by.label')}>
                  <Select<string> label={t('block.by.aria')} value={part.by ?? ''}
                    options={[['', t('block.by.none')], ...columns.map(c => [c.key, c.label || c.key] as const)]}
                    onChange={next => editPart(target => { if (next) target.by = next; else delete target.by; })} />
                </Line>
              </>
            )}
            {single ? (
              <Line label={t('win.inside')}>
                <Select<string> label={t('block.per.aria')} value={String(block.per ?? '')}
                  options={[['', t('block.per.auto')], ...Array.from({ length: GRID }, (_, at) => [String(at + 1), perRowWords(at + 1)] as const)]}
                  onChange={next => editSystem(draft => {
                    const target = (draft.blocks ?? []).find(b => b.key === name);
                    if (!target) return;
                    if (next) target.per = Number(next); else delete target.per;
                  })} />
              </Line>
            ) : (
              <Line label={t('win.inside')}>
                <Select<string> label={t('block.split.aria')} value={String(block.split ?? 1)}
                  options={Array.from({ length: GRID }, (_, at) => [String(at + 1), splitWords(at + 1)] as const)}
                  onChange={next => editSystem(draft => {
                    const target = (draft.blocks ?? []).find(b => b.key === name);
                    if (!target) return;
                    if (Number(next) > 1) target.split = Number(next); else delete target.split;
                  })} />
              </Line>
            )}
          </div>
          <aside className="block-part-side">
            <b className="block-win__cap">{t('win.sample')}</b>
            <BlockSample system={system} name={name} />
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
