import { useState, type ReactNode } from 'react';
import { useWorld, freeId } from '../../store/world.ts';
import { PickOrder } from '../../ui/pick-order.tsx';
import { Card, Select, Button, DangerButton, LabelInput, Verdict, Segmented, Toggle } from '../../ui/primitives.tsx';
import { useDragList } from '../../ui/drag-list.ts';
import { readyForSheet } from './table-field.tsx';
import { blockNames, blockLabel, labelBlock, pageLabel, onSheet, rowKeyOf, fieldsOf, recordKinds, pagesOf, topPage, pageOfBlock, cellHead, setWidth, setHeight, GRID, SHEET_LIST_KEYS, SHEET_LISTS, widthWords, isRange, tableColumnsOf } from '@vtt/engine';
import type { System, SheetBlock, SheetPart, SheetList } from '@vtt/schema';
import { useT, t } from '../../i18n/author.ts';
import './block-panel.css';
import { AddToBlock, BlockDraft, useAddition } from './add-to-block.tsx';
import { BlockPartView } from './block-part.tsx';

export const SHEET_TABLE = 'list';

export const partTableIds = (system: System): string[] =>
  Object.entries(system.tables ?? {})
    .filter(([, table]) => !isRange(system, table) && table.shape !== 'book' && (onSheet(table) || (table.rows ?? []).length > 0))
    .map(([id]) => id);

export const partTables = (system: System): [string, string][] =>
  partTableIds(system).map(id => {
    const table = system.tables![id]!;
    return [id, onSheet(table) ? table.label || id : t('sheetTab:block.part.reference', { name: table.label || id })];
  });

export const sheetBlockList = (system: System): SheetBlock[] => system.blocks ?? [];

export const freeBlockKey = (system: System, title: string): string => freeId(blockNames(system), title);

export function titleTaken(system: System, key: string, title: string): boolean {
  return blockNames(system).some(other => other !== key && blockLabel(system, other) === title);
}

export function removeBlock(draft: System, name: string): void {
  const own = (draft.blocks ?? []).find(b => b.key === name);
  draft.blocks = (draft.blocks ?? []).filter(b => b.key !== name);
  for (const block of draft.blocks) if (block.parent === name) { if (own?.parent) block.parent = own.parent; else delete block.parent; }
  for (const kind of Object.values(draft.sheets ?? {})) {
    if (kind.blocks) kind.blocks = kind.blocks.filter(b => b !== name);
  }
  if (!draft.blocks.length) delete draft.blocks;
}

export function moveBlockTo(draft: System, name: string, target: string, after: boolean): void {
  const blocks = draft.blocks ?? [];
  const moving = blocks.find(b => b.key === name);
  const anchor = blocks.find(b => b.key === target);
  if (!moving || !anchor || name === target) return;
  for (let at: string | undefined = anchor.parent; at; at = blocks.find(b => b.key === at)?.parent) if (at === name) return;
  blocks.splice(blocks.indexOf(moving), 1);
  if (anchor.parent) moving.parent = anchor.parent; else delete moving.parent;
  blocks.splice(blocks.indexOf(anchor) + (after ? 1 : 0), 0, moving);
}

export type PhoneMode = '' | 'fold' | 'hide';

export function setPhone(draft: System, name: string, mode: PhoneMode): void {
  const block = (draft.blocks ?? []).find(b => b.key === name);
  if (!block) return;
  if (mode) block.phone = mode; else delete block.phone;
}

export function phoneApplies(system: System, name: string): boolean {
  const block = (system.blocks ?? []).find(b => b.key === name);
  if (!block || block.parent) return false;
  const top = pagesOf(system).length ? topPage(system) : undefined;
  return !top || pageOfBlock(system, name) !== top.key;
}

export function pinApplies(system: System, name: string): boolean {
  const top = pagesOf(system).length ? topPage(system) : undefined;
  return Boolean(top) && pageOfBlock(system, name) === top!.key;
}

export function setPin(part: SheetPart, key: string, on: boolean): void {
  const now = (part.pin ?? []).filter(k => k !== key);
  if (on) now.push(key);
  if (now.length) part.pin = now; else delete part.pin;
}

export function setMinor(part: SheetPart, key: string, on: boolean): void {
  const now = (part.minor ?? []).filter(k => k !== key);
  if (on) now.push(key);
  if (now.length) part.minor = now; else delete part.minor;
}

export function dropMinor(part: SheetPart, shown: string[]): void {
  if (!part.minor) return;
  const rest = part.minor.filter(k => shown.includes(k));
  if (!rest.length || shown.every(k => rest.includes(k))) delete part.minor; else part.minor = rest;
}

