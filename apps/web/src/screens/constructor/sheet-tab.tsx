import { useWorld } from '../../store/world.ts';
import { Columns } from '../../ui/layout.tsx';
import { useLookupPane } from './lookup-panel.tsx';
import { Button, Empty, DangerButton, Card } from '../../ui/primitives.tsx';
import { takesBounds } from '../../sheet/views/index.tsx';
import { DonorPalette } from './donors.tsx';
import { CharacterSection, addSheetBlock } from './rules/character-section.tsx';
import { useState, useRef, useEffect, Fragment } from 'react';
import type { ReactNode } from 'react';
import { useUsage } from './usage.ts';
import { Segmented } from '../../ui/primitives.tsx';
import { BlockViewField, holds } from './table-field.tsx';
import { TableColumnCard, TableCard } from './rules/tables-section.tsx';
import { BlockPanel } from './block-panel.tsx';
import { PagePanel, PageBar } from './page-panel.tsx';
import { ThingPanel } from './thing-panel.tsx';
import { RowPanel } from './row-panel.tsx';
import { SheetSample } from './sheet-sample.tsx';
import type { System } from '@vtt/schema';
import { fieldOf, rowKeyOf, isSingle, tableColumnsOf } from '@vtt/engine';
import type { Field as FieldModel } from '@vtt/engine';
import { instanceOf, columnAddress } from './instance.ts';
import type { InstanceKind } from './instance.ts';
import { useT } from '../../i18n/author.ts';
import { useNarrow } from '../../ui/narrow.ts';

export function SheetTab() {
  const t = useT('sheetTab');
  const system = useWorld(s => s.system);
  const activeTag = useWorld(s => s.activeFieldTag);
  const activeColumn = useWorld(s => s.activeColumn);
  const pick = useWorld(s => s.pick);
  const editSystem = useWorld(s => s.editSystem);
  const activeBlock = useWorld(s => s.activeBlock);
  const activeRow = useWorld(s => s.activeRow);
  const activePage = useWorld(s => s.activePage);
  const pageOpen = Boolean(activePage && system.pages?.some(p => p.key === activePage));
  const activeThing = useWorld(s => s.activeThing);
  const thingOpen = Boolean(activeThing && system.tables?.[activeThing]);
  const rowOpen = Boolean(activeRow && system.tables?.[activeRow.table]?.rows?.some(r => rowKeyOf(r) === activeRow.row));
  const active = activeTag ? fieldOf(system, activeTag) ?? null : null;
  const blockOpen = Boolean(activeBlock && system.blocks?.some(b => b.key === activeBlock));
  const columnOpen = Boolean(activeColumn && tableColumnsOf(system, system.tables?.[activeColumn.table])?.some(c => c.key === activeColumn.column));
  const activeSheetTable = useWorld(s => s.activeSheetTable);
  const tableOpen = Boolean(activeSheetTable && system.tables?.[activeSheetTable]);
  const docked = Boolean(active) || blockOpen || pageOpen || thingOpen || rowOpen || columnOpen;
  const right = useLookupPane({ head: t('tab.lookup'), body: <DonorPalette kind="blocks" /> });
  const kindPicked = useWorld(s => s.activeSheetKind);
  const [view, setView] = useState<'sample' | 'kinds'>(kindPicked ? 'kinds' : 'sample');
  const usage = useUsage();
  const narrow = useNarrow();
  useEffect(() => {
    if (narrow && activeTag) document.querySelector('.sheet-pick--on')?.scrollIntoView?.({ block: 'nearest' });
  }, [narrow, activeTag]);

  return (
    <Columns
      left={{
        head: t('tab.head'),
        ...(docked ? { pinned: true } : {}),
        body: active
          ? <Docked kind={active.cell ? 'cell' : 'column'} id={active.tag}><ViewPanel field={active} system={system} /></Docked>
          : rowOpen
            ? <Docked kind="row" id={`${activeRow!.table}|${activeRow!.row}`}><RowPanel table={activeRow!.table} row={activeRow!.row} system={system} /></Docked>
            : columnOpen
              ? <Docked kind="column" id={columnAddress(activeColumn!.table, activeColumn!.column, isSingle(system.tables?.[activeColumn!.table]))}><ColumnPanel table={activeColumn!.table} column={activeColumn!.column} system={system} /></Docked>
              : blockOpen
                ? <Docked kind="block" id={activeBlock!}><BlockPanel name={activeBlock!} system={system} /></Docked>
                : thingOpen
                ? <Docked kind="kind" id={activeThing!}><ThingPanel table={activeThing!} system={system} /></Docked>
                : pageOpen
                  ? <Docked kind="page" id={activePage!}><PagePanel name={activePage!} system={system} /></Docked>
                  : (system.blocks ?? []).length
                    ? <Empty title={t('tab.clickTitle')} hint={t('tab.clickHint')} />
                    : <Empty title={t('tab.emptyTitle')} hint={t('tab.emptyHint')} action={<Button size="sm" onClick={() => addSheetBlock(system, editSystem, pick)}>{t('tab.addBlock')}</Button>} />,
      }}
      main={{
        body: (
          <>
            <Segmented
              value={view}
              options={[{ key: 'sample', label: t('tab.viewSample') }, { key: 'kinds', label: t('tab.viewKinds') }]}
              onChange={next => setView(next as 'sample' | 'kinds')}
            />
            {tableOpen ? <Docked kind="table" id={activeSheetTable!}><TablePanel id={activeSheetTable!} system={system} /></Docked> : null}
            {view === 'sample' ? <PageBar system={system} /> : null}
            {view === 'sample'
              ? <SheetSample system={system} picked={activeTag}
                  onPick={(tag, block) => pick({ activeFieldTag: tag, activeIn: block ?? null, activeThing: null, activeGroupName: null, activeColumn: null, activeBlock: null, activeRow: null, activeSheetTable: null })}
                  onPickBlock={name => pick({ activeBlock: name, activePage: null, activeThing: null, activeFieldTag: null, activeColumn: null, activeRow: null, activeSheetTable: null })}
                  onPickRow={(table, row) => pick({ activeRow: { table, row }, activeThing: null, activeFieldTag: null, activeColumn: null, activeBlock: null, activeSheetTable: null })} />
              : <CharacterSection docked system={system} editSystem={editSystem} usage={usage} onTable={id => pick({ activeTab: 'dictionaries', activeTableId: id })} />}
          </>
        ),
      }}
      right={right}
    />
  );
}

