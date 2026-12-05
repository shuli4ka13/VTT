import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactElement } from 'react';
import { sunOf } from '@vtt/engine';
import type { Lit } from '@vtt/engine';
import { useWorld } from '../../../../store/world.ts';
import { useEffectView } from '../../../../store/effect-view.ts';
import { useLocale } from '../../../../store/locale.ts';
import { Canvas } from './canvas.tsx';
import { groupText } from './bubble.tsx';
import { SunHead } from './head.tsx';
import { Inspector } from './inspector.tsx';
import { layoutOf, type Placed } from './layout.ts';
import { BubbleWindow } from './windows/index.tsx';
import { SunDock } from './dock/index.tsx';
import { Button, Fold } from '../../../../ui/primitives.tsx';
import { useNarrow } from '../../../../ui/narrow.ts';
import { useT } from '../../../../i18n/author.ts';
import { Palette } from './edit/palette.tsx';
import { SunPanel } from './edit/panel.tsx';
import { useSunEdit } from './edit/use-sun-edit.ts';
import { canMove } from './edit/ops.ts';
import { earlyReads } from './early.ts';
import { callMap } from '../call-map.ts';
import type { Mode, Template } from './edit/ops.ts';
import { useSunDrag } from './edit/drag.ts';
import type { Geometry } from './edit/drag.ts';
import './sun.css';

