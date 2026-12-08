import { GrowEditor, growersOfTable, growLevelOf } from './grow-editor.tsx';
import { ColumnSheetFields } from '../table-field.tsx';
import { WidgetFields } from './widget-fields.tsx';
import { IconPick } from '../../../ui/icon-pick.tsx';
import type { CellValue } from '@vtt/schema';
import { rowNames } from '../row-names.ts';
import { blockLabel, familyColumnKeys, renameLayoutColumn, renameLayoutTable, retagFields, kindsFor, kindWord, isFormulaCell, onSheet, isSingle, holderOf, fieldsOf, withColumn, forgetFields, rowPieces, listUsers, isRange, tableKeyOf as keyOf, choiceTables, rowTables, numberTables, rowUsers, renameRow, renameRowInBook, asDice, toDice, tableColumnsOf, formTables, makeForm, formFit, moveIntoForm, takeOutOfForm, addFormTable, dropForm, renameFormColumn, renameColumnReadsInBook, takenKeys, isPlainRows, formReading } from '@vtt/engine';
import type { RowPiece, TableColumn, Holder, FormReading } from '@vtt/engine';
export { rowNames } from '../row-names.ts';
import { Card, CardHead, Input, LabelInput, NumInput, Button, DangerButton, Fold, Select, Verdict, Empty, Field, Chip, TextArea } from '../../../ui/primitives.tsx';
import { formulaAsLabels } from '../../../ui/formula-labels.ts';
import { LiveValue } from '../live-value.tsx';
import { FormulaField } from '../../../ui/formula-field.tsx';
import { ColumnCard } from './column-card.tsx';
import { TurnSetting } from './turn-setting.tsx';
import { UsageRow } from '../effects/call-map.tsx';
import type { ColumnPatch } from './column-card.tsx';
import { SheetGrid } from '../../../ui/sheet-grid.tsx';
import { FieldRow } from '../../../ui/field-row.tsx';
import type { GridColumn } from '../../../ui/sheet-grid.tsx';
import { ValueEditor } from '../../../ui/value-editor.tsx';
import { useTableTools } from '../table-tools.ts';
import { newTable, KEYS } from '../factory.ts';
import { t as tg, useT } from '../../../i18n/author.ts';
import { usersOf, useUsage, insideTable } from '../usage.ts';
import type { UsageIndex } from '../usage.ts';
import { freeId, slugOf, useBook } from '../../../store/world.ts';
import { useWorld } from '../../../store/world.ts';
import { useState, useRef, useEffect, useId, useLayoutEffect, useMemo } from 'react';
import type { ReactNode } from 'react';
import type { System, Table, TableRow, TableKey } from '@vtt/schema';
import { StagesEditor } from '../stages-editor.tsx';
import type { WorldState } from '../../../store/world.ts';
import { setRowView } from '../row-view.ts';
import type { RowViewKey } from '../row-view.ts';
import { focusNew } from '../../../ui/focus-new.ts';
import { instanceOf, followInstance, columnAddress } from '../instance.ts';

type EditSystem = WorldState['editSystem'];
type Form = NonNullable<System['tableForms']>[string];
interface Props { system: System; editSystem: EditSystem; usage: UsageIndex }

const freeNumber = (rows: TableRow[]): number => {
  const used = rows.map(row => row.value).filter((value): value is number => typeof value === 'number');
  return used.length ? Math.max(...used) + 1 : 0;
};

const blankRow = (key: TableKey, rows: TableRow[]): TableRow =>
  (key === 'range' ? { from: 1, to: 1, cells: {} }
    : key === 'number' ? { value: freeNumber(rows), cells: {} }
      : { value: '', cells: {} });

const COLUMN_KINDS = kindsFor('table');
const FIELD_KINDS = kindsFor('field');
const PROP_KINDS = kindsFor('prop');

const parseFree = (text: string): number | string | boolean =>
  /^-?\d+(\.\d+)?$/.test(text) ? Number(text)
    : text === 'true' ? true
      : text === 'false' ? false
        : text;

const rangesBroken = (rows: TableRow[]): boolean => {
  if (rows.length < 2) return false;
  const sorted = [...rows].sort((a, b) => (a.from ?? 0) - (b.from ?? 0));
  return sorted.some((r, i) => i > 0 && (sorted[i - 1]!.to ?? 0) + 1 !== (r.from ?? 0));
};

const addForm = (editSystem: EditSystem) => {
  const base = tg('tables:form.newName');
  let key = '';
  focusNew(tg('tables:form.namePlaceholder'));
  editSystem(draft => {
    key = freeId(takenKeys(draft), base);
    const column = tg('tables:form.valueColumn');
    (draft.tableForms ??= {})[key] = { label: base, columns: [{ key: slugOf(column) || KEYS.column, label: column, kind: 'number' }] };
  });
  if (key) useWorld.getState().pick({ activeTableId: key });
};

const rowKeyOptions = () => [['word', tg('tables:rowKey.word')], ['number', tg('tables:rowKey.number')], ['range', tg('tables:rowKey.range')]] as const;

const addTable = (editSystem: EditSystem) => {
  focusNew(tg('common:name.table'));
  let key = '';
  editSystem(draft => {
    const made = newTable(draft);
    key = made.key;
    (draft.tables ??= {})[made.key] = made.value;
  });
  if (key) useWorld.getState().pick({ activeTableId: key });
};

export function renameTable(system: System, id: string, label: string, world: { compendium?: unknown; sheets?: unknown }): string {
  const table = system.tables?.[id];
  if (!table) return id;
  const auto = new RegExp(`^${KEYS.table}(_\\d+)?$`, 'u').test(id) || id === slugOf(table.label ?? '');
  const { [id]: _self, ...others } = system.tables ?? {};
  const rest = JSON.stringify({ s: { ...system, blocks: undefined, tables: others }, c: world.compendium, sh: world.sheets });
  const named = new RegExp(`(?<![\\p{L}\\p{N}_])${id}(?![\\p{L}\\p{N}_])`, 'u').test(rest);
  return auto && !named && slugOf(label)
    ? freeId([...Object.keys(others), ...Object.keys(system.tableForms ?? {}), ...fieldsOf(system).map(f => f.tag)], label)
    : id;
}

export function moveTable(draft: System, from: string, to: string): void {
  if (from === to || !draft.tables?.[from]) return;
  draft.tables = Object.fromEntries(Object.entries(draft.tables).map(([key, table]) => [key === from ? to : key, table]));
  renameLayoutTable(draft, from, to);
  retagFields(draft, tag => (tag.startsWith(`${from}.`) ? `${to}.${tag.slice(from.length + 1)}` : tag));
  forgetFields(draft);
}

const ownerGroups = (): [string | undefined, string][] => [
  ['sheet', tg('tables:group.sheet')],
  ['group', tg('tables:group.group')],
  ['desk', tg('tables:group.desk')],
  [undefined, tg('tables:group.ref')],
];

export function groupsOfTables(entries: [string, Table][]): [string, [string, Table][]][] {
  const name = ([key, table]: [string, Table]) => table.label || key;
  return ownerGroups()
    .map(([owner, title]) => [title, entries
      .filter(([, table]) => (table.owner ?? undefined) === owner)
      .sort((a, b) => name(a).localeCompare(name(b), 'ru'))] as [string, [string, Table][]])
    .filter(([, list]) => list.length);
}

export const NO_FOLDER = '';

export const foldersOf = (system: System): string[] =>
  [...new Set(Object.values(system.tables ?? {}).map(table => table.group).filter((g): g is string => Boolean(g)))]
    .sort((a, b) => a.localeCompare(b, 'ru'));

