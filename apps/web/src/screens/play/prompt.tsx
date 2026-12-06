import { useState } from 'react';
import { tableSocket } from '../../api/socket.ts';
import { mayAnswer, mayCancel } from '../../engine/rights.ts';
import { useSession } from '../../store/session.ts';
import { Card, CardHead, Button, DangerButton, Chip } from '../../ui/primitives.tsx';
import type { RoomState } from '@vtt/schema';
import { QUIET } from '@vtt/engine';
import { useT } from '../../i18n/play.ts';

export function Prompt({ room, onError }: { room: RoomState; onError: (message: string | null) => void }) {
  const t = useT('play');
  const pending = room.pending!;
  const userId = useSession(s => s.userId);
  const gm = mayCancel(room, userId);
  const may = mayAnswer(room, userId, pending.sheetId);
  const why = may ? undefined : t('table.prompt.who');
  const [chosen, setChosen] = useState<string[]>([]);
  const [hush, setHush] = useState(false);
  const quiet = pending.options.find(option => option.id === QUIET);
  const options = pending.options.filter(option => option.id !== QUIET);
  const reply = (ids: string[]) => {
    onError(null);
    tableSocket.answer({ roomId: room.id, pendingId: pending.id, chosen: quiet && hush ? [...ids, QUIET] : ids });
    setChosen([]);
    setHush(false);
  };
  const hushBox = quiet ? (
    <label className="prompt__quiet">
      <input type="checkbox" checked={hush} disabled={!may} onChange={event => setHush(event.target.checked)} />
      {quiet.label}
    </label>
  ) : null;
  const owner = room.members.find(member => member.sheetId === pending.sheetId && member.role !== 'gm');
  const kind = pending.stage === 'seen' ? t('table.prompt.kindSeen') : pending.stage === 'target' || pending.stage === 'after' || pending.stage === 'moment' ? t('table.prompt.kindReaction') : null;
  const cancel = gm ? (
    <DangerButton size="sm" onConfirm={() => { onError(null); tableSocket.cancel({ roomId: room.id, pendingId: pending.id }); }}>
      {t('table.prompt.cancel')}
    </DangerButton>
  ) : null;
  const skip = <Button size="sm" disabled={!may} title={why} onClick={() => reply([])}>{t('table.prompt.skip')}</Button>;
  return (
    <Card className="prompt">
      <div className="prompt__who">
        {kind ? <span className="prompt__kind">{kind}</span> : null}
        <span className="prompt__owner">{owner ? t('table.prompt.answers', { name: owner.name }) : t('table.prompt.who')}</span>
      </div>
      <CardHead title={pending.question} />
      {pending.preview.length ? (
        <div className="prompt__preview">
          {pending.preview.map((line, i) => <div key={i}>{line}</div>)}
        </div>
      ) : null}
      {pending.one ? (
        <div className="prompt__foot">
          <span className="inline inline--tight">{hushBox}{cancel}{may ? null : <span className="faint">{why}</span>}</span>
          <span className="inline inline--tight">
            {options.map(option => (
              <Button key={option.id} size="sm" variant="primary" disabled={!may} title={why} onClick={() => reply([option.id])}>{option.label}</Button>
            ))}
          </span>
        </div>
      ) : (
      <>
      <div className="inline inline--tight">
        {options.map(option => (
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
      <div className="prompt__foot">
        <span className="inline inline--tight">{skip}{hushBox}{cancel}{may ? null : <span className="faint">{why}</span>}</span>
        <Button size="sm" variant="primary" disabled={!chosen.length || !may} title={why} onClick={() => reply(chosen)}>{t('table.prompt.apply')}</Button>
      </div>
      </>
      )}
    </Card>
  );
}
