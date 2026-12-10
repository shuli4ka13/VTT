import { Fragment, useState } from 'react';
import type { CSSProperties, DragEvent, ReactNode } from 'react';
import { Card, CardHead, Chip, Select } from '../ui/primitives.tsx';
import { Face, useShownLook } from '../ui/face.tsx';
import { ArtView } from './art-view.tsx';
import { FieldCell } from './field-cell.tsx';
import type { Reader } from '../engine/use-calc.ts';
import { Tabs } from '../ui/layout.tsx';
import { Badges } from '../ui/badges.tsx';
import type { Sheet, System, StoredValue, SheetList } from '@vtt/schema';
import { faceOf, pinnedTags, healthSpec, valueWord, fieldsOf, rowKeyOf, fieldOf, optionsOf, fieldsByBlock, blockShown, pagesOf, topPage, tabPages, pageOfBlock, isNoteField, blockLabel, pageLabel, fieldShown, tableColumnsOf } from '@vtt/engine';
import type { Field as FieldModel } from '@vtt/engine';
import { SheetGrid } from './sheet-grid.tsx';
import { t as say, useT } from '../i18n/index.ts';
import { useNarrow } from '../ui/narrow.ts';
import type { GridEdit } from './sheet-grid.tsx';

export interface BlockLift {
  can: (group: string) => boolean;
  picked: string | null;
  onPick: (group: string) => void;
  onStart: (event: DragEvent<HTMLElement>, group: string) => void;
  onEnd: () => void;
}
import { GrowthBar } from './growth-bar.tsx';
import { useDragList } from '../ui/drag-list.ts';
import { useFieldDrag } from '../ui/field-drag.tsx';
import type { GrowthControls } from './growth-bar.tsx';