export function foldersInGroup(list: [string, Table][]): [string, [string, Table][]][] {
  const folders = [...new Set(list.map(([, table]) => table.group ?? NO_FOLDER).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'));
  const part = (folder: string) => list.filter(([, table]) => (table.group ?? NO_FOLDER) === folder);
  return [...folders, NO_FOLDER]
    .map(folder => [folder, part(folder)] as [string, [string, Table][]])
    .filter(([, items]) => items.length);
}

function FolderInput({ value, folders, onChange }: { value: string; folders: string[]; onChange: (next: string) => void }) {
  const t = useT('tables');
  const list = useId();
  return (
    <>
      <input className="input" list={list} value={value} placeholder={t('folder.none')} onChange={e => onChange(e.target.value)} />
      <datalist id={list}>{folders.map(folder => <option key={folder} value={folder} />)}</datalist>
    </>
  );
}

export function TablesSection({ system, editSystem, usage }: Props) {
  const t = useT('tables');
  const entries = rowTables(system);
  const plain = entries.filter(([, table]) => !table.form);
  const forms = Object.entries(system.tableForms ?? {}).sort((a, b) => (a[1].label || a[0]).localeCompare(b[1].label || b[0], 'ru'));
  const groups = groupsOfTables(plain);
  const hintOf: Record<string, string> = Object.fromEntries((['sheet', 'group', 'desk', 'ref'] as const).map(key => [t(`group.${key}`), t(`group.hint.${key}`)]));

  return (
    <Card>
      <CardHead
        title={t('list.title')}
        actions={entries.length || forms.length ? (
          <>
            <Button size="sm" onClick={() => addForm(editSystem)}>{t('form.add')}</Button>
            <Button size="sm" onClick={() => addTable(editSystem)}>{t('list.add')}</Button>
          </>
        ) : null}
      />
      <div className="stack stack--tight tables-list">
        {entries.length || forms.length ? (
          <div className="tables-list__head" aria-hidden="true">
            <span>{t('list.col.name')}</span><span>{t('list.col.size')}</span><span>{t('list.col.inside')}</span><span>{t('list.col.used')}</span>
          </div>
        ) : null}
        {entries.length === 0 && forms.length === 0 ? (
          <Empty
            title={t('list.emptyTitle')}
            hint={t('list.emptyHint')}
            action={<Button variant="secondary" size="sm" onClick={() => addTable(editSystem)}>{t('list.add')}</Button>}
          />
        ) : groups.flatMap(([title, list]) => {
          const folders = foldersInGroup(list);
          const foldered = folders.some(([folder]) => folder !== NO_FOLDER);
          return [
            <div key={`group|${title}`} className="table-group">
              <span className="table-group__title">{title}</span>
              {hintOf[title] ? <span className="table-group__hint">{hintOf[title]}</span> : null}
            </div>,
            ...folders.flatMap(([folder, items]) => [
              ...(foldered ? [<span key={`folder|${title}|${folder}`} className="table-folder__title">{folder || t('folder.none')}</span>] : []),
              ...items.map(([key, table]) => (
                <TableCard key={instanceOf('table', key)} id={key} table={table} system={system} editSystem={editSystem} usage={usage} />
              )),
            ]),
          ];
        })}
        {forms.length ? (
          <div className="table-group">
            <span className="table-group__title">{t('group.forms')}</span>
            <span className="table-group__hint">{t('group.hint.forms')}</span>
          </div>
        ) : null}
        {forms.map(([formKey, form]) => (
          <FormBlock key={`form|${formKey}`} id={formKey} form={form} system={system} editSystem={editSystem} usage={usage} />
        ))}
      </div>
    </Card>
  );
}

const relabelTable = (editSystem: EditSystem, id: string, columns: TableColumn[], next: string): string => {
  const state = useWorld.getState();
  const fresh = renameTable(state.system, id, next, { compendium: state.compendium, sheets: state.sheets });
  editSystem(draft => {
    const target = draft.tables?.[id];
    if (target) target.label = next;
    moveTable(draft, id, fresh);
  });
  if (fresh === id) return id;
  followInstance('table', id, fresh);
  for (const column of columns) followInstance('column', columnAddress(id, column.key, false), columnAddress(fresh, column.key, false));
  return fresh;
};

const showForm = (table: string) => {
  useWorld.getState().pick({ activeTab: 'dictionaries', activeTableId: table });
};

function FormMoves({ id, table, system, editSystem }: Omit<Props, 'usage'> & { id: string; table: Table }) {
  const t = useT('tables');
  const forms = Object.entries(system.tableForms ?? {});
  if (table.form) {
    return (
      <div>
        <Button size="sm" onClick={() => editSystem(draft => takeOutOfForm(draft, id))}>{t('form.takeOut')}</Button>
      </div>
    );
  }
  if (!isPlainRows(table)) return null;
  return (
    <div className="stack stack--tight">
      <div>
        <Button size="sm" disabled={table.otherwise !== undefined} title={table.otherwise !== undefined ? t('form.makeBlocked') : t('form.makeTitle')}
          onClick={() => editSystem(draft => { makeForm(draft, id, freeId(takenKeys(draft), table.label || id), table.label); })}>
          {t('form.make')}
        </Button>
      </div>
      {forms.length ? (
        <Fold title={t('form.moveIn')}>
          <div className="stack stack--tight">
            {forms.map(([formKey, form]) => {
              const fit = formFit(system, id, formKey);
              return (
                <div key={formKey} className="inline inline--tight">
                  <Button size="sm" disabled={!fit.ok} onClick={() => {
                    if (fit.ok) useWorld.getState().editCompendium(draft => renameColumnReadsInBook(system, draft, { table: id }, fit.map));
                    editSystem(draft => { moveIntoForm(draft, id, formKey); });
                  }}>{form.label || formKey}</Button>
                  {fit.ok ? null : <span className="faint">{fit.why}</span>}
                </div>
              );
            })}
          </div>
        </Fold>
      ) : null}
    </div>
  );
}

function FormBlock({ id, form, system, editSystem, usage }: Props & { id: string; form: Form }) {
  const t = useT('tables');
  const members = formTables(system, id).sort((a, b) => (a[1].label || a[0]).localeCompare(b[1].label || b[0], 'ru'));
  const wanted = useWorld(s => s.activeTableId);
  const aimed = wanted !== null && (wanted === id || members.some(([key]) => key === wanted));
  const [open, setOpen] = useState(aimed);
  const [chosen, setChosen] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aimed) return;
    if (wanted !== id) setChosen(wanted);
    setOpen(true);
    ref.current?.scrollIntoView?.({ block: 'start' });
    useWorld.getState().pick({ activeTableId: null });
  }, [aimed, wanted, id]);
  const current = members.find(([key]) => key === chosen) ?? members[0];
  return (
    <div id={`form|${id}`} ref={ref} className="table-line">
      <Fold
        title={form.label || id} open={open || undefined}
        summary={<span className="table-line__size">{t('form.count', { count: members.length })}</span>}
        rename={{ value: form.label ?? '', placeholder: t('form.namePlaceholder'), onCommit: next => editSystem(draft => { const target = draft.tableForms?.[id]; if (!target) return; if (next.trim()) target.label = next; else delete target.label; }) }}
        actions={members.length ? (
          <DangerButton size="sm" title={t('form.takeAllTitle')} onConfirm={() => editSystem(draft => { for (const [one] of formTables(draft, id)) takeOutOfForm(draft, one); })}>{t('form.takeAll')}</DangerButton>
        ) : (
          <DangerButton size="sm" title={t('form.deleteTitle')} onConfirm={() => editSystem(draft => { dropForm(draft, id); })}>{t('common:delete')}</DangerButton>
        )}
      >
        <FormView id={id} form={form} members={members} current={current} system={system} editSystem={editSystem} usage={usage} onChoose={setChosen} />
      </Fold>
    </div>
  );
}

