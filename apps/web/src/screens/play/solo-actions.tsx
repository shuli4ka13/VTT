import { aimOf, expectAction, claimWords } from '@vtt/engine';
import { useMemo, useState } from 'react';
import type { RoomState, Sheet, System, LogEntry } from '@vtt/schema';
import { useRoom } from '../../store/room.ts';
import { tableSocket } from '../../api/socket.ts';
import { Card, CardHead, Button, Chip, Verdict } from '../../ui/primitives.tsx';
import { ActionForm } from './action-form.tsx';
import type { ActionRequest } from './action-form.tsx';
import { Prompt } from './prompt.tsx';
import { QUESTION_ID } from './pending-bar.tsx';
import { NOBODY, claimsOf, ClaimWordsRow, listActions, unpaidWhy, isBlind } from './action-kit.tsx';
import { useT } from '../../i18n/play.ts';
import { UpgradeNote } from './upgrade.tsx';
import './solo.css';

type Aim = 'nobody' | 'self';

const resultOf = (entry: LogEntry): { head: string; outcome: string | null; rest: string[] } => {
  const lines = entry.lines?.length ? entry.lines : null;
  if (!lines) return { head: entry.text, outcome: null, rest: [] };
  const tail = lines.slice(1);
  return { head: lines[0]!, outcome: tail.at(-1) ?? null, rest: tail.slice(0, -1) };
};

export function SoloTop({ room }: { room: RoomState }) {
  const t = useT('play');
  const setError = useRoom(s => s.setError);
  const log = useRoom(s => s.log);
  const sentAt = useRoom(s => s.sentAt);
  const markSent = useRoom(s => s.markSent);
  const fresh = !room.pending && sentAt !== null && log.length > sentAt ? log.slice(sentAt) : [];
  const entry = [...fresh].reverse().find(one => one.lines?.length) ?? fresh.at(-1);
  const shown = entry ? resultOf(entry) : null;
  return (
    <>
      <UpgradeNote room={room} solo />
      {room.pending ? <div id={QUESTION_ID}><Prompt room={room} onError={setError} /></div> : null}
      {shown ? (
        <Card className="result">
          <CardHead title={t('sheet.solo.resultTitle')} actions={<Button size="sm" variant="ghost" onClick={() => markSent(null)}>{t('sheet.solo.resultClose')}</Button>} />
          <div className="result__head">{shown.head}</div>
          {shown.rest.map((line, i) => <div key={i} className="result__line">{line}</div>)}
          {shown.outcome ? <div className="result__outcome">{shown.outcome}</div> : null}
        </Card>
      ) : null}
    </>
  );
}

export function SoloActions({ room, sheet }: { room: RoomState; sheet: Sheet }) {
  const t = useT('play');
  const error = useRoom(s => s.error);
  const setError = useRoom(s => s.setError);
  const [open, setOpen] = useState<string | null>(null);
  const [aim, setAim] = useState<Aim>('nobody');
  const [mine, setMine] = useState<string[]>([]);
  const [acted, setActed] = useState(false);
  const system = room.system as System;
  const available = useMemo(() => listActions(room, sheet), [room, sheet]);
  const blind = isBlind(system, false);
  const claimable = useMemo(() => claimWords(system), [system]);
  const toOf = (manual: boolean): string[] => (manual ? [] : aim === 'self' ? [sheet.id] : [NOBODY]);
  const why = (id: string, manual: boolean): string | null => (blind ? null : unpaidWhy(room, sheet.id, toOf(manual), id));
  const flip = (key: string) => setMine(list => (list.includes(key) ? list.filter(one => one !== key) : [...list, key]));
  const name = sheet.name ?? sheet.id;

  if (available.length === 0) return <span className="faint">{t('sheet.nothingToApply')}</span>;

  return (
    <div className="solo-actions">
      {error && acted ? <Verdict tone="bad">{error}</Verdict> : null}
      {available.map(action => {
        const manual = Boolean(action.manual);
        const lack = why(action.id, manual);
        const opened = open === action.id;
        const targets = manual ? [] : aim === 'self' ? [{ id: sheet.id, name }] : [{ id: NOBODY, name: t('sheet.solo.nobody') }];
        return (
          <div key={action.id} className={`solo-action${opened ? ' solo-action--open' : ''}`}>
            <Button variant={opened ? 'primary' : lack ? 'ghost' : undefined} onClick={() => setOpen(opened ? null : action.id)}>{action.label}</Button>
            {lack ? <span className="faint solo-action__why">{lack}</span> : null}
            {opened ? (
              <div className="stack stack--tight solo-action__body">
                {manual ? null : (
                  <div className="inline inline--tight solo-aim" role="group" aria-label={t('sheet.solo.aim')}>
                    <Chip active={aim === 'nobody'} onClick={() => setAim('nobody')}>{t('sheet.solo.nobody')}</Chip>
                    <Chip active={aim === 'self'} onClick={() => setAim('self')}>{t('sheet.solo.self')}</Chip>
                  </div>
                )}
                {claimable.length ? (
                  <ClaimWordsRow
                    label={t('table.actions.rollsOf', { name })}
                    words={claimable} picked={mine} onToggle={flip}
                  />
                ) : null}
                <div className="inline inline--tight solo-go">
                  <ActionForm
                    key={`${action.id}|${aim}`}
                    system={system}
                    compendium={room.compendium}
                    actor={sheet}
                    targets={targets}
                    picked={manual || aim === 'nobody' ? 0 : 1}
                    {...(manual ? { manual: true } : {
                      aim: (request: ActionRequest) => aimOf(
                        { system, compendium: room.compendium, clock: room.clock ?? null, sheets: room.sheets },
                        { actionId: request.actionId, fromId: sheet.id, toIds: [], ...(request.inputs ? { inputs: request.inputs } : {}) }),
                    })}
                    actionId={action.id}
                    label={t('sheet.solo.go')}
                    disabled={Boolean(room.pending)}
                    soft={lack}
                    note={t('sheet.solo.payTrust')}
                    refuse={request => (blind ? null : unpaidWhy(room, sheet.id, toOf(manual), request.actionId, request.inputs))}
                    expect={request => {
                      if (blind) return null;
                      const found = expectAction(
                        { system: room.system as never, compendium: room.compendium as never, clock: room.clock ?? null },
                        room.sheets as never,
                        { actionId: request.actionId, fromId: sheet.id, toIds: toOf(manual), ...(request.inputs ? { inputs: request.inputs } : {}), ...claimsOf(sheet.id, [], mine, []) });
                      return found.trouble ? t('table.actions.wontWork', { why: found.trouble }) : found.lines.join('\n');
                    }}
                    onAct={request => {
                      setError(null);
                      setActed(true);
                      useRoom.getState().markSent(useRoom.getState().log.length);
                      tableSocket.act({
                        roomId: room.id, actionId: request.actionId,
                        fromId: sheet.id, toIds: toOf(manual),
                        ...(request.inputs ? { inputs: request.inputs } : {}),
                        ...claimsOf(sheet.id, [], mine, []),
                      });
                      setMine([]);
                      setOpen(null);
                    }}
                  />
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
