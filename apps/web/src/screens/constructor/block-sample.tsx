import { useMemo } from 'react';
import type { Sheet, StoredValue, System } from '@vtt/schema';
import { fieldsOf } from '@vtt/engine';
import { useBook } from '../../store/world.ts';
import { useReader } from '../../engine/use-calc.ts';
import { SheetView } from '../../sheet/sheet-view.tsx';
import { sampleBase } from './sheet-sample.tsx';
import { useT } from '../../i18n/author.ts';

export function BlockSample({ system, name }: { system: System; name: string }) {
  const t = useT('sheetTab');
  const compendium = useBook();
  const alone = useMemo<System>(() => {
    const own = (system.blocks ?? []).find(b => b.key === name);
    const { pages: _pages, sheets: _sheets, ...rest } = system;
    if (!own) return { ...rest, blocks: [] };
    const { parent: _parent, page: _page, under: _under, phone: _phone, ...block } = own;
    return { ...rest, blocks: [block] };
  }, [system, name]);
  const base = useMemo(() => sampleBase(system, ''), [system]);
  const sheet = useMemo<Sheet>(() => ({
    id: 'sample', systemId: system.id ?? '', name: t('sample.name'),
    values: { ...base, ...(system.sample ?? {}) } as Record<string, StoredValue>, has: [], effects: [],
  }), [system, base, t]);
  const reader = useReader(alone, sheet, compendium);
  const only = useMemo(() => fieldsOf(alone).filter(f => f.placements?.length).map(f => f.tag), [alone]);
  return <SheetView system={alone} sheet={sheet} reader={reader} only={only} editing={false} />;
}
