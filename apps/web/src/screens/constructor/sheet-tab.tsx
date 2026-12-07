import { useWorld } from '../../store/world.ts';
import { Columns } from '../../ui/layout.tsx';
import { Button, DangerButton, Card, Dialog, Popover, AddDashed } from '../../ui/primitives.tsx';
import { takesBounds } from '../../sheet/views/index.tsx';
import { DonorPalette } from './donors.tsx';
import { CharacterSection, addSheetBlock, addSheetField } from './rules/character-section.tsx';
import { blockLabel, pageLabel, cellHead, setWidth, widthWords, GRID } from '@vtt/engine';
import { removeBlock } from './block-panel.tsx';
import { FieldViewPop } from './field-view-pop.tsx';
import { useState, useRef, useEffect, Fragment } from 'react';
import type { ReactNode } from 'react';
import { useUsage } from './usage.ts';
import { BlockViewField, holds } from './table-field.tsx';
import { TableColumnCard, TableCard } from './rules/tables-section.tsx';
import { BlockPanel } from './block-panel.tsx';
import { PagePanel, PageBar, PageAdd } from './page-panel.tsx';
import { ThingPanel } from './thing-panel.tsx';
import { RowPanel } from './row-panel.tsx';
import { SheetSample, SampleSwitches, useSampleMode } from './sheet-sample.tsx';
import type { System } from '@vtt/schema';
import { fieldOf, rowKeyOf, isSingle, tableColumnsOf } from '@vtt/engine';
import type { Field as FieldModel } from '@vtt/engine';
import { instanceOf, columnAddress } from './instance.ts';
import type { InstanceKind } from './instance.ts';
import { useT } from '../../i18n/author.ts';
import { useNarrow } from '../../ui/narrow.ts';

const CLOSED = { activeFieldTag: null, activeBlock: null, activeThing: null, activeRow: null, activeColumn: null, activeSheetTable: null } as const;

