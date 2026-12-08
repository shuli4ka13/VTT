import { type ReactNode } from 'react';
import { useWorld, freeId } from '../../store/world.ts';
import { PickOrder } from '../../ui/pick-order.tsx';
import { Card, CardHead, Fold, Select, Button, DangerButton, LabelInput, Verdict } from '../../ui/primitives.tsx';
import { readyForSheet } from './table-field.tsx';
import { blockNames, blockLabel, labelBlock, pageLabel, onSheet, rowKeyOf, fieldsOf, isSingle, recordKinds, pagesOf, topPage, pageOfBlock, cellHead, setWidth, setHeight, GRID, SHEET_LIST_KEYS, SHEET_LISTS, widthWords, splitWords, perRowWords, isRange, tableColumnsOf } from '@vtt/engine';
import type { System, SheetBlock, SheetPart, SheetList } from '@vtt/schema';
import { useT, t } from '../../i18n/author.ts';
import './block-panel.css';
import { AddToBlock, BlockDraft, useAddition } from './add-to-block.tsx';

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

function Line({ label, tip, children }: { label: string; tip?: string | undefined; children: ReactNode }) {
  return (
    <div className="block-line" {...(tip ? { title: tip } : {})}>
      <span className="block-line__label">{label}</span>
      <div className="block-line__value">{children}</div>
    </div>
  );
}

