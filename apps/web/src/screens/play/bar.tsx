import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { RoomState } from '@vtt/schema';
import { useRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { useT } from '../../i18n/play.ts';
import { answersMine } from './pending-bar.tsx';

export type Section = 'scene' | 'chat' | 'sheet' | 'sheets' | 'desk';

export const PATHS: Record<Section, string> = {
  scene: '/play/table',
  chat: '/play/table?view=chat',
  desk: '/play/table?view=desk',
  sheet: '/play/sheet',
  sheets: '/play/sheet',
};

export const sectionsOf = (gm: boolean): Section[] => (gm ? ['scene', 'chat', 'sheets', 'desk'] : ['scene', 'chat', 'sheet', 'desk']);

export function sectionAt(pathname: string, search: string, gm: boolean): Section {
  if (pathname.endsWith('/play/sheet')) return gm ? 'sheets' : 'sheet';
  const view = new URLSearchParams(search).get('view');
  if (view === 'chat') return 'chat';
  if (view === 'desk') return 'desk';
  return 'scene';
}

export const isGm = (room: RoomState, userId: string): boolean =>
  room.members.some(member => member.userId === userId && member.role === 'gm');

export function useUnread(room: RoomState, open: boolean): number {
  const size = useRoom(s => s.log.length);
  const [seen, setSeen] = useState({ id: room.id, size });
  const last = useRef(seen);
  last.current = seen;
  useEffect(() => {
    if (open || last.current.id !== room.id || size < last.current.size) setSeen({ id: room.id, size });
  }, [open, room.id, size]);
  return open || seen.id !== room.id ? 0 : Math.max(0, size - seen.size);
}

export function BottomBar({ room }: { room: RoomState }) {
  const t = useT('play');
  const userId = useSession(s => s.userId);
  const { pathname, search } = useLocation();
  const go = useNavigate();
  const gm = isGm(room, userId);
  const at = sectionAt(pathname, search, gm);
  const unread = useUnread(room, at === 'chat');
  const asked = room.pending && answersMine(room, userId) ? 1 : 0;
  const counts: Partial<Record<Section, number>> = { scene: asked, chat: unread };
  return (
    <nav className="botbar" aria-label={t('shell.bar.label')}>
      {sectionsOf(gm).map(key => (
        <button
          key={key}
          type="button"
          className={`botbar__item${key === at ? ' botbar__item--on' : ''}`}
          aria-current={key === at ? 'page' : undefined}
          onClick={() => go(PATHS[key])}
        >
          <span>{t(`shell.bar.${key}`)}</span>
          {counts[key] ? <span className="botbar__n">{counts[key]}</span> : null}
        </button>
      ))}
    </nav>
  );
}

export function BarSpace() {
  return <div className="botbar__space" aria-hidden="true" />;
}