export function dropPin(part: SheetPart, shown: string[]): void {
  if (!part.pin) return;
  const rest = part.pin.filter(k => shown.includes(k));
  if (rest.length) part.pin = rest; else delete part.pin;
}

export function neighbourOf(system: System, name: string, step: -1 | 1): string | undefined {
  const blocks = system.blocks ?? [];
  const self = blocks.find(b => b.key === name);
  if (!self) return undefined;
  const mates = blocks.filter(b => b.parent === self.parent && pageOfBlock(system, b.key) === pageOfBlock(system, name)).map(b => b.key);
  return mates[mates.indexOf(name) + step];
}

export function stepBlock(draft: System, name: string, step: -1 | 1): void {
  const near = neighbourOf(draft, name, step);
  if (!near) return;
  moveBlockTo(draft, name, near, step > 0);
  if (step < 0) return;
  const blocks = draft.blocks ?? [];
  const inside = (key: string): boolean => {
    for (let at = blocks.find(b => b.key === key)?.parent; at; at = blocks.find(b => b.key === at)?.parent) if (at === near) return true;
    return false;
  };
  const moving = blocks.find(b => b.key === name)!;
  blocks.splice(blocks.indexOf(moving), 1);
  const last = Math.max(blocks.findIndex(b => b.key === near), ...blocks.map((b, at) => (inside(b.key) ? at : -1)));
  blocks.splice(last + 1, 0, moving);
}

export function movePart(parts: SheetPart[], from: number, to: number, after: boolean): void {
  if (from === to || !parts[from] || !parts[to]) return;
  const [moving] = parts.splice(from, 1);
  const at = to > from ? to - 1 : to;
  parts.splice(at + (after ? 1 : 0), 0, moving!);
}

export function moveColumnTo(part: SheetPart, all: string[], key: string, target: string, after: boolean): void {
  const list = (part.columns ?? all).filter(k => k !== key);
  const at = list.indexOf(target);
  if (at < 0) return;
  list.splice(at + (after ? 1 : 0), 0, key);
  part.columns = list;
}

export function moveFieldIn(draft: System, name: string, table: string, key: string, target: string, after: boolean): void {
  const part = (draft.blocks ?? []).find(b => b.key === name)?.parts.find(p => p.table === table && !p.rows && (!p.columns || (p.columns.includes(key) && p.columns.includes(target))));
  if (!part) return;
  moveColumnTo(part, tableColumnsOf(draft, draft.tables?.[table]).map(column => column.key), key, target, after);
}

export function addColumnToBlock(draft: System, name: string, table: string, key: string): void {
  const block = (draft.blocks ?? []).find(b => b.key === name);
  if (!block) return;
  const part = block.parts.find(p => p.table === table);
  if (!part) block.parts.push({ table, columns: [key] });
  else if (part.columns && !part.columns.includes(key)) part.columns.push(key);
}

export function homesOf(system: System, table: string, column: string): string[] {
  const field = fieldsOf(system).find(f => f.home === table && (f.cell?.column ?? f.tag) === column);
  return (field?.placements ?? []).map(place => place.group);
}

export function placeTable(name: string, table: string, index?: number): void {
  const { editSystem } = useWorld.getState();
  useAddition.getState().setAsk(null);
  editSystem(draft => readyForSheet(draft, table));
  const part = newPart(useWorld.getState().system, table);
  editSystem(draft => {
    const target = (draft.blocks ?? []).find(b => b.key === name);
    if (!target) return;
    if (index === undefined) target.parts.push(part); else target.parts[index] = part;
  });
}

export function newPart(system: System, table: string): SheetPart {
  const keys = tableColumnsOf(system, system.tables?.[table]).map(c => c.key);
  const shown = new Set(fieldsOf(system).filter(f => f.home === table).map(f => f.cell?.column ?? f.tag));
  const free = keys.filter(key => shown.has(key) && !homesOf(system, table, key).length);
  if (free.length) return { table, columns: free };
  const first = keys.find(key => shown.has(key)) ?? keys[0];
  return { table, columns: first ? [first] : [] };
}