const anchorOf = (selector: string): HTMLElement | null =>
  typeof document === 'undefined' ? null : document.querySelector<HTMLElement>(selector);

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
  const activeThing = useWorld(s => s.activeThing);
  const thingOpen = Boolean(activeThing && system.tables?.[activeThing]);
  const rowOpen = Boolean(activeRow && system.tables?.[activeRow.table]?.rows?.some(r => rowKeyOf(r) === activeRow.row));
  const active = activeTag ? fieldOf(system, activeTag) ?? null : null;
  const blockOpen = Boolean(activeBlock && system.blocks?.some(b => b.key === activeBlock));
  const columnOpen = Boolean(activeColumn && tableColumnsOf(system, system.tables?.[activeColumn.table])?.some(c => c.key === activeColumn.column));
  const activeSheetTable = useWorld(s => s.activeSheetTable);
  const tableOpen = Boolean(activeSheetTable && system.tables?.[activeSheetTable]);
  const kindPicked = useWorld(s => s.activeSheetKind);
  const [view, setView] = useState<'sample' | 'kinds'>(kindPicked ? 'kinds' : 'sample');
  const [full, setFull] = useState<string | null>(null);
  const [pageSettings, setPageSettings] = useState(false);
  const [adding, setAdding] = useState<'empty' | 'ready' | null>(null);
  const mode = useSampleMode();
  const activeIn = useWorld(s => s.activeIn);
  const usage = useUsage();
  const narrow = useNarrow();
  const [, setTick] = useState(0);
  useEffect(() => { setTick(n => n + 1); }, [activeTag, activeBlock, system]);
  useEffect(() => { if (!activeTag) setFull(null); }, [activeTag]);
  useEffect(() => { if (!activePage) setPageSettings(false); }, [activePage]);
  useEffect(() => {
    if (narrow && activeTag) document.querySelector('.sheet-pick--on')?.scrollIntoView?.({ block: 'nearest' });
  }, [narrow, activeTag]);

  const close = () => { setFull(null); pick(CLOSED); };
  const settings = t('tab.settings');
  const fieldAnchor = active && full !== active.tag ? anchorOf('.sheet-pick--on') : null;
  const barBlock = view === 'sample' && mode.who === 'author'
    ? (blockOpen && full !== `block:${activeBlock}` ? activeBlock : active && activeIn && full !== active.tag ? activeIn : null)
    : null;
  const pageOpen = pageSettings && Boolean(activePage && system.pages?.some(p => p.key === activePage));

  const dialog = (title: string, body: ReactNode, wide = false) => (
    <Dialog open title={title} label={settings} onClose={close} wide={wide}>{body}</Dialog>
  );

  const overlay = (() => {
    if (active) {
      const homes = (active.placements ?? []).map(place => place.group);
      if (fieldAnchor && homes.length) {
        return (
          <Popover anchor={fieldAnchor} open onClose={close} title={t('view.popTitle', { name: active.label || active.tag })} more={t('view.props')} onMore={() => setFull(active.tag)}>
            <FieldViewPick field={active} system={system} />
          </Popover>
        );
      }
      return dialog(active.label || active.tag, <Docked kind={active.cell ? 'cell' : 'column'} id={active.tag}><ViewPanel field={active} system={system} /></Docked>, true);
    }
    if (rowOpen) return dialog(t('tab.rowTitle'), <Docked kind="row" id={`${activeRow!.table}|${activeRow!.row}`}><RowPanel table={activeRow!.table} row={activeRow!.row} system={system} /></Docked>, true);
    if (columnOpen) return dialog(t('tab.columnTitle'), <Docked kind="column" id={columnAddress(activeColumn!.table, activeColumn!.column, isSingle(system.tables?.[activeColumn!.table]))}><ColumnPanel table={activeColumn!.table} column={activeColumn!.column} system={system} /></Docked>, true);
    if (blockOpen) {
      if (barBlock === activeBlock) return null;
      return dialog(blockLabel(system, activeBlock!), <Docked kind="block" id={activeBlock!}><BlockPanel name={activeBlock!} system={system} /></Docked>, true);
    }
    if (thingOpen) return dialog(system.tables?.[activeThing!]?.label || activeThing!, <Docked kind="kind" id={activeThing!}><ThingPanel table={activeThing!} system={system} /></Docked>, true);
    if (tableOpen) return dialog(system.tables?.[activeSheetTable!]?.label || activeSheetTable!, <Docked kind="table" id={activeSheetTable!}><TablePanel id={activeSheetTable!} system={system} /></Docked>, true);
    if (pageOpen) return <Dialog open title={pageLabel(system, activePage!)} label={settings} onClose={() => setPageSettings(false)}><Docked kind="page" id={activePage!}><PagePanel name={activePage!} system={system} /></Docked></Dialog>;
    return null;
  })();

  const hint = view !== 'sample' ? null
    : mode.who !== 'author' ? t('hint.player')
      : barBlock ? t('hint.picked') : t('hint.idle');
  const bar = barBlock ? (
    <BlockBar name={barBlock} system={system}
      onField={tag => setFull(tag)}
      onMore={() => { pick({ activeBlock: barBlock, activeFieldTag: null, activeColumn: null, activeRow: null, activeSheetTable: null }); setFull(`block:${barBlock}`); }} />
  ) : null;

  return (
    <Columns main={{ body: (
    <div className="sheet-tab" onClick={event => { if (event.target === event.currentTarget) close(); }}>
      {view === 'sample' ? (
        <div className="sheet-strip">
          <SampleSwitches mode={mode} system={system} />
          <PageAdd onSettings={() => setPageSettings(true)} />
        </div>
      ) : null}
      <div className="sheet-title">
        <h2 className="sheet-title__head">{view === 'sample' ? t('tab.titleSample') : t('tab.titleKinds')}</h2>
        {view === 'sample' ? <span className="sheet-title__note">{t('tab.seenBy', { who: t(`preview.who.${mode.who}`) })}</span> : null}
        <div className="sheet-sub__views">
          {(['sample', 'kinds'] as const).map(key => (
            <button key={key} type="button" aria-pressed={view === key}
              className={`sheet-sub__link${view === key ? ' sheet-sub__link--on' : ''}`}
              onClick={() => setView(key)}>{key === 'sample' ? t('tab.viewSample') : t('tab.viewKinds')}</button>
          ))}
        </div>
      </div>
      {view === 'sample' && mode.who === 'author' ? <PageBar system={system} onSettings={() => setPageSettings(true)} /> : null}
      {hint ? <p className="sheet-hint">{hint}</p> : null}
      {view === 'sample'
        ? <SheetSample system={system} picked={activeTag} mode={mode}
            author={{ block: barBlock, bar }}
            onPick={(tag, block) => { setFull(null); pick({ activeFieldTag: tag, activeIn: block ?? null, activeThing: null, activeGroupName: null, activeColumn: null, activeBlock: null, activeRow: null, activeSheetTable: null }); }}
            onPickBlock={name => { setFull(null); pick({ activeBlock: name, activeThing: null, activeFieldTag: null, activeColumn: null, activeRow: null, activeSheetTable: null }); }}
            onPickRow={(table, row) => pick({ activeRow: { table, row }, activeThing: null, activeFieldTag: null, activeColumn: null, activeBlock: null, activeSheetTable: null })} />
        : <CharacterSection docked system={system} editSystem={editSystem} usage={usage} onTable={id => pick({ activeTab: 'dictionaries', activeTableId: id })} />}
      {view === 'sample' && mode.who === 'author' ? (
        <>
          {!(system.blocks ?? []).length ? <p className="sheet-hint">{t('tab.emptyHint')}</p> : null}
          <div className="sheet-add"><AddDashed onClick={() => setAdding('empty')}>{t('tab.addBlock')}</AddDashed></div>
        </>
      ) : null}
      <Dialog open={adding !== null} title={t('add.title')} sub={t('add.sub')} label={t('tab.lookup')} onClose={() => setAdding(null)} wide>
        <div className="under-tabs" role="tablist">
          {(['empty', 'ready'] as const).map(key => (
            <button key={key} type="button" role="tab" aria-selected={adding === key}
              className={`under-tabs__tab${adding === key ? ' under-tabs__tab--on' : ''}`}
              onClick={() => setAdding(key)}>{t(`add.${key}`)}</button>
          ))}
        </div>
        {adding === 'ready' ? <DonorPalette kind="blocks" /> : (
          <div className="add-cards">
            <button type="button" className="add-card" onClick={() => {
              setAdding(null);
              addSheetBlock(system, editSystem, pick);
              const made = useWorld.getState().activeBlock;
              if (made) setFull(addSheetField(useWorld.getState().system, editSystem, pick, made));
            }}>
              <span className="add-card__title">{t('add.fields')}</span>
              <span className="add-card__hint">{t('add.fieldsHint')}</span>
            </button>
            <button type="button" className="add-card" onClick={() => {
              setAdding(null);
              addSheetBlock(system, editSystem, pick);
              const made = useWorld.getState().activeBlock;
              if (made) setFull(`block:${made}`);
            }}>
              <span className="add-card__title">{t('add.table')}</span>
              <span className="add-card__hint">{t('add.tableHint')}</span>
            </button>
          </div>
        )}
      </Dialog>
      {overlay}
    </div>
    ) }} />
  );
}

