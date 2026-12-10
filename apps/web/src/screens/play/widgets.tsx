import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { fieldsFor, isDesk, isGroup, splitRef } from '@vtt/engine';
import type { Field as FieldModel } from '@vtt/engine';
import type { RoomState, Sheet, System } from '@vtt/schema';
import { FieldCell } from '../../sheet/field-cell.tsx';
import { useReader } from '../../engine/use-calc.ts';
import { mayField, seesField } from '../../engine/rights.ts';
import { tableSocket } from '../../api/socket.ts';
import { useSession } from '../../store/session.ts';
import { useActive, currentActive, elementsOf, resolve } from '../../store/modules.ts';
import type { Active } from '../../store/modules.ts';
import { isBuiltIcon } from '../../sheet/views/icons.tsx';

export interface Widget {
  key: string;
  sheet: Sheet;
  field: FieldModel;
  desk: boolean;
  at: 'top' | 'side';
}

export interface Placed { view: NonNullable<FieldModel['widget']>['view']; at: 'top' | 'side'; seen: 'all' | 'gm' }

export function moduleWidgets(actives: Active[]): Map<string, Placed> {
  const out = new Map<string, Placed>();
  for (const found of elementsOf(actives, 'table-widgets')) {
    const tag = resolve(found, found.element.field);
    if (typeof tag !== 'string' || !tag || out.has(tag)) continue;
    const icons = typeof found.element.icons === 'string' ? found.element.icons : undefined;
    const ref = icons && !isBuiltIcon(icons) && !splitRef(icons) ? `${found.active.id}:${icons}` : icons;
    const at = resolve(found, found.element.place);
    const seen = resolve(found, found.element.seen);
    out.set(tag, {
      view: { kind: found.element.view as never, ...(ref ? { icons: ref } : {}) },
      at: at === 'side' ? 'side' : 'top',
      seen: seen === 'gm' ? 'gm' : 'all',
    });
  }
  return out;
}

export const hasWidget = (field: FieldModel, gm: boolean): boolean => {
  if (field.widget !== undefined) return true;
  const lent = moduleWidgets(currentActive()).get(field.tag);
  return lent !== undefined && (lent.seen !== 'gm' || gm);
};

export function widgetsOf(room: RoomState, userId: string, actives: Active[] = []): Widget[] {
  const system = room.system as System;
  const out: Widget[] = [];
  const placed = moduleWidgets(actives);
  const gm = room.members.some(member => member.userId === userId && member.role === 'gm');
  const add = (sheet: Sheet, desk: boolean) => {
    for (const field of fieldsFor(system, desk ? 'desk' : 'group')) {
      const own = field.widget;
      const lent = own ? undefined : placed.get(field.tag);
      if ((!own && !lent) || !seesField(room, userId, sheet.id, field)) continue;
      if (lent?.seen === 'gm' && !gm) continue;
      const shown = own ? field : { ...field, widget: { at: lent!.at, ...(lent!.view ? { view: lent!.view } : {}) } };
      out.push({ key: `${sheet.id}:${field.tag}`, sheet, field: shown, desk, at: own ? own.at ?? 'top' : lent!.at });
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
  const actives = useActive();
  return useMemo(() => {
    const all = widgetsOf(room, userId, actives);
    return {
      top: all.filter(one => narrow || one.at === 'top'),
      side: narrow ? [] : all.filter(one => one.at === 'side'),
    };
  }, [room, userId, narrow, actives]);
}