function TablePanel({ id, system }: { id: string; system: System }) {
  const editSystem = useWorld(s => s.editSystem);
  const pick = useWorld(s => s.pick);
  const usage = useUsage();
  const table = system.tables?.[id];
  if (!table) return null;
  return (
    <TableCard id={id} table={table} system={system} editSystem={editSystem} usage={usage} opened
      onRekey={key => pick({ activeSheetTable: key })} onClose={() => pick({ activeSheetTable: null })} />
  );
}

function ViewPanel({ field, system }: { field: FieldModel; system: System }) {
  const t = useT('sheetTab');
  const editSystem = useWorld(s => s.editSystem);
  const pick = useWorld(s => s.pick);
  const activeIn = useWorld(s => s.activeIn);
  const table = system.tables?.[field.home];
  const column = tableColumnsOf(system, table)?.find(c => c.key === (field.cell?.column ?? field.tag));
  if (!table || !column) return null;
  const homes = (field.placements ?? []).map(place => place.group);
  const block = activeIn && homes.includes(activeIn) ? activeIn : homes[0];
  const view = (field.placements ?? []).find(place => place.group === block)?.control;

  return (
    <>
      {block ? (
        <Card>
          <BlockViewField tableId={field.home} column={column} system={system} block={block} {...(field.cell ? { cell: field.cell.row } : {})} />
          {field.cell ? <BlockViewField tableId={field.home} column={column} system={system} block={block} row={field.cell.row} /> : null}
          {homes.length > 1 ? <span className="faint">{t('view.alsoIn', { blocks: homes.filter(h => h !== block).join(', ') })}</span> : null}
        </Card>
      ) : <span className="faint">{t('view.nowhere')}</span>}
      <TableColumnCard id={field.home} table={table} column={column} system={system}
        bounds={!(view && takesBounds(view.kind, column))}
        edit={change => editSystem(draft => { const target = draft.tables?.[field.home]; if (target) change(target); })}
        onClose={() => pick({ activeFieldTag: null })} />
      <div className="inline inline--tight">
        {field.cell ? (
          <>
            <Button size="sm" onClick={() => pick({ activeSheetTable: field.home, activeFieldTag: null })}>
              {t('view.openTable', { name: table.label || field.home })}
            </Button>
            <DangerButton size="sm" onConfirm={() => {
              editSystem(draft => { const target = draft.tables?.[field.home]; if (target) delete target.owner; });
              pick({ activeFieldTag: null });
            }}>{t('view.removeTable')}</DangerButton>
          </>
        ) : (
          <Button size="sm" onClick={() => pick({ activeTab: 'dictionaries', activeFieldTag: field.tag })}>
            {t(isSingle(table) ? 'view.rulesField' : 'view.rulesColumn', { name: field.label })}
          </Button>
        )}
      </div>
    </>
  );
}

function ColumnPanel({ table: id, column: key, system }: { table: string; column: string; system: System }) {
  const editSystem = useWorld(s => s.editSystem);
  const pick = useWorld(s => s.pick);
  const activeIn = useWorld(s => s.activeIn);
  const table = system.tables![id]!;
  const column = tableColumnsOf(system, table).find(c => c.key === key)!;
  const placed = activeIn !== null && (system.blocks ?? []).some(b => b.key === activeIn && b.parts.some(p => holds(p, id, key)));
  return (
    <>
      {placed ? <Card><BlockViewField tableId={id} column={column} system={system} block={activeIn} /></Card> : null}
      <TableColumnCard id={id} table={table} column={column} system={system}
        onOpenTable={() => pick({ activeSheetTable: id, activeColumn: null })}
        edit={change => editSystem(draft => { const target = draft.tables?.[id]; if (target) change(target); })}
        onClose={() => pick({ activeColumn: null })} />
    </>
  );
}

function Docked({ kind, id, children }: { kind: InstanceKind; id: string; children: ReactNode }) {
  const instance = instanceOf(kind, id);
  const ref = useRef<HTMLDivElement>(null);
  const narrow = useNarrow();
  const keepField = narrow && (kind === 'column' || kind === 'cell');
  useEffect(() => { if (!keepField) ref.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }); }, [instance, keepField]);
  return <div ref={ref} className="stack"><Fragment key={instance}>{children}</Fragment></div>;
}