export function SunScreen({ id }: { id: string }): ReactElement | null {
  const system = useWorld(s => s.system);
  const compendium = useWorld(s => s.compendium);
  const pick = useWorld(s => s.pick);
  const push = useEffectView(s => s.push);
  const trail = useEffectView(s => s.trail);
  const back = useEffectView(s => s.back);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [mode, setMode] = useState<Mode>('inside');
  const [shut, setShut] = useState(true);
  const [notice, setNotice] = useState<unknown>(null);
  const [lit, setLit] = useState<Lit | null>(null);
  const e = useT('sunEdit');
  const t = useT('sun');
  const narrow = useNarrow();
  const editing = useSunEdit(id);
  const geometry = useRef<Geometry | null>(null);

  const lang = useLocale(state => state.lang);
  const sun = useMemo(() => sunOf(system, id, compendium), [system, id, compendium, lang]);
  const layout = useMemo(() => (sun ? layoutOf(sun, group => groupText(group, t, false)) : null), [sun, t]);
  const early = useMemo(() => (sun ? earlyReads(system, sun) : new Map()), [sun, system]);
  const sharedCount = useMemo(() => callMap(system, id).usedBy.length, [system, id]);
  const found = layout ? layout.placed.some(one => one.id === selectedId) : false;
  useEffect(() => {
    if (selectedId && !found) setSelectedId(null);
  }, [selectedId, found]);
  const dragging = useSunDrag({
    geometry, placed: layout?.placed ?? [], sun, effect: system.effects[id], system, effectId: id, mode,
    edit: editing.edit, onSelect: setSelectedId,
  });
  if (!sun || !layout) return null;

  const selected = layout.placed.find(one => one.id === selectedId) ?? null;
  const effect = system.effects[id];
  const ray = selected && selected.what !== 'center' ? selected.ray ?? null : null;

  const onPick = (placed: Placed) => {
    setSelectedId(placed.id);
    setOpened(narrow || placed.what === 'group');
  };
  const onOpenEffect = (next: string) => {
    push(id);
    pick({ activeEffectId: next });
  };
  const onOpenForm = (step: number | null) => {
    useEffectView.getState().setView('form');
    pick({ activeStepIndex: step ?? undefined });
  };
  const onBack = () => {
    const previous = back();
    if (previous) pick({ activeEffectId: previous });
  };

  const { drag } = dragging;
  const lifted = (placed: Placed, event: ReactPointerEvent<HTMLButtonElement>) => {
    const span = placed.ray?.span;
    if (placed.what !== 'ray' || !span || !effect || !canMove(effect, span)) return;
    dragging.begin({ kind: 'bubble', id: placed.id, span, label: placed.ray!.label }, event);
  };
  const dropping = drag && drag.target
    ? { id: drag.target, ok: drag.verdict === true, note: typeof drag.verdict === 'string' ? e(drag.verdict) : '' }
    : null;

  const after = (move: () => boolean) => () => {
    if (move()) { setSelectedId(null); setOpened(false); setNotice(null); }
  };

  const around = (
    <Inspector system={system} sun={sun} selected={selected} early={early} onOpenEffect={onOpenEffect} onOpenForm={onOpenForm} />
  );

  const panel = effect ? (
    <SunPanel
      system={system} sun={sun} effectId={id} effect={effect} ray={ray}
      around={around} aroundOpen={!ray || selected?.what === 'group'}
      edit={editing.edit} mode={mode} onMode={setMode} onSelect={setSelectedId}
      onRemoved={() => setNotice(useWorld.getState().system.effects[id] ?? null)}
      onAbout={() => setOpened(true)}
    />
  ) : null;

  const grabChip = (chip: { label: string; template: Template }, event: ReactPointerEvent<HTMLButtonElement>) =>
    dragging.begin({ kind: 'chip', template: chip.template, label: chip.label }, event);

  return (
    <div className="sun">
      <SunHead
        system={system} sun={sun} effectId={id} onBack={onBack}
        undo={{ canUndo: editing.canUndo, canRedo: editing.canRedo, onUndo: after(editing.undo), onRedo: after(editing.redo) }}
      />
      {trail.length > 0 || sharedCount > 0 ? (
        <p className="sun-shared" role="note">{sharedCount > 0 ? t('head.shared', { count: sharedCount }) : t('head.shared')}</p>
      ) : null}
      <div className={`sun__body${shut ? ' sun__body--shut' : ''}${selected || narrow ? '' : ' sun__body--bare'}`}>
        {effect ? (
          <Palette
            system={system} sun={sun} effectId={id} effect={effect} ray={ray} mode={mode}
            edit={editing.edit} onSelect={setSelectedId} collapsed={shut} onToggle={() => setShut(!shut)}
            {...(narrow ? {} : { onGrab: grabChip })}
          />
        ) : null}
        <div className="sun__stage">
          {notice && effect === notice ? (
            <div className="sun-notice" role="status">
              <span>{e('head.removed')}</span>
              <Button size="sm" onClick={after(editing.undo)}>{e('head.restore')}</Button>
            </div>
          ) : null}
          <Canvas
            sun={sun}
            layout={layout}
            selectedId={selectedId}
            description={system.effects[id]?.description}
            onPick={onPick}
            onEscape={() => { if (opened) setOpened(false); else setSelectedId(null); }}
            geometry={geometry}
            drop={dropping}
            narrow={narrow}
            {...(narrow ? {} : { onGrab: lifted })}
            lit={lit}
            early={early}
            onClearLit={() => setLit(null)}
          />
          {opened && selected && selected.what !== 'center' ? (
            <BubbleWindow
              system={system}
              effectId={id}
              sun={sun}
              placed={selected}
              onClose={() => setOpened(false)}
              onOpenEffect={onOpenEffect}
              onOpenForm={onOpenForm}
            />
          ) : null}
        </div>
        {panel && narrow ? <div className="sun__fold"><Fold title={t('panelFold')}>{panel}</Fold></div> : selected ? panel : null}
      </div>
      {drag ? (
        <div className={`sun-ghost${dropping && !dropping.ok ? ' sun-ghost--no' : ''}`} style={{ left: drag.x + 14, top: drag.y + 14 }} aria-hidden>
          <span>{drag.source.label}</span>
          {dropping && !dropping.ok ? <span className="sun-ghost__note">{dropping.note}</span> : null}
        </div>
      ) : null}
      <SunDock system={system} effectId={id} sun={sun} onOpenEffect={onOpenEffect} onOpenForm={onOpenForm} onLit={setLit} onSelect={setSelectedId} />
    </div>
  );
}
