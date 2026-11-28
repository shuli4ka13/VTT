import { useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import type { System } from '@vtt/schema';
import { SAMPLE_SYSTEMS, PIECES, bringPiece, dropPlan, pieceStates, restorePart, returnPiece, takePiece } from '@vtt/engine/samples';
import type { PieceState } from '@vtt/engine/samples';
import type { Part } from '@vtt/engine';
import { useWorld } from '../../store/world.ts';
import { bring } from '../../store/fresh.ts';
import { Button, DangerButton, Drawer, Fold } from '../../ui/primitives.tsx';
import { useT } from '../../i18n/author.ts';
import { PART_ORDER, partLabel, partWord } from './part-label.ts';
import { whereLabel } from './problems.ts';

const labelOfPiece = (id: string): string => PIECES.find(piece => piece.id === id)?.label ?? id;

const donorName = (id: string): string => SAMPLE_SYSTEMS.find(system => system.id === id)?.name ?? id;

function Listed({ system, parts }: { system: System; parts: Part[] }): ReactElement {
  return (
    <>
      {PART_ORDER.map(kind => {
        const of = parts.filter(part => part.kind === kind);
        if (!of.length) return null;
        return (
          <div key={kind} className="fresh__row">
            <span className="faint">{partWord(kind)}:</span> {of.map(part => partLabel(system, part)).join(', ')}
          </div>
        );
      })}
    </>
  );
}

function Plan({ id, onDone }: { id: string; onDone: () => void }): ReactElement {
  const t = useT('records');
  const system = useWorld(s => s.system);
  const compendium = useWorld(s => s.compendium);
  const plan = useMemo(() => dropPlan(system, id, compendium), [system, id, compendium]);
  const needed = plan.kept.filter(one => one.why === 'needed');
  const changed = plan.kept.filter(one => one.why === 'changed');
  const byPiece = [...new Set(needed.map(one => one.by ?? ''))];
  const nothing = !plan.removed.length && !plan.breaks.length;
  const said = (text: string): string => plan.removed.reduce((out, part) => out.replaceAll(`«${part.key}»`, `«${partLabel(system, part)}»`), text);

  return (
    <div className="stack stack--tight">
      {nothing ? <p className="faint">{t('core.plan.nothingToRemove')}</p> : null}
      {plan.removed.length ? (
        <div className="stack stack--tight">
          <span className="field__label">{t('core.plan.goes')}</span>
          <Listed system={system} parts={plan.removed} />
        </div>
      ) : null}
      {plan.kept.length ? (
        <div className="stack stack--tight">
          <span className="field__label">{t('core.plan.stays')}</span>
          {byPiece.map(by => (
            <div key={by}>
              <span className="faint">{t('core.plan.needed', { name: labelOfPiece(by) })}</span>
              <Listed system={plan.system} parts={needed.filter(one => (one.by ?? '') === by).map(one => one.part)} />
            </div>
          ))}
          {changed.length ? (
            <div>
              <span className="faint">{t('core.plan.changed')}</span>
              <Listed system={plan.system} parts={changed.map(one => one.part)} />
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="stack stack--tight">
        {plan.breaks.length ? (
          <>
            <span className="field__label">{t('core.plan.breaks')}</span>
            {plan.breaks.map((problem, at) => (
              <div key={at} className="fresh__row">
                {said(problem.text)} <span className="faint">{whereLabel(problem.where, plan.system)}</span>
              </div>
            ))}
          </>
        ) : <span className="faint">{t('core.plan.safe')}</span>}
        {plan.removed.some(part => part.kind === 'recordKind') ? <span className="faint">{t('core.plan.books')}</span> : null}
      </div>
      <div className="inline inline--tight">
        <DangerButton size="sm" onConfirm={() => { useWorld.setState({ system: plan.system }); onDone(); }}>{t('core.plan.confirm')}</DangerButton>
        <Button size="sm" variant="ghost" onClick={onDone}>{t('core.plan.cancel')}</Button>
      </div>
    </div>
  );
}

function Row({ state, planned, onPlan }: { state: PieceState; planned: boolean; onPlan: (id: string | null) => void }): ReactElement {
  const t = useT('records');
  const system = useWorld(s => s.system);
  const { piece, status, changed, missing } = state;
  const put = (next: System): void => { useWorld.setState({ system: next }); };
  const word = status === 'none' ? '' : t(`core.status.${status}`);

  return (
    <div className="stack stack--tight core-set__row" data-piece={piece.id}>
      <div className="fresh__head">
        <span className="stack stack--tight">
          <b>◆ {piece.label}</b>
          <span className="faint">{piece.hint}</span>
        </span>
        <span className="inline inline--tight core-set__acts">
          {word ? <span className="faint">{word}</span> : null}
          {status === 'on' || status === 'changed'
            ? <Button size="sm" variant="ghost" onClick={() => onPlan(planned ? null : piece.id)}>{t('core.act.drop')}</Button> : null}
          {status === 'off' ? <Button size="sm" variant="ghost" onClick={() => put(returnPiece(system, piece.id))}>{t('core.act.return')}</Button> : null}
          {status === 'none'
            ? <Button size="sm" variant="ghost" onClick={() => {
              const taken = takePiece(system, piece);
              if (bringPiece(system, piece).added.length) bring(`«${piece.label}»`, current => ({ ...bringPiece(current, piece), system: taken }));
              else put(taken);
            }}>{t('core.act.take')}</Button> : null}
        </span>
      </div>
      {changed.length ? (
        <div className="stack stack--tight">
          <span className="faint">{t('core.changedBy')}</span>
          {changed.map(part => (
            <div key={`${part.kind}:${part.key}`} className="fresh__head">
              <span><span className="faint">{partWord(part.kind)}:</span> {partLabel(system, part)}</span>
              <DangerButton size="sm" onConfirm={() => put(restorePart(system, piece.id, part))}>{t('core.act.restore')}</DangerButton>
            </div>
          ))}
        </div>
      ) : null}
      {missing.length && status !== 'off' ? (
        <div className="fresh__head">
          <span><span className="faint">{t('core.missingBy')}</span> {missing.map(part => partLabel(system, part)).join(', ')}</span>
          <Button size="sm" variant="ghost" onClick={() => put(returnPiece(system, piece.id))}>{t('core.act.restoreMissing')}</Button>
        </div>
      ) : null}
      {planned ? <Plan id={piece.id} onDone={() => onPlan(null)} /> : null}
    </div>
  );
}

export function CoreSet({ open, onClose }: { open: boolean; onClose: () => void }): ReactElement {
  const t = useT('records');
  const system = useWorld(s => s.system);
  const compendium = useWorld(s => s.compendium);
  const [planned, setPlanned] = useState<string | null>(null);
  const states = useMemo(() => pieceStates(system, compendium), [system, compendium]);
  const taken = states.filter(state => state.status !== 'none');
  const left = states.filter(state => state.status === 'none');
  const donors = [...new Set(left.map(state => state.piece.donor))];

  return (
    <Drawer
      open={open}
      title={t('core.title', { name: system.name ?? '' })}
      sub={t('core.sub')}
      onClose={onClose}
      footer={<Button variant="primary" onClick={onClose}>{t('core.done')}</Button>}
    >
      <div className="stack">
        <p className="faint">{t('core.note')}</p>
        <div className="stack stack--tight">
          {taken.map(state => <Row key={state.piece.id} state={state} planned={planned === state.piece.id} onPlan={setPlanned} />)}
        </div>
        {left.length ? (
          <Fold title={t('core.notTaken')} count={left.length}>
            <div className="stack">
              {donors.map(donor => (
                <div key={donor} className="stack stack--tight">
                  <span className="field__label">{donorName(donor)}</span>
                  {left.filter(state => state.piece.donor === donor).map(state => (
                    <Row key={state.piece.id} state={state} planned={false} onPlan={setPlanned} />
                  ))}
                </div>
              ))}
            </div>
          </Fold>
        ) : null}
      </div>
    </Drawer>
  );
}

export function CoreSetButton(): ReactElement {
  const t = useT('records');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>{t('core.open')}</Button>
      <CoreSet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