function FormView({ id, form, members, current, system, editSystem, onChoose }: Props & { id: string; form: Form; members: [string, Table][]; current: [string, Table] | undefined; onChoose: (key: string) => void }) {
  const t = useT('tables');
  const [renaming, setRenaming] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [rekey, setRekey] = useState<TableKey | null>(null);
  const [keying, setKeying] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const shell = { label: form.label, ...(form.key ? { key: form.key } : {}), columns: form.columns } as Table;
  const was: TableKey = form.key ?? 'word';
  const keyWord = rowKeyOptions().find(([one]) => one === was)?.[1] ?? was;
  const editForm = (change: (draft: Table) => void) => editSystem(draft => {
    const target = draft.tableForms?.[id];
    if (target) change(target as unknown as Table);
  });
  const applyKey = (next: TableKey) => editSystem(draft => {
    const target = draft.tableForms?.[id];
    if (!target) return;
    const before: TableKey = target.key ?? 'word';
    if (next === 'word') delete target.key; else target.key = next;
    for (const [, one] of formTables(draft, id)) {
      if ((before === 'range') !== (next === 'range')) one.rows = [blankRow(next, [])];
      if (next === 'number') for (const row of one.rows ?? []) row.value = Number(row.value) || 0;
    }
  });
  const filled = members.some(([, one]) => (one.rows ?? []).some(row => row.value !== undefined && row.value !== '' || Object.keys(row.cells ?? {}).length));
  const addColumn = () => {
    focusNew(t('common:name.column'));
    const key = freeId(form.columns.map(c => c.key), KEYS.column);
    editSystem(draft => { draft.tableForms?.[id]?.columns.push({ key, label: '', kind: 'number' }); });
    setAnchor(null);
    setPicked(key);
  };
  const column = form.columns.find(c => c.key === picked);
  const [key, table] = current ?? [];
  const compendium = useBook();
  const reading = useMemo(() => (key ? formReading(system, compendium, id, key) : null), [system, compendium, id, key]);
  const editTable = (change: (draft: Table) => void) => editSystem(draft => {
    const target = key ? draft.tables?.[key] : undefined;
    if (target) change(target);
  });
  const relabel = (next: string) => {
    if (!key || !table) return;
    const fresh = relabelTable(editSystem, key, tableColumnsOf(system, table), next);
    if (fresh !== key) onChoose(fresh);
    setRenaming(false);
  };
  const add = () => {
    focusNew(tg('common:name.table'));
    let fresh = '';
    editSystem(draft => {
      fresh = freeId(takenKeys(draft), KEYS.table);
      addFormTable(draft, id, fresh, '');
    });
    if (fresh) { onChoose(fresh); setRenaming(true); }
  };

  return (
    <div className="form-view">
      <div className="form-view__main" onClickCapture={e => { const head = (e.target as HTMLElement).closest<HTMLElement>('.sheet-grid__title--button'); if (head) setAnchor(head); }}>
        <div className="under-tabs form-view__tabs" role="tablist">
          {members.map(([one, item]) => (
            <button key={one} type="button" role="tab" aria-selected={one === key}
              className={`under-tabs__tab${one === key ? ' under-tabs__tab--on' : ''}`}
              onClick={() => { onChoose(one); setRenaming(false); }}>{item.label || one}</button>
          ))}
          <button type="button" className="form-view__link" onClick={add}>{t('form.addTable')}</button>
        </div>
        {key && table ? (
          <div className="form-view__table" key={instanceOf('table', key)}>
            <div className="form-view__head">
              {renaming ? (
                <LabelInput value={table.label ?? ''} placeholder={t('common:name.table')} onCommit={relabel} />
              ) : <strong className="form-view__name">{table.label || key}</strong>}
              <span className="faint">{t('size.rows', { count: (table.rows ?? []).length })}</span>
              <span className="form-view__acts">
                <Button size="sm" onClick={() => setRenaming(!renaming)}>{t('form.rename')}</Button>
                <Button size="sm" variant="danger" onClick={() => editSystem(draft => takeOutOfForm(draft, key))}>{t('form.leave')}</Button>
              </span>
            </div>
            <Rows id={key} table={table} system={system} edit={editTable} editSystem={editSystem} picked={picked} onPick={next => setPicked(next)} plain {...(reading?.at !== undefined ? { mark: reading.at } : {})} />
          </div>
        ) : <span className="faint">{t('form.noTables')}</span>}
      </div>
      <div className="form-view__right">
      <aside className="form-view__side">
        <span className="form-view__title">{t('form.common')}</span>
        <div className="form-view__rows">
          <button type="button" className={`form-view__row${keying ? ' form-view__row--on' : ''}`} onClick={() => setKeying(!keying)}>
            <span>{t('form.rowKey')}</span><span className="form-view__value">{keyWord}</span>
          </button>
          {keying ? (
            <Select
              value={was}
              options={rowKeyOptions()}
              onChange={next => { setKeying(false); if ((was === 'range') !== (next === 'range') && filled) setRekey(next); else applyKey(next); }}
            />
          ) : null}
          {rekey ? (
            <Verdict tone="warn" action={(
              <>
                <Button size="sm" variant="danger" onClick={() => { applyKey(rekey); setRekey(null); }}>{t('card.rekeyApply')}</Button>
                <Button size="sm" onClick={() => setRekey(null)}>{t('common:cancel')}</Button>
              </>
            )}>
              {rekey === 'range' ? t('card.rekeyRange') : t('card.rekeyWords')}
            </Verdict>
          ) : null}
          <div className="form-view__row form-view__row--static">
            <span>{t('form.columns')}</span>
            <span className="form-view__value form-view__colnames" onClickCapture={e => setAnchor((e.target as HTMLElement).closest('button'))}>
              {form.columns.map(c => (
                <button key={c.key} type="button" className={`form-view__col${picked === c.key ? ' form-view__col--on' : ''}`} onClick={() => setPicked(picked === c.key ? null : c.key)}>
                  {c.label || c.key} · {kindLabel(c)}
                </button>
              ))}
            </span>
          </div>
        </div>
        <button type="button" className="form-view__link" title={t('rows.addColumn')} onClick={addColumn}>{t('form.addColumn')}</button>
        {column ? (
          <TableColumnCard key={`${instanceOf('column', columnAddress(id, column.key, false))}`} id={id} form={id} table={shell} column={column} system={system} edit={editForm} {...(anchor ? { dock: anchor } : { dialog: true })} onClose={() => setPicked(null)} onRekey={next => setPicked(next)} />
        ) : null}
      </aside>
      {reading ? <FormReadingPanel reading={reading} /> : null}
      </div>
    </div>
  );
}

const READING_TONES = ['record', 'via', 'input', 'result'] as const;

