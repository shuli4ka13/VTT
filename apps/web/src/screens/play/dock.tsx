import { aimOf, asksOf, availableActions, expectAction, claimWords } from '@vtt/engine';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import type { LogEntry, RoomState, Sheet, System } from '@vtt/schema';
import { tableSocket } from '../../api/socket.ts';
import { useRoom } from '../../store/room.ts';
import { actingRules, secretNow } from '../../engine/rules.ts';
import { useSession } from '../../store/session.ts';
import { Badges } from '../../ui/badges.tsx';
import { SheetDrawer } from '../../ui/sheet-drawer.tsx';
import { Button, Card, CardHead, Chip, Empty, Fold, Verdict } from '../../ui/primitives.tsx';
import { ActionForm } from './action-form.tsx';
import type { ActionRequest } from './action-form.tsx';
import { claimsOf, ClaimWordsRow, listActions, unpaidWhy, isBlind, forecastFor } from './action-kit.tsx';
import { groupActions } from './action-groups.ts';
import type { DockAction, GroupKey } from './action-groups.ts';
import { ResultBody, ResultCard } from './result-card.tsx';
import { useT } from '../../i18n/play.ts';

type FormProps = ComponentProps<typeof ActionForm>;

export interface DockProps {
  room: RoomState;
  narrow: boolean;
  sender: Sheet | null;
  targets: Sheet[];
  to: string[];
  repeating: boolean;
  mine: string[];
  theirs: string[];
  setMine: (words: string[]) => void;
  setTheirs: (words: string[]) => void;
  onDrop: (index: number) => void;
  refused: string | null;
  onError: (message: string | null) => void;
  onClear: () => void;
  onSelf: () => void;
  onSent: (fromId: string) => void;
  action: string | null;
  setAction: (id: string | null) => void;
  more: boolean;
  setMore: (on: boolean) => void;
  result: LogEntry | null;
  onCloseResult: () => void;
}

