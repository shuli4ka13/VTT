import { useMemo, useState } from 'react';
import type { CellValue } from '@vtt/schema';
import type { ReactNode } from 'react';
import { useWorld, useBook } from '../../store/world.ts';
import { useReader } from '../../engine/use-calc.ts';
import { SheetView } from '../../sheet/sheet-view.tsx';
import { Chip, Select, Button, Fold, Segmented } from '../../ui/primitives.tsx';
import { recordDetails } from '../../sheet/record-view.tsx';
import { ThingsList, ThingLine } from '../../sheet/things-list.tsx';
import { shows, sheetKinds, shownOn, recordKinds, recordKindOf, availableActions, pageOfBlock, placeBlock, setWidth, setHeight, SHEET_LISTS, dice, fieldsOf, fieldOf, listOf, optionsOf, freshSheet, tableColumnsOf } from '@vtt/engine';
import type { GridAdd } from '../../sheet/sheet-grid.tsx';
import { OPEN_PAGE } from './page-panel.tsx';
import { moveFieldIn } from './block-panel.tsx';
import { hintOf, putFieldIn } from './loose-fields.tsx';
import { useFieldDrag } from '../../ui/field-drag.tsx';
import type { SheetList } from '@vtt/schema';
import type { Sheet, StoredValue, System, CompendiumRecord, Column } from '@vtt/schema';
import { useT, t } from '../../i18n/author.ts';
import { useNarrow } from '../../ui/narrow.ts';

const DICE = [[1, 4], [1, 6], [1, 8], [1, 10], [1, 12], [2, 6]].map(([count, sides]) => dice(count, sides!));

const anyOf = <T,>(list: readonly T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

export function sampleCells(system: System, columns: readonly Column[]): Record<string, CellValue> {
  const out: Record<string, CellValue> = {};
  for (const column of columns) {
    const kind = column.kind ?? 'text';
    if (kind === 'number') {
      const low = typeof column.min === 'number' ? column.min : 1;
      const high = typeof column.max === 'number' ? column.max : Math.max(low, 10);
      out[column.key] = low + Math.floor(Math.random() * (high - low + 1));
    } else if (kind === 'boolean') out[column.key] = Math.random() < 0.5;
    else if (kind === 'dice') out[column.key] = anyOf(DICE) ?? null;
    else if (kind === 'choice') {
      const pick = anyOf(listOf(system, column.from) ?? []);
      if (pick) out[column.key] = column.many ? [pick.value] : pick.value;
    }
  }
  return out;
}

export function sampleValues(system: System): Record<string, StoredValue> {
  const out: Record<string, StoredValue> = {};
  for (const field of fieldsOf(system)) {
    const value = field.value;
    if (value.kind !== 'stored' || value.type !== 'choice') continue;
    const start = value.default;
    if (start !== undefined && start !== '' && !(Array.isArray(start) && !start.length)) continue;
    const first = optionsOf(system, field)[0];
    if (first) out[field.tag] = (value.many ? [first.value] : first.value) as StoredValue;
  }
  return out;
}

const noValue = (value: unknown): boolean => value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);

export function setSample(draft: System, tag: string, value: StoredValue, base?: unknown): void {
  const field = fieldOf(draft, tag);
  if (!field || field.value.kind !== 'stored') return;
  const sample = { ...(draft.sample ?? {}) };
  if (noValue(value) || JSON.stringify(value) === JSON.stringify(base)) delete sample[tag]; else sample[tag] = value;
  if (Object.keys(sample).length) draft.sample = sample; else delete draft.sample;
}

export function sampleBase(system: System, of: string): Record<string, StoredValue> {
  return { ...sampleValues(system), ...freshSheet(system, { id: 'sample', name: t('sheetTab:sample.name'), ...(of ? { of } : {}) }).values };
}

export type PreviewWho = 'player' | 'gm';

export const PREVIEW_PATH = '/author/preview';

