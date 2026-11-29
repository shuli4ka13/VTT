import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { fieldsFor, isDesk, isGroup } from '@vtt/engine';
import type { Field as FieldModel } from '@vtt/engine';
import type { RoomState, Sheet, System } from '@vtt/schema';
import { FieldCell } from '../../sheet/field-cell.tsx';
import { useReader } from '../../engine/use-calc.ts';
import { mayField, seesField } from '../../engine/rights.ts';
import { tableSocket } from '../../api/socket.ts';
import { useSession } from '../../store/session.ts';

export interface Widget {
  key: string;
  sheet: Sheet;
  field: FieldModel;
  desk: boolean;
  at: 'top' | 'side';
}

export const hasWidget = (field: FieldModel): boolean => field.widget !== undefined;

export function widgetsOf(room: RoomState, userId: string): Widget[] {
  const system = room.system as System;
  const out: Widget[] = [];
  const add = (sheet: Sheet, desk: boolean) => {
    for (const field of fieldsFor(system, desk ? 'desk' : 'group')) {
      if (!field.widget || !seesField(room, userId, sheet.id, field)) continue;
      out.push({ key: `${sheet.id}:${field.tag}`, sheet, field, desk, at: field.widget.at ?? 'top' });
    }
  };
  const desk = room.sheets.find(isDesk);
  if (desk) add(desk, true);
  for (const sheet of room.sheets) if (!isDesk(sheet) && isGroup(sheet, room.sheets)) add(sheet, false);
  return out;
}

function WidgetCell({ room, widget }: { room: RoomState; widget: Widget }) {
  const userId = useSession(s => s.userId);
  const system = room.system as System;
  const reader = useReader(system, widget.sheet, room.compendium, null, widget.desk ? 'desk' : undefined);
  const gm = room.members.some(member => member.userId === userId && member.role === 'gm');
  const open = (widget.desk ? gm : true) && mayField(room, userId, widget.sheet.id, widget.field.tag);
  const view = widget.field.widget?.view;
  const field: FieldModel = view ? { ...widget.field, control: view } : widget.field;
  return (
    <div className="widget" data-widget={widget.field.tag}>
      {widget.desk ? null : <span className="faint widget__owner">{widget.sheet.name}</span>}
      <FieldCell
        field={field} system={system} sheet={widget.sheet} reader={reader}
        onChange={open ? (tag, value) => tableSocket.setValue(room.id, widget.sheet.id, tag, value) : undefined}
        onShift={open ? (tag, by) => tableSocket.shiftValue(room.id, widget.sheet.id, tag, by) : undefined}
      />
    </div>
  );
}

export function WidgetStrip({ room, list, at }: { room: RoomState; list: Widget[]; at: 'top' | 'side' }): ReactNode {
  if (!list.length) return null;
  return (
    <div className={`widgets widgets--${at}`}>
      {list.map(widget => <WidgetCell key={widget.key} room={room} widget={widget} />)}
    </div>
  );
}

export function useWidgets(room: RoomState, narrow: boolean): { top: Widget[]; side: Widget[] } {
  const userId = useSession(s => s.userId);
  return useMemo(() => {
    const all = widgetsOf(room, userId);
    return {
      top: all.filter(one => narrow || one.at === 'top'),
      side: narrow ? [] : all.filter(one => one.at === 'side'),
    };
  }, [room, userId, narrow]);
}
