import type { TFunction } from 'i18next';
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactElement } from 'react';
import { LAUNCHES, SUN_KINDS, SUN_STAGES, type Lit, type Sun } from '@vtt/engine';
import { useT } from '../../../../i18n/author.ts';
import { lookOf } from './kinds.ts';
import type { Placed, SunGroup } from './layout.ts';
import type { Early } from './early.ts';
import { useMark } from './numbers.ts';

export interface BubbleProps {
  placed: Placed;
  sun: Sun;
  selected: boolean;
  onPick: (placed: Placed) => void;
  drop?: { ok: boolean; note: string } | null;
  onGrab?: (placed: Placed, event: ReactPointerEvent<HTMLButtonElement>) => void;
  lit?: Lit | null;
  early?: Early | null;
}

export type Said = TFunction;

const NO_RAY = { key: '', number: 0 };

export function groupNames(group: SunGroup): string[] {
  return [...new Set(group.items.map(item => item.label))];
}

export function groupText(group: SunGroup, t: Said, full: boolean): string {
  const names = groupNames(group);
  const shown = full ? names.join(', ') : group.label + (group.more ? ` +${group.more}` : '');
  if (group.role === 'meddle') {
    const meddle = group.items[0]?.meddle;
    return t('bubble.meddle', { edits: meddle?.sources.length ?? 0, asks: meddle?.asks.length ?? 0 });
  }
  if (group.role === 'seam') return t('bubble.seam', { names: shown });
  if (group.role === 'stand') return t('bubble.stand', { names: shown });
  return shown;
}

export function Bubble({ placed, sun, selected, onPick, drop, onGrab, lit, early }: BubbleProps): ReactElement {
  const t = useT('sun');
  const e = useT('sunEdit');
  const l = useT('sunTrial');
  const y = useT('sunSync');
  const mark = useMark(placed.ray ?? NO_RAY);
  let broke = false;
  const style: CSSProperties = { left: placed.x - placed.r, top: placed.y - placed.r, width: placed.r * 2, height: placed.r * 2 };
  const classes = ['sun-bubble'];
  if (selected) classes.push('sun-bubble--on');
  if (drop) classes.push(drop.ok ? 'sun-bubble--drop' : 'sun-bubble--nodrop');
  let body: ReactElement;
  let full: string;

  if (placed.what === 'center') {
    const sub = sun.inputs > 0 ? t('bubble.inputs', { count: sun.inputs }) : LAUNCHES[sun.launch].label;
    classes.push('sun-bubble--center');
    full = t('bubble.center', { name: sun.label, sub });
    body = <><span className="sun-bubble__name">{sun.label}</span><span className="sun-bubble__sub">{sub}</span></>;
  } else if (placed.what === 'ray' && placed.ray) {
    const ray = placed.ray;
    const look = lookOf(ray.kind);
    classes.push('sun-bubble--ray', look.cls, `sun-bubble--${look.frame}`);
    if (ray.repeat) classes.push('sun-bubble--repeat');
    if (lit) {
      if (lit.stopped === ray.key) { classes.push('sun-bubble--stopped'); broke = true; }
      else if (lit.rays.includes(ray.key)) classes.push('sun-bubble--lit');
      else if (lit.skipped.includes(ray.key)) classes.push('sun-bubble--skipped');
      else classes.push('sun-bubble--dim');
    }
    const notes: string[] = [SUN_STAGES[ray.stage]];
    if (ray.repeat) notes.push(t('bubble.repeat'));
    if (ray.under) notes.push(t('bubble.under'));
    if (early) { classes.push('sun-bubble--late'); notes.push(t('late.mark')); }
    const word = mark.text ?? (mark.flow === 'else' ? y('mark.else') : mark.flow === 'if' ? y('mark.if') : '');
    const said = mark.text ? t('bubble.ray', { number: mark.text, label: ray.label }) : [...new Set([word, ray.label])].filter(Boolean).join(': ');
    full = `${said} (${notes.join(', ')})`;
    body = (
      <>
        <span className="sun-bubble__num">{ray.kind === 'step' ? null : <span aria-hidden>{look.icon} </span>}{word}</span>
        <span className="sun-bubble__text">{ray.label === word ? null : ray.label}</span>
        {ray.under ? <span className="sun-bubble__under" aria-hidden>↳</span> : null}
      </>
    );
  } else {
    const group = placed.group!;
    const look = lookOf(group.kind);
    classes.push('sun-bubble--group', 'sun-bubble--dot', look.cls);
    const long = groupText(group, t, true);
    if (lit && group.role === 'seam' && group.items.some(item => item.seam && lit.seams.includes(item.seam.by))) classes.push('sun-bubble--seamlit');
    const told = group.role === 'meddle' || group.role === 'seam' || group.role === 'stand';
    full = told ? long : t('bubble.named', { kind: SUN_KINDS[group.kind], names: long });
    const side = placed.label?.side ?? 'right';
    body = (
      <>
        <span className="sun-bubble__icon" aria-hidden>{look.icon}</span>
        <span className={`sun-bubble__label sun-bubble__label--${side}`} style={{ maxWidth: placed.label?.w }}>{groupText(group, t, false)}</span>
      </>
    );
  }

  return (
    <button
      type="button"
      className={classes.join(' ')}
      style={style}
      data-bubble={placed.id}
      aria-label={full}
      aria-pressed={selected}
      title={drop && !drop.ok ? drop.note : early ? `${full}. ${t('late.note', { name: early.name, n: early.number, label: early.label })}` : full}
      onClick={() => onPick(placed)}
      onPointerDown={onGrab ? event => onGrab(placed, event) : undefined}
    >
      {body}
      {early ? <span className="sun-bubble__broke" aria-hidden>!</span> : null}
      {broke ? <span className="sun-bubble__broke" role="img" aria-label={l('legend.stopped')} title={l('legend.stopped')}>✕</span> : null}
      {drop?.ok ? <span className="sun-bubble__here" aria-hidden>{e('drag.here')}</span> : null}
    </button>
  );
}
