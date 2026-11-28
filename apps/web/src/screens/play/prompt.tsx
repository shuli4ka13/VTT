import { useState } from 'react';
import { tableSocket } from '../../api/socket.ts';
import { mayAnswer, mayCancel } from '../../engine/rights.ts';
import { useSession } from '../../store/session.ts';
import { Card, CardHead, Button, DangerButton, Chip } from '../../ui/primitives.tsx';
import type { RoomState } from '@vtt/schema';
import { useT } from '../../i18n/play.ts';

export function Prompt({ room, onError }: { room: RoomState; onError: (message: string | null) => void }) {
  const t = useT('play');
  const pending = room.pending!;
  const userId = useSession(s => s.userId);
  const gm = mayCancel(room, userId);
  const may = mayAnswer(room, userId, pending.sheetId);
  const why = may ? undefined : t('table.prompt.who');
  const [chosen, setChosen] = useState<string[]>([]);
  const reply = (ids: string[]) => {
    onError(null);
    tableSocket.answer({ roomId: room.id, pendingId: pending.id, chosen: ids });
    setChosen([]);
  };
  return (
    <Card className="prompt">
      <CardHead title={pending.question} />
      {pending.preview.map((line, i) => <div key={i} className="faint">{line}</div>)}
      {pending.one ? (
        <div className="inline inline--tight">
          {pending.options.map(option => (
            <Button key={option.id} size="sm" variant="primary" disabled={!may} title={why} onClick={() => reply([option.id])}>{option.label}</Button>
          ))}
          {gm ? (
            <DangerButton size="sm" onConfirm={() => { onError(null); tableSocket.cancel({ roomId: room.id, pendingId: pending.id }); }}>
              {t('table.prompt.cancel')}
            </DangerButton>
          ) : null}
          {may ? null : <span className="faint">{why}</span>}
        </div>
      ) : (
      <>
      <div className="inline inline--tight">
        {pending.options.map(option => (
          <Chip
            key={option.id}
            active={chosen.includes(option.id)}
            onClick={() => setChosen(chosen.includes(option.id)
              ? chosen.filter(id => id !== option.id) : [...chosen, option.id])}
          >
            {option.label}
          </Chip>
        ))}
      </div>
      <div className="inline inline--tight">
        <Button size="sm" variant="primary" disabled={!chosen.length || !may} title={why} onClick={() => reply(chosen)}>{t('table.prompt.apply')}</Button>
        <Button size="sm" disabled={!may} title={why} onClick={() => reply([])}>{t('table.prompt.skip')}</Button>
        {gm ? (
          <DangerButton size="sm" onConfirm={() => { onError(null); tableSocket.cancel({ roomId: room.id, pendingId: pending.id }); }}>
            {t('table.prompt.cancel')}
          </DangerButton>
        ) : null}
        {may ? null : <span className="faint">{why}</span>}
      </div>
      </>
      )}
    </Card>
  );
}
