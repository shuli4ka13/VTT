import { useEffect, useState } from 'react';
import { makeable, sheetKinds } from '@vtt/engine';
import type { RoomState, System } from '@vtt/schema';
import { tableSocket } from '../../api/socket.ts';
import { mayMake } from '../../engine/rights.ts';
import { useRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { useT } from '../../i18n/play.ts';
import { Button, Input, Segmented, Select, Verdict } from '../../ui/primitives.tsx';
import { SheetDrawer } from '../../ui/sheet-drawer.tsx';
import { useNarrow } from '../../ui/narrow.ts';
import { SIDES } from './scene-cast.ts';
import { useAim } from './aim.tsx';
import type { NewSide } from './aim.tsx';

export function freeName(base: string, taken: readonly (string | undefined)[]): string {
  const used = new Set(taken);
  let at = 1;
  while (used.has(`${base} ${at}`)) at += 1;
  return `${base} ${at}`;
}

export function makeChoices(room: RoomState, me: string): string[] {
  const system = room.system as System;
  const gm = room.members.some(member => member.userId === me && member.role === 'gm');
  const kinds = sheetKinds(system);
  const keys = makeable(system, gm).map(([key]) => key);
  const choices = !kinds.length || gm ? [...keys, ''] : keys;
  return choices.filter(of => mayMake(room, me, of || null));
}

export function NewSheet({ room, kind, label, ariaLabel, inline }: { room: RoomState; kind?: string; label: string; ariaLabel?: string; inline?: boolean }) {
  const t = useT('play');
  const narrow = useNarrow();
  const me = useSession(s => s.userId);
  const [open, setOpen] = useState(false);
  const choices = makeChoices(room, me);
  const mine = room.members.find(member => member.userId === me);
  if (room.solo || choices.length === 0 || (mine?.role !== 'gm' && mine?.sheetId)) return null;
  const close = () => setOpen(false);
  const trigger = <Button size="sm" variant="ghost" ariaLabel={ariaLabel} onClick={() => setOpen(true)}>{label}</Button>;
  const button = inline ? <span className="new-sheet__plus">{trigger}</span> : <div>{trigger}</div>;
  if (!open) return button;
  const form = <Form room={room} me={me} choices={choices} start={kind} onDone={close} closeOnCreate={narrow} />;
  if (narrow) {
    return (
      <>
        {button}
        <SheetDrawer slot="make" open onClose={close} title={t('table.newSheet.title')}>{form}</SheetDrawer>
      </>
    );
  }
  return form;
}

function Form({ room, me, choices, start, onDone, closeOnCreate }: {
  room: RoomState;
  me: string;
  choices: string[];
  start: string | undefined;
  onDone: () => void;
  closeOnCreate: boolean;
}) {
  const t = useT('play');
  const aim = useAim(room.id);
  const system = room.system as System;
  const gm = room.members.some(member => member.userId === me && member.role === 'gm');
  const kinds = sheetKinds(system);
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const waiting = useRoom(s => s.expected !== null);
  const error = useRoom(s => s.error);
  useEffect(() => {
    if (!tried || waiting || error) return;
    setTyped(null);
    setTried(false);
    if (closeOnCreate) onDone();
  }, [tried, waiting, error, closeOnCreate, onDone]);
  const of = picked !== null && choices.includes(picked) ? picked : start !== undefined && choices.includes(start) ? start : choices[0] ?? '';
  const kindLabel = (key: string): string => (key ? system.sheets?.[key]?.label : undefined) || t('table.newSheet.word');
  const name = typed ?? freeName(kindLabel(of), room.sheets.map(sheet => sheet.name));
  const withSides = gm && Boolean(room.scene);
  const create = () => {
    const trimmed = name.trim();
    if (!trimmed || waiting) return;
    useRoom.getState().setError(null);
    const as = withSides && aim.newSide !== 'reserve' ? aim.newSide : undefined;
    useRoom.getState().expectSheet(trimmed, of || undefined);
    tableSocket.createSheet(room.id, trimmed, of || undefined, as);
    setTyped(typed ?? trimmed);
    setTried(true);
  };
  const sideWords: [NewSide, string][] = [...SIDES.map(side => [side, t(`scene.side.${side}`)] as [NewSide, string]), ['reserve', t('table.newSheet.reserve')]];
  return (
    <div className={closeOnCreate ? 'new-sheet' : 'new-sheet new-sheet--card'}>
      {closeOnCreate ? null : (
        <div className="new-sheet__head">
          <h3 className="new-sheet__title">{t('table.newSheet.title')}</h3>
          <p className="new-sheet__sub">{t('table.newSheet.sub')}</p>
        </div>
      )}
      <div className="new-sheet__row">
        <span className="new-sheet__label">{t('table.newSheet.nameLabel')}</span>
        <Input value={name} onChange={setTyped} placeholder={t('table.newSheet.name')} autoFocus onFocus={e => e.target.select()}
          onKeyDown={e => { if (e.key === 'Enter') create(); if (e.key === 'Escape') onDone(); }} />
      </div>
      {kinds.length && choices.length > 1 ? (
        <div className="new-sheet__row">
          <span className="new-sheet__label">{t('table.newSheet.kindLabel')}</span>
          <Select
            value={of}
            label={t('table.newSheet.kind')}
            options={choices.map(key => [key, key ? kindLabel(key) : t('sheet.noKind')] as const) as never}
            onChange={setPicked}
          />
        </div>
      ) : kinds.length && of ? <span className="faint">{t('table.newSheet.only', { kind: kindLabel(of) })}</span> : null}
      {withSides ? (
        <div className="new-sheet__sides">
          <span className="new-sheet__label">{t('table.newSheet.as')}</span>
          <Segmented
            value={aim.newSide}
            label={t('table.newSheet.as')}
            options={sideWords.map(([side, word]) => ({ key: side, label: word }))}
            onChange={aim.setNewSide}
          />
        </div>
      ) : null}
      {tried && error ? <Verdict tone="bad">{error}</Verdict> : null}
      <div className="new-sheet__foot">
        <Button size="sm" variant="ghost" onClick={onDone}>{t('table.newSheet.done')}</Button>
        <Button size="sm" variant="primary" disabled={!name.trim() || waiting} onClick={create}>{t('table.newSheet.create')}</Button>
      </div>
    </div>
  );
}