function FormReadingPanel({ reading }: { reading: FormReading }) {
  const t = useT('tables');
  const points: { tone: (typeof READING_TONES)[number]; cap: string; text: string }[] = [
    ...(reading.record ? [{ tone: 'record' as const, cap: t('reading.record'), text: t('reading.recordText', { label: reading.record.label, prop: reading.record.prop, row: reading.record.row }) }] : []),
    ...(reading.via ? [{ tone: 'via' as const, cap: t('reading.via', { table: reading.via.table }), text: t('reading.viaText', { row: reading.via.row, member: reading.via.member }) }] : []),
    ...(reading.input ? [{ tone: 'input' as const, cap: t('reading.input', { label: reading.input.label }), text: t('reading.inputText', { value: String(reading.input.value), row: reading.input.row }) }] : []),
    ...(reading.result ? [{ tone: 'result' as const, cap: t('reading.result'), text: t('reading.resultText', { label: reading.result.label, value: String(reading.result.value) }) }] : []),
  ];
  const from = reading.record?.label ?? reading.effect;
  return (
    <section className="form-reading">
      <CardHead title={t('reading.title')} />
      <span className="faint">{reading.step ? t('reading.sub', { effect: reading.effect, step: reading.step }) : t('reading.subBare', { effect: reading.effect })}</span>
      <ol className="form-reading__chain">
        {points.map(point => (
          <li key={point.tone} className={`form-reading__point form-reading__point--${point.tone}`}>
            <span className="faint">{point.cap}</span>
            <strong>{point.text}</strong>
          </li>
        ))}
      </ol>
      {reading.input ? <span className="faint form-reading__note">{t('reading.note', { from, label: reading.input.label, value: String(reading.input.value) })}</span> : null}
    </section>
  );
}

export function TableCard({ id, table, system, editSystem, usage, opened, bare, onRekey, onClose }: Props & { id: string; table: Table; opened?: boolean; bare?: boolean; onRekey?: (key: string) => void; onClose?: () => void }) {
  const t = useT('tables');
  const byRange = isRange(system, table);
  const rows = table.rows ?? [];
  const columns = tableColumnsOf(system, table);
  const blocks = (system.blocks ?? []).filter(block => block.parts.some(part => part.table === id)).map(block => t('card.block', { name: blockLabel(system, block.key) }));
  const readers = [...new Set([...listUsers(system, id), ...usersOf(usage, 'table', id, system, insideTable(id))])];
  const users = [...new Set([...readers, ...blocks])];
  const wanted = useWorld(s => s.activeTableId) === id;
  const [openAtStart] = useState(wanted || Boolean(opened));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!wanted) return;
    ref.current?.scrollIntoView?.({ block: 'start' });
    useWorld.getState().pick({ activeTableId: null });
  }, [wanted]);
  const held = readers.length > 0;
  const [picked, setPicked] = useState<string | null>(null);
  const [general, setGeneral] = useState(false);
  const pick = (key: string | null, toGeneral = false) => { setPicked(key); setGeneral(toGeneral); };
  const [rekey, setRekey] = useState<TableKey | null>(null);
  const [headOf, setHeadOf] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setHeadOf(picked ? ref.current?.querySelector<HTMLElement>('.sheet-grid__head--active') ?? null : null);
  }, [picked, general]);
  const broken = byRange && rangesBroken(rows);
  const shared = table.form ? system.tableForms?.[table.form] : undefined;
  const applyKey = (next: TableKey) => edit(draft => {
    const was = keyOf(system, draft);
    draft.key = next;
    if ((was === 'range') !== (next === 'range')) draft.rows = [blankRow(next, [])];
    if (next === 'number') {
      for (const row of draft.rows ?? []) row.value = Number(row.value) || 0;
    }
  });

  const edit = (change: (draft: Table) => void) => editSystem(draft => {
    const target = draft.tables?.[id];
    if (target) change(target);
  });
  const relabel = (next: string) => {
    const fresh = relabelTable(editSystem, id, columns, next);
    if (fresh === id) return;
    if (onRekey) onRekey(fresh); else useWorld.getState().pick({ activeTableId: fresh });
  };

  const summary = users.length
    ? (users.length > 3
      ? t('card.takenMore', { list: users.slice(0, 3).join(', '), n: users.length - 3 })
      : t('card.taken', { list: users.join(', ') }))
    : t('card.nobody');

  const span = (row: TableRow) => (row.from === undefined ? '' : row.from === row.to || row.to === undefined ? String(row.from) : `${row.from}–${row.to}`);
  const names = rows.map(row => row.label ?? (span(row) || String(row.value ?? ''))).filter(Boolean);
  const usedLine = users.length ? t('card.usedShort', { list: users.length > 2 ? `${users.slice(0, 2).join(', ')}, …` : users.join(', ') }) : '';

  const body = (
    <>
      <Fold title={t('common:more')} summary={t('card.moreSummary', { summary })}>
      <FieldRow
        id="table-head"
        fields={[
          ...(table.form ? [] : [{
            key: 'key', label: t('card.rowKey'), width: 150,
            node: (
              <Select
                value={keyOf(system, table)}
                options={rowKeyOptions()}
                onChange={next => {
                  const wipes = (keyOf(system, table) === 'range') !== (next === 'range') && rows.some(row => row.value !== undefined && row.value !== '' || Object.keys(row.cells ?? {}).length);
                  if (wipes) setRekey(next); else applyKey(next);
                }}
              />
            ),
          }]),
          ...(table.form ? [] : [{
            key: 'owner', label: t('card.owner'), width: 170,
            hint: t('card.ownerHint'),
            node: (
              <Select<string>
                value={table.owner ?? ''}
                options={[['', t('card.ownerRef')], ...holders()]}
                onChange={next => edit(draft => { if (next) draft.owner = next as Table['owner']; else delete draft.owner; })}
              />
            ),
          }]),
          {
            key: 'icon', label: t('card.icon'), width: 110,
            node: <IconPick bare value={table.icon ?? ''} placeholder="⚔" onChange={next => edit(draft => { if (next.trim()) draft.icon = next.trim(); else delete draft.icon; })} />,
          },
          {
            key: 'hint', label: t('card.hint'), width: 220,
            node: <TextArea value={table.hint ?? ''} placeholder={t('card.hintPlaceholder')} onChange={next => edit(draft => { if (next.trim()) draft.hint = next; else delete draft.hint; })} />,
          },
          ...(table.form ? [] : [{
            key: 'group', label: t('card.folder'), width: 180,
            hint: t('card.folderHint'),
            node: <FolderInput value={table.group ?? ''} folders={foldersOf(system)} onChange={next => edit(draft => { if (next.trim()) draft.group = next.trim(); else delete draft.group; })} />,
          }]),
          {
            key: 'note', label: t('card.note'), width: 260,
            hint: t('card.noteHint'),
            node: <TextArea value={table.note ?? ''} placeholder={t('card.notePlaceholder')} onChange={next => edit(draft => { if (next.trim()) draft.note = next; else delete draft.note; })} />,
          },
          ...(columns.length && !table.form ? [{
            key: 'otherwise', label: t('card.otherwise'), width: 180,
            node: (
              <Input
                value={table.otherwise === undefined ? '' : String(table.otherwise)}
                placeholder={t('card.otherwisePlaceholder')}
                mono
                onChange={next => edit(draft => {
                  if (next === '') delete draft.otherwise; else draft.otherwise = parseFree(next);
                })}
              />
            ),
          }] : []),
        ]}
      />

      <TurnSetting id={id} table={table} system={system} editSystem={editSystem} />
      <UsageRow title={t('card.usedIn')} items={users.map(text => ({ key: text, text }))} />
      <FormMoves id={id} table={table} system={system} editSystem={editSystem} />
      </Fold>

      {table.form ? (
        <div className="inline inline--tight">
          <span className="faint">{t('form.shared', { name: shared?.label || table.form })}</span>
          <Button size="sm" onClick={() => showForm(id)}>{t('form.open')}</Button>
        </div>
      ) : null}

      {rekey ? (
        <Verdict tone="warn" action={(
          <>
            <Button size="sm" variant="danger" onClick={() => { applyKey(rekey); setRekey(null); }}>{t('card.rekeyApply')}</Button>
            <Button size="sm" onClick={() => setRekey(null)}>{t('common:cancel')}</Button>
          </>
        )}>
          {rekey === 'range' ? t('card.rekeyRange') : t('card.rekeyWords')}
        </Verdict>
      ) : null}
      {broken ? <Verdict tone="warn">{t('card.ranges')}</Verdict> : null}

      {picked && headOf && columns.some(c => c.key === picked) ? (
        <TableColumnCard key={`${instanceOf('column', columnAddress(id, picked, false))}:${general}`} id={id} table={table} column={columns.find(c => c.key === picked)!} system={system} edit={edit} more={general} dock={headOf} onClose={() => pick(null)} onRekey={key => pick(key)} />
      ) : null}

      <Rows id={id} table={table} system={system} edit={edit} editSystem={editSystem} picked={picked} onPick={pick} />
      {growersOfTable(system, id) ? (
        <div className="grow-rows">
          {rows.map((row, at) => <GrowEditor key={at} row={row} at={at} system={system} edit={edit} {...(growLevelOf(system, id) ? { by: growLevelOf(system, id)! } : {})} />)}
        </div>
      ) : null}
    </>
  );

  if (bare) {
    return (
      <div ref={ref} className="table-line table-line--bare">
        <div className="table-line__bare">
          <LabelInput value={table.label ?? ''} placeholder={t('common:name.table')} onCommit={relabel} />
          <span className="table-line__size">{[t('size.rows', { count: rows.length }), ...(columns.length ? [t('size.cols', { count: columns.length })] : [])].join(' · ')}</span>
          <span className="spacer" />
          {held ? (
            <Button size="sm" variant="danger" disabled title={t('card.cannotDelete', { why: summary })}>{t('common:delete')}</Button>
          ) : (
            <DangerButton size="sm" title={blocks.length ? t('card.deleteFromBlocks', { list: blocks.join(', ') }) : t('card.deleteTitle')} onConfirm={() => editSystem(draft => {
              delete draft.tables?.[id];
              for (const block of draft.blocks ?? []) block.parts = block.parts.filter(part => part.table !== id);
            })}>
              {t('common:delete')}
            </DangerButton>
          )}
        </div>
        {body}
      </div>
    );
  }

  return (
    <div ref={ref} className="table-line">
    <Fold
      title={table.label || id} open={openAtStart || undefined}
      summary={(
        <>
          <span className="table-line__size">{[t('size.rows', { count: rows.length }), ...(columns.length ? [t('size.cols', { count: columns.length })] : [])].join(' · ')}</span>
          <span className="table-line__inside">{names.slice(0, 4).map(name => <span key={name} className="table-line__chip">{name}</span>)}{names.length > 4 ? <span className="faint">…</span> : null}</span>
          <span className="table-line__used">{usedLine}</span>
        </>
      )}
      rename={{ value: table.label ?? '', placeholder: t('common:name.table'), onCommit: relabel }}
      actions={(
        <>
          {held ? (
            <Button size="sm" variant="danger" disabled title={t('card.cannotDelete', { why: summary })}>{t('common:delete')}</Button>
          ) : (
            <DangerButton size="sm" title={blocks.length ? t('card.deleteFromBlocks', { list: blocks.join(', ') }) : t('card.deleteTitle')} onConfirm={() => editSystem(draft => {
              delete draft.tables?.[id];
              for (const block of draft.blocks ?? []) block.parts = block.parts.filter(part => part.table !== id);
            })}>
              {t('common:delete')}
            </DangerButton>
          )}
          {onClose ? <Button size="sm" title={t('card.closeTitle')} onClick={onClose}>×</Button> : null}
        </>
      )}
    >
      {body}
    </Fold>
    </div>
  );
}