export function SamplePreview({ system, who, of }: { system: System; who: PreviewWho; of: string }) {
  const t = useT('sheetTab');
  const compendium = useBook();
  const [typed, setTyped] = useState<Record<string, StoredValue>>({});
  const [at, setAt] = useState<string | null>(null);
  const kind = of ? system.sheets?.[of] : undefined;
  const base = useMemo(() => sampleBase(system, of), [system, of]);
  const sheet = useMemo<Sheet>(() => ({
    id: 'sample', systemId: system.id ?? '', name: kind?.label ?? t('sample.name'),
    ...(of ? { of } : {}), values: { ...base, ...(system.sample ?? {}), ...typed }, has: [], effects: [],
  }), [system, of, kind?.label, base, typed, t]);
  const reader = useReader(system, sheet, compendium);
  const fields = useMemo(() => {
    const viewer = who === 'gm' ? { gm: true, sheetId: null } : { gm: false, sheetId: 'sample' };
    return fieldsOf(system).filter(field => shows([sheet], viewer, sheet, field));
  }, [system, sheet, who]);
  const visible = shownOn(system, sheet);
  const only = fields.filter(f => f.placements?.length && (!kind?.blocks?.length || visible(f))).map(f => f.tag);
  return (
    <SheetView
      system={system}
      sheet={sheet}
      reader={reader}
      fields={fields}
      only={only}
      badge={t('sample.badge')}
      editing={false}
      pages={{ at, onAt: setAt }}
      onChange={(tag, value) => setTyped(now => ({ ...now, [tag]: value }))}
    />
  );
}

export interface SampleMode {
  who: 'author' | PreviewWho;
  size: 'desktop' | 'phone';
  of: string;
  setWho: (next: 'author' | PreviewWho) => void;
  setSize: (next: 'desktop' | 'phone') => void;
  setOf: (next: string) => void;
}

export function useSampleMode(): SampleMode {
  const [who, setWhoNow] = useState<'author' | PreviewWho>('author');
  const [size, setSizeNow] = useState<'desktop' | 'phone'>('desktop');
  const [of, setOf] = useState('');
  return {
    who, size, of, setOf,
    setWho: next => { setWhoNow(next); if (next === 'author') setSizeNow('desktop'); },
    setSize: next => { setSizeNow(next); if (next === 'phone' && who === 'author') setWhoNow('player'); },
  };
}

export function SampleSwitches({ mode, system }: { mode: SampleMode; system: System }) {
  const t = useT('sheetTab');
  const narrow = useNarrow();
  const kinds = sheetKinds(system);
  return (
    <div className="inline sample-switch">
      {kinds.length ? (
        <Select label={t('sample.sheetKind')} value={mode.of}
          options={[['', t('sample.allBlocks')], ...kinds.map(([key, k]) => [key, k.label ?? key] as const)] as never}
          onChange={mode.setOf} />
      ) : null}
      <Segmented value={mode.who} onChange={mode.setWho}
        options={[{ key: 'author', label: t('preview.author') }, { key: 'player', label: t('preview.player') }, { key: 'gm', label: t('preview.gm') }]} />
      {narrow ? null : (
        <Segmented value={mode.size} onChange={mode.setSize}
          options={[{ key: 'desktop', label: t('preview.desktop') }, { key: 'phone', label: t('preview.phone') }]} />
      )}
    </div>
  );
}