export function Dock(props: DockProps) {
  const { room, narrow, sender, targets, to, repeating, mine, theirs, setMine, setTheirs, onDrop, refused, onError, onClear, onSelf, onSent, action: selected, setAction: setSelected, more, setMore, result, onCloseResult } = props;
  const t = useT('play');
  const system = room.system as System;
  const said = useRef<HTMLDivElement>(null);
  useEffect(() => { if (refused) said.current?.scrollIntoView?.({ block: 'nearest' }); }, [refused]);
  const aimed = JSON.stringify(to);
  const myId = useSession(s => s.userId);
  const leading = room.members.some(m => m.userId === myId && m.role === 'gm');
  const blind = useMemo(() => isBlind(system, leading), [leading, system]);
  const unpaid = useMemo(() => {
    const out = new Map<string, string>();
    if (!sender || blind) return out;
    for (const action of listActions(room, sender)) {
      const why = unpaidWhy(room, sender.id, action.manual ? [] : JSON.parse(aimed) as string[], action.id);
      if (why) out.set(action.id, why);
    }
    return out;
  }, [room, sender, aimed, blind]);
  const secret = secretNow(room, useRoom(s => s.secret)) && leading;
  const setSecret = useRoom(s => s.setSecret);
  const claimable = claimWords(system);
  const wordOf = (key: string) => claimable.find(([one]) => one === key)?.[1] ?? key;
  const flip = (list: string[], key: string) => (list.includes(key) ? list.filter(k => k !== key) : [...list, key]);

  const [groupKey, setGroupKey] = useState<GroupKey | null>(null);
  const [docked, setDocked] = useState(false);

  const listed = useMemo<{ list: DockAction[]; failed: string | null }>(() => {
    if (!sender) return { list: [], failed: null };
    try { return { list: availableActions(sender, { system, compendium: room.compendium }), failed: null }; } catch (err) { return { list: [], failed: (err as Error).message }; }
  }, [room.compendium, sender, system]);
  const available = listed.list;
  const groups = useMemo(() => groupActions(system, available), [system, available]);
  const group = groups.find(one => one.key === groupKey) ?? groups[0];
  const sel = selected ? available.find(action => action.id === selected) ?? null : null;

  const rules = actingRules(room);
  const strict = rules.payment === 'strict';
  const note = leading ? null : t(rules.payment === 'trust' ? 'table.actions.payTrust' : 'table.actions.payAsk');

  const formFor = (action: DockAction, extra: Partial<FormProps> = {}) => {
    const from = sender!;
    return (
      <ActionForm
        key={`${from.id}|${action.id}`}
        system={system}
        compendium={room.compendium}
        actor={from}
        targets={targets}
        places={room.places}
        picked={to.length}
        {...(action.manual ? { manual: true } : {
          aim: (request: ActionRequest) => aimOf(
            { system, compendium: room.compendium, clock: room.clock ?? null, sheets: room.sheets },
            { actionId: request.actionId, fromId: from.id, toIds: [], ...(request.inputs ? { inputs: request.inputs } : {}) }),
          forecast: (request: ActionRequest) => forecastFor(room, leading, {
            actionId: request.actionId, fromId: from.id, toIds: to,
            ...(request.inputs ? { inputs: request.inputs } : {}),
            ...claimsOf(from.id, targets, mine, theirs),
          }),
        })}
        actionId={action.id}
        label={action.label}
        disabled={Boolean(room.pending)}
        blocked={strict ? unpaid.get(action.id) ?? null : null}
        soft={strict ? null : unpaid.get(action.id) ?? null}
        strict={strict}
        note={note}
        canWaive={leading}
        refuse={request => (blind ? null : unpaidWhy(room, from.id, action.manual ? [] : to, request.actionId, request.inputs))}
        expect={request => {
          if (blind) return null;
          const found = expectAction(
            { system: room.system as never, compendium: room.compendium as never, clock: room.clock ?? null },
            room.sheets as never,
            {
              actionId: request.actionId, fromId: from.id, toIds: to,
              ...(request.inputs ? { inputs: request.inputs } : {}),
              ...claimsOf(from.id, targets, mine, theirs),
            });
          return found.trouble ? t('table.actions.wontWork', { why: found.trouble }) : found.lines.join('\n');
        }}
        onAct={request => {
          onError(null);
          onSent(from.id);
          tableSocket.act({
            roomId: room.id, actionId: request.actionId,
            fromId: from.id, toIds: action.manual ? [] : to,
            ...(request.waive ? { waive: true } : {}),
            ...(request.inputs ? { inputs: request.inputs } : {}),
            ...claimsOf(from.id, targets, mine, theirs),
            ...(secret ? { hidden: true } : {}),
          });
          setMine([]);
          setTheirs([]);
          setSelected(null);
          setMore(false);
          setDocked(false);
        }}
        {...extra}
      />
    );
  };

  const claimRows = sender && claimable.length ? (
    <div className="stack stack--tight">
      <ClaimWordsRow label={t('table.actions.rollsOf', { name: sender.name })} words={claimable} picked={mine} onToggle={key => setMine(flip(mine, key))} />
      {targets.length ? <ClaimWordsRow label={t('table.actions.rollsTargets')} words={claimable} picked={theirs} onToggle={key => setTheirs(flip(theirs, key))} /> : null}
    </div>
  ) : null;

  const claimFold = sender && claimRows ? (
    <Fold
      title={t('table.actions.edits')}
      summary={[...mine, ...theirs].length
        ? [...mine.map(k => `${sender.name}: ${wordOf(k)}`), ...theirs.map(k => t('table.actions.theirs', { word: wordOf(k) }))].join(', ')
        : t('table.actions.nothingClaimed')}
    >
      {claimRows}
    </Fold>
  ) : null;

  const secretRow = leading ? (
    <div className="inline inline--tight">
      <Chip active={secret} onClick={() => setSecret(!secret)}>{t('table.actions.secret')}</Chip>
      <span className="faint">{secret ? t('table.actions.secretOn') : t('table.actions.secretOff')}</span>
    </div>
  ) : null;

  const groupItems = groups.map(one => ({ key: one.key, label: t(`table.dock.group.${one.key}`) }));
  const withGroups = (body: ReactNode) => (groups.length > 1 && group
    ? <Badges items={groupItems} value={group.key} onChange={setGroupKey} label={t('table.dock.label')} still>{body}</Badges>
    : <>{body}</>);

  const targetChips = (removable: boolean) => (
    <span className="inline inline--tight aim-chips">{to.map((id, index) => {
      const name = room.sheets.find(sheet => sheet.id === id)?.name ?? id;
      return removable
        ? <Chip key={`${id}|${index}`} onRemove={() => onDrop(index)}>{t('table.actions.at', { name })}</Chip>
        : <Chip key={id}>{t('table.actions.at', { name })}</Chip>;
    })}</span>
  );

  if (narrow) {
    const asked = sel && !sel.manual ? (() => { try { return asksOf(sel.id, { system, compendium: room.compendium }).length > 0; } catch { return false; } })() : false;
    const max = sel && !sel.manual && sender ? (() => {
      try {
        return aimOf(
          { system, compendium: room.compendium, clock: room.clock ?? null, sheets: room.sheets },
          { actionId: sel.id, fromId: sender.id, toIds: [] }).count;
      } catch { return null; }
    })() : null;
    const left = max === null ? null : max - to.length;
    const why = sel ? unpaid.get(sel.id) ?? null : null;
    const over = left !== null && left < 0;
    const hint = over ? t('table.dock.tooMany', { n: -left! }) : why ?? (left === null ? '' : left > 0 ? t('table.dock.pickTarget', { n: left }) : t('table.dock.aimed'));
    return (
      <div className="dock dock--narrow">
        {refused ? <div ref={said}><Verdict tone="bad">{refused}</Verdict></div> : null}
        <div className="dock__row">
          {sender ? (
            <>
              <span className="dock__who">{sender.name}</span>
              <span className="faint" aria-hidden="true">{t('table.dock.to')}</span>
              {targets.length ? targetChips(true) : <span className="faint">{t('table.dock.nobody')}</span>}
            </>
          ) : <span className="faint">{t('table.dock.noActor')}</span>}
          <Button size="sm" variant="primary" disabled={!sender} onClick={() => setDocked(true)}>{t('table.dock.open')}</Button>
        </div>
        {sel && sender ? (
          <div className="dock__pick">
            <div className="dock__line">
              <span className="dock__name">{sel.label}</span>
              {hint ? <span className={over ? 'aim-count--over' : 'faint'}>{hint}</span> : null}
            </div>
            <div className="inline inline--tight">
              {formFor(sel, {
                label: t('table.dock.apply'),
                heading: sel.label,
                quiet: true,
                open: more,
                onOpen: setMore,
                wrap: (body, close) => (
                  <SheetDrawer slot="form" open onClose={close} title={sel.label}>{claimFold}{body}</SheetDrawer>
                ),
              })}
              {!asked && claimable.length ? <Button size="sm" variant="ghost" onClick={() => setMore(true)}>{t('table.dock.more')}</Button> : null}
              <Button size="sm" variant="ghost" ariaLabel={t('table.dock.unselect')} onClick={() => { setSelected(null); setMore(false); setDocked(false); }}>×</Button>
            </div>
            {!asked ? (
              <SheetDrawer slot="form" open={more} onClose={() => setMore(false)} title={sel.label}>{claimRows}</SheetDrawer>
            ) : null}
          </div>
        ) : null}
        <SheetDrawer slot="form" open={docked && Boolean(sender)} onClose={() => setDocked(false)} title={t('table.dock.label')}>
          <div className="inline inline--tight">
            {sender && targets.some(sheet => sheet.id === sender.id) ? null : <Button size="sm" variant="ghost" onClick={onSelf}>{t('table.actions.self')}</Button>}
            <Button size="sm" variant="ghost" onClick={onClear}>{t('table.actions.clear')}</Button>
          </div>
          {secretRow}
          {available.length === 0 ? (listed.failed ? <Verdict tone="bad">{listed.failed}</Verdict> : <span className="faint">{t('table.actions.none')}</span>) : withGroups(
            <div className="actions dock__grid">
              {(group?.actions ?? []).map(action => (
                <Button
                  key={action.id}
                  variant={unpaid.has(action.id) ? 'ghost' : 'primary'}
                  onClick={() => { setSelected(action.id); setMore(false); setDocked(false); }}
                >
                  {action.label}
                </Button>
              ))}
            </div>,
          )}
        </SheetDrawer>
        <SheetDrawer slot="result" open={Boolean(result)} onClose={onCloseResult} tapClose title={t('sheet.solo.resultTitle')}>
          {result ? <ResultBody entry={result} /> : null}
        </SheetDrawer>
      </div>
    );
  }

  const resultCard = result ? <ResultCard entry={result} onClose={onCloseResult} /> : null;
  if (!sender) {
    return <>{resultCard}<Empty title={t('table.actions.who')} hint={t('table.actions.whoHint')} /></>;
  }

  const reasons = [...new Set((group?.actions ?? []).flatMap(action => unpaid.get(action.id) ?? []))].map(reason => ({
    reason,
    names: (group?.actions ?? []).filter(action => unpaid.get(action.id) === reason).map(action => action.label).join(', '),
  }));
  return (
    <>
      {resultCard}
      <Card className="dock-card">
        <CardHead
          title={t('table.actions.acts', { name: sender.name })}
          badge={targets.length ? targetChips(repeating) : <span className="faint">{t('table.actions.noTargets')}</span>}
          actions={<>
            {targets.some(sheet => sheet.id === sender.id) ? null : <Button size="sm" variant="ghost" onClick={onSelf}>{t('table.actions.self')}</Button>}
            <Button size="sm" variant="ghost" onClick={onClear}>{t('table.actions.clear')}</Button>
          </>}
        />
        {claimable.length && available.length ? (
          claimFold
        ) : null}
        {secretRow}
        {refused ? <div ref={said}><Verdict tone="bad">{refused}</Verdict></div> : null}
        {available.length === 0
          ? (listed.failed ? <Verdict tone="bad">{listed.failed}</Verdict> : <span className="faint">{t('table.actions.none')}</span>)
          : (
            <>
              {withGroups(<div className="inline inline--tight actions">{(group?.actions ?? []).map(action => formFor(action))}</div>)}
              {reasons.map(({ reason, names }) => (
                <div key={reason} className="actions-off">
                  <span className="faint">{names}</span>
                  <span className="faint">{reason}</span>
                  {!strict && note ? <span className="faint">{note}</span> : null}
                </div>
              ))}
            </>
          )}
      </Card>
    </>
  );
}