const kindLabel = (column: TableColumn): string =>
  (column.kind === undefined && column.expr !== undefined ? tg('tables:column.byFormula') : column.expr !== undefined ? tg('tables:column.withFormula', { kind: kindWord(column.kind) }) : kindWord(column.kind));

const holders = () => [
  ['sheet', tg('tables:holder.sheet')],
  ['group', tg('tables:holder.group')],
  ['desk', tg('tables:holder.desk')],
] as const;

export function renameColumn(draft: System, tableId: string, key: string, label: string, fresh: string): void {
  const column = tableColumnsOf(draft, draft.tables?.[tableId]).find(c => c.key === key);
  if (!column) return;
  column.label = label;
  if (fresh !== key) {
    renameLayoutColumn(draft, tableId, key, fresh);
    const single = isSingle(draft.tables?.[tableId]);
    retagFields(draft, tag => {
      if (single) return tag === key ? fresh : tag;
      const [table, row, own, ...rest] = tag.split('.');
      return table === tableId && row && own === key && !rest.length ? `${table}.${row}.${fresh}` : tag;
    });
  }
  column.key = fresh;
}

export function moveColumn(draft: System, tableId: string, key: string, holder: Holder): void {
  const from = draft.tables?.[tableId];
  const column = tableColumnsOf(draft, from).find(c => c.key === key);
  if (!from || !column) return;
  from.columns = tableColumnsOf(draft, from).filter(c => c.key !== key);
  if (holder !== 'desk') delete column.setting;
  if (holder === 'sheet') delete column.widget;
  forgetFields(draft);
  draft.tables = withColumn(draft, column, holder).tables;
}

const holderWord = (holder: Holder): string => tg(`tables:holderWord.${holder}`);

export function whose(table: Table, column: TableColumn, id: string): string {
  const holder = holderOf(table);
  const name = table.label || id;
  if (isSingle(table)) return column.expr !== undefined ? tg('tables:whose.fieldFormula') : tg('tables:whose.field', { holder: holderWord(holder ?? 'sheet') });
  if (table.shape === 'book') return tg('tables:whose.book', { name });
  if (column.expr !== undefined) return tg('tables:whose.columnFormula', { name });
  return holder ? tg('tables:whose.columnHolder', { name, holder: holderWord(holder) }) : tg('tables:whose.columnOwn', { name });
}