export function SheetView({ system, sheet, reader, onChange, onShift, mayEdit, marks, onRoll, badge, only, fields, onPick, picked, onPickBlock, onPickRow, pages, lists, edit, editing, onLook, grow, author, lift }: {
  lift?: BlockLift;
  author?: { block: string | null; bar?: ReactNode };
  grow?: GrowthControls;
  onLook?: (id: string) => void;
  editing?: boolean;
  edit?: GridEdit;
  pages?: { at: string | null; onAt: (name: string) => void; all?: boolean };
  lists?: Partial<Record<SheetList, ReactNode>>;
  onPickBlock?: (name: string) => void;
  onPickRow?: (table: string, row: string) => void;
  system: System;
  fields?: FieldModel[];
  sheet: Sheet;
  reader: Reader;
  onChange?: (tag: string, value: StoredValue) => void;
  onShift?: (tag: string, by: number) => void;
  mayEdit?: (tag: string) => boolean;
  marks?: boolean;
  onRoll?: (tag: string) => void;
  badge?: string;
  only?: string[];
  onPick?: (tag: string, block?: string) => void;
  picked?: string | null;
}) {
  const t = useT('sheet');
  const all = (fields ?? fieldsOf(system)).filter(field => edit || fieldShown(system, sheet, field));
  const visibleBlock = blockShown(system, sheet);
  const byFields = fieldsByBlock(system, only ? all.filter(f => only.includes(f.tag)) : all, visibleBlock);
  const order = (system.blocks ?? []).map(block => block.key);
  const listed = (system.blocks ?? [])
    .filter(block => block.list && lists?.[block.list] != null && visibleBlock(block.key) && !byFields.some(([group]) => group === block.key))
    .map(block => [block.key, []] as [string, FieldModel[]]);
  const rank = (name: string) => (order.indexOf(name) < 0 ? order.length : order.indexOf(name));
  const joined = listed.length ? [...byFields, ...listed].sort(([a], [b]) => rank(a) - rank(b)) : byFields;
  const narrow = useNarrow();
  const phoning = narrow && !edit;
  const [topOpen, setTopOpen] = useState(false);
  const topKey = pagesOf(system).length ? topPage(system)?.key : undefined;
  const phoneOf = (name: string): 'fold' | 'hide' | undefined => {
    const blocks = system.blocks ?? [];
    const seen = new Set<string>();
    let at = blocks.find(block => block.key === name);
    while (at?.parent && !seen.has(at.key)) {
      seen.add(at.key);
      const up = blocks.find(block => block.key === at!.parent);
      if (!up) break;
      at = up;
    }
    if (!at || (topKey !== undefined && pageOfBlock(system, at.key) === topKey)) return undefined;
    return at.phone;
  };
  const shown = phoning ? joined.filter(([group]) => phoneOf(group) !== 'hide') : joined;

  const byKey = new Map(all.map(field => [field.tag, field]));
  const carried = useFieldDrag(s => s.field);
  const beginField = useFieldDrag(s => s.begin);
  const sayHint = useFieldDrag(s => s.say);
  const endField = useFieldDrag(s => s.end);
  const [into, setInto] = useState<string | null>(null);
  const foreign = Boolean(author && edit?.onDropField && carried?.origin === 'outline');
  const fieldDrag = useDragList((from, to, after) => {
    const [block, tag] = from.split('|');
    const [other, aim] = to.split('|');
    const moving = byKey.get(tag!);
    const target = byKey.get(aim!);
    if (!edit?.onField || !moving || !target || block !== other || moving.cell || target.cell || moving.home !== target.home) return;
    edit.onField(block!, moving.home, moving.tag, target.tag, after);
  }, 'auto', {
    foreign,
    idle: !carried,
    onOver: (key, after) => {
      const [block, tag] = key.split('|');
      if (edit?.hint) sayHint(edit.hint(block!, tag!, after));
    },
    onDrop: (key, after) => {
      const [block, tag] = key.split('|');
      const field = useFieldDrag.getState().field;
      endField();
      if (field) edit?.onDropField?.(block!, field, tag!, after);
    },
  });
  const dragOf = (field: FieldModel) => {
    if (!author || !edit?.onField || field.cell || !field.group) return null;
    const key = `${field.group}|${field.tag}`;
    const base = fieldDrag.props(key);
    const props = {
      ...base,
      onDragStart: (event: DragEvent<HTMLElement>) => {
        base.onDragStart(event);
        beginField({ table: field.home, column: field.tag, label: field.label, origin: 'sheet', block: field.group! });
      },
      onDragEnd: () => { base.onDragEnd(); endField(); },
    };
    return { props, mark: fieldDrag.mark(key) };
  };

  const cell = (field: FieldModel, bare = false) => {
    const open = !mayEdit || mayEdit(field.tag);
    const view = (
      <FieldCell
        key={field.tag}
        field={field}
        system={system}
        sheet={sheet}
        reader={reader}
        onChange={open ? onChange : undefined}
        onShift={open ? onShift : undefined}
        onRoll={onRoll}
        bare={bare}
        editing={editing ?? true}
        {...(marks && field.sees ? { mark: t(`sees.${field.sees}`) } : {})}
      />
    );
    return onPick ? (
      <div key={field.tag} {...(dragOf(field)?.props ?? {})} className={`sheet-pick${picked === field.tag ? ' sheet-pick--on' : ''}${isNoteField(field) ? ' sheet-pick--wide' : ''}${dragOf(field)?.mark ?? ''}`} onClick={event => { if (author) event.stopPropagation(); onPick(field.tag, field.group); }}>
        {view}
      </div>
    ) : view;
  };

  const card = (group: string, fields: FieldModel[]) => {
    const own = (system.blocks ?? []).find(block => block.key === group);
    const phone = phoneOf(group);
    const body = (
      <>
        {piecesOf(fields).map(piece => (piece.table ? (
          <TableBlock key={piece.table} system={system} tableId={piece.table!} split={own?.split} sections={sectionsOf(piece.fields, system, reader)} cell={cell}
            {...(!edit && own?.parts.find(part => part.table === piece.table)?.minor?.length ? { minor: own.parts.find(part => part.table === piece.table)!.minor! } : {})}
            {...(onPickRow ? { onPickRow } : {})} />
        ) : (
          <div key={piece.fields[0]!.tag} className={own?.per ? 'row row--per' : 'row'} {...(own?.per ? { style: { gridTemplateColumns: `repeat(${own.per}, minmax(0, 1fr))` } } : {})}>
            {piece.fields.map(field => cell(field))}
          </div>
        )))}
        {own?.list && lists?.[own.list] != null ? lists[own.list] : null}
      </>
    );
    const lifted = lift && lift.can(group) ? (
      <span className={`sheet-lift${lift.picked === group ? ' sheet-lift--on' : ''}`} draggable onClick={() => lift.onPick(group)}
        onDragStart={event => lift.onStart(event, group)} onDragEnd={lift.onEnd}>{blockLabel(system, group)}</span>
    ) : null;
    const title = lifted ?? (onPickBlock ? <button type="button" className="sheet-pick__head" data-block={group} title={t('view.blockSettings')} onClick={() => onPickBlock(group)}>{blockLabel(system, group)}</button> : blockLabel(system, group));
    if (phoning && phone === 'fold') return <PhoneFold key={group} title={blockLabel(system, group)}>{body}</PhoneFold>;
    const drawn = (
    <Card key={group} {...(author?.block === group ? { className: 'card--picked' } : {})}>
      {own?.bare && !edit ? null : (
        <div className={own?.bare ? 'sheet-bare-head' : undefined}>
          <CardHead title={title} {...(edit && phone ? { badge: <Chip>{t(`view.phone.${phone}`)}</Chip> } : {})} />
        </div>
      )}
      {body}
    </Card>
    );
    if (!author) return drawn;
    return (
      <div key={group} className={`sheet-block${into === group ? ' sheet-block--into' : ''}`} onClick={event => { event.stopPropagation(); onPickBlock?.(group); }}
        {...(foreign ? {
          onDragOver: (event: DragEvent<HTMLElement>) => {
            event.preventDefault();
            setInto(group);
            if (edit?.hint) sayHint(edit.hint(group, null, true));
          },
          onDragLeave: () => setInto(now => (now === group ? null : now)),
          onDrop: (event: DragEvent<HTMLElement>) => {
            event.preventDefault();
            const field = useFieldDrag.getState().field;
            setInto(null);
            endField();
            if (field) edit?.onDropField?.(group, field, null, true);
          },
        } : {})}>
        {author.block === group ? author.bar : null}
        {drawn}
      </div>
    );
  };

  const [artOpen, setArtOpen] = useState(false);
  const shownLook = useShownLook(sheet.id);
  const face = faceOf(sheet, shownLook);
  const looks = sheet.looks ?? [];
  const chosen = sheet.look ?? looks[0]?.id;
  const byHealth = shownLook && shownLook !== chosen ? looks.find(look => look.id === shownLook)?.label ?? null : null;
  const head = (
    <div className="sheet__top">
      {looks.length ? (
        face.art ? (
          <button type="button" className="face__btn" title={t('looks.show', { name: face.label ?? '' })} onClick={() => setArtOpen(true)}>
            <Face sheet={sheet} className="face--sm" />
          </button>
        ) : <Face sheet={sheet} className="face--sm" />
      ) : null}
      <h2 className="sheet__name">{sheet.name ?? sheet.id}</h2>
      {looks.length > 1 && onLook ? (
        <Select value={sheet.look ?? looks[0]!.id} label={t('looks.pick')} options={looks.map(look => [look.id, look.label] as const)} onChange={onLook} />
      ) : null}
      {looks.length > 1 && onLook && byHealth ? <span className="faint">{t('looks.byHealth', { label: byHealth })}</span> : null}
      {artOpen && face.art ? <ArtView src={face.art} name={sheet.name ?? sheet.id} {...(face.label ? { label: face.label } : {})} at={Math.max(0, looks.findIndex(look => look.id === (shownLook ?? chosen))) + 1} count={looks.length} onClose={() => setArtOpen(false)} /> : null}
      {badge ? <Chip>{badge}</Chip> : null}
    </div>
  );

  const health = healthSpec(system);
  const drawn = new Map(shown.flatMap(([, list]) => list).map(field => [field.tag, field]));
  const pinned = pinnedTags(system).flatMap(tag => {
    const field = drawn.get(tag);
    const got = field ? reader.valueOf(tag) : null;
    if (!field || !got?.ok) return [];
    const max = health?.value === tag && health.max ? reader.valueOf(health.max) : null;
    return [{ tag, label: field.label, value: max?.ok ? `${valueWord(got.value)} / ${valueWord(max.value)}` : valueWord(got.value) }];
  });
  const pinnedHead = (
    <div className="sheet__stick">
      {head}
      {pinned.length ? (
        <div className="sheet__pins">
          {pinned.map(pin => (
            <span key={pin.tag} className="sheet__pin">
              <span className="field__label">{pin.label}</span>
              <b>{pin.value}</b>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
  const stick = (
    <>
      {pinnedHead}
      {grow ? <GrowthBar system={system} sheet={sheet} controls={grow} /> : null}
    </>
  );

  const byName = new Map(shown);
  const grid = (page: string | undefined, names: readonly string[]) => (
    <SheetGrid system={system} page={page} names={names} edit={edit} render={name => card(name, byName.get(name) ?? [])} />
  );

  if (!pages || !pagesOf(system).length) {
    return (
      <div className="sheet">
        {author ? null : stick}
        {grid(undefined, shown.map(([group]) => group))}
      </div>
    );
  }

  const top = topPage(system);
  const blocksOn = (name: string) => shown.filter(([group]) => pageOfBlock(system, group) === name);
  const filled = (name: string) => blocksOn(name).length > 0;
  const visible = tabPages(system).filter(page => pages.all || filled(page.key));
  const current = visible.find(page => page.key === pages.at) ?? visible[0];

  const body = (page: NonNullable<typeof top>) => grid(page.key, blocksOn(page.key).map(([group]) => group));

  const choices = visible.map(page => ({ key: page.key, label: pageLabel(system, page.key) }));
  const page = current ? <div className="sheet-page">{filled(current.key) || edit ? body(current) : <span className="faint">{t('view.emptyPage')}</span>}</div> : null;

  if (phoning && choices.length) {
    return (
      <div className="sheet sheet--paged">
        <Badges
          items={choices} value={current?.key ?? ''} onChange={pages.onAt}
          lead={(
            <>
              {stick}
              {top && filled(top.key) ? (
                <button type="button" className="sheet__more" aria-expanded={topOpen} onClick={() => setTopOpen(!topOpen)}>
                  {topOpen ? '▾' : '▸'} {pageLabel(system, top.key)}
                </button>
              ) : null}
              {top && topOpen ? body(top) : null}
            </>
          )}
        >
          {page}
        </Badges>
      </div>
    );
  }

  if (author) {
    return (
      <div className="sheet sheet--paged">
        {top ? body(top) : null}
        {current && current.key !== top?.key ? page : null}
      </div>
    );
  }

  return (
    <div className="sheet sheet--paged">
      {stick}
      {top ? body(top) : null}
      {visible.length ? (
        <Tabs value={current?.key ?? ''} options={choices} onChange={pages.onAt} />
      ) : null}
      {page}
    </div>
  );
}

function PhoneFold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="phone-fold">
      <CardHead title={
        <button type="button" className="phone-fold__head" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span aria-hidden>{open ? '▾' : '▸'}</span>
          <span>{title}</span>
        </button>
      } />
      {open ? children : null}
    </Card>
  );
}

interface Piece { table: string | null; fields: FieldModel[] }

function piecesOf(fields: FieldModel[]): Piece[] {
  const out: Piece[] = [];
  for (const field of fields) {
    const table = field.cell?.table ?? null;
    const last = out[out.length - 1];
    const same = table ? out.find(piece => piece.table === table) : last && !last.table ? last : undefined;
    if (same) same.fields.push(field);
    else out.push({ table, fields: [field] });
  }
  return out;
}

function sectionsOf(fields: FieldModel[], system: System, reader: Reader): { title: string | null; fields: FieldModel[] }[] {
  const out: { title: string | null; at: number; fields: FieldModel[] }[] = [];
  for (const field of fields) {
    const [title, at] = sectionTitle(field, system, reader);
    const part = out.find(item => item.title === title);
    if (part) part.fields.push(field);
    else out.push({ title, at, fields: [field] });
  }
  return out.map((part, order) => ({ ...part, order })).sort((a, b) => a.at - b.at || a.order - b.order);
}

function sectionTitle(field: FieldModel, system: System, reader: Reader): [string | null, number] {
  if (field.section !== undefined) return [field.section, field.sectionAt ?? Number.MAX_SAFE_INTEGER];
  if (!field.sectionBy) return [null, Number.MAX_SAFE_INTEGER];
  const stored = reader.storedOf?.(field.sectionBy);
  const computed = stored === undefined ? reader.valueOf(field.sectionBy) : null;
  const value = stored !== undefined ? stored : computed?.ok ? computed.value : undefined;
  const by = fieldOf(system, field.sectionBy);
  const options = by ? optionsOf(system, by) : [];
  const at = options.findIndex(option => String(option.value) === String(value));
  if (at >= 0) return [options[at]!.label, at];
  const part = (system.blocks ?? []).find(block => block.key === field.group)?.parts.find(p => p.table === field.home && p.by);
  const view = part?.by ? part.views?.[part.by] : undefined;
  if (typeof value === 'boolean') return [value ? view?.yes ?? say('common:yes') : view?.no ?? say('common:no'), value ? 1 : 0];
  return [value === undefined || value === null || value === '' ? '—' : String(value), Number.MAX_SAFE_INTEGER];
}

type Section = { title: string | null; fields: FieldModel[] };

function splitRows(sections: Section[], count: number): { title: string | null; rows: string[] }[][] {
  const rowsOf = sections.map(part => ({ title: part.title, rows: [...new Set(part.fields.map(f => f.cell!.row))] }));
  const total = rowsOf.reduce((sum, part) => sum + part.rows.length, 0);
  const per = Math.max(1, Math.ceil(total / count));
  const out: { title: string | null; rows: string[] }[][] = [[]];
  let size = 0;
  for (const part of rowsOf) {
    let open: { title: string | null; rows: string[] } | null = null;
    for (const row of part.rows) {
      if (size >= per && out.length < count) { out.push([]); size = 0; open = null; }
      if (!open) { open = { title: part.title, rows: [] }; out[out.length - 1]!.push(open); }
      open.rows.push(row);
      size += 1;
    }
  }
  return out;
}

function TableBlock({ system, tableId, sections, cell, onPickRow, split, minor }: {
  onPickRow?: (table: string, row: string) => void;
  minor?: string[];
  system: System;
  tableId: string;
  split?: number | undefined;
  sections: Section[];
  cell: (field: FieldModel, bare?: boolean) => ReactNode;
}) {
  const t = useT('sheet');
  const narrow = useNarrow();
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const table = system.tables?.[tableId];
  const fields = sections.flatMap(part => part.fields);
  const columns = [...new Set(fields.map(f => f.cell!.column))];
  const tucked = narrow && minor?.length ? columns.filter(column => minor.includes(column)) : [];
  const folding = tucked.length > 0 && tucked.length < columns.length;
  const visible = folding ? columns.filter(column => !tucked.includes(column)) : columns;
  const toggle = (row: string) => setOpened(prev => {
    const next = new Set(prev);
    if (!next.delete(row)) next.add(row);
    return next;
  });
  const rowLabel = (key: string) => {
    const row = (table?.rows ?? []).find(r => rowKeyOf(r) === key);
    return row?.label ?? String(row?.value ?? key);
  };
  const columnLabel = (key: string) => {
    const column = tableColumnsOf(system, table).find(c => c.key === key);
    return column?.label || key;
  };
  const at = new Map(fields.map(f => [`${f.cell!.row}.${f.cell!.column}`, f]));
  const grid = (parts: { title: string | null; rows: string[] }[], key?: number) => (
    <div key={key} className="sheet-table" style={{ '--cols': visible.length + (folding ? 1 : 0) } as CSSProperties}>
      <span />
      {visible.map(column => <span key={column} className="field__label">{columnLabel(column)}</span>)}
      {folding ? <span /> : null}
      {parts.map(part => (
        <Fragment key={part.title ?? ''}>
          {part.title ? <h4 className="sheet-section__title sheet-table__section">{part.title}</h4> : null}
          {part.rows.map(row => (
            <Fragment key={row}>
              {onPickRow
                ? <button type="button" className="sheet-table__row sheet-pick__head" data-row={`${tableId}|${row}`} title={t('view.rowOfTable')} onClick={event => { event.stopPropagation(); onPickRow(tableId, row); }}>{rowLabel(row)}</button>
                : <span className={`sheet-table__row${folding ? ' sheet-table__row--tap' : ''}`} {...(folding ? { onClick: () => toggle(row) } : {})}>{rowLabel(row)}</span>}
              {visible.map(column => {
                const field = at.get(`${row}.${column}`);
                return field ? <Fragment key={column}>{cell(field, true)}</Fragment> : <span key={column} />;
              })}
              {folding ? (
                <button type="button" className="sheet-table__more-btn" aria-label={t('view.more')} aria-expanded={opened.has(row)} onClick={() => toggle(row)}>
                  <span aria-hidden>{opened.has(row) ? '▾' : '▸'}</span>
                </button>
              ) : null}
              {folding && opened.has(row) ? (
                <div className="sheet-table__more">
                  {tucked.map(column => {
                    const field = at.get(`${row}.${column}`);
                    return field ? (
                      <div key={column} className="sheet-table__pair">
                        <span className="field__label">{columnLabel(column)}</span>
                        {cell(field, true)}
                      </div>
                    ) : null;
                  })}
                </div>
              ) : null}
            </Fragment>
          ))}
        </Fragment>
      ))}
    </div>
  );
  if (!split || split < 2) {
    return grid(sections.map(part => ({ title: part.title, rows: [...new Set(part.fields.map(f => f.cell!.row))] })));
  }
  return (
    <div className="sheet-split">
      {splitRows(sections, split).map((parts, index) => <div key={index} className="sheet-split__col">{grid(parts)}</div>)}
    </div>
  );
}
