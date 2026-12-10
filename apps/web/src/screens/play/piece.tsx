import { useLayoutEffect, useMemo, useRef } from 'react';
import { baseValue, fieldOf, fieldShown, shiftOf, Views } from '@vtt/engine';
import type { RoomState, Sheet, System } from '@vtt/schema';
import { useSession } from '../../store/session.ts';
import { Face } from '../../ui/face.tsx';
import { useT } from '../../i18n/play.ts';
import { shownDigest, toneOf } from './health.tsx';
import { useHold } from './hold.ts';
import { Hanging } from './hanging.tsx';
import { useTokenStyle } from './token-style.ts';

export interface Pick {
  me: string | null;
  from: string | null;
  to: string[];
  turn: string | null;
  party: Set<string>;
  notes: Record<string, string>;
  onPick: (id: string) => void;
  onStates: (id: string) => void;
}

export function usePieceTap(id: string, pick: Pick) {
  const hold = useHold(() => pick.onStates(id));
  return { handlers: hold.handlers, onClick: () => { if (hold.consumed()) return; pick.onPick(id); } };
}

export function Note({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    const box = node?.closest('.column__inner, .at-table');
    if (!node || !box) return;
    node.style.setProperty('--note-shift', '0px');
    const mine = node.getBoundingClientRect();
    const edge = box.getBoundingClientRect();
    const push = mine.left < edge.left ? edge.left - mine.left : mine.right > edge.right ? edge.right - mine.right : 0;
    node.style.setProperty('--note-shift', `${push}px`);
  }, [text]);
  return <span ref={ref} className="token__note" role="status">{text}</span>;
}

export function usePinned(room: RoomState, sheetId: string, pinned: string, off: boolean): { value: unknown; by: number } | undefined {
  return useMemo(() => {
    if (off || !pinned) return undefined;
    const sheet = room.sheets.find(one => one.id === sheetId);
    const field = fieldOf(room.system, pinned);
    if (sheet && field && !fieldShown(room.system, sheet, field)) return undefined;
    try {
      const views = new Views(room.system, room.compendium);
      const shift = shiftOf(room.system, pinned, views.of(room.sheets, views.holderOf(room.sheets, sheetId, pinned)));
      if (shift && typeof shift.total === 'number' && typeof shift.base === 'number') return { value: shift.total, by: shift.total - shift.base };
      return { value: baseValue(room.system, room.compendium, room.sheets, sheetId, pinned), by: 0 };
    } catch { return undefined; }
  }, [off, pinned, room.system, room.compendium, room.sheets, sheetId]);
}

export function Piece({ sheet, room, pick, pinned, fixed, hidden, dense }: {
  sheet: Sheet; room: RoomState; pick: Pick; pinned: string; fixed?: boolean; hidden?: boolean; dense?: boolean;
}) {
  const t = useT('play');
  const { from, to, turn, party, me } = pick;
  const name = sheet.name ?? sheet.id;
  const userId = useSession(s => s.userId);
  const digest = shownDigest(room, userId, sheet.id);
  const shown = usePinned(room, sheet.id, pinned, Boolean(digest));
  const tone = digest?.step ? toneOf(room.system as System, digest.step) : null;
  const word = digest?.step?.label;
  const tap = usePieceTap(sheet.id, pick);
  const style = useTokenStyle(room, sheet.id);
  return (
    <button
      type="button"
      data-id={sheet.id}
      {...tap.handlers}
      draggable={!fixed}
      onDragStart={fixed ? undefined : e => { e.dataTransfer.setData('text/plain', sheet.id); e.dataTransfer.effectAllowed = 'move'; }}
      className={`token token--cast ${hidden ? 'token--hidden' : ''} ${party.size ? (party.has(sheet.id) ? 'token--ally' : 'token--foe') : ''} ${sheet.id === from ? 'token--from' : ''} ${to.includes(sheet.id) ? 'token--to' : ''} ${sheet.id === turn ? 'token--turn' : ''}`}
      title={`${sheet.id === from ? t('table.piece.actor') : to.includes(sheet.id) ? t('table.piece.target') : t('table.piece.click')}${word ? ` · ${word}` : ''}${hidden ? ` · ${t('scene.hidden')}` : ''}`}
      onClick={tap.onClick}
    >
      <Face sheet={sheet} name={name} className="token__face">
        {style.frame ? <img className="token__frame" src={style.frame} alt="" draggable={false} /> : null}
        {to.includes(sheet.id) ? <span className="token__aim">◎</span> : null}
        {tone ? <span className={`token__dot health-dot health-dot--${tone}`} aria-hidden="true" /> : null}
      </Face>
      {sheet.id !== me && !to.includes(sheet.id) ? null : (
        <span className="token__tags">
          {sheet.id === me ? <span className="token__tag token__tag--you">{t('table.piece.you')}</span> : null}
          {to.includes(sheet.id) ? <span className="token__tag token__tag--aim">{t('table.piece.aimed')}</span> : null}
        </span>
      )}
      <span className="token__name">{name}</span>
      {pick.notes[sheet.id] ? <Note text={pick.notes[sheet.id]!} /> : null}
      {!word ? null : <span className="token__step">{word}</span>}
      {sheet.id === turn ? <span className="token__turn">{t('table.piece.turn')}</span> : null}
      {!pinned || digest ? null : <span className="token__hp num">{String(shown?.value ?? '—')}</span>}
      {digest?.value === undefined ? null : <span className="token__hp num">{String(digest.value)}</span>}
      {digest?.share === undefined || digest.value !== undefined ? null : <span className="token__bar" role="img" aria-label={t('health.share', { n: digest.share })} style={style.barHeight ? { height: style.barHeight } : undefined}><span className="token__bar-fill" style={{ width: `${digest.share}%`, ...(style.barColor ? { background: style.barColor } : {}) }} /></span>}
      {!pinned || !shown?.by ? null : <span className="token__shift">{shown.by > 0 ? '↑ +' : '↓ −'}{Math.abs(shown.by)}</span>}
      <Hanging room={room} sheet={sheet} compact limit={dense ? 2 : 3} />
    </button>
  );
}