export function SampleOptions({ mode, system }: { mode: SampleMode; system: System }) {
  const t = useT('sheetTab');
  const narrow = useNarrow();
  const kinds = sheetKinds(system);
  return (
    <div className="look-pop">
      <span className="look-pop__label">{t('strip.who')}</span>
      <Segmented value={mode.who} onChange={mode.setWho}
        options={[{ key: 'author', label: t('preview.who.author') }, { key: 'player', label: t('preview.who.player') }, { key: 'gm', label: t('preview.who.gm') }]} />
      {narrow ? null : (
        <>
          <span className="look-pop__label">{t('strip.size')}</span>
          <Segmented value={mode.size} onChange={mode.setSize}
            options={[{ key: 'desktop', label: t('preview.desktopLow') }, { key: 'phone', label: t('preview.phoneLow') }]} />
        </>
      )}
      {kinds.length ? (
        <>
          <span className="look-pop__label">{t('strip.kind')}</span>
          <Select label={t('sample.sheetKind')} value={mode.of}
            options={[['', t('sample.allBlocks')], ...kinds.map(([key, k]) => [key, k.label ?? key] as const)] as never}
            onChange={mode.setOf} />
        </>
      ) : null}
      <p className="look-pop__note">{t('strip.note')}</p>
    </div>
  );
}

