import { useMemo, useState } from 'react';
import { Button, Dialog, Segmented, Select } from '../../../ui/primitives.tsx';
import { FormulaField } from '../../../ui/formula-field.tsx';
import type { FormulaFieldProps } from '../../../ui/formula-field.tsx';
import { DegreesEditor } from '../degrees-editor.tsx';
import { mannequin, perform, NAMES, fieldsOf, calc } from '@vtt/engine';
import { TrialNumber, withFieldValue } from './trial-value.tsx';
import type { System, SystemRoll, Sheet } from '@vtt/schema';
import { useWorld } from '../../../store/world.ts';
import { useT } from '../../../i18n/author.ts';

type Field = ReturnType<typeof fieldsOf>[number];
type Shared = Pick<FormulaFieldProps, 'extraNames' | 'meanings'>;
type Preset = 'over' | 'under' | 'tens' | 'own';

const SPOTS = [0.03, 0.12, 0.23, 0.44, 0.52, 0.97, 0.99];

const rolled = `@${NAMES.rolled}`;
const bar = `@${NAMES.threshold}`;
export const MARGIN_PRESETS: Record<Exclude<Preset, 'own'>, string> = {
  over: `${rolled} - ${bar}`,
  under: `${bar} - ${rolled}`,
  tens: `floor(${bar} / 10) - floor(${rolled} / 10)`,
};

const signed = (n: number | undefined) => (n === undefined ? '—' : n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

const plain = (text: string) => text.replace(/\s+/g, ' ').trim();

const usual = (roll: SystemRoll): Exclude<Preset, 'own' | 'tens'> | null =>
  roll.number === 'under' ? 'under' : roll.number === 'over' ? 'over' : null;

export function presetOf(roll: SystemRoll): Preset | '' {
  const expr = roll.margin?.expr ? plain(roll.margin.expr) : '';
  if (!expr) return usual(roll) ?? '';
  const found = (Object.keys(MARGIN_PRESETS) as (keyof typeof MARGIN_PRESETS)[]).find(key => plain(MARGIN_PRESETS[key]) === expr);
  return found ?? 'own';
}

interface Tried { faces: number[]; total: number; success?: boolean; margin?: number; degree?: string; threshold?: number }

function tryAll(system: System, compendium: unknown, sheet: Sheet, tag: string): Tried[] {
  const seen = new Set<string>();
  const out: Tried[] = [];
  SPOTS.forEach((spot, at) => {
    const faces: number[] = [];
    const die = (sides: number) => {
      const here = at % 2 === 0 ? spot : SPOTS[(at + faces.length * 3) % SPOTS.length]!;
      const value = Math.max(1, Math.min(sides, Math.round(here * sides)));
      faces.push(value);
      return value;
    };
    try {
      const done = perform({ system: system as never, compendium: compendium as never, clock: null, sheets: [sheet as never], die }, { op: 'roll', sheetId: sheet.id, tag });
      const card = done.cards.flatMap(one => one?.rows ?? []).find(row => row.kind === 'roll');
      if (!card || card.kind !== 'roll') return;
      const key = card.dice.map(one => one.value).join(',');
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ faces: card.dice.map(one => one.value), total: card.total, ...card.judged });
    } catch {
      return;
    }
  });
  return out;
}

