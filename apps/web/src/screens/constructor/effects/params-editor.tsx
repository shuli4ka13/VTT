import { useState } from 'react';
import { freeId, useWorld } from '../../../store/world.ts';
import { followKey, paramUsed } from '../keys.ts';
import { Card, CardHead, Button, DangerButton, Popover, SettingRow } from '../../../ui/primitives.tsx';
import { useDragList } from '../../../ui/drag-list.ts';
import type { Effect, System } from '@vtt/schema';
import { focusNew } from '../../../ui/focus-new.ts';
import { dataT, useT } from '../../../i18n/author.ts';
import { useTrialStore } from '../../../engine/trial.ts';
import {
  BoundsPair, KindSelect, MissingSelect, kindShort, missingTone, missingWord, summaryOf,
} from './param-parts.tsx';
import type { Loose } from './param-parts.tsx';
import { ParamDialog } from './param-form.tsx';
import { readersOf } from './readers.ts';
import { TrialChip, valueText } from './trial-parts.tsx';
import type { TrialView } from './trial-strip.tsx';
import { MANNEQUINS } from '../../../engine/dry-run.ts';
import './params-editor.css';

export { kindWords } from './param-parts.tsx';

type Trial = { effectId: string; view: TrialView };

const sheetSide = (params: Loose[], param: Loose): 0 | 1 => {
  if (param.role === 'actor') return 0;
  if (param.role === 'target' || param.many) return 1;
  const loose = params.filter(one => String(one.kind) === 'sheet' && !one.many && one.role !== 'actor' && one.role !== 'target');
  return loose.indexOf(param) === 0 ? 0 : 1;
};

