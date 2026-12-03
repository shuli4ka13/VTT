import { useWorld } from '../../store/world.ts';
import { Card, CardHead, Field, Button } from '../../ui/primitives.tsx';
import { PickOrder } from '../../ui/pick-order.tsx';
import type { System } from '@vtt/schema';
import { useT } from '../../i18n/author.ts';
import { ownColumnsOf, tableColumnsOf } from '@vtt/engine';

export function ThingPanel({ table, system }: { table: string; system: System }) {
  const t = useT('sheetTab');
  const editSystem = useWorld(s => s.editSystem);
  const pick = useWorld(s => s.pick);
  const kind = system.tables?.[table];
  const columns = tableColumnsOf(system, kind);
  return (
    <Card>
      <CardHead title={t('thing.title', { name: kind?.label || table })}
        actions={<Button size="sm" variant="ghost" onClick={() => pick({ activeThing: null })}>×</Button>} />
      <Field label={t('thing.visible')} hint={t('thing.hint')}>
        {columns.length === 0 ? <span className="faint">{t('thing.noProps')}</span> : (
          <PickOrder keys={columns.map(column => column.key)} chosen={columns.filter(column => column.onSheet !== false).map(column => column.key)}
            labelOf={key => { const column = columns.find(one => one.key === key); return column?.label || key; }}
            onChange={next => editSystem(draft => {
              const target = draft.tables?.[table];
              if (!target) return;
              const byKey = new Map(ownColumnsOf(target).map(column => [column.key, column]));
              const hidden = ownColumnsOf(target).filter(column => !next.includes(column.key));
              target.columns = [...next.map(key => byKey.get(key)!).filter(Boolean), ...hidden];
              for (const column of ownColumnsOf(target)) { if (next.includes(column.key)) delete column.onSheet; else column.onSheet = false; }
            })} />
        )}
      </Field>
    </Card>
  );
}