export function GradesDialog({ roll, system, fields, edit, shared, marginShared, back, onBack, onClose }: {
  roll: SystemRoll;
  system: System;
  fields: Field[];
  edit: (change: (draft: SystemRoll) => void) => void;
  shared: Shared;
  marginShared: Shared;
  back: string;
  onBack: () => void;
  onClose: () => void;
}) {
  const t = useT('rolls');
  const tu = useT('ui');
  const compendium = useWorld(s => s.compendium);
  const [picked, setPicked] = useState<string | null>(null);
  const [own, setOwn] = useState(false);
  const field = fields.find(one => one.tag === picked) ?? fields[0];
  const sheet = useMemo(() => mannequin(system as never, 'proba_a', t('trial.sheet')) as Sheet, [system, t]);
  const [forced, setForced] = useState<number | null>(null);
  const sheetValue = useMemo(() => {
    if (!field) return '';
    try { return String(calc(system as never, sheet as never, field.tag) ?? ''); } catch { return ''; }
  }, [system, sheet, field]);
  const tried = useMemo(() => (field ? tryAll(withFieldValue(system, field, forced), compendium, sheet, field.tag) : []), [system, compendium, sheet, field, forced]);
  const name = roll.label || '';
  const preset = own ? 'own' : presetOf(roll);
  const setMargin = (expr: string) => edit(draft => {
    const fallback = usual(draft);
    if (!expr.trim() || (fallback && plain(MARGIN_PRESETS[fallback]) === plain(expr))) delete draft.margin;
    else draft.margin = { expr: expr.trim() };
  });
  const pick = (next: Preset) => {
    if (next === 'own') { setOwn(true); return; }
    setOwn(false);
    setMargin(MARGIN_PRESETS[next]);
  };
  const shown = roll.margin?.expr ?? (usual(roll) ? MARGIN_PRESETS[usual(roll)!] : '');
  const list = Array.isArray(roll.degrees) ? roll.degrees : [];
  const counts = list.map((one, at) => tried.filter(row => row.degree === one.label && list.findIndex(other => other.label === one.label) === at).length);
  const threshold = tried.find(row => row.threshold !== undefined)?.threshold;
  const footer = (
    <>
      <span className="spacer" />
      <span className="dialog__live">{tu('dialog.live')}</span>
      <Button variant="primary" onClick={onClose}>{tu('dialog.done')}</Button>
    </>
  );
  return (
    <Dialog open eyebrow={<button type="button" className="dialog__back" onClick={onBack}>{back}</button>} title={t('grades.title')} label={t('grades.title')}
      sub={t('grades.sub')} wide onClose={onClose} footer={footer}>
      <div className="dialog-split">
        <div className="stack">
          <section className="dialog-step" aria-label={t('grades.marginHead')}>
            <h3 className="dialog-step__title">{t('grades.marginTitle')} <span className="dialog-step__hint">{t('grades.marginNote')}</span></h3>
            <Segmented value={preset as Preset} onChange={pick} options={[
              { key: 'over', label: t('grades.preset.over') },
              { key: 'under', label: t('grades.preset.under') },
              { key: 'tens', label: t('grades.preset.tens'), title: t('grades.preset.tensTip') },
              { key: 'own', label: t('grades.preset.own') },
            ]} />
            <FormulaField value={shown} system={system} where={t('row.marginWhere', { name })} {...marginShared} placeholder={t('row.emptyHint')}
              onCommit={setMargin} />
            <span className="dialog-step__hint">{t('grades.insert')}</span>
          </section>
          <section className="dialog-step grades-levels" aria-label={t('row.degrees')}>
            <h3 className="dialog-step__title">{t('row.degrees')}</h3>
            <DegreesEditor value={roll.degrees} system={system} where={t('row.degreesWhere', { name })} shared={shared}
              {...(field && tried.length ? { caught: { counts, of: tried.length } } : {})}
              set={next => edit(draft => { if (next === undefined) delete draft.degrees; else draft.degrees = next; })} />
          </section>
        </div>
        <aside className="dialog-split__aside roll-trial" aria-label={t('grades.trial.title')}>
          <div className="roll-trial__head">
            <span className="dialog-split__aside-title">{t('grades.trial.title')}</span>
          </div>
          {field ? (
            <>
              {fields.length > 1 ? <Select label={t('trial.field')} value={field.tag} options={fields.map(one => [one.tag, one.label] as const) as never} onChange={(next: string) => { setPicked(next); setForced(null); }} /> : null}
              <span className="roll-grades__lead">
                <span>{t('grades.trial.field', { field: field.label })}</span>
                <TrialNumber value={forced} shown={sheetValue} label={t('trial.value')} onChange={setForced} />
                {threshold === undefined ? null : <span className="faint">{t('grades.trial.bar', { threshold })}</span>}
              </span>
              <span className="faint">{t('grades.trial.ask')}</span>
              <table className="roll-trial__out roll-grades">
                <thead>
                  <tr><th>{t('grades.trial.rolled')}</th><th>{t('grades.trial.margin')}</th><th>{t('grades.trial.degree')}</th></tr>
                </thead>
                <tbody>
                  {tried.map(row => (
                    <tr key={row.faces.join(',')} className={row.success === undefined ? undefined : row.success ? 'roll-grades--yes' : 'roll-grades--no'}>
                      <td>{row.faces.length > 1 ? `${row.faces.join(' · ')} = ${row.total}` : row.total}</td>
                      <td>{signed(row.margin)}</td>
                      <td>{row.degree ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <span className="dialog-step__hint">{t('grades.trial.note')}</span>
            </>
          ) : <p className="faint">{t('trial.empty')}</p>}
        </aside>
      </div>
    </Dialog>
  );
}