export function TableColumnCard({ id, form, table, column, system, edit, onClose, onRekey, onOpenTable, extra, lead, bounds = true, more = false, dialog = false, dock }: {
  dialog?: boolean;
  dock?: HTMLElement | null;
  more?: boolean;
  form?: string;
  onRekey?: (key: string) => void;
  onOpenTable?: () => void;
  extra?: ReactNode;
  lead?: ReactNode;
  bounds?: boolean;
  id: string;
  table: Table;
  column: TableColumn;
  system: System;
  edit: (change: (draft: Table) => void) => void;
  onClose: () => void;
}) {
  const t = useT('tables');
  const g = useT('grow');
  const single = isSingle(table);
  const book = table.shape === 'book';
  const usage = useUsage();
  const compendium = useBook();
  const editSystem = useWorld(state => state.editSystem);
  const pick = useWorld(state => state.pick);
  const set = (change: (c: TableColumn) => void) => edit(draft => {
    const c = tableColumnsOf(system, draft)?.find(x => x.key === column.key);
    if (c) change(c);
  });
  const others = (single || book ? choiceTables(system) : rowTables(system).filter(([key]) => key !== id))
    .map(([key, t]) => [key, t.label || key] as [string, string]);
  const name = column.label || column.key;
  const users = single ? usersOf(usage, 'field', column.key, system) : [];

  const rename = (label: string) => {
    const state = useWorld.getState();
    const key = column.key;
    const world = JSON.stringify({ s: { ...state.system, blocks: undefined }, c: state.compendium, sh: state.sheets });
    const auto = new RegExp(`^(field|${KEYS.column})(_\\d+)?$`, 'u').test(key) || key === slugOf(column.label ?? '');
    const named = new RegExp(`[@#.]${key}(?![\\p{L}\\p{N}_])`, 'u').test(world);
    const filled = form
      ? formTables(state.system, form).some(([, one]) => (one.rows ?? []).some(row => row.cells && key in row.cells))
      : (table.rows ?? []).some(row => row.cells && key in row.cells);
    const virgin = !book && auto && !named && (single ? world.split(`"${key}"`).length - 1 <= 1 : !filled);
    const taken = single
      ? [...fieldsOf(state.system).map(f => f.tag).filter(tag => tag !== key), ...Object.keys(state.system.tables ?? {})]
      : form
        ? (state.system.tableForms?.[form]?.columns ?? []).map(c => c.key).filter(other => other !== key)
        : familyColumnKeys(state.system, id).filter(other => other !== key);
    const fresh = virgin && slugOf(label) ? freeId(taken, label) : key;
    if (form) {
      editSystem(draft => {
        const spec = draft.tableForms?.[form]?.columns.find(c => c.key === key);
        if (!spec) return;
        spec.label = label;
        if (fresh !== key) renameFormColumn(draft, form, key, fresh);
      });
    } else editSystem(draft => renameColumn(draft, id, key, label, fresh));
    if (fresh === key) return;
    followInstance('column', columnAddress(id, key, single), columnAddress(id, fresh, single));
    if (single) pick({ activeFieldTag: fresh });
    if (state.activeColumn?.table === id && state.activeColumn.column === key) pick({ activeColumn: { table: id, column: fresh } });
    onRekey?.(fresh);
  };

  return (
    <ColumnCard
      table={id}
      column={{ label: column.label ?? '', kind: column.kind ?? (column.expr ? '' : single ? 'number' : 'text'), from: column.from, many: column.many, expr: column.expr?.expr, hint: column.hint, min: column.min, max: column.max }}
      kinds={single ? FIELD_KINDS : book ? PROP_KINDS : COLUMN_KINDS}
      tables={others}
      rowsOf={numberTables(system).filter(([key]) => key !== id).map(([key, t]) => [key, t.label || key] as [string, string])}
      many
      formulaHint={single ? t('column.formulaSheets') : book ? t('column.formulaRecords') : t('column.formulaRows')}
      where={`${table.label || id} · ${name}`}
      noun={single ? 'field' : book ? 'prop' : 'column'}
      sub={<>{whose(table, column, id)}{onOpenTable && !single && !book ? <> <Button size="sm" onClick={onOpenTable}>{t('column.openTable')}</Button></> : null}</>}
      {...(single ? {} : { names: rowNames(system, id) })}
      system={system}
      onChange={patch => (patch.label !== undefined ? rename(patch.label) : set(c => applyPatch(c, patch)))}
      onDelete={users.length ? null : form ? () => {
        editSystem(draft => {
          const target = draft.tableForms?.[form];
          if (target) target.columns = target.columns.filter(c => c.key !== column.key);
          for (const [, one] of formTables(draft, form)) {
            for (const row of one.rows ?? []) { delete row.cells?.[column.key]; delete row.view?.[column.key]; }
          }
        });
        onClose();
      } : () => {
        edit(draft => {
          draft.columns = tableColumnsOf(system, draft).filter(c => c.key !== column.key);
          for (const row of draft.rows ?? []) { delete row.cells?.[column.key]; delete row.view?.[column.key]; }
        });
        onClose();
      }}
      onClose={onClose}
      preview={single && column.expr !== undefined
        ? <LiveValue system={system} compendium={compendium} tag={column.key} source={column.expr.expr} /> : null}
      lead={lead}
      bounds={bounds}
      more={more}
      hinted
      {...(dock !== undefined ? { dock: { anchor: dock, label: t('column.dialog', { table: table.label || id }) } } : dialog ? { dialog: t('column.dialog', { table: table.label || id }) } : {})}
      extra={<>
        {single || onSheet(table) ? <ColumnSheetFields tableId={id} column={column} system={system} /> : null}
        {(column.kind ?? 'number') === 'number' && (single || column.stages) ? (
          <StagesEditor stages={column.stages} onChange={next => set(c => { if (next) c.stages = next; else delete c.stages; })} />
        ) : null}
        {book ? (
          <Field label={t('column.required')}>
            <Select
              value={column.optional ? 'no' : 'yes'}
              options={[['yes', t('column.requiredYes')], ['no', t('column.requiredNo')]] as const}
              onChange={next => set(c => { if (next === 'no') c.optional = true; else delete c.optional; })}
            />
          </Field>
        ) : null}
        {!single && !book && !table.owner && (column.kind ?? 'number') === 'number' ? (
          <Field label={t('column.bound')} hint={t('column.boundHint')}>
            <Select
              value={column.bound ?? ''}
              options={[['', t('column.boundNo')], ['from', t('column.boundFrom')], ['to', t('column.boundTo')]] as const}
              onChange={next => set(c => { if (next) c.bound = next as 'from' | 'to'; else delete c.bound; })}
            />
          </Field>
        ) : null}
        {single ? <Field label={t('column.whose')}>
          <Select
            value={holderOf(table) ?? 'sheet'}
            options={holders()}
            onChange={next => editSystem(draft => moveColumn(draft, id, column.key, next))}
          />
        </Field> : null}
        {single && column.kind === 'choice' && column.from && !column.many ? (
          <Field label={g('column.by')} hint={g('column.hint')}>
            <Select<string>
              value={column.grows?.level ?? ''}
              options={[['', g('column.byBlank')], ...fieldsOf(system).filter(field => field.value.kind === 'stored' && field.value.type === 'number').map(field => [field.tag, field.label] as const)] as never}
              onChange={next => { if (next !== (column.grows?.level ?? '')) set(c => { if (next) c.grows = { level: next }; else delete c.grows; }); }}
            />
          </Field>
        ) : null}
        {single ? (
          <label className="inline inline--tight" title={g('column.grownHint')}>
            <input type="checkbox" checked={column.grown === true} onChange={event => set(c => { if (event.currentTarget.checked) c.grown = true; else delete c.grown; })} />
            {g('column.grown')}
          </label>
        ) : null}
        {single && holderOf(table) === 'desk' && column.expr === undefined ? (
          <label className="inline inline--tight">
            <input type="checkbox" checked={column.setting === true} onChange={event => set(c => { if (event.currentTarget.checked) c.setting = true; else delete c.setting; })} />
            {t('column.setting')}
          </label>
        ) : null}
        {single && (holderOf(table) === 'desk' || holderOf(table) === 'group') && column.kind !== 'note' ? (
          <WidgetFields tableId={id} column={column} system={system} set={set} />
        ) : null}
        {single && users.length ? (
          <div className="inline inline--tight">
            <span className="faint">{t('column.watching')}</span>
            {users.map(user => <Chip key={user}>{user}</Chip>)}
          </div>
        ) : null}
        {extra}
      </>}
    />
  );
}

function applyPatch(c: TableColumn, patch: ColumnPatch): void {
  if (patch.label !== undefined) c.label = patch.label;
  if (patch.kind === '') {
    delete c.kind; delete c.default; delete c.from; delete c.many;
  } else if (patch.kind !== undefined) {
    if (patch.kind !== c.kind) { delete c.default; delete c.from; }
    c.kind = patch.kind;
    if (patch.kind !== 'choice') delete c.many;
    if (patch.kind !== 'number') { delete c.min; delete c.max; }
  }
  if (patch.from !== undefined) { if (patch.from) c.from = patch.from; else delete c.from; }
  if (patch.many !== undefined && Boolean(patch.many) !== Boolean(c.many)) { delete c.default; if (patch.many) c.many = true; else delete c.many; }
  if (patch.expr !== undefined) {
    if (patch.expr !== null) { c.expr = { expr: patch.expr }; delete c.setting; }
    else { delete c.expr; if (c.kind === undefined) c.kind = 'number'; }
  }
  if (patch.hint !== undefined) { if (patch.hint) c.hint = patch.hint; else delete c.hint; }
  if (patch.min !== undefined) { if (patch.min !== null) c.min = patch.min; else delete c.min; }
  if (patch.max !== undefined) { if (patch.max !== null) c.max = patch.max; else delete c.max; }
}

