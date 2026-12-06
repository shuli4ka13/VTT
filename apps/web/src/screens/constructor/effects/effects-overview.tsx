import { useState } from 'react';
import { blockOf, MOMENT_PREFIX, MOMENTS } from '@vtt/engine';
import type { MomentKey } from '@vtt/engine';
import type { System, Effect } from '@vtt/schema';
import { useWorld, useBook } from '../../../store/world.ts';
import { blockTree, type BlockNode } from '../block-tree.tsx';
import { Button, Segmented } from '../../../ui/primitives.tsx';
import { useUsage, usageKey, type UsageIndex } from '../usage.ts';
import { rolesOf, plateOf, plateWord, PLATES, type Plate } from './roles.ts';
import { createEffect } from './factory.ts';
import { CREATE_KINDS } from './words.ts';
import { DonorPalette } from '../donors.tsx';
import { useT, t as tt } from '../../../i18n/author.ts';
import './effects.css';

type Row = [string, Effect];
type Shelf = { key: string; title: string; rows: Row[] };

const quoted = (names: string[]): string => names.map(name => `«${name}»`).join(', ');

const flat = (nodes: BlockNode<Row>[], trail: string[] = []): Shelf[] => nodes.flatMap(node => {
  const path = [...trail, node.label];
  return [
    ...(node.items.length ? [{ key: node.name, title: path.join(' › '), rows: node.items }] : []),
    ...flat(node.children, path),
  ];
});

const emittedIds = (system: System, effect: Effect): Set<string> => {
  const out = new Set<string>();
  const walk = (node: unknown) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== 'object') return;
    const step = node as Record<string, unknown>;
    if (step.type === 'emit' && typeof step.effect === 'string' && system.effects[step.effect]) out.add(step.effect);
    Object.values(step).forEach(walk);
  };
  walk([effect.cost, effect.steps, effect.attach, effect.detach, effect.on]);
  return out;
};

const labelOf = (system: System, id: string): string => system.effects[id]?.label ?? id;

export function linksOf(system: System, usage: UsageIndex, id: string, effect: Effect, plate: Plate): string {
  const parts: string[] = [];
  const holders = new Set<string>();
  const callers = new Set<string>();
  for (const where of usage.get(usageKey('effect', id)) ?? []) {
    const holder = where.kind ? system.tables?.[where.kind]?.label ?? system.sheets?.[where.kind]?.label : undefined;
    if (where.tab === 'records' && holder) holders.add(holder);
  }
  if ((system.grants ?? []).includes(id)) parts.push(tt('effects:overview.links.everyone'));
  if (holders.size) parts.push(tt(plate === 'act' ? 'effects:overview.links.button' : 'effects:overview.links.grantedBy', { names: quoted([...holders]) }));
  for (const [other, caller] of Object.entries(system.effects)) if (other !== id && emittedIds(system, caller).has(id)) callers.add(labelOf(system, other));
  const calls = [...emittedIds(system, effect)].filter(other => other !== id).map(other => labelOf(system, other));
  if (calls.length) parts.push(tt('effects:overview.links.calls', { names: quoted(calls) }));
  if (plate === 'call' && callers.size) parts.push(tt('effects:overview.links.calledBy', { names: quoted([...callers]) }));
  for (const handler of effect.on ?? []) {
    const on = String(handler.on ?? '');
    if (on.startsWith(MOMENT_PREFIX)) {
      const word = MOMENTS[on.slice(MOMENT_PREFIX.length) as MomentKey];
      if (word) parts.push(tt('effects:overview.links.moment', { name: word }));
    }
  }
  return parts.join(' · ');
}

const idle = (effect: Effect): boolean => !effect.steps?.length && !effect.cost?.length && !effect.modifiers?.length
  && !effect.attach?.length && !effect.detach?.length && !effect.grants?.length
  && !(effect.on ?? []).some(handler => handler.steps?.length || handler.cost?.length);

export function EffectsOverview() {
  const t = useT('effects');
  const system = useWorld(s => s.system);
  const pick = useWorld(s => s.pick);
  const compendium = useBook();
  const usage = useUsage();
  const [by, setBy] = useState<'group' | 'kind'>('group');
  const [adding, setAdding] = useState(false);
  const roles = rolesOf(system, compendium ?? null);
  const entries = Object.entries(system.effects) as Row[];
  const plateFor = ([id, effect]: Row): Plate => plateOf(effect, roles.get(id) ?? 'step');

  const shelves: Shelf[] = by === 'group'
    ? flat(blockTree<Row>(system, entries, ([, effect]) => blockOf(system, effect)))
    : PLATES.map(plate => ({ key: plate, title: plateWord(plate), rows: entries.filter(row => plateFor(row) === plate) })).filter(shelf => shelf.rows.length);

  return (
    <div className="effects-page" aria-label={t('tab.library')}>
      <div className="effects-page__head">
        <h1 className="effects-page__title">{t('overview.title')}</h1>
        <span className="effects-page__sub">{t('overview.sub', { count: entries.length })}</span>
        <span className="spacer" />
        <Segmented value={by} onChange={setBy} options={[{ key: 'group', label: t('overview.byGroup') }, { key: 'kind', label: t('overview.byKind') }]} />
        <span className="effects-page__add">
          <Button variant="primary" onClick={() => setAdding(!adding)}>{t('overview.add')}</Button>
          {adding ? (
            <span className="effects-page__menu effects-add" role="menu">
              <span className="effects-add__title">{t('overview.add')}</span>
              <span className="effects-add__sub">{t('overview.addSub')}</span>
              {CREATE_KINDS.map(kind => (
                <span key={kind.key} className="effects-add__kind">
                  <button type="button" role="menuitem" title={kind.title} onClick={() => { setAdding(false); createEffect(kind.key); }}>
                    {kind.key === 'manual' ? t('tab.addButton') : t('tab.addHanging')}
                  </button>
                  <span className="effects-add__hint">{kind.key === 'manual' ? t('overview.addManualHint') : t('overview.addHangingHint')}</span>
                </span>
              ))}
              <span className="effects-add__ready">
                <span className="effects-add__name">{t('overview.addReady')}</span>
                <span className="effects-add__hint">{t('overview.addReadyHint')}</span>
              </span>
              <DonorPalette kind="effects" />
            </span>
          ) : null}
        </span>
      </div>
      <section className="effects-table" role="table">
        <div className="effects-table__row effects-table__row--head" role="row">
          <span role="columnheader">{t('overview.col.name')}</span>
          <span role="columnheader">{t('overview.col.kind')}</span>
          <span role="columnheader">{t('overview.col.does')}</span>
          <span role="columnheader">{t('overview.col.links')}</span>
        </div>
        {shelves.map(shelf => (
          <div key={shelf.key} role="rowgroup">
            <div className="effects-table__group">{shelf.title}</div>
            {shelf.rows.map(row => {
              const [id, effect] = row;
              const plate = plateFor(row);
              return (
                <button key={id} type="button" role="row" className="effects-table__row" onClick={() => pick({ activeEffectId: id })}>
                  <span className="list__name effects-table__name">{effect.label ?? id}</span>
                  <span><span className={`kind-plate kind-plate--${plate}`}>{plateWord(plate)}</span></span>
                  <span className="effects-table__does">{effect.description ?? (idle(effect) ? <span className="faint">{t('overview.idle')}</span> : '')}</span>
                  <span className="effects-table__links">{linksOf(system, usage, id, effect, plate)}</span>
                </button>
              );
            })}
          </div>
        ))}
      </section>
    </div>
  );
}
