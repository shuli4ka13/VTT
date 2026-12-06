import { useState } from 'react';
import type { ReactElement } from 'react';
import { bindingsOf, recordsOf } from '@vtt/engine';
import type { Lit, Sun, System, Where } from '@vtt/engine';
import { useEffectView } from '../../../../../store/effect-view.ts';
import { useWorld } from '../../../../../store/world.ts';
import { useT } from '../../../../../i18n/author.ts';
import { Trial } from './trial.tsx';
import { Says } from './says.tsx';
import { rayKey } from '../edit/ops.ts';
import { useProblems, whereLabel } from '../../../problems.ts';
import { bookButtonsOf, callMap } from '../../call-map.ts';
import './dock.css';

export interface SunDockProps {
  system: System;
  effectId: string;
  sun: Sun;
  onOpenEffect: (id: string) => void;
  onOpenForm: (step: number | null) => void;
  onLit?: (lit: Lit | null) => void;
  onSelect?: (key: string | null) => void;
  noTrial?: boolean;
}

type Tab = 'trial' | 'says' | 'problems' | 'used';

export function rayOfWhere(system: System, effectId: string, sun: Sun, where: Where): string | null {
  const effect = system.effects?.[effectId];
  if (!effect) return null;
  const handler = where.handler;
  if (where.part === 'on' || where.part === 'modifiers') {
    const part = where.part === 'modifiers' ? 'modifiers' : 'handler-on';
    return sun.rays.find(ray => ray.span?.part === part && (part === 'modifiers' || ray.span.handler === handler))?.key ?? null;
  }
  const index = where.step ?? 0;
  if (where.part === 'cost') {
    return rayKey(system, effectId, effect, handler === undefined ? { part: 'cost' } : { part: 'handler-cost', handler }, index);
  }
  if (where.part === 'attach' || where.part === 'detach') return rayKey(system, effectId, effect, { part: where.part }, index);
  if (where.step === undefined) return null;
  return rayKey(system, effectId, effect, handler === undefined ? { part: 'steps' } : { part: 'handler', handler }, index);
}

export function SunDock({ system, effectId, sun, onOpenEffect, onOpenForm, onLit, onSelect, noTrial = false }: SunDockProps): ReactElement {
  const t = useT('sunWindow');
  const found = useProblems().filter(problem => problem.where.effect === effectId);
  const [chosen, setChosen] = useState<Tab | null>(null);
  const [fold, setFolded] = useState<boolean | null>(null);
  const tab: Tab = chosen ?? (found.length ? 'problems' : noTrial ? 'says' : 'trial');
  const folded = fold ?? found.length === 0;
  const tabs: { key: Tab; label: string }[] = [
    ...(noTrial ? [] : [{ key: 'trial' as const, label: t('dock.trial') }]),
    { key: 'says', label: t('dock.says') },
    { key: 'problems', label: t('dock.problems', { n: found.length }) },
    { key: 'used', label: t('dock.used') },
  ];
  return (
    <div className={`sundock${folded ? ' is-folded' : ''}`}>
      <div className="sundock__tabs" role="tablist" aria-label={t('dock.tabs')}>
        {tabs.map(one => (
          <button
            key={one.key} type="button" role="tab" aria-selected={tab === one.key}
            className={`sundock__tab${tab === one.key ? ' is-on' : ''}`} onClick={() => { setChosen(one.key); setFolded(false); }}
          >{one.label}</button>
        ))}
        <span className="sundock__gap" />
        <button type="button" className="sundock__tab" aria-expanded={!folded} onClick={() => setFolded(!folded)}>{folded ? t('dock.unfold') : t('dock.fold')}</button>
      </div>
      <div className="sundock__body" role="tabpanel" hidden={folded}>
        {tab === 'trial' ? <Trial key={effectId} system={system} effectId={effectId} sun={sun} {...(onLit ? { onLit } : {})} /> : null}
        {tab === 'says' ? <Says system={system} effectId={effectId} sun={sun} {...(onSelect ? { onSelect } : {})} /> : null}
        {tab === 'problems' ? (
          found.length ? found.map((problem, index) => (
            <div key={index} className="sundock__row">
              <button
                type="button" className="sundock__text sundock__text--pick" title={t('dock.showOnCanvas')}
                onClick={() => onSelect?.(rayOfWhere(system, effectId, sun, problem.where) ?? 'center')}
              >
                <span>{problem.text}</span>
                <span className="faint">{whereLabel(problem.where, system)}</span>
              </button>
              <button type="button" className="sunw__link" onClick={() => onOpenForm(problem.where.step ?? null)}>{t('dock.openForm')}</button>
            </div>
          )) : <p className="faint">{t('dock.noProblems')}</p>
        ) : null}
        {tab === 'used' ? <Used system={system} effectId={effectId} onOpenEffect={onOpenEffect} /> : null}
      </div>
    </div>
  );
}

function Used({ system, effectId, onOpenEffect }: { system: System; effectId: string; onOpenEffect: (id: string) => void }) {
  const t = useT('sunWindow');
  const map = callMap(system, effectId);
  const book = bookButtonsOf(system, effectId);
  const compendium = useWorld(s => s.compendium);
  const givers = recordsOf(compendium).filter(record => bindingsOf(record, system).some(binding => binding.effect === effectId));
  const name = (id: string): string => system.effects?.[id]?.label || id;
  if (!map.usedBy.length && !book.length && !givers.length && !map.heardBy.length) return <p className="faint">{t('dock.nobody')}</p>;
  const links = (ids: string[]) => ids.map(id => <button key={id} type="button" className="sunw__link" onClick={() => onOpenEffect(id)}>{name(id)}</button>);
  return (
    <div className="sundock__list">
      {map.usedBy.length ? <div className="sundock__row"><span className="sundock__name">{t('dock.callers')}</span><div className="sundock__chips">{links(map.usedBy.map(one => one.id))}</div></div> : null}
      {book.length || givers.length ? <div className="sundock__row"><span className="sundock__name">{t('dock.book')}</span><div className="sundock__chips">{book.map(one => <span key={`${one.key}:${one.button}`}>{one.table} › {one.button}</span>)}{givers.slice(0, 6).map(record => <button key={record.id} type="button" className="sunw__link" onClick={() => useEffectView.getState().openChain(record.id)}>{record.label || record.id}</button>)}{givers.length > 6 ? <span className="faint">{t('dock.moreN', { n: givers.length - 6 })}</span> : null}</div></div> : null}
      {map.heardBy.length ? <div className="sundock__row"><span className="sundock__name">{t('dock.heard')}</span><div className="sundock__chips">{links(map.heardBy)}</div></div> : null}
    </div>
  );
}
