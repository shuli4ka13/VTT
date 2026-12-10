import { useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router';
import { faceOf, isDesk, isGroup, novelFrame } from '@vtt/engine';
import type { RoomState, Sheet, System } from '@vtt/schema';
import { actingRules } from '../../engine/rules.ts';
import { useRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { useT } from '../../i18n/play.ts';
import { useNarrow } from '../../ui/narrow.ts';
import { Face, usePicture, useShownLook } from '../../ui/face.tsx';
import { Stage } from './backdrop.tsx';
import { Hanging } from './hanging.tsx';
import { shownDigest, toneOf } from './health.tsx';
import { Note, Piece, usePieceTap, usePinned } from './piece.tsx';
import type { Pick } from './piece.tsx';
import { PATHS } from './bar.tsx';

const SWIPE = 32;
const RATIO_LEAST = 0.3;
const RATIO_MOST = 1.5;

export const isNovel = (room: RoomState): boolean => room.scene?.mode === 'novel';

export function frameOf(room: RoomState): { left: string[]; right: string[]; more: string[]; hidden: Set<string> } {
  const scene = room.scene ?? null;
  const rules = actingRules(room);
  const frame = novelFrame({
    system: room.system as System,
    sheets: room.sheets,
    members: room.members.map(member => ({ sheetId: member.sheetId ?? null, role: member.role })),
    scene,
    health: rules.health,
    looks: rules.looks,
  });
  const have = new Set(room.sheets.map(sheet => sheet.id));
  const played = new Set(room.members.filter(member => member.role !== 'gm').map(member => member.sheetId).filter((id): id is string => Boolean(id)));
  const keep = (ids: readonly string[]) => ids.filter(id => have.has(id));
  const hidden = new Set((scene?.cast ?? []).filter(entry => entry.hidden && !played.has(entry.sheet)).map(entry => entry.sheet));
  return { left: keep(frame.left), right: keep(frame.right), more: keep(frame.more), hidden };
}

export function groupsOf(room: RoomState): Sheet[] {
  const cast = new Set((room.scene?.cast ?? []).map(entry => entry.sheet));
  return room.sheets.filter(sheet => !isDesk(sheet) && !cast.has(sheet.id) && isGroup(sheet, room.sheets));
}

export function speakerOf(room: RoomState, log: readonly { hidden?: boolean; from?: string }[]): string | null {
  if (room.clock && room.clock.round > 0) return room.clock.active;
  for (let at = log.length - 1; at >= 0; at -= 1) {
    const entry = log[at]!;
    if (!entry.hidden && entry.from) return entry.from;
  }
  return null;
}

function Art({ sheet, room, pick, pinned, dim, speaks }: { sheet: Sheet; room: RoomState; pick: Pick; pinned: string; dim: boolean; speaks: boolean }) {
  const t = useT('play');
  const tap = usePieceTap(sheet.id, pick);
  const userId = useSession(s => s.userId);
  const { from, to, turn, party, me, notes } = pick;
  const name = sheet.name ?? sheet.id;
  const digest = shownDigest(room, userId, sheet.id);
  const tone = digest?.step ? toneOf(room.system as System, digest.step) : null;
  const { shown, fail } = usePicture(faceOf(sheet, useShownLook(sheet.id)).art);
  const [ratio, setRatio] = useState<number | null>(null);
  const number = usePinned(room, sheet.id, pinned, Boolean(digest));
  const aimed = to.includes(sheet.id);
  const classes = [
    'novel__one',
    party.size ? (party.has(sheet.id) ? 'novel__one--ally' : 'novel__one--foe') : '',
    sheet.id === from ? 'novel__one--from' : '',
    aimed ? 'novel__one--to' : '',
    sheet.id === turn ? 'novel__one--turn' : '',
    speaks ? 'novel__one--speaks' : '',
    dim ? 'novel__one--dim' : '',
  ].filter(Boolean).join(' ');
  return (
    <button
      type="button"
      data-id={sheet.id}
      {...tap.handlers}
      className={classes}
      title={sheet.id === from ? t('table.piece.actor') : aimed ? t('table.piece.target') : t('table.piece.click')}
      onClick={tap.onClick}
    >
      <span className="novel__top">
        {tone ? <span className={`health-dot health-dot--${tone}`} aria-hidden="true" /> : null}
        {pinned && !digest ? <span className="token__hp num">{String(number?.value ?? '—')}</span> : null}
        <Hanging room={room} sheet={sheet} compact limit={3} />
        {sheet.id === me ? <span className="token__tag token__tag--you">{t('table.piece.you')}</span> : null}
        {aimed ? <span className="token__tag token__tag--aim">{t('table.piece.aimed')}</span> : null}
        {notes[sheet.id] ? <Note text={notes[sheet.id]!} /> : null}
      </span>
      <span className={`novel__pic${shown ? '' : ' novel__pic--face'}`} style={shown && ratio ? ({ '--novel-ratio': ratio } as CSSProperties) : undefined}>
        {shown
          ? (
            <img
              className="novel__img"
              src={shown}
              alt=""
              loading="lazy"
              draggable={false}
              referrerPolicy="no-referrer"
              onError={fail}
              onLoad={event => {
                const { naturalWidth, naturalHeight } = event.currentTarget;
                if (naturalWidth > 0 && naturalHeight > 0) setRatio(Math.min(RATIO_MOST, Math.max(RATIO_LEAST, naturalWidth / naturalHeight)));
              }}
            />
          )
          : <Face sheet={sheet} name={name} className="token__face novel__token" />}
      </span>
      <span className="novel__name">{name}</span>
    </button>
  );
}

function LogLine({ text }: { text: string }) {
  const go = useNavigate();
  const t = useT('play');
  const start = useRef<number | null>(null);
  const swiped = useRef(false);
  return (
    <button
      type="button"
      className="novel__log"
      aria-label={t('novel.openChat')}
      onPointerDown={event => { start.current = event.clientY; swiped.current = false; }}
      onPointerCancel={() => { start.current = null; }}
      onPointerUp={event => {
        const from = start.current;
        start.current = null;
        if (from !== null && from - event.clientY > SWIPE) {
          swiped.current = true;
          go(PATHS.chat);
        }
      }}
      onClick={() => {
        if (swiped.current) { swiped.current = false; return; }
        go(PATHS.chat);
      }}
    >
      <span className="novel__log-text">{text}</span>
    </button>
  );
}

export function NovelScene({ room, pick, pinned }: { room: RoomState; pick: Pick; pinned: string }) {
  const t = useT('play');
  const narrow = useNarrow();
  const log = useRoom(s => s.log);
  const byId = new Map(room.sheets.map(sheet => [sheet.id, sheet]));
  const { left, right, more, hidden } = frameOf(room);
  const groups = groupsOf(room);
  const seen = new Set([...left, ...right]);
  const wanted = speakerOf(room, log);
  const speaker = wanted && seen.has(wanted) ? wanted : null;
  const solo = left.length + right.length === 1;
  const last = [...log].reverse().find(entry => !entry.hidden);
  const line = last ? (last.lines?.length ? last.lines[0]! : last.text) : '';
  return (
    <div className="novel">
      <Stage art={room.backdrop?.art}>
        <div className={`novel__frame${solo ? ' novel__frame--solo' : ''}`}>
          {left.length && right.length ? <span className="novel__sides">{t('novel.sides')}</span> : null}
          {left.length + right.length === 0 ? <span className="faint novel__empty">{t('novel.empty')}</span> : null}
          {([['left', left], ['right', right]] as const).map(([key, list]) => (list.length || left.length + right.length >= 2 ? (
            <div key={key} className={`novel__side novel__side--${key} novel__side--n${list.length}`}>
              {list.map(id => <Art key={id} sheet={byId.get(id)!} room={room} pick={pick} pinned={pinned} dim={speaker !== null && speaker !== id} speaks={speaker === id} />)}
            </div>
          ) : null))}
        </div>
      </Stage>
      {line ? (narrow ? <LogLine text={line} /> : <p className="novel__say">{line}</p>) : null}
      {more.length ? (
        <div className="novel__more cast">
          <span className="faint">{t('novel.more', { n: more.length })}</span>
          <div className="cast__row cast__row--dense">
            {more.map(id => <Piece key={id} sheet={byId.get(id)!} room={room} pick={pick} pinned={pinned} hidden={hidden.has(id)} fixed dense />)}
          </div>
        </div>
      ) : null}
      {groups.length ? (
        <div className="novel__groups cast">
          <div className="cast__row cast__row--dense">
            {groups.map(sheet => <Piece key={sheet.id} sheet={sheet} room={room} pick={pick} pinned={pinned} fixed dense />)}
          </div>
        </div>
      ) : null}
    </div>
  );
}
