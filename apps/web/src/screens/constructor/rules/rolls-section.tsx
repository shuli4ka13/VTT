import { useState } from 'react';
import { Card, CardHead, Button, Empty, SummaryRow, AddDashed } from '../../../ui/primitives.tsx';
import { dieEntries } from './dice-section.tsx';
import { addRoll } from './rolls.ts';
import { RollDialog, decidesSelf, degreesOf, rollSaid } from './roll-dialog.tsx';
import type { System } from '@vtt/schema';
import type { WorldState } from '../../../store/world.ts';
import { useT } from '../../../i18n/author.ts';

type EditSystem = WorldState['editSystem'];


export function RollsSection({ system, editSystem }: { system: System; editSystem: EditSystem }) {
  const t = useT('rolls');
  const rolls = Object.entries(system.rolls ?? {});
  const die = dieEntries(system)[0]?.[0];
  const [open, setOpen] = useState<string | null>(null);
  const opened = open ? rolls.find(([id]) => id === open) : undefined;
  const add = () => { let made = ''; editSystem(draft => { made = addRoll(draft, die!); }); setOpen(made || null); };
  return (
    <Card>
      <CardHead title={<>{t('section.title')}{rolls.length ? <span className="card__count">{rolls.length}</span> : null}</>} sub={t('section.sub')} />
      {rolls.length ? (
        <div className="summary-list">
          {rolls.map(([id, roll]) => {
            const degrees = degreesOf(roll);
            return (
              <SummaryRow key={id} name={roll.label || t('row.namePlaceholder')} said={rollSaid(system, roll)}
                tags={[decidesSelf(roll) ? t('list.self') : t('list.gives'), ...(degrees > 1 ? [t('list.degrees', { n: degrees })] : [])]}
                {...(roll.fields.length ? {} : { bad: t('list.noFields') })}
                onClick={() => setOpen(id)} />
            );
          })}
        </div>
      ) : (
        <Empty
          title={t('section.emptyTitle')}
          hint={die ? t('section.emptyWithDie') : t('section.emptyNoDie')}
          {...(die ? { action: <Button size="sm" onClick={add}>{t('section.add')}</Button> } : {})}
        />
      )}
      {rolls.length && die ? <AddDashed onClick={add}>{t('section.add')}</AddDashed> : null}
      {opened ? <RollDialog id={opened[0]} roll={opened[1]} system={system} editSystem={editSystem} onClose={() => setOpen(null)} /> : null}
    </Card>
  );
}