const WIDTHS: readonly (readonly [number, string])[] = [[4, '⅓'], [6, '½'], [8, '⅔'], [GRID, '']];

function BlockBar({ name, system, onField, onMore }: { name: string; system: System; onField: (tag: string) => void; onMore: () => void }) {
  const t = useT('sheetTab');
  const editSystem = useWorld(s => s.editSystem);
  const pick = useWorld(s => s.pick);
  const [sure, setSure] = useState(false);
  const width = cellHead(system, name)?.width ?? GRID;
  return (
    <div className="block-bar" role="toolbar" aria-label={t('bar.aria', { name: blockLabel(system, name) })} onClick={event => event.stopPropagation()}>
      <span className="block-bar__label">{t('bar.width')}</span>
      {WIDTHS.map(([n, mark]) => (
        <button key={n} type="button" aria-pressed={width === n} title={widthWords(n)}
          className={`block-bar__btn${width === n ? ' block-bar__btn--on' : ''}`}
          onClick={() => editSystem(draft => setWidth(draft, name, n))}>{mark || t('bar.full')}</button>
      ))}
      {WIDTHS.some(([n]) => n === width) ? null : <span className="block-bar__label">{widthWords(width)}</span>}
      <span className="block-bar__rule" aria-hidden="true" />
      <button type="button" className="block-bar__btn" onClick={() => onField(addSheetField(system, editSystem, pick, name))}>{t('bar.addField')}</button>
      <button type="button" className="block-bar__btn block-bar__btn--danger"
        onClick={() => { if (!sure) { setSure(true); return; } editSystem(draft => removeBlock(draft, name)); pick({ activeBlock: null, activeFieldTag: null }); }}>
        {sure ? t('bar.sure') : t('bar.remove')}
      </button>
      <button type="button" className="block-bar__btn" aria-label={t('bar.more')} title={t('bar.more')} onClick={onMore}>⋯</button>
    </div>
  );
}