export function SheetSample({ system, picked, onPick, onPickBlock, onPickRow, mode: given, author, add }: {
  add?: GridAdd;
  system: System; picked?: string | null; onPick?: (tag: string, block?: string) => void;
  onPickBlock?: (name: string) => void; onPickRow?: (table: string, row: string) => void;
  mode?: SampleMode; author?: { block: string | null; bar?: ReactNode };
}) {
  const t = useT('sheetTab');
  const compendium = useBook();
  const editSystem = useWorld(s => s.editSystem);
  const pick = useWorld(s => s.pick);
  const activePage = useWorld(s => s.activePage);
  const activeBlock = useWorld(s => s.activeBlock);
  const own = useSampleMode();
  const mode = given ?? own;
  const { of, who, size } = mode;
  const narrow = useNarrow();
  const phone = size === 'phone' && !narrow;
  const [bag, setBag] = useState<{ table: string; label?: string; cells: Record<string, CellValue> }[]>([]);
  const kind = of ? system.sheets?.[of] : undefined;
  const bookKinds = recordKinds(system);
  const samples = useMemo<CompendiumRecord[]>(() => bag
    .filter(item => system.tables?.[item.table])
    .map((item, at) => ({ id: `sample-${at + 1}`, table: item.table, label: item.label || `${system.tables![item.table]!.label || item.table} ${at + 1}`, cells: item.cells })), [bag, system.tables]);
  const change = (at: number, next: (item: (typeof bag)[number]) => (typeof bag)[number]) => setBag(bag.map((item, other) => (other === at ? next(item) : item)));
  const book = useMemo(() => ({ ...compendium, records: [...(compendium.records ?? []), ...samples] }), [compendium, samples]);
  const base = useMemo(() => sampleBase(system, of), [system, of]);
  const sample = useMemo<Sheet>(() => ({
    id: 'sample', systemId: system.id ?? '', name: kind?.label ?? t('sample.name'),
    ...(of ? { of } : {}), values: { ...base, ...(system.sample ?? {}) }, has: samples.map(record => ({ of: record.id })), effects: [],
  }), [system, of, kind?.label, samples, base, t]);
  const reader = useReader(system, sample, book);
  const everyField = fieldsOf(system);
  const placed = everyField.filter(f => f.placements?.length);
  const service = everyField.filter(f => !f.placements?.length);
  const visible = shownOn(system, sample);
  const only = placed.filter(f => !kind?.blocks?.length || visible(f)).map(f => f.tag);

  const at = (activeBlock ? pageOfBlock(system, activeBlock) : undefined) ?? activePage;
  const actions = (() => { try { return availableActions(sample, { system, compendium: book }); } catch { return []; } })();
  const lists: Partial<Record<SheetList, ReactNode>> = {
    things: (
      <>
        <div className="inline inline--tight">
          {samples.length === 0 ? <span className="faint">{t('sample.nothing')}</span> : null}
        </div>
        <ThingsList system={system} kinds={(system.blocks ?? []).find(block => block.list === 'things')?.kinds} records={samples} onPickKind={table => pick({ ...OPEN_PAGE, activeThing: table })} row={record => {
          const at = samples.indexOf(record);
          return (
            <ThingLine label={record.label ?? record.id} details={recordDetails(record, system, book).map(line => `${line.label}: ${line.value}`).join(' · ')}
              actions={<>
                <Button size="sm" variant="ghost" onClick={() => change(at, item => ({ ...item, cells: sampleCells(system, tableColumnsOf(system, recordKindOf(system, item.table))) }))}>{t('sample.otherValues')}</Button>
                <Button size="sm" variant="ghost" onClick={() => setBag(bag.filter((_, other) => other !== at))}>{t('common:removeLower')}</Button>
              </>} />
          );
        }} />
        <Select<string> label={t('sample.add')} value=""
          options={[['', bookKinds.length ? t('sample.addOption') : t('sample.noKinds')], ...bookKinds
            .map(([key, table]) => [key, table.label || key] as const)]}
          onChange={key => {
            if (!key) return;
            const kindOfKey = recordKindOf(system, key);
            const number = bag.filter(item => item.table === key).length + 1;
            setBag([...bag, { table: key, label: `${kindOfKey?.label || key} ${number}`, cells: sampleCells(system, tableColumnsOf(system, kindOfKey)) }]);
          }} />
      </>
    ),
    actions: (
      <>
        {actions.length === 0
          ? <span className="faint">{t('sample.nothingToApply', { name: SHEET_LISTS.things })}</span>
          : <div className="inline inline--tight">{actions.map(action => <Chip key={action.id}>{action.label}</Chip>)}</div>}
      </>
    ),
    hanging: <span className="faint">{t('sample.nothingHangs')}</span>,
  };

  const asked = who === 'author' ? 'player' : who;

  const authored = (
    <>
      <SheetView
        system={system}
        sheet={sample}
        reader={reader}
        only={only}
        badge={t('sample.badge')}
        marks
        pages={{ at: at ?? null, onAt: name => pick({ ...OPEN_PAGE, activePage: name }), all: true }}
        lists={lists}
        edit={{
          ...(add ? { add } : {}),
          onPlace: (block, target, where) => editSystem(draft => placeBlock(draft, block, target, where)),
          onWidth: (block, width) => editSystem(draft => setWidth(draft, block, width)),
          onHeight: (block, height) => editSystem(draft => setHeight(draft, block, height)),
          onField: (block, table, key, target, after) => editSystem(draft => moveFieldIn(draft, block, table, key, target, after)),
          onDropField: (block, field, target, after) => editSystem(draft => putFieldIn(draft, block, field.table, field.column, target && fieldOf(draft, target)?.home === field.table ? target : undefined, after)),
          hint: (block, target, after) => hintOf(system, block, target ?? undefined, after, useFieldDrag.getState().field?.table),
        }}
        {...(onPick ? { onPick } : {})}
        {...(onPickBlock ? { onPickBlock } : {})}
        {...(onPickRow ? { onPickRow } : {})}
        picked={picked ?? null}
        {...(author ? { author } : {})}
        onChange={(tag, value) => {
          const now = reader.valueOf(tag);
          if (now.ok && now.value === value) return;
          editSystem(draft => setSample(draft, tag, value, base[tag]));
        }}
      />
      {author ? null : <span className="faint">{t('sample.note')}</span>}
      {service.length ? (
        <Fold title={t('sample.service')} count={service.length}>
          <div className="inline inline--tight">{service.map(f => <Chip key={f.tag}>{f.label || f.tag}</Chip>)}</div>
        </Fold>
      ) : null}
    </>
  );

  return (
    <>
      {given ? null : <SampleSwitches mode={mode} system={system} />}
      {phone ? (
        <div className="sample-phone">
          <iframe title={t('preview.frame')} src={`${PREVIEW_PATH}?as=${asked}${of ? `&of=${encodeURIComponent(of)}` : ''}`} width={390} height={760} />
          <span className="sample-phone__caption">{t('preview.phoneCaption')}</span>
        </div>
      ) : who !== 'author' ? <SamplePreview system={system} who={who} of={of} /> : authored}
    </>
  );
}
