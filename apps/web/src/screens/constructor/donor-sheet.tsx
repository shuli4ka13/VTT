import { useMemo, useState } from 'react';
import type { DragEvent } from 'react';
import type { Compendium, Sheet, System } from '@vtt/schema';
import { blockLabel, fieldsOf, pageLabel, tabPages, pagesOf, shownOn } from '@vtt/engine';
import { useWorld } from '../../store/world.ts';
import { useReader } from '../../engine/use-calc.ts';
import { SheetView } from '../../sheet/sheet-view.tsx';
import { Button, Select } from '../../ui/primitives.tsx';
import { DragHint, useFieldDrag } from '../../ui/field-drag.tsx';
import { useT, t as tr } from '../../i18n/author.ts';
import { useNarrow } from '../../ui/narrow.ts';
import { DONORS, FreshNote, Pieces, blockTake, copyDonorBlock } from './donors.tsx';
import { defaultDonor } from './donor-compare.ts';
import { sampleBase } from './sheet-sample.tsx';
import type { Place } from './block-place.ts';

const NO_BOOK: Compendium = { records: [] };

const donorById = (id: string | undefined): System | undefined => DONORS.find(donor => donor.id === id);

export function dropDonorBlock(place: Place): void {
  const { field, end } = useFieldDrag.getState();
  end();
  if (!field || field.origin !== 'donor' || !field.block) return;
  const donor = donorById(field.from);
  if (donor) copyDonorBlock(donor, field.block, place);
}

const names = (list: string[]): string => list.slice(0, 2).map(name => `«${name}»`).join(', ') + (list.length > 2 ? '…' : '');

function comes(system: System, donor: System, group: string): string {
  const { parts } = blockTake(system, donor, group);
  const fields = parts.filter(part => part.kind === 'field').length;
  const tables = parts.filter(part => part.kind === 'table').map(part => donor.tables?.[part.key]?.label || part.key);
  const effects = parts.filter(part => part.kind === 'effect').map(part => donor.effects[part.key]?.label ?? part.key);
  const list: string[] = [];
  if (fields) list.push(tr('sheetTab:donorSide.fields', { count: fields }));
  if (tables.length) list.push(tr('sheetTab:donorSide.tables', { count: tables.length, names: names(tables) }));
  if (effects.length) list.push(tr('sheetTab:donorSide.effects', { count: effects.length, names: names(effects) }));
  return list.join(' · ') || blockLabel(donor, group);
}

export function DonorSide({ place, onClose }: { place: () => Place; onClose: () => void }) {
  const t = useT('sheetTab');
  const narrow = useNarrow();
  const system = useWorld(s => s.system);
  const [donorId, setDonorId] = useState<string>(() => {
    const now = useWorld.getState();
    return defaultDonor(now.system, DONORS, now.origin.systemId);
  });
  const [at, setAt] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const donor = donorById(donorId) ?? DONORS[0]!;
  const sheet = useMemo<Sheet>(() => ({
    id: 'donor', systemId: donor.id ?? '', name: donor.name ?? '',
    values: { ...sampleBase(donor, ''), ...(donor.sample ?? {}) }, has: [], effects: [],
  }), [donor]);
  const reader = useReader(donor, sheet, NO_BOOK);
  const only = useMemo(() => {
    const visible = shownOn(donor, sheet);
    return fieldsOf(donor).filter(field => field.placements?.length && visible(field)).map(field => field.tag);
  }, [donor, sheet]);
  const tabs = tabPages(donor);
  const pageNow = pagesOf(donor).length ? (tabs.find(page => page.key === at) ?? tabs[0])?.key ?? null : null;

  const lift = {
    can: (group: string) => blockTake(system, donor, group).standing === 'new',
    picked,
    onPick: (group: string) => { if (narrow) setPicked(now => (now === group ? null : group)); },
    onStart: (event: DragEvent<HTMLElement>, group: string) => {
      event.dataTransfer.setData('text/plain', group);
      event.dataTransfer.effectAllowed = 'copy';
      const drag = useFieldDrag.getState();
      drag.begin({ table: '', column: '', label: blockLabel(donor, group), origin: 'donor', block: group, ...(donor.id ? { from: donor.id } : {}) });
      drag.say(comes(system, donor, group));
    },
    onEnd: () => useFieldDrag.getState().end(),
  };

  return (
    <aside className="donor-side" aria-label={t('donorSide.title')}>
      <DragHint only="donor" />
      <div className="donor-side__top">
        <b>{t('donorSide.title')}</b>
        <Select<string> label={t('donorSide.from')} value={donor.id ?? ''} options={DONORS.map(one => [one.id ?? '', one.name ?? ''] as const)}
          onChange={id => { setDonorId(id); setAt(null); setPicked(null); }} />
        <button type="button" className="donor-side__close" aria-label={t('donorSide.close')} title={t('donorSide.close')} onClick={onClose}>×</button>
      </div>
      <p className="donor-side__sub">
        {pageNow ? t('donorSide.sub', { page: pageLabel(donor, pageNow) }) : t('donorSide.subBare')}
      </p>
      <FreshNote />
      <div className="donor-side__body">
        <SheetView system={donor} sheet={sheet} reader={reader} only={only} editing={false}
          pages={{ at, onAt: setAt }} lift={lift} />
      </div>
      {narrow && picked ? (
        <div className="donor-side__take">
          <span>{blockLabel(donor, picked)}</span>
          <Button size="sm" variant="primary" onClick={() => { copyDonorBlock(donor, picked, place()); setPicked(null); }}>{t('donorSide.take')}</Button>
        </div>
      ) : (
        <p className="faint">{narrow ? t('donorSide.noteNarrow') : t('donorSide.note')}</p>
      )}
      <Pieces donor={donor} />
    </aside>
  );
}