function FieldViewPick({ field, system }: { field: FieldModel; system: System }) {
  const activeIn = useWorld(s => s.activeIn);
  const table = system.tables?.[field.home];
  const column = tableColumnsOf(system, table)?.find(c => c.key === (field.cell?.column ?? field.tag));
  if (!table || !column) return null;
  const homes = (field.placements ?? []).map(place => place.group);
  const block = activeIn && homes.includes(activeIn) ? activeIn : homes[0];
  if (!block) return null;
  return <FieldViewPop tableId={field.home} column={column} system={system} block={block} {...(field.cell ? { row: field.cell.row } : {})} />;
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

  const rows = (table.rows ?? []).length;
  return (
    <>
      <div className="field-props">
        <section className={field.cell ? 'field-props__col' : 'field-props__col field-props__col--one'} aria-label={t('view.looks')}>
          <h3 className="field-props__head">{t('view.looks')}{block ? <span className="field-props__note">{t('view.inBlock', { block: blockLabel(system, block) })}</span> : null}</h3>
          {block ? (
            <>
              <BlockViewField tableId={field.home} column={column} system={system} block={block} {...(field.cell ? { cell: field.cell.row } : {})} />
              {field.cell ? <BlockViewField tableId={field.home} column={column} system={system} block={block} row={field.cell.row} /> : null}
              {homes.length > 1 ? <span className="faint">{t('view.alsoIn', { blocks: homes.filter(h => h !== block).map(h => blockLabel(system, h)).join(', ') })}</span> : null}
            </>
          ) : <span className="faint">{t('view.nowhere')}</span>}
        </section>
        <section className="field-props__col" aria-label={t('view.keeps')}>
          <h3 className="field-props__head">{t('view.keeps')}<span className="field-props__note">{isSingle(table) ? t('view.keepsSingle') : t('view.keepsColumn', { count: rows })}</span></h3>
          <TableColumnCard id={field.home} table={table} column={column} system={system}
            bounds={!(view && takesBounds(view.kind, column))}
            edit={change => editSystem(draft => { const target = draft.tables?.[field.home]; if (target) change(target); })}
            onClose={() => pick({ activeFieldTag: null })} />
        </section>
      </div>
      <div className="field-props__foot">
        {field.cell ? (
          <DangerButton size="sm" onConfirm={() => {
            editSystem(draft => { const target = draft.tables?.[field.home]; if (target) delete target.owner; });
            pick({ activeFieldTag: null });
          }}>{t('view.removeTable')}</DangerButton>
        ) : null}
        <span className="spacer" />
        {field.cell ? (
          <Button size="sm" onClick={() => pick({ activeSheetTable: field.home, activeFieldTag: null })}>
            {t('view.openTable', { name: table.label || field.home })}
          </Button>
        ) : (
          <Button size="sm" onClick={() => pick({ activeTab: 'dictionaries', activeFieldTag: field.tag })}>
            {t(isSingle(table) ? 'view.rulesField' : 'view.rulesColumn', { name: field.label })}
          </Button>
        )}
        <span className="faint">{t('view.savedNow')}</span>
        <Button size="sm" variant="primary" onClick={() => pick({ activeFieldTag: null })}>{t('view.done')}</Button>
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
