import type { System } from '@vtt/schema';
import { DEFAULT_LIMITS, distanceOf } from '@vtt/engine';
import type { Limits } from '@vtt/engine';
import { Card, CardHead, Fold, Select, NumInput, Button, Input, SettingRow, Segmented, Toggle, SoWill } from '../../../ui/primitives.tsx';
import { formulaWords } from '../../../ui/formula-words.ts';
import { FormulaField } from '../../../ui/formula-field.tsx';
import { TagsField } from '../tags-field.tsx';
import { dieEntries } from './dice-section.tsx';
import type { WorldState } from '../../../store/world.ts';
import { useT, t } from '../../../i18n/author.ts';

type EditSystem = WorldState['editSystem'];

const limitLabels = (): Record<keyof Limits, string> => ({
  handlerDepth: t('rolls:combat.limit.handlerDepth'),
  budget: t('rolls:combat.limit.budget'),
  settleRounds: t('rolls:combat.limit.settleRounds'),
  callDepth: t('rolls:combat.limit.callDepth'),
  probes: t('rolls:combat.limit.probes'),
});

const diagonals = () => [['one', t('rolls:combat.diagonalOne')], ['alt', t('rolls:combat.diagonalAlt')], ['line', t('rolls:combat.diagonalLine')]] as const;

const far = (system: System): number => distanceOf(system, { a: { x: 0, y: 0 }, b: { x: 3, y: 3 } }, 'a', 'b') ?? 0;

function initiativeSaid(system: System): string {
  const spec = system.initiative;
  if (!spec) return '';
  const die = dieEntries(system).find(([key]) => key === spec.die)?.[1];
  const head = die?.label || spec.die;
  const bonus = String(spec.bonus?.expr ?? '').trim();
  return bonus ? `${head} + ${formulaWords(system, bonus)}` : head;
}

export function CombatSection({ system, editSystem }: { system: System; editSystem: EditSystem }) {
  const t = useT('rolls');
  const labels = limitLabels();
  const initiative = system.initiative;
  const grid = system.grid;
  const limits = (system as { limits?: Partial<Limits> }).limits ?? {};
  return (
    <>
      <div className="rules-pair">
      <Card>
        <CardHead
          title={t('combat.turnTitle')}
          sub={t('combat.sub')}
          actions={initiative ? (
            <Button size="sm" variant="ghost" onClick={() => editSystem(draft => { delete draft.initiative; })}>{t('combat.dropInitiative')}</Button>
          ) : (
            <Button size="sm" onClick={() => editSystem(draft => {
              const die = dieEntries(draft)[0]?.[0];
              if (die) draft.initiative = { die };
            })} disabled={!dieEntries(system).length}>{t('combat.addInitiative')}</Button>
          )}
        />
        {initiative ? (
          <>
            <SettingRow label={t('combat.initiativeDie')}>
              <Select<string>
                value={initiative.die}
                options={dieEntries(system).map(([key, c]) => [key, c.label || key] as const)}
                onChange={next => editSystem(draft => { if (draft.initiative) draft.initiative.die = next; })}
              />
            </SettingRow>
            <SettingRow label={t('combat.bonus')} hint={t('combat.bonusHint')}>
              <FormulaField
                value={String(initiative.bonus?.expr ?? '')}
                system={system}
                where={t('combat.bonusWhere')}
                placeholder={t('combat.bonusPlaceholder')}
                onCommit={text => editSystem(draft => { if (!draft.initiative) return; if (text.trim()) draft.initiative.bonus = { expr: text.trim() }; else delete draft.initiative.bonus; })}
              />
            </SettingRow>
            <SettingRow label={t('combat.tags')}>
              <TagsField
                system={system} value={initiative.tags}
                onChange={next => editSystem(draft => { if (!draft.initiative) return; const list = next.filter((t): t is string => typeof t === 'string'); if (list.length) draft.initiative.tags = list; else delete draft.initiative.tags; })}
              />
            </SettingRow>
            <SoWill>{t('combat.soInitiative', { roll: initiativeSaid(system) })}</SoWill>
          </>
        ) : <span className="faint">{t('combat.noInitiative')}</span>}
      </Card>

      <Card>
        <CardHead title={t('combat.gridTitle')} sub={t('combat.gridHint')} />
        <SettingRow label={t('combat.gridCheck')}>
          <Toggle
            on={Boolean(grid)}
            label={t('combat.gridCheck')}
            onChange={on => editSystem(draft => { if (on) draft.grid ??= { step: 1 }; else delete draft.grid; })}
          />
          <span className="faint">{t('combat.gridNote')}</span>
        </SettingRow>
        {grid ? (
          <>
            <SettingRow label={t('combat.cell')} hint={t('combat.unitHint')}>
              <NumInput least={0.01} value={grid.step} onCommit={n => editSystem(draft => { if (draft.grid && n > 0) draft.grid.step = n; })} />
              <Input
                value={grid.unit ?? ''}
                placeholder={t('combat.unitPlaceholder')}
                onChange={next => editSystem(draft => { if (!draft.grid) return; if (next) draft.grid.unit = next; else delete draft.grid.unit; })}
              />
            </SettingRow>
            <SettingRow label={t('combat.diagonal')}>
              <Segmented
                value={grid.diagonal ?? 'one'}
                options={diagonals().map(([key, label]) => ({ key, label }))}
                onChange={next => editSystem(draft => { if (!draft.grid) return; if (next === 'one') delete draft.grid.diagonal; else draft.grid.diagonal = next as 'alt' | 'line'; })}
              />
            </SettingRow>
            <SoWill>{grid.unit ? t('combat.soGrid', { step: grid.step, far: far(system), unit: grid.unit }) : t('combat.soGridBare', { far: Math.round(far(system) / grid.step) })}</SoWill>
          </>
        ) : <span className="faint">{t('combat.noGrid')}</span>}
      </Card>
      </div>
      <Fold title={t('common:more')} summary={t('combat.limitsSummary')}>
        <span className="faint">{t('combat.limitsHint')}</span>
        {(Object.keys(DEFAULT_LIMITS) as (keyof Limits)[]).map(key => (
          <SettingRow key={key} label={labels[key]}>
            <NumInput int least={1} value={limits[key] ?? DEFAULT_LIMITS[key]} onCommit={n => editSystem(draft => {
              const own = { ...((draft as { limits?: Partial<Limits> }).limits ?? {}) };
              if (n === DEFAULT_LIMITS[key]) delete own[key]; else own[key] = n;
              if (Object.keys(own).length) (draft as { limits?: Partial<Limits> }).limits = own;
              else delete (draft as { limits?: unknown }).limits;
            })} />
          </SettingRow>
        ))}
      </Fold>
    </>
  );
}