export function rowGroups(system: System, table: string): { title: string; keys: string[] }[] {
  const rows = system.tables?.[table]?.rows ?? [];
  const columns = tableColumnsOf(system, system.tables?.[table]).filter(c => (c.kind === 'choice' || c.kind === 'text') && !c.expr);
  const out: { title: string; keys: string[] }[] = [];
  const several = columns.length > 1;
  for (const column of columns) {
    const by = new Map<string, string[]>();
    for (const row of rows) {
      const cell = (row.cells as Record<string, unknown> | undefined)?.[column.key];
      if (typeof cell !== 'string' || !cell) continue;
      by.set(cell, [...by.get(cell) ?? [], rowKeyOf(row)]);
    }
    if (by.size < 2 || by.size >= rows.length) continue;
    for (const [value, keys] of by) {
      const from = column.from ? system.tables?.[column.from]?.rows?.find(r => rowKeyOf(r) === value) : undefined;
      const name = from?.label ?? value;
      out.push({ title: several ? `${column.label || column.key}: ${name}` : name, keys });
    }
  }
  return out;
}

export function Line({ label, note, children }: { label: string; note?: string | undefined; children: ReactNode }) {
  return (
    <div className="block-line">
      <span className="block-line__label">{label}</span>
      <div className="block-line__value">
        {children}
        {note ? <span className="block-line__note">{note}</span> : null}
      </div>
    </div>
  );
}

function blockSummary(system: System, block: SheetBlock, t: Say): string {
  const parts = block.parts.map(part => partTitle(system, part, t));
  const list = block.list ? [t('win.listCard', { name: SHEET_LISTS[block.list] })] : [];
  return [...parts, ...list].join(' · ');
}


type Say = ReturnType<typeof useT>;

function partTitle(system: System, part: SheetPart, t: Say): string {
  const table = system.tables?.[part.table];
  const name = table?.label || part.table;
  return table?.shape === 'single' ? t('win.partFields', { name }) : t('win.partTable', { name });
}

function partSummary(system: System, part: SheetPart, t: Say): string {
  const table = system.tables?.[part.table];
  const columns = tableColumnsOf(system, table);
  const placed = new Set(fieldsOf(system).filter(f => f.home === part.table).map(f => f.cell?.column ?? f.tag));
  const shown = (part.columns ?? columns.map(c => c.key)).filter(key => placed.has(key) && columns.some(c => c.key === key));
  const names = shown.map(key => columns.find(c => c.key === key)?.label || key);
  if (table?.shape === 'single') return names.length > 4 ? `${names.slice(0, 4).join(', ')}…` : names.join(', ');
  const total = (table?.rows ?? []).length;
  const rows = part.rows ? t('win.rowsSome', { shown: part.rows.length, total }) : t('win.rowsAll', { count: total });
  const by = part.by ? columns.find(c => c.key === part.by) : undefined;
  return [rows, t('win.columns', { names: names.join(', ') }), ...(by ? [t('win.by', { name: by.label || by.key })] : [])].join(' · ');
}