export function ParamsEditor({ id, effect, system, onEdit, trial }: {
  id: string;
  effect: Effect;
  system: System;
  onEdit: (change: (draft: Effect) => void) => void;
  trial?: Trial;
}) {
  const t = useT('params');
  const te = useT('effects');
  const ui = useT('ui');
  const td = dataT(system);
  const params = (effect.params ?? []) as Loose[];
  const [pop, setPop] = useState<{ key: string } | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [dialog, setDialog] = useState<string | null>(null);
  const showTrial = Boolean(trial && !trial.view.state.hidden);
  const keep = useTrialStore(store => store.keep);
  const free = useTrialStore(store => store.free);

  const change = (key: string, fn: (target: Loose) => void) => onEdit(draft => {
    const target = draft.params?.find(p => p.key === key) as Loose | undefined;
    if (target) fn(target);
  });
  const addParam = () => {
    focusNew();
    const key = freeId(params.map(p => p.key), 'vhod');
    setPop(null);
    setDialog(key);
    onEdit(draft => {
      draft.params ??= [];
      draft.params.push({ key, label: td('params:new.param'), kind: 'number' });
    });
  };
  const setMain = (key: string, on: boolean) => onEdit(draft => {
    for (const p of (draft.params ?? []) as Loose[]) {
      if (p.key === key && on) p.role = 'amount';
      else if (p.role === 'amount' && (p.key === key || on)) { delete p.role; delete (p as { stages?: unknown }).stages; }
    }
  });
  const used = (key: string) => { const st = useWorld.getState(); return paramUsed(st.system, st.compendium, id, key); };
  const keys = params.map(p => p.key);
  const move = (from: string, to: string, after: boolean) => onEdit(draft => {
    const list = draft.params ?? [];
    const moving = list.find(p => p.key === from);
    if (!moving) return;
    const rest = list.filter(p => p !== moving);
    const at = rest.findIndex(p => p.key === to);
    if (at < 0) return;
    rest.splice(at + (after ? 1 : 0), 0, moving);
    draft.params = rest;
  });
  const drag = useDragList(move);
  const moved = (from: string, to: string) => {
    setPop(now => (now && now.key === from ? { ...now, key: to } : now));
    setDialog(now => (now === from ? to : now));
    if (trial && from in trial.view.state.kept) {
      const value = trial.view.state.kept[from];
      free(trial.effectId, from);
      keep(trial.effectId, to, value);
    }
  };
  const relabel = (param: Loose, next: string) => {
    const key = followKey({ used: used(param.key), key: param.key, base: 'vhod', before: param.label ?? '', after: next, taken: keys });
    if (key !== param.key) moved(param.key, key);
    onEdit(draft => {
      const target = draft.params?.find(p => p.key === param.key) as Loose | undefined;
      if (!target) return;
      target.key = key;
      target.label = next;
    });
  };
  const rekey = (param: Loose, next: string) => {
    moved(param.key, next);
    change(param.key, target => { target.key = next; });
  };
  const dropKept = (key: string) => { if (trial) free(trial.effectId, key); };
  const drop = (key: string) => {
    dropKept(key);
    setPop(null);
    setDialog(null);
    onEdit(draft => {
      draft.params = (draft.params ?? []).filter(p => p.key !== key);
      if (!draft.params.length) delete draft.params;
    });
  };

  const popped = pop ? params.find(p => p.key === pop.key) : undefined;
  const dialogged = dialog ? params.find(p => p.key === dialog) : undefined;

  const trialCell = (param: Loose) => {
    if (!trial) return null;
    const { view, effectId } = trial;
    const input = view.plan.inputs.find(one => one.key === param.key);
    if (!input) {
      if (String(param.kind) !== 'sheet') return <span className="faint">—</span>;
      const side = sheetSide(params, param);
      return <span className="param-row__sheet">{te('trial.sheet', { name: MANNEQUINS[side]!.name })}</span>;
    }
    const value = view.values[param.key];
    return (
      <TrialChip
        effectId={effectId} k={param.key} name={param.label ?? param.key} kind={input.kind}
        {...(input.options ? { options: input.options } : {})}
        value={value} text={valueText(input, value)} kept={param.key in view.state.kept}
      />
    );
  };

  return (
    <Card className={`params-card${showTrial ? ' params-card--trial' : ''}`}>
      <CardHead title={t('card.title')} sub={t('card.sub')} actions={<Button size="sm" variant="ghost" onClick={addParam}>{t('add.first')}</Button>} />
      {params.length === 0 ? (
        <div className="inline inline--tight">
          <span className="faint">{t('empty')}</span>
        </div>
      ) : (
        <div className="param-table" role="table" aria-label={t('card.title')}>
          <div className="param-head" role="row" aria-hidden>
            <span>{t('table.head.input')}</span>
            <span>{t('table.head.kind')}</span>
            <span>{t('table.head.missing')}</span>
            <span>{t('table.head.readers')}</span>
            {showTrial ? <span className="param-head__trial">{te('trial.column')}</span> : null}
          </div>
          {params.map((param, at) => {
            const readers = readersOf(effect, param.key, system);
            const open = pop?.key === param.key || dialog === param.key;
            return (
              <div key={at} className={`param-item${open ? ' param-item--open' : ''}`} role="row" data-param={param.key}>
                <div
                  className={`param-line param-row${drag.mark(param.key)}`}
                  onClick={event => { setAnchor(event.currentTarget); setPop({ key: param.key }); }}
                  {...(params.length > 1 ? drag.props(param.key) : {})}
                >
                  <button type="button" className="param-line__sum" aria-expanded={open}>
                    <span className="param-line__name">{param.label || param.key}</span>
                  </button>
                  <span className="param-row__kind">{kindShort(param, system, effect)}</span>
                  <span><span className={`param-pill param-pill--${missingTone(param)}`}>{missingWord(param, system)}</span></span>
                  <span className="param-row__readers">
                    {readers.length ? readers.join(", ") : <span className="faint">—</span>}
                  </span>
                  {showTrial ? <span className="param-row__trial">{trialCell(param)}</span> : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {popped ? (
        <Popover
          anchor={anchor}
          open
          onClose={() => setPop(null)}
          title={t('pop.title', { name: popped.label || popped.key, n: params.indexOf(popped) + 1, total: params.length })}
          sub={summaryOf(popped, system, effect)}
        >
          <SettingRow label={t('field.kind')}>
            <KindSelect param={popped} keys={keys} system={system} change={fn => change(popped.key, fn)} onKind={() => dropKept(popped.key)} />
          </SettingRow>
          {String(popped.kind ?? 'number') === 'number' ? (
            <SettingRow label={t('bounds.label')}>
              <BoundsPair param={popped} change={fn => change(popped.key, fn)} />
            </SettingRow>
          ) : null}
          <SettingRow label={t('missing.label')}>
            <MissingSelect param={popped} system={system} change={fn => change(popped.key, fn)} />
          </SettingRow>
          <div className="param-pop__foot">
            <DangerButton onConfirm={() => drop(popped.key)}>{t('pop.drop')}</DangerButton>
            <span className="spacer" />
            <Button variant="quiet" onClick={() => { setDialog(popped.key); setPop(null); }}>{ui('dialog.allSettings')}</Button>
            <Button variant="primary" onClick={() => setPop(null)}>{ui('dialog.done')}</Button>
          </div>
        </Popover>
      ) : null}

      {dialogged ? (
        <ParamDialog
          open
          param={dialogged} index={params.indexOf(dialogged)} total={params.length} keys={keys} system={system} effect={effect}
          locked={used(dialogged.key)} trial={trial} readers={readersOf(effect, dialogged.key, system)}
          change={fn => change(dialogged.key, fn)}
          onLabel={next => relabel(dialogged, next)} onKey={next => rekey(dialogged, next)} onMain={on => setMain(dialogged.key, on)} onKind={() => dropKept(dialogged.key)}
          onDrop={() => drop(dialogged.key)} onClose={() => setDialog(null)}
        />
      ) : null}
    </Card>
  );
}
