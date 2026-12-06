import { useState } from 'react';
import { CRIT_OPTIONS, ARMOR_OPTIONS, DAMAGE_EFFECT, critOf, armorOf, setCrit, setArmor, sheetInputOf, calledOf, fieldsOf } from '@vtt/engine';
import type { ArmorChoice } from '@vtt/engine';
import { Card, CardHead, ChoiceCards, SettingRow, Select, Verdict, Button, DangerButton } from '../../../ui/primitives.tsx';
import type { System } from '@vtt/schema';
import { useWorld } from '../../../store/world.ts';
import type { WorldState } from '../../../store/world.ts';
import { useT } from '../../../i18n/author.ts';

type EditSystem = WorldState['editSystem'];
interface Props { system: System; editSystem: EditSystem }

const numberFields = (system: System) =>
  fieldsOf(system).filter(f => f.value.kind === 'stored' && f.value.type === 'number');

export function TogglesSection({ system, editSystem }: Props) {
  const t = useT('rolls');
  const pick = useWorld(s => s.pick);
  const crit = critOf(system);
  const events = calledOf(system);
  const fresh = events.length === 0;
  const [picked, setEvent] = useState<string>(events[0]?.[0] ?? '');
  const event = fresh ? DAMAGE_EFFECT : events.some(([key]) => key === picked) ? picked : events[0]![0];
  const reading = event ? armorOf(system, event) : { choice: 'none' as const, armor: null, pool: null };
  const numbers = numberFields(system);
  const [armor, setArmorTag] = useState<string>('');
  const [hp, setHpTag] = useState<string>('');
  const [choice, setChoice] = useState<ArmorChoice | null>(null);

  const armorTag = armor || reading.armor || numbers[0]?.tag || '';
  const hpTag = hp || reading.pool || numbers.find(f => f.tag !== armorTag)?.tag || '';
  const wanted = choice ?? reading.choice;
  const changed = wanted !== reading.choice || (reading.armor && armorTag !== reading.armor) || (reading.pool && hpTag !== reading.pool);
  const tail = system.effects?.[event]?.steps ?? [];
  const whom = fresh ? DAMAGE_EFFECT : sheetInputOf(system.effects?.[event]);

  const write = () => {
    if (!event || !hpTag || !whom) return;
    editSystem(draft => { setArmor(draft, wanted, { event, armor: armorTag, pool: hpTag }); });
    setChoice(null);
  };

  const name = system.effects?.[event]?.label || (fresh ? t('toggles.damageName') : event);
  const openEffect = () => pick({ activeTab: 'effects', activeEffectId: event, activeStepIndex: null });

  return (
    <>
      <Card>
        <CardHead title={t('toggles.crit')} sub={t('toggles.critSub')} />
        <ChoiceCards
          label={t('toggles.crit')}
          value={crit}
          options={CRIT_OPTIONS.map(o => ({ key: o.key, label: o.label, hint: o.hint }))}
          onChange={next => editSystem(draft => { setCrit(draft, next); })}
        />
      </Card>

      <Card>
        <CardHead title={t('toggles.armorTitle')} sub={t('toggles.armorSub', { name })} />
        {(
          <>
            {events.length > 1 ? (
              <SettingRow label={t('toggles.damage')}>
                <Select
                  value={event}
                  options={events.map(([key, e]) => [key, e.label || key] as const) as never}
                  onChange={next => { setEvent(next); setChoice(null); setArmorTag(''); setHpTag(''); }}
                />
              </SettingRow>
            ) : null}
            <SettingRow label={t('toggles.hpField')}>
              <Select
                value={hpTag}
                options={numbers.map(f => [f.tag, f.label] as const) as never}
                onChange={setHpTag}
              />
            </SettingRow>
            <SettingRow label={t('toggles.armorField')}>
              <Select
                value={armorTag}
                options={numbers.map(f => [f.tag, f.label] as const) as never}
                onChange={setArmorTag}
              />
            </SettingRow>
            <ChoiceCards
              label={t('toggles.armor')}
              value={wanted}
              options={ARMOR_OPTIONS.map(o => ({ key: o.key, label: o.label, hint: o.hint }))}
              onChange={setChoice}
            />
            {changed && !whom ? (
              <Verdict tone="bad">
                {t('toggles.noInput', { name })}
              </Verdict>
            ) : null}
            {changed && whom ? (
              <Verdict
                tone="warn"
                action={tail.length
                  ? <DangerButton size="sm" onConfirm={write}>{t('toggles.rewrite')}</DangerButton>
                  : <Button size="sm" variant="primary" onClick={write}>{t('toggles.write')}</Button>}
              >
                {fresh ? t('toggles.create', { name })
                  : tail.length
                  ? t('toggles.replaced', { name, count: tail.length })
                  : t('toggles.put', { name })}
              </Verdict>
            ) : null}
          </>
        )}
      </Card>

      <p className="rules-note">
        {t('toggles.sub')}
        {event && !fresh ? <> <Button size="sm" variant="ghost" onClick={openEffect}>{t('toggles.openEffect', { name })}</Button></> : null}
      </p>
    </>
  );
}