export function BlockPanel({ name, system, onField }: { name: string; system: System; onField?: (tag: string) => void }) {
  const t = useT('sheetTab');
  const editSystem = useWorld(s => s.editSystem);
  const pick = useWorld(s => s.pick);
  const asking = useAddition(s => s.block === name ? s.ask : null);
  const setAsking = useAddition(s => s.setAsk);
  const clearAddition = useAddition(s => s.clear);
  const [partAt, setPartAt] = useState<number | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [placeOpen, setPlaceOpen] = useState(false);
  const drag = useDragList((from, to, after) => editSystem(draft => {
    const target = (draft.blocks ?? []).find(b => b.key === name);
    if (target) movePart(target.parts, Number(from), Number(to), after);
  }), 'y');
  const block = sheetBlockList(system).find(b => b.key === name);
  if (!block) return null;
  const edit = (change: (target: SheetBlock) => void) => editSystem(draft => {
    const target = (draft.blocks ?? []).find(b => b.key === name);
    if (target) change(target);
  });
  const place = (table: string, index?: number) => placeTable(name, table, index);
  const askedLabel = asking ? system.tables?.[asking.table]?.label || asking.table : '';
  const descendants = (of: string): string[] => sheetBlockList(system).filter(b => b.parent === of).flatMap(b => [b.key, ...descendants(b.key)]);
  const barred = new Set([name, ...descendants(name)]);
  const parents = sheetBlockList(system).map(b => b.key).filter(other => !barred.has(other));
  const close = () => { clearAddition(); pick({ activeBlock: null }); };

  const pages = pagesOf(system);
  const firstTab = pages.find(page => !page.top);
  const head = cellHead(system, name);
  const open = partAt !== null && block.parts[partAt] ? partAt : null;

  if (open !== null) return <BlockPartView name={name} system={system} index={open} onBack={() => setPartAt(null)} onPart={setPartAt} />;

  const summary = blockSummary(system, block, t);
  const listOptions = SHEET_LIST_KEYS.map(list => [list, SHEET_LISTS[list]] as const);
  const setList = (next: string) => editSystem(draft => {
    for (const other of draft.blocks ?? []) {
      if (other.key === name) { if (next) other.list = next as SheetList; else delete other.list; }
      else if (next && other.list === next) delete other.list;
    }
  });
  const where = [
    pages.length ? (block.page ? pageLabel(system, block.page) : firstTab ? pageLabel(system, firstTab.key) : '') : '',
    block.parent ? t('win.insideOf', { name: blockLabel(system, block.parent) }) : t('block.parent.top'),
    ...(block.under ? [t('win.under').toLowerCase()] : []),
  ].filter(Boolean).join(' · ');

  return (
    <Card>
      <div className="stack block-win">
        {summary ? <span className="block-win__sub">{summary}</span> : null}
        <Line label={t('win.name')}>
          <span className="block-line__field">
            <LabelInput value={blockLabel(system, name)} placeholder={t('common:name.block')}
              onCommit={next => {
                const clean = next.trim();
                if (!clean || clean === blockLabel(system, name) || titleTaken(system, name, clean)) return;
                editSystem(draft => labelBlock(draft, name, clean));
              }} />
          </span>
        </Line>
        <Line label={t('block.width.label')} note={block.under ? t('block.width.hintUnder', { name: head ? blockLabel(system, head.key) : '' }) : t('win.widthNote')}>
          <span className="block-line__field">
            <Select<string> label={t('block.width.aria')} value={String(head?.width ?? GRID)}
              options={Array.from({ length: GRID }, (_, at) => [String(at + 1), widthWords(at + 1)] as const).reverse()}
              onChange={next => editSystem(draft => setWidth(draft, name, Number(next)))} />
          </span>
        </Line>
        <div className="block-win__head">
          <b>{t('win.contents')}</b>
          <span className="faint">{t('win.contentsHint')}</span>
        </div>
        {block.parts.length === 0 && !block.list ? <span className="faint">{t('win.empty')}</span> : null}
        {block.parts.map((part, index) => (
          <div key={index} className={`block-card drag-item${drag.mark(String(index))}`} {...drag.props(String(index))}>
            <span className="drag-grip" aria-hidden>⋮⋮</span>
            <div className="block-card__text">
              <b>{partTitle(system, part, t)}</b>
              <span className="faint">{partSummary(system, part, t)}</span>
            </div>
            <Button size="sm" onClick={() => setPartAt(index)}>{t('win.change')}</Button>
            <DangerButton size="sm" title={t('win.drop')} onConfirm={() => edit(target => { target.parts.splice(index, 1); })}>×</DangerButton>
          </div>
        ))}
        {block.list ? (
          <div className="block-card">
            <span className="drag-grip drag-grip--still" aria-hidden>⋮⋮</span>
            <div className="block-card__text">
              <b>{t('win.listCard', { name: SHEET_LISTS[block.list] })}</b>
              <span className="faint">{t(`win.listNote.${block.list}`)}</span>
            </div>
            <Button size="sm" onClick={() => setListOpen(on => !on)}>{t('win.change')}</Button>
            <DangerButton size="sm" title={t('win.listDrop')} onConfirm={() => setList('')}>×</DangerButton>
          </div>
        ) : null}
        {block.list && listOpen ? (
          <div className="block-card__more stack stack--tight">
            <Line label={t('block.list.label')} note={t('block.list.hint')}>
              <span className="block-line__field">
                <Select<string> label={t('block.list.aria')} value={block.list} options={listOptions} onChange={setList} />
              </span>
            </Line>
            {block.list === 'things' ? (() => {
              const kinds = recordKinds(system).filter(([, kind]) => kind.use === 'item').map(([key]) => key);
              return (
                <>
                  <span className="block-part__head">{t('block.kinds')}</span>
                  <PickOrder keys={kinds} chosen={block.kinds ?? kinds} labelOf={key => system.tables?.[key]?.label || key}
                    onChange={next => edit(target => {
                      if (next.length === kinds.length && next.every((key, at) => key === kinds[at])) delete target.kinds; else target.kinds = next;
                    })} />
                </>
              );
            })() : null}
          </div>
        ) : null}
        {asking ? (
          <Verdict tone="warn">
            <div className="stack stack--tight">
              <span>{t('block.ask.text', { name: askedLabel })}</span>
              <div className="inline inline--tight">
                <Button size="sm" variant="primary" onClick={() => place(asking.table, asking.index)}>{t('block.ask.yes')}</Button>
                <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>{t('block.ask.no')}</Button>
              </div>
            </div>
          </Verdict>
        ) : null}
        <BlockDraft name={name} onField={onField} />
        <div><AddToBlock name={name} system={system} look="panel" /></div>
        <div className="block-win__place">
          <button type="button" className="block-win__fold" aria-expanded={placeOpen} onClick={() => setPlaceOpen(on => !on)}>
            <b>{t('win.placed')}</b>
            {placeOpen ? null : <span className="faint">{where}</span>}
            <span className="block-win__more">{placeOpen ? t('win.less') : t('win.more')}</span>
          </button>
          {placeOpen ? (
            <div className="stack stack--tight">
              {pages.length ? (
                <Line label={t('block.page.label')}>
                  <span className="block-line__field">
                    <Select<string> label={t('block.page.aria')} value={block.page ?? ''}
                      options={[['', block.parent ? t('block.page.likeParent', { name: blockLabel(system, block.parent) }) : firstTab ? t('block.page.firstTab', { name: pageLabel(system, firstTab.key) }) : t('block.page.firstTabPlain')], ...pages.map(page => [page.key, page.top ? t('block.page.aboveTabs', { name: pageLabel(system, page.key) }) : pageLabel(system, page.key)] as const)]}
                      onChange={next => edit(target => { if (next) target.page = next; else delete target.page; })} />
                  </span>
                </Line>
              ) : null}
              <Line label={t('block.parent.label')}>
                <span className="block-line__field">
                  <Select<string> label={t('block.parent.aria')} value={block.parent ?? ''}
                    options={[['', t('block.parent.top')], ...parents.map(p => [p, blockLabel(system, p)] as const)]}
                    onChange={next => edit(target => { if (next) target.parent = next; else delete target.parent; })} />
                </span>
              </Line>
              <Line label={t('win.under')} note={t('win.underNote')}>
                <Toggle label={t('block.under')} on={block.under === true}
                  onChange={on => edit(target => { if (on) { target.under = true; delete target.width; } else delete target.under; })} />
              </Line>
              <Line label={t('block.height.label')} note={t('win.heightNote')}>
                <span className="block-line__field">
                  <LabelInput value={block.height ? String(block.height) : ''} placeholder={t('block.height.placeholder')}
                    onCommit={text => {
                      const clean = text.trim();
                      const n = Number(clean);
                      if (clean && !Number.isFinite(n)) return;
                      editSystem(draft => setHeight(draft, name, clean ? n : undefined));
                    }} />
                </span>
              </Line>
              {phoneApplies(system, name) ? (
                <Line label={t('block.phone.label')}>
                  <Segmented<PhoneMode> label={t('block.phone.aria')} value={block.phone ?? ''}
                    options={[{ key: '', label: t('block.phone.show') }, { key: 'fold', label: t('block.phone.fold') }, { key: 'hide', label: t('block.phone.hide') }]}
                    onChange={next => editSystem(draft => setPhone(draft, name, next))} />
                </Line>
              ) : null}
              <Line label={t('win.title')}>
                <Segmented<'on' | 'off'> label={t('block.bare')} value={block.bare === true ? 'off' : 'on'}
                  options={[{ key: 'on', label: t('win.titleOn') }, { key: 'off', label: t('win.titleOff') }]}
                  onChange={next => edit(target => { if (next === 'off') target.bare = true; else delete target.bare; })} />
              </Line>
              {block.list ? null : (
                <Line label={t('block.list.label')} note={t('block.list.hint')}>
                  <span className="block-line__field">
                    <Select<string> label={t('block.list.aria')} value="" options={[['', t('common:no')], ...listOptions]} onChange={setList} />
                  </span>
                </Line>
              )}
            </div>
          ) : null}
        </div>
        <div className="block-win__foot">
          <Button size="sm" variant="quiet" disabled={!neighbourOf(system, name, -1)}
            onClick={() => editSystem(draft => stepBlock(draft, name, -1))}>↑ {t('block.up')}</Button>
          <Button size="sm" variant="quiet" disabled={!neighbourOf(system, name, 1)}
            onClick={() => editSystem(draft => stepBlock(draft, name, 1))}>↓ {t('block.down')}</Button>
          <DangerButton size="sm" onConfirm={() => { editSystem(draft => removeBlock(draft, name)); pick({ activeBlock: null }); }}>{t('block.remove')}</DangerButton>
          <span className="block-win__grow" />
          <Button size="sm" variant="primary" onClick={close}>{t('win.done')}</Button>
        </div>
      </div>
    </Card>
  );
}