const defaultWidth = (column?: TableColumn): number =>
  (!column ? 200 : column.expr !== undefined ? 360 : column.kind === 'choice' && column.many ? 220 : 150);

function Rows({ id, table, system, edit, editSystem, picked, onPick, mark, plain }: {
  mark?: number;
  plain?: boolean;
  picked: string | null;
  onPick: (key: string | null, toGeneral?: boolean) => void;
  id: string;
  table: Table;
  system: System;
  edit: (change: (draft: Table) => void) => void;
  editSystem: EditSystem;
}) {
  const t = useT('tables');
  const compendium = useBook();
  const editCompendium = useWorld(s => s.editCompendium);
  const rename = (from: unknown, to: unknown) => {
    editSystem(draft => renameRow(draft, id, from, to));
    editCompendium(draft => renameRowInBook(system, draft, id, from, to));
  };
  const taken = (next: unknown, self: number) =>
    (table.rows ?? []).some((row, at) => at !== self && String(row.value) === String(next));
  const key = keyOf(system, table);
  const byRange = key === 'range';
  const rows = table.rows ?? [];
  const columns = tableColumnsOf(system, table);

  const setCell = (i: number, column: string, value: unknown) => edit(draft => {
    const row = draft.rows?.[i];
    if (!row) return;
    if (value === undefined) delete row.cells?.[column];
    else (row.cells ??= {})[column] = value as CellValue;
  });

  const shared = Boolean(table.form);
  const placed = onSheet(table);
  const lead: [string, string][] = byRange ? [['from', t('rows.from')], ['to', t('rows.to')]] : key === 'number' ? [['number', t('rows.number')], ['label', t('rows.label')]] : [['word', t('rows.word')]];
  const gridColumns: GridColumn[] = [
    ...lead.map(([name, word]) => ({ key: `:${name}`, label: word, width: byRange ? 90 : defaultWidth() })),
    ...columns.map(c => ({
      key: c.key, label: c.label || c.key, sub: kindLabel(c), width: defaultWidth(c),
      active: picked === c.key, ...(shared && !plain ? {} : { onClick: () => onPick(picked === c.key ? null : c.key) }),
    })),
  ];
  const addRow = () => {
    if (!byRange) focusNew(t('common:name.row'));
    edit(draft => {
      const list = (draft.rows ??= []);
      if (byRange) {
        const from = list.length ? (list[list.length - 1]!.to ?? 0) + 1 : 1;
        list.push({ from, to: from, cells: {} });
      } else {
        list.push(blankRow(key, list));
      }
    });
  };
  const addColumn = () => {
    focusNew(t('common:name.column'));
    const key = freeId(columns.map(c => c.key), KEYS.column);
    edit(draft => { (draft.columns ??= []).push({ key, label: '', kind: 'number' }); });
    onPick(key);
  };
  const names = rowNames(system, id);
  const tuned = placed ? columns.filter(c => (c.kind ?? 'number') === 'number' && c.expr === undefined) : [];
  const [own, setOwn] = useState(() => rows.some(row => tuned.some(c => row.view?.[c.key] && ('min' in row.view[c.key]! || 'max' in row.view[c.key]! || 'default' in row.view[c.key]!))));
  const showOwn = own && tuned.length > 0;
  const shown = tuned.some(c => c.key === picked) ? tuned.filter(c => c.key === picked) : tuned;
  const VIEW_PARTS: [RowViewKey, string][] = [['default', t('rows.inNew')], ['min', t('rows.notBelow')], ['max', t('rows.notAbove')]];
  const ownColumns: GridColumn[] = showOwn ? shown.flatMap(c => VIEW_PARTS.map(([part, word]) => ({
    key: `:${c.key}:${part}`, label: `${c.label || c.key}: ${word}`, sub: t('rows.ownSub'), width: defaultWidth(),
    active: picked === c.key, onClick: () => onPick(c.key, true),
  }))) : [];
  const generalOf = (column: TableColumn, part: RowViewKey): unknown => (part === 'default' ? column.default ?? 0 : column[part]);
  const setOwnCell = (i: number, column: TableColumn, part: RowViewKey, value: unknown) => {
    edit(draft => {
      const row = draft.rows?.[i];
      if (row) setRowView(row, column.key, part, value, generalOf(column, part));
    });
  };

  return (
    <div className="stack stack--tight">
      <span className="field__label">{t('rows.title')}</span>
      {tuned.length ? (
        <Button size="sm" title={t('rows.ownTitle')}
          onClick={() => setOwn(!own)}>{showOwn ? t('rows.ownHide') : t('rows.ownShow')}</Button>
      ) : null}

      <SheetGrid id={`table.${id}`} columns={[...gridColumns, ...ownColumns]} tailHead={shared ? null : <span data-guide="add-column"><Button size="sm" title={t('rows.addColumn')} onClick={addColumn}>+</Button></span>}>
          {rows.map((row, i) => (
            <div key={i} className={`row-line${mark === i ? ' row-line--marked' : ''}`}>
            <RowCells
              tableId={id} row={row} at={i} rowKey={key} columns={columns} system={system} placed={placed}
              users={key === 'range' ? [] : rowUsers(system, id, row.value, compendium).map(u => u.text)}
              onRename={to => (row.value === undefined || row.value === ''
                ? edit(draft => { const target = draft.rows?.[i]; if (target) target.value = to as never; })
                : rename(row.value, to))} taken={next => taken(next, i)}
              edit={edit} setCell={setCell} names={names}
              own={showOwn ? shown.flatMap(c => VIEW_PARTS.map(([part]) => (
                <CellEditor
                  key={`${c.key}:${part}`}
                  column={{ key: `${c.key}:${part}`, label: c.label, kind: 'number' }}
                  value={row.view?.[c.key]?.[part]}
                  system={system}
                  where={`${table.label || id} · «${String(row.value ?? '')}» · ${c.label || c.key}`}
                  names={names}
                  placed={false}
                  placeholder={generalWord(generalOf(c, part))}
                  onChange={value => setOwnCell(i, c, part, value)}
                />
              ))) : undefined}
              where={column => `${table.label || id} · «${String(row.value ?? `${row.from}–${row.to}`)}» · ${column.label || column.key}`}
            />
            </div>
          ))}
      </SheetGrid>

      {plain ? <button type="button" className="form-view__link" onClick={addRow}>{t('rows.add')}</button> : <Button size="sm" onClick={addRow}>{byRange ? t('rows.addRange') : t('rows.add')}</Button>}

    </div>
  );
}

const TYPED = ['number', 'text', 'dice'];

const generalWord = (value: unknown): string => {
  if (value === undefined || value === null || value === '') return tg('tables:rows.likeColumnNone');
  if (typeof value === 'object' && 'expr' in (value as object)) return tg('tables:rows.likeColumnFormula');
  return tg('tables:rows.likeColumn', { value: String(value) });
};

export const spoken = (system: System, tableId: string, row: TableRow, expr: string): RowPiece[] | undefined => {
  try { return rowPieces(system, tableId, row, expr).map(piece => ('text' in piece ? { text: formulaAsLabels(system, piece.text) } : piece)); } catch { return undefined; }
};

