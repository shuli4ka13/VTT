import { useMemo } from 'react';
import type { RoomState, Sheet, System } from '@vtt/schema';
import { sharedOf, turnMarks, turnSpent } from '@vtt/engine';
import type { TurnSpent } from '@vtt/engine';
import { useReader } from '../../engine/use-calc.ts';
import { mayField } from '../../engine/rights.ts';
import { actingRules } from '../../engine/rules.ts';
import { tableSocket } from '../../api/socket.ts';
import { useRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { Card, CardHead, Fold } from '../../ui/primitives.tsx';
import { useNarrow } from '../../ui/narrow.ts';
import { useT } from '../../i18n/play.ts';
import { flipBy, inFight, shortWord, turnAudience } from './turn-view.ts';

export function useTurnSpent(room: RoomState, sheet: Sheet): TurnSpent[] {
  const system = room.system as System;
  const shared = useMemo(() => sharedOf(system, room.sheets), [system, room.sheets]);
  const reader = useReader(system, sheet, room.compendium, shared);
  return turnSpent(system, tag => {
    const got = reader.valueOf(tag);
    return got.ok ? got.value : undefined;
  });
}

function Mark({ mark, size, name, onToggle }: {
  mark: TurnSpent;
  size: 'compact' | 'full';
  name?: string;
  onToggle?: () => void;
}) {
  const t = useT('play');
  const state = mark.spent ? t('turn.spent') : t('turn.free');
  const count = !mark.spent && mark.left !== null && mark.left > 1 ? mark.left : null;
  const full = name ? `${name} · ${mark.label}` : mark.label;
  const body = (
    <>
      <span className="turn-mark__dot" aria-hidden="true">{count ?? ''}</span>
      {size === 'full' ? <span className="turn-mark__label">{mark.label}</span> : <span className="turn-mark__short">{shortWord(mark.label)}</span>}
    </>
  );
  const classes = `turn-mark turn-mark--${mark.spent ? 'spent' : 'free'} turn-mark--${size}`;
  if (onToggle) {
    return (
      <button type="button" className={`${classes} turn-mark--btn`} title={`${full} · ${state}`} aria-label={`${full}: ${state}`} aria-pressed={mark.spent} onClick={onToggle}>
        {body}
      </button>
    );
  }
  return <span className={classes} title={`${full} · ${state}`} role="img" aria-label={`${full}: ${state}`}>{body}</span>;
}

export function TurnStrip({ room, sheet, size, onToggle, may }: {
  room: RoomState;
  sheet: Sheet;
  size: 'compact' | 'full';
  onToggle?: (tag: string, by: number) => void;
  may?: (tag: string) => boolean;
}) {
  const t = useT('play');
  const marks = useTurnSpent(room, sheet);
  if (!marks.length || !inFight(room, sheet.id)) return null;
  return (
    <div className={`turn-strip turn-strip--${size}`} role="group" aria-label={t('turn.label')}>
      {marks.map(mark => {
        const by = flipBy(mark);
        const manual = onToggle && by !== null && (!may || may(mark.tag));
        return <Mark key={mark.key} mark={mark} size={size} {...(manual ? { onToggle: () => onToggle(mark.tag, by) } : {})} />;
      })}
    </div>
  );
}

const mayMark = (room: RoomState, userId: string, sheetId: string, tag: string): boolean => {
  const gm = room.members.find(member => member.userId === userId)?.role === 'gm';
  if (!gm && !room.solo && actingRules(room).payment !== 'trust') return false;
  return mayField(room, userId, sheetId, tag);
};

export function SheetTurnStrip({ room, sheet }: { room: RoomState; sheet: Sheet }) {
  const me = useSession(s => s.userId);
  const offline = useRoom(s => s.offline);
  if (!inFight(room, sheet.id) || !turnMarks(room.system as System).length) return null;
  return (
    <TurnStrip
      room={room}
      sheet={sheet}
      size="full"
      {...(offline ? {} : {
        onToggle: (tag: string, by: number) => tableSocket.shiftValue(room.id, sheet.id, tag, by),
        may: (tag: string) => mayMark(room, me, sheet.id, tag),
      })}
    />
  );
}

function TableRow({ room, sheet, manual }: { room: RoomState; sheet: Sheet; manual: boolean }) {
  const marks = useTurnSpent(room, sheet);
  const name = sheet.name ?? sheet.id;
  return (
    <tr>
      <th scope="row" className="turn-table__name">{name}</th>
      {marks.map(mark => {
        const by = flipBy(mark);
        return (
          <td key={mark.key} className="turn-table__cell">
            <Mark
              mark={mark}
              size="compact"
              name={name}
              {...(manual && by !== null ? { onToggle: () => tableSocket.shiftValue(room.id, sheet.id, mark.tag, by) } : {})}
            />
          </td>
        );
      })}
    </tr>
  );
}

export function TurnTable({ room, bare }: { room: RoomState; bare?: boolean }) {
  const t = useT('play');
  const userId = useSession(s => s.userId);
  const offline = useRoom(s => s.offline);
  const { table } = turnAudience(room, userId);
  const marks = turnMarks(room.system as System);
  if (!table.length) return null;
  return (
    <Card className="turn-table">
      {bare ? null : <CardHead title={t('turn.table')} />}
      <div className="turn-table__scroll">
        <table className="turn-table__grid">
          <thead>
            <tr>
              <th scope="col" className="turn-table__corner">{t('turn.who')}</th>
              {marks.map(mark => <th key={mark.key} scope="col">{mark.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {table.map(id => {
              const sheet = room.sheets.find(one => one.id === id);
              return sheet ? <TableRow key={id} room={room} sheet={sheet} manual={!offline} /> : null;
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function SceneTurn({ room }: { room: RoomState }) {
  const t = useT('play');
  const narrow = useNarrow();
  const userId = useSession(s => s.userId);
  const { table, mine } = turnAudience(room, userId);
  if (table.length) return narrow ? <Fold title={t('turn.table')}><TurnTable room={room} bare /></Fold> : <TurnTable room={room} />;
  const sheet = mine ? room.sheets.find(one => one.id === mine) : undefined;
  return sheet ? <TurnStrip room={room} sheet={sheet} size="compact" /> : null;
}
