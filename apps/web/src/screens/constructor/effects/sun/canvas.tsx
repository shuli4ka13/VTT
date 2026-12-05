import type { KeyboardEvent, PointerEvent as ReactPointerEvent, ReactElement, RefObject } from 'react';
import { SUN_KINDS, type Lit, type Sun, type SunKind } from '@vtt/engine';
import { KIND_ORDER, lookOf } from './kinds.ts';
import { useT } from '../../../../i18n/author.ts';
import { Bubble } from './bubble.tsx';
import type { Early } from './early.ts';
import type { Placed, SunLayout } from './layout.ts';
import { percent, useViewport } from './viewport.ts';
import type { Geometry } from './edit/drag.ts';

export interface CanvasProps {
  sun: Sun;
  layout: SunLayout;
  selectedId: string | null;
  description?: string;
  onPick: (placed: Placed) => void;
  onEscape: () => void;
  geometry?: RefObject<Geometry | null>;
  drop?: { id: string; ok: boolean; note: string } | null;
  onGrab?: (placed: Placed, event: ReactPointerEvent<HTMLButtonElement>) => void;
  lit?: Lit | null;
  early?: ReadonlyMap<string, Early>;
  onClearLit?: () => void;
  narrow?: boolean;
}

export function neighbour(layout: SunLayout, fromId: string, key: string): string | null {
  const placed = layout.placed;
  const here = placed.find(one => one.id === fromId);
  if (!here) return null;
  const rays = placed.filter(one => one.what === 'ray');
  if (here.what === 'center') {
    if (key === 'ArrowRight' || key === 'ArrowDown') return rays[0]?.id ?? null;
    return null;
  }
  const at = rays.findIndex(one => one.ray === here.ray && one.what === 'ray');
  if (key === 'ArrowRight' || key === 'ArrowLeft') {
    if (!rays.length) return null;
    const step = key === 'ArrowRight' ? 1 : -1;
    return rays[(at + step + rays.length) % rays.length]!.id;
  }
  const chain = placed.filter(one => one.ray === here.ray);
  const index = chain.findIndex(one => one.id === fromId);
  if (key === 'ArrowDown') return chain[index + 1]?.id ?? null;
  if (key === 'ArrowUp') return index > 0 ? chain[index - 1]!.id : 'center';
  return null;
}

export function Canvas({ sun, layout, selectedId, description, onPick, onEscape, geometry, drop, onGrab, lit, early, onClearLit, narrow }: CanvasProps): ReactElement {
  const t = useT('sun');
  const port = useViewport(layout, sun.effect);
  const { view } = port;
  if (geometry) geometry.current = { node: port.ref, view };
  const l = useT('sunTrial');
  const repeats = sun.rays.some(ray => ray.repeat);
  const present = new Set<SunKind>(layout.placed.flatMap(one => (one.group ? [one.group.kind] : [])));
  const kinds = KIND_ORDER.filter(kind => present.has(kind));

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') { onEscape(); return; }
    if (!event.key.startsWith('Arrow')) return;
    const from = (event.target as HTMLElement).closest<HTMLElement>('[data-bubble]')?.dataset.bubble;
    if (!from) return;
    const next = neighbour(layout, from, event.key);
    if (!next) return;
    const node = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-bubble]')].find(one => one.dataset.bubble === next);
    if (!node) return;
    event.preventDefault();
    node.focus();
  };

  return (
    <div className="sun-stage">
      <div
        ref={port.ref}
        className="sun-canvas"
        role="group"
        aria-label={t('canvas.label')}
        style={{ backgroundSize: `${24 * view.k}px ${24 * view.k}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
        onKeyDown={onKeyDown}
        {...port.grab}
      >
        <div className="sun-layer" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
          <svg className="sun-lines" width="1" height="1" aria-hidden>
            {layout.placed.filter(one => one.what !== 'center').map(one => {
              const from = one.what === 'ray' ? { x: 0, y: 0 } : layout.placed.find(other => other.what === 'ray' && other.ray === one.ray) ?? { x: 0, y: 0 };
              return <line key={one.id} x1={from.x} y1={from.y} x2={one.x} y2={one.y} />;
            })}
          </svg>
          {layout.placed.map(one => (
            <Bubble key={one.id} placed={one} sun={sun} selected={one.id === selectedId} onPick={onPick}
              drop={drop && drop.id === one.id ? drop : null} onGrab={onGrab} lit={lit ?? null} early={early?.get(one.id) ?? null}
            />
          ))}
        </div>
      </div>

      <div className="sun-zoom">
        <button type="button" className="btn btn--sm" aria-label={t('canvas.zoomOut')} title={t('canvas.zoomOut')} onClick={port.zoomOut}>−</button>
        <button type="button" className="btn btn--sm" title={t('canvas.zoomReset', { percent: percent(view.k) })} onClick={port.reset}>{percent(view.k)}%</button>
        <button type="button" className="btn btn--sm" aria-label={t('canvas.zoomIn')} title={t('canvas.zoomIn')} onClick={port.zoomIn}>+</button>
        <button type="button" className="btn btn--sm" title={t('canvas.fitTitle')} onClick={port.fit}>{t('canvas.fit')}</button>
      </div>

      {sun.rays.length === 0 ? <p className="sun-empty">{t('canvas.empty')}</p> : null}

      <div className="sun-notes">
        {description ? (
          <details className="sun-says" open={!narrow}>
            <summary className="sun-says__head">{t('canvas.says')}</summary>
            <p>{description}</p>
          </details>
        ) : null}
        {kinds.length ? (
          <details className="sun-says sun-key" open={!narrow && !description}>
            <summary className="sun-says__head">{t('canvas.legend')}</summary>
            <p>{t('canvas.legendLead')}</p>
            <ul className="sun-key__list">
              {kinds.map(kind => (
                <li key={kind} className={`sun-key__item ${lookOf(kind).cls}`}><span className="sun-key__dot" aria-hidden />{SUN_KINDS[kind]}</li>
              ))}
              {repeats ? <li className="sun-key__item"><span className="sun-legend-note__ring" aria-hidden />{t('canvas.repeat')}</li> : null}
            </ul>
          </details>
        ) : null}
      </div>

      {lit ? (
        <div className="sun-lit-legend" role="group" aria-label={l('legend.title')}>
          <span className="sun-lit-legend__item sun-lit-legend__item--on">{l('legend.ran')}</span>
          <span className="sun-lit-legend__item sun-lit-legend__item--skipped">{l('legend.skipped')}</span>
          {lit.stopped ? <span className="sun-lit-legend__item sun-lit-legend__item--stopped">{l('legend.stopped')}</span> : null}
          {lit.seams.length ? <span className="sun-lit-legend__item sun-lit-legend__item--seam">{l('legend.seam')}</span> : null}
          {onClearLit ? <button type="button" className="btn btn--sm" onClick={onClearLit}>{l('legend.clear')}</button> : null}
        </div>
      ) : null}

    </div>
  );
}