export function CellEditor({ column, value, system, where, names, placed, inherited, placeholder, named, onChange }: {
  named?: string;
  inherited?: RowPiece[];
  placeholder?: string;
  column: TableColumn;
  value: unknown;
  system: System;
  where: string;
  names: Map<string, string>;
  placed: boolean;
  onChange: (value: unknown) => void;
}) {
  const t = useT('tables');
  const tools = useTableTools(named);
  const [draft, setDraft] = useState<string | null>(null);
  if (isFormulaCell(value)) {
    return (
      <FormulaField
        value={value.expr}
        system={system}
        where={where}
        extraNames={names}
        placeholder={t('cell.clear')}
        onChange={next => onChange(next.trim() ? { expr: next } : undefined)}
      />
    );
  }
  const empty = value === undefined || value === '';
  const hint = placeholder ?? (column.expr !== undefined ? t('cell.likeColumn') : placed ? t('cell.playerTypes') : '');
  if (!TYPED.includes(column.kind ?? 'text')) {
    return <ValueEditor type={column} tableTools={tools} value={empty ? '' : value} system={system} blank={hint || t('cell.none')} onChange={next => onChange(next === '' ? undefined : next)} />;
  }
  const commit = () => {
    if (draft === null) return;
    const text = draft.trim();
    setDraft(null);
    if (!text) onChange(undefined);
    else if (text.startsWith('=')) onChange({ expr: text.slice(1).trim() });
    else if (column.kind === 'number') onChange(/^-?\d+(\.\d+)?$/.test(text) ? Number(text) : { expr: text });
    else onChange(column.kind === 'dice' ? toDice(text) : text);
  };
  if (column.expr !== undefined && empty && draft === null && inherited) {
    return (
      <button type="button" className="row-formula"
        title={t('cell.inherited', { formula: inherited.map(piece => ('chip' in piece ? piece.chip : piece.text)).join('') })}
        onClick={() => setDraft('')}>
        {inherited.map((piece, at) => ('chip' in piece
          ? <span key={at} className="chips__chip">{piece.chip}</span>
          : <span key={at} className="row-formula__text">{piece.text}</span>))}
      </button>
    );
  }
  return (
    <Input
      value={draft ?? (empty ? '' : column.kind === 'dice' ? asDice(String(value)) : String(value))}
      mono={column.kind !== 'text'}
      autoFocus={draft === '' && empty}
      placeholder={hint}
      onChange={setDraft}
      onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
    />
  );
}

function RowCells({ tableId, row, at, rowKey, columns, system, edit, setCell, users, onRename, taken, where, placed, names, own }: {
  tableId: string;
  own?: ReactNode[];
  placed: boolean;
  names: Map<string, string>;
  row: TableRow;
  at: number;
  rowKey: TableKey;
  users: string[];
  onRename: (to: unknown) => void;
  taken: (next: unknown) => boolean;
  columns: TableColumn[];
  system: System;
  edit: (change: (draft: Table) => void) => void;
  setCell: (i: number, column: string, value: unknown) => void;
  where: (column: TableColumn) => string;
}) {
  const t = useT('tables');
  const cells = row.cells ?? {};
  const set = (change: (r: TableRow) => void) => edit(draft => { const r = draft.rows?.[at]; if (r) change(r); });
  return (
    <>
      {rowKey === 'range' ? (
        <>
          <NumInput value={row.from ?? 0} onCommit={n => set(r => { r.from = n; })} />
          <NumInput value={row.to ?? 0} onCommit={n => set(r => { r.to = n; })} />
        </>
      ) : (
        <>
          {rowKey === 'number' ? (
            <>
              <KeyInput value={row.value} numeric taken={taken} onRename={onRename} />
              <Input value={row.label ?? ''} placeholder={t('row.show')} onChange={next => set(r => { if (next.trim()) r.label = next; else delete r.label; })} />
            </>
          ) : (
            <RowName row={row} taken={taken} onRename={onRename}
              onLabel={label => set(r => { if (label === undefined) delete r.label; else r.label = label; })}
              onFirst={(value, label) => set(r => { r.value = value as never; if (label === undefined) delete r.label; else r.label = label; })} />
          )}
        </>
      )}
      {columns.map(column => (
        <CellEditor
          key={column.key}
          column={column}
          value={cells[column.key]}
          system={system}
          where={where(column)}
          names={names}
          placed={placed}
          inherited={column.expr !== undefined ? spoken(system, tableId, row, column.expr.expr) : undefined}
          {...(row.label ? { named: String(row.label) } : typeof row.value === 'string' ? { named: row.value } : {})}
          onChange={value => setCell(at, column.key, value)}
        />
      ))}
      {own}
      {users.length ? (
        <Button size="sm" disabled title={users.length > 4 ? t('row.usedByMore', { list: users.slice(0, 4).join('; '), n: users.length - 4 }) : t('row.usedBy', { list: users.slice(0, 4).join('; ') })}>×</Button>
      ) : (
        <Button size="sm" title={t('row.remove')} onClick={() => edit(draft => { draft.rows?.splice(at, 1); })}>×</Button>
      )}
    </>
  );
}

function RowName({ row, taken, onRename, onLabel, onFirst }: {
  row: TableRow;
  taken: (next: unknown) => boolean;
  onRename: (next: unknown) => void;
  onLabel: (label: string | undefined) => void;
  onFirst: (value: string, label: string | undefined) => void;
}) {
  const t = useT('tables');
  const [draft, setDraft] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const key = row.value === undefined ? '' : String(row.value);
  const shown = draft ?? row.label ?? key;
  const labelFor = (name: string, value: string) => (name === value ? undefined : name);

  const commit = () => {
    if (draft === null) return;
    const name = draft.trim();
    setDraft(null);
    if (!name || name === (row.label ?? key)) { setTrouble(null); return; }
    const slug = slugOf(name);
    if (!slug) { setTrouble(t('row.needChars')); return; }
    if (!key) {
      if (taken(slug)) { setTrouble(t('row.taken', { name })); return; }
      setTrouble(null);
      onFirst(slug, labelFor(name, slug));
      return;
    }
    setTrouble(null);
    if (slug !== key && !taken(slug)) {
      onRename(slug);
      onLabel(labelFor(name, slug));
      return;
    }
    onLabel(labelFor(name, key));
  };

  return (
    <div className="stack stack--tight">
      <Input
        value={shown}
        invalid={Boolean(trouble)}
        placeholder={t('common:name.row')}
        onChange={setDraft}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      />
      {trouble ? <span className="field__error">{trouble}</span> : null}
    </div>
  );
}

function KeyInput({ value, numeric, taken, onRename }: {
  value: unknown;
  numeric: boolean;
  taken: (next: unknown) => boolean;
  onRename: (next: unknown) => void;
}) {
  const t = useT('tables');
  const [draft, setDraft] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const shown = draft ?? (value === undefined ? '' : String(value));

  const commit = () => {
    if (draft === null) return;
    const next = numeric ? Number(draft) : draft.trim();
    setDraft(null);
    if (numeric && (draft.trim() === '' || !Number.isFinite(next as number))) { setTrouble(t('row.needNumber')); return; }
    if (String(next) === String(value ?? '')) { setTrouble(null); return; }
    if (taken(next)) { setTrouble(t('row.taken', { name: String(next) })); return; }
    setTrouble(null);
    onRename(next);
  };

  return (
    <div className="stack stack--tight">
      <Input
        value={shown}
        mono
        invalid={Boolean(trouble)}
        placeholder={numeric ? '0' : t('row.keyWord')}
        onChange={setDraft}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      />
      {trouble ? <span className="field__error">{trouble}</span> : null}
    </div>
  );
}

