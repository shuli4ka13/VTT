import { useState } from 'react';
import type { Compendium, Sheet, System } from '@vtt/engine';
import { growthOf } from '@vtt/engine';
import { Button, Chip, Dialog, Drawer, Fold, Verdict } from '../ui/primitives.tsx';
import { useT } from '../i18n/index.ts';
import { courseOf, levelBounds, openChoices, optionsOf, projected, stepWords } from './growth.ts';
import { ClassSun } from './class-sun.tsx';
import './growth.css';

export interface GrowthControls {
  onLevel: (tag: string, value: number) => void;
  onPick: (slot: string, record: string, on: boolean, inst?: string) => void;
  compendium: Compendium;
  error?: string | null;
}

type Armed = { to: number } | null;

export function GrowthBar({ system, sheet, controls }: { system: System; sheet: Sheet; controls: GrowthControls }) {
  const t = useT('sheet');
  const [armed, setArmed] = useState<Armed>(null);
  const [drawer, setDrawer] = useState<{ at: number | null } | null>(null);
  const [sun, setSun] = useState(false);
  const course = courseOf(system, sheet);
  if (!course?.level) return null;
  const { min, max } = levelBounds(course);
  const levelTag = course.level.tag;
  const open = openChoices(system, sheet);
  const name = course.row.label ?? String(course.row.value);
  const ask = (to: number) => setArmed(to >= min && to <= max ? { to } : null);
  const confirm = () => {
    if (!armed) return;
    controls.onLevel(levelTag, armed.to);
    if (armed.to > course.levelNow) setDrawer({ at: armed.to });
    setArmed(null);
  };

  const view = drawer ? (drawer.at === null ? sheet : projected(sheet, course, drawer.at)) : sheet;
  const slots = drawer
    ? (drawer.at === null ? openChoices(system, view) : growthOf(system, view).slots.filter(slot => slot.at === drawer.at))
    : [];
  const words = drawer?.at != null ? stepWords(system, controls.compendium, course.row, drawer.at) : null;
  const rising = armed !== null && armed.to > course.levelNow;
  const ahead = armed && rising ? projected(sheet, course, armed.to) : sheet;
  const aheadWords = armed && rising ? stepWords(system, controls.compendium, course.row, armed.to) : null;
  const aheadSlots = armed && rising ? growthOf(system, ahead).slots.filter(slot => slot.at === armed.to) : [];

  return (
    <div className="grow-bar">
      <Button size="sm" variant="action" disabled={course.levelNow >= max} onClick={() => ask(course.levelNow + 1)}>{t('grow.up')}</Button>
      <Button size="sm" onClick={() => setSun(true)}>{t('grow.sun')}</Button>
      {open.length ? (
        <button type="button" className="grow-bar__choice" onClick={() => setDrawer({ at: null })} title={t('grow.choiceTitle')}>
          {t('grow.choiceMany', { n: open.length })}
        </button>
      ) : null}
      <Fold title={t('grow.more')}>
        <Button size="sm" variant="ghost" disabled={course.levelNow <= min} onClick={() => ask(course.levelNow - 1)}>{t('grow.down')}</Button>
      </Fold>
      <Dialog
        open={armed !== null}
        title={armed ? t(rising ? 'grow.sureUp' : 'grow.sureDown', { n: armed.to }) : ''}
        sub={armed ? (rising ? t('grow.now', { name, n: course.levelNow, to: armed.to }) : t('grow.nowDown', { name, n: course.levelNow })) : undefined}
        onClose={() => setArmed(null)}
        footer={(
          <>
            <span className="spacer" />
            <Button onClick={() => setArmed(null)}>{t('ui:dialog.cancel')}</Button>
            <Button variant="primary" onClick={confirm}>{t('grow.yes')}</Button>
          </>
        )}
      >
        {aheadWords ? (
          <div className="grow-sect">
            <span className="grow-sect__label">{t('grow.given')}</span>
            {aheadWords.gives.length
              ? aheadWords.gives.map(give => <div key={`${give.kind}:${give.id}`} className="grow-line"><span className="faint">{t(`grow.kind.${give.kind}`)}</span> {give.label}</div>)
              : <span>{t('grow.nothing')}</span>}
          </div>
        ) : null}
        {aheadSlots.length ? (
          <div className="grow-sect">
            <span className="grow-sect__label">{t('grow.choices')}</span>
            {aheadSlots.map(slot => (
              <div key={slot.slot} className="stack stack--tight" data-slot={slot.slot}>
                <div className="inline inline--tight">
                  <Chip active>{slot.label}</Chip>
                  <span>{t('grow.chosenOf', { n: slot.chosen.length, count: slot.count })}</span>
                </div>
                <div className="inline inline--tight">
                  {optionsOf(system, controls.compendium, slot, ahead).map(option => <Chip key={option.id} active={option.chosen}>{option.label}</Chip>)}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </Dialog>
      <Drawer
        open={drawer !== null}
        title={drawer?.at != null ? t('grow.newAt', { n: drawer.at }) : t('grow.choices')}
        sub={name}
        onClose={() => setDrawer(null)}
      >
        <div className="stack">
          {words ? (
            <section className="stack stack--tight">
              <span className="field__label">{t('grow.given')}</span>
              {words.gives.length
                ? words.gives.map(give => <div key={`${give.kind}:${give.id}`} className="grow-line"><span className="faint">{t(`grow.kind.${give.kind}`)}</span> {give.label}</div>)
                : <span className="faint">{t('grow.nothing')}</span>}
            </section>
          ) : null}
          {slots.length === 0 && drawer?.at === null ? <span className="faint">{t('grow.noChoices')}</span> : null}
          {slots.map(slot => (
            <section key={slot.slot} className="stack stack--tight" data-slot={slot.slot}>
              <span className="field__label">{slot.label} · {t('grow.chosenOf', { n: slot.chosen.length, count: slot.count })}</span>
              <div className="inline inline--tight">
                {optionsOf(system, controls.compendium, slot, view).map(option => (
                  <Chip
                    key={option.id}
                    active={option.chosen}
                    onClick={() => {
                      if (option.chosen) controls.onPick(slot.slot, option.id, false, option.key !== option.id ? option.key : undefined);
                      else if (slot.chosen.length < slot.count) controls.onPick(slot.slot, option.id, true);
                    }}
                  >
                    {option.label}
                  </Chip>
                ))}
              </div>
            </section>
          ))}
          {controls.error ? <Verdict tone="warn">{controls.error}</Verdict> : null}
        </div>
      </Drawer>
      {sun ? <ClassSun system={system} compendium={controls.compendium} row={course.row} reached={course.levelNow} onClose={() => setSun(false)} /> : null}
    </div>
  );
}