export function BlockPanel({ name, system, onField }: { name: string; system: System; onField?: (tag: string) => void }) {
  const t = useT('sheetTab');
  const editSystem = useWorld(s => s.editSystem);
  const pick = useWorld(s => s.pick);
  const asking = useAddition(s => s.block === name ? s.ask : null);
  const setAsking = useAddition(s => s.setAsk);
  const askAbout = useAddition(s => s.askAbout);
  const clearAddition = useAddition(s => s.clear);
  const block = sheetBlockList(system).find(b => b.key === name);
  if (!block) return null;
  const tables = partTables(system);
  const edit = (change: (target: SheetBlock) => void) => editSystem(draft => {
    const target = (draft.blocks ?? []).find(b => b.key === name);
    if (target) change(target);
  });
  const editPart = (index: number, change: (part: SheetPart) => void) => edit(target => {
    const part = target.parts[index];
    if (part) change(part);
  });
  const place = (table: string, index?: number) => placeTable(name, table, index);
  const choose = (table: string, index?: number) => {
    if (onSheet(system.tables?.[table])) place(table, index);
    else askAbout(name, table, index);
  };
  const askedLabel = asking ? system.tables?.[asking.table]?.label || asking.table : '';
  const descendants = (of: string): string[] => sheetBlockList(system).filter(b => b.parent === of).flatMap(b => [b.key, ...descendants(b.key)]);
  const barred = new Set([name, ...descendants(name)]);
  const parents = sheetBlockList(system).map(b => b.key).filter(other => !barred.has(other));

  const pages = pagesOf(system);
  const firstTab = pages.find(page => !page.top);
  const head = cellHead(system, name);

  return (
    <Card>
      <CardHead
        title={<LabelInput value={blockLabel(system, name)} placeholder={t('common:name.block')}
          onCommit={next => {
            const clean = next.trim();
            if (!clean || clean === blockLabel(system, name) || titleTaken(system, name, clean)) return;
            editSystem(draft => labelBlock(draft, name, clean));
          }} />}
        actions={<Button size="sm" variant="ghost" onClick={() => { clearAddition(); pick({ activeBlock: null }); }}>×</Button>} />
      {block.parts.map((part, index) => {
        const table = system.tables?.[part.table];
        const columns = tableColumnsOf(system, table);
        const rows = table?.rows ?? [];
        const single = table?.shape === 'single';
        const all = columns.map(c => c.key);
        const chosen = part.columns ?? all;
        const chosenRows = part.rows ?? rows.map(rowKeyOf);
        const placed = new Set(fieldsOf(system).filter(f => f.home === part.table).map(f => f.cell?.column ?? f.tag));
        const pickable = all.filter(key => placed.has(key));
        const groups = rowGroups(system, part.table);
        return (
          <div key={index} className="stack stack--tight block-part">
            <Line label={t('block.table.label')} tip={t('block.table.hint')}>
              <Select<string> label={t('block.table.aria')} value={part.table}
                options={tables.map(([id, label]) => [id, label] as const)}
                onChange={next => choose(next, index)} />
            </Line>
            {single ? null : (
              <Button size="sm" variant="ghost" onClick={() => pick({ activeSheetTable: part.table, activeBlock: null, activeFieldTag: null, activeColumn: null, activeRow: null })}>
                {t('row.openTable', { name: table?.label || part.table })}
              </Button>
            )}
            <span className="block-part__head">{t('block.columns')}</span>
            <PickOrder keys={pickable} chosen={chosen}
              labelOf={key => columns.find(c => c.key === key)?.label || key}
              note={key => { const home = homesOf(system, part.table, key).find(h => h !== name); return home ? t('block.group.elsewhere', { name: blockLabel(system, home) }) : undefined; }}
              extra={(key, shown) => {
                const marks: ReactNode[] = [];
                if (!single) {
                  const marked = (part.minor ?? []).includes(key);
                  const alone = !marked && shown.filter(k => !(part.minor ?? []).includes(k)).length <= 1;
                  marks.push(
                    <label key="minor" className="pick__mark faint" title={t('block.minor')}>
                      <input type="checkbox" checked={marked} disabled={alone} onChange={() => editPart(index, target => setMinor(target, key, !marked))} />
                      {t('block.minorShort')}
                    </label>
                  );
                }
                if (single && pinApplies(system, name)) {
                  const on = (part.pin ?? []).includes(key);
                  marks.push(
                    <label key="pin" className="pick__mark faint" title={t('block.pin')}>
                      <input type="checkbox" checked={on} onChange={() => editPart(index, target => setPin(target, key, !on))} />
                      {t('block.pinShort')}
                    </label>
                  );
                }
                return marks;
              }}
              onChange={next => editPart(index, target => {
                target.columns = [...next, ...(target.columns ?? all).filter(k => !pickable.includes(k))];
                dropMinor(target, target.columns);
                dropPin(target, target.columns);
              })} />
            {single ? null : (
              <>
                <span className="block-part__head">{t('block.rows')}</span>
                <PickOrder keys={rows.map(rowKeyOf)} chosen={chosenRows} groups={groups}
                  labelOf={key => { const row = rows.find(one => rowKeyOf(one) === key); return row?.label ?? String(row?.value ?? key); }}
                  onChange={next => editPart(index, target => {
                    const every = rows.map(rowKeyOf);
                    if (!next.length) return;
                    if (next.length === every.length && next.every((key, at) => key === every[at])) delete target.rows; else target.rows = next;
                  })} />
              </>
            )}
            <DangerButton size="sm" onConfirm={() => edit(target => { target.parts.splice(index, 1); })}>{t('block.removePart')}</DangerButton>
          </div>
        );
      })}
      <Line label={t('block.width.label')} tip={block.under ? t('block.width.hintUnder', { name: head ? blockLabel(system, head.key) : '' }) : t('block.width.hint')}>
        <Select<string> label={t('block.width.aria')} value={String(head?.width ?? GRID)}
          options={Array.from({ length: GRID }, (_, at) => [String(at + 1), widthWords(at + 1)] as const).reverse()}
          onChange={next => editSystem(draft => setWidth(draft, name, Number(next)))} />
      </Line>
      <Fold title={t('block.more')}>
        <div className="stack stack--tight">
          <Line label={t('block.parent.label')}>
            <Select<string> label={t('block.parent.aria')} value={block.parent ?? ''}
              options={[['', t('block.parent.top')], ...parents.map(p => [p, blockLabel(system, p)] as const)]}
              onChange={next => edit(target => { if (next) target.parent = next; else delete target.parent; })} />
          </Line>
          {pages.length ? (
            <Line label={t('block.page.label')}>
              <Select<string> label={t('block.page.aria')} value={block.page ?? ''}
                options={[['', block.parent ? t('block.page.likeParent', { name: blockLabel(system, block.parent) }) : firstTab ? t('block.page.firstTab', { name: pageLabel(system, firstTab.key) }) : t('block.page.firstTabPlain')], ...pages.map(page => [page.key, page.top ? t('block.page.aboveTabs', { name: pageLabel(system, page.key) }) : pageLabel(system, page.key)] as const)]}
                onChange={next => edit(target => { if (next) target.page = next; else delete target.page; })} />
            </Line>
          ) : null}
          <label className="inline inline--tight">
            <input type="checkbox" checked={block.under === true}
              onChange={event => { const on = event.currentTarget.checked; edit(target => { if (on) { target.under = true; delete target.width; } else delete target.under; }); }} />
            {t('block.under')}
          </label>
          <Line label={t('block.height.label')} tip={t('block.height.hint')}>
            <LabelInput value={block.height ? String(block.height) : ''} placeholder={t('block.height.placeholder')}
              onCommit={text => {
                const clean = text.trim();
                const n = Number(clean);
                if (clean && !Number.isFinite(n)) return;
                editSystem(draft => setHeight(draft, name, clean ? n : undefined));
              }} />
          </Line>
          {phoneApplies(system, name) ? (
            <Line label={t('block.phone.label')} tip={t('block.phone.hint')}>
              <Select<PhoneMode> label={t('block.phone.aria')} value={block.phone ?? ''}
                options={[['', t('block.phone.show')], ['fold', t('block.phone.fold')], ['hide', t('block.phone.hide')]]}
                onChange={next => editSystem(draft => setPhone(draft, name, next))} />
            </Line>
          ) : null}
          <label className="inline inline--tight">
            <input type="checkbox" checked={block.bare === true}
              onChange={event => { const on = event.currentTarget.checked; edit(target => { if (on) target.bare = true; else delete target.bare; }); }} />
            {t('block.bare')}
          </label>
          <Line label={t('block.list.label')} tip={t('block.list.hint')}>
            <Select<string> label={t('block.list.aria')} value={block.list ?? ''}
              options={[['', t('common:no')], ...SHEET_LIST_KEYS.map(list => [list, SHEET_LISTS[list]] as const)]}
              onChange={next => editSystem(draft => {
                for (const other of draft.blocks ?? []) {
                  if (other.key === name) { if (next) other.list = next as SheetList; else delete other.list; }
                  else if (next && other.list === next) delete other.list;
                }
              })} />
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
          {block.parts.some(part => isSingle(system.tables?.[part.table])) ? (
            <Line label={t('block.per.label')}>
              <Select<string> label={t('block.per.aria')} value={String(block.per ?? '')}
                options={[['', t('block.per.auto')], ...Array.from({ length: GRID }, (_, at) => [String(at + 1), perRowWords(at + 1)] as const)]}
                onChange={next => edit(target => { if (next) target.per = Number(next); else delete target.per; })} />
            </Line>
          ) : null}
          {block.parts.some(part => !isSingle(system.tables?.[part.table])) ? (
            <Line label={t('block.split.label')}>
              <Select<string> label={t('block.split.aria')} value={String(block.split ?? 1)}
                options={Array.from({ length: GRID }, (_, at) => [String(at + 1), splitWords(at + 1)] as const)}
                onChange={next => edit(target => { if (Number(next) > 1) target.split = Number(next); else delete target.split; })} />
            </Line>
          ) : null}
          {block.parts.map((part, index) => {
            const columns = tableColumnsOf(system, system.tables?.[part.table]);
            return (
              <Line key={index} label={block.parts.length > 1 ? `${t('block.by.label')} · ${system.tables?.[part.table]?.label || part.table}` : t('block.by.label')}>
                <Select<string> label={t('block.by.aria')} value={part.by ?? ''}
                  options={[['', t('block.by.none')], ...columns.map(c => [c.key, c.label || c.key] as const)]}
                  onChange={next => editPart(index, target => { if (next) target.by = next; else delete target.by; })} />
              </Line>
            );
          })}
        </div>
      </Fold>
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
      <div className="inline inline--tight">
        <AddToBlock name={name} system={system} look="panel" />
        <Button size="sm" variant="ghost" disabled={!neighbourOf(system, name, -1)}
          onClick={() => editSystem(draft => stepBlock(draft, name, -1))}>↑ {t('block.up')}</Button>
        <Button size="sm" variant="ghost" disabled={!neighbourOf(system, name, 1)}
          onClick={() => editSystem(draft => stepBlock(draft, name, 1))}>↓ {t('block.down')}</Button>
        <DangerButton size="sm" onConfirm={() => { editSystem(draft => removeBlock(draft, name)); pick({ activeBlock: null }); }}>{t('block.remove')}</DangerButton>
      </div>
    </Card>
  );
}
