import { isDesk, isNobody, DESK_ID } from '../engine/owners.ts';
import { holderOf } from './view.ts';
import { parseItemTag } from '../model/item-ref.ts';
import { fieldOf } from '../model/sheet-columns.ts';
import { archiveShown, knows, shows } from '../model/roles.ts';
import { noArchived } from '../model/versions.ts';
import { sideOf } from '../model/scene.ts';
import { healthSteps } from '../model/health.ts';
import { makerOf, sheetKinds } from '../model/owned.ts';
import { turnMarks } from '../model/per-turn.ts';
import type { Scene } from '../model/scene.ts';
import type { Op } from './perform.ts';
import type { Clock } from '../engine/clock.ts';
import type { System, Sheet } from '../model/types.ts';
import { tr } from '../words/tongue.ts';

export interface Member {
  userId: string;
  role: 'gm' | 'player';
  sheetId: string | null;
  editsItems?: boolean;
}

export type Want =
  | { kind: 'world'; op: Op; hidden?: boolean }
  | { kind: 'answer'; sheetId: string }
  | { kind: 'cancel' }
  | { kind: 'claim'; sheetId: string | null }
  | { kind: 'place'; sheetId: string }
  | { kind: 'items'; userId: string }
  | { kind: 'rules' }
  | { kind: 'upgrade' }
  | { kind: 'close' };

export interface Room {
  system: System;
  sheets: readonly Sheet[];
  members: readonly Member[];
  clock?: Clock | null;
  solo?: boolean;
  scene?: Scene | null;
  payment?: 'ask' | 'trust' | 'strict';
  states?: 'gm' | 'self' | 'any';
}

const isGroup = (sheet: Sheet, sheets: readonly Sheet[]): boolean => sheets.some(other => other.group === sheet.id);

export const byGm = (): string => tr`этим листом играет ведущий`;

export function maySheet(room: Room, me: Member, sheetId: string): string | null {
  if (me.role === 'gm') return null;
  if (room.scene) {
    const side = sideOf(room, { gm: false, sheetId: me.sheetId }, sheetId);
    if (side === 'foe' || side === 'npc') return byGm();
  }
  const sheet = room.sheets.find(s => s.id === sheetId);
  if (sheetId === DESK_ID || (sheet && isDesk(sheet))) return tr`стол правит ведущий`;
  if (!sheet) return null;
  if (me.sheetId) return me.sheetId === sheetId ? null : tr`это чужой лист — правит его владелец или ведущий`;
  if (isGroup(sheet, room.sheets)) return tr`лист группы правят её участники и ведущий`;
  if (room.members.some(other => other.userId !== me.userId && other.sheetId === sheetId)) {
    return tr`это чужой лист — правит его владелец или ведущий`;
  }
  return null;
}

export const kindByGm = (): string => tr`лист этого типа заводит ведущий`;

function mayMake(room: Room, of: string | null | undefined): string | null {
  if (!of) return sheetKinds(room.system).length ? tr`выберите тип листа` : null;
  return room.system.sheets?.[of] && makerOf(room.system, of) === 'gm' ? kindByGm() : null;
}

export const statesByGm = (): string => tr`состояния за этим столом ставит и снимает ведущий`;

function mayState(room: Room, me: Member, op: Extract<Op, { op: 'belonging' }>): string | null {
  const sheet = room.sheets.find(one => one.id === op.sheetId);
  if (!sheet) return noSheetHere(op.sheetId);
  if (isDesk(sheet) || isGroup(sheet, room.sheets)) return tr`состояния стола и группы ставит ведущий`;
  if (room.scene && sideOf(room, { gm: false, sheetId: me.sheetId }, op.sheetId) === 'off') return noSheetHere(op.sheetId);
  if (healthSteps(room.system).some(one => one.state === op.id)) return tr`состояние ступени здоровья на чужом листе ставит и снимает ведущий`;
  if (Object.values(room.system.effects ?? {}).some(effect => effect.bond?.effect === op.id)) return tr`привязку к якорю на чужом листе ведёт тот, кто держит, или ведущий`;
  const held = (sheet.effects ?? []).some(entry => entry.effectId === op.id && (op.on || op.inst === undefined || entry.inst === op.inst) && entry.bond);
  return held ? tr`это держится привязкой — снимает тот, кто держит, или ведущий` : null;
}

function mayHolder(room: Room, me: Member, sheetId: string, holder: string): string | null {
  if (holder === sheetId) return maySheet(room, me, sheetId);
  if (me.role === 'gm') return null;
  const sheet = room.sheets.find(s => s.id === holder);
  if (sheet && isDesk(sheet)) return tr`поле стола правит ведущий`;
  const own = room.sheets.find(s => s.id === me.sheetId);
  if (sheet && own?.group === sheet.id && own.id === sheetId) return null;
  return tr`поле группы правят её участники и ведущий`;
}

export const fieldByRules = (): string => tr`это поле ставят правила — руками его не правят`;
export const fieldByGm = (): string => tr`это поле правит ведущий`;
export const fieldUnseen = (): string => tr`этого поля вы не видите`;
export const groupByGm = (): string => tr`в группу лист ставит ведущий`;

function mayField(room: Room, me: Member, sheetId: string, tag: string): string | null {
  const holder = holderOf(room.system, room.sheets, sheetId, tag);
  const why = mayHolder(room, me, sheetId, holder);
  const field = fieldOf(room.system, tag);
  if (why || !field) return why;
  if (field.sees === 'none' || field.edits === 'none') return fieldByRules();
  if (me.role === 'gm') return null;
  if (!knows(room.sheets, { gm: false, sheetId: me.sheetId }, { id: holder }, field)) return fieldUnseen();
  return field.edits === 'gm' ? fieldByGm() : null;
}

function mayItem(room: Room, me: Member, sheetId: string): string | null {
  if (me.role === 'gm') return null;
  if (room.solo) return maySheet(room, me, sheetId);
  if (!me.editsItems) return tr`значения вещей меняет ведущий — или тот, кому он разрешил`;
  return maySheet(room, me, sheetId);
}

function subjectOf(op: Op): string | null {
  switch (op.op) {
    case 'act': return op.intent.fromId;
    case 'roll': case 'belonging': case 'kind': case 'group': case 'look': case 'archive': return op.sheetId;
    default: return null;
  }
}

export const noSheetHere = (id: string): string => tr`в комнате нет листа «${id}»`;

const namedBy = (want: Want): string[] => {
  if (want.kind === 'answer' || want.kind === 'place') return [want.sheetId];
  if (want.kind === 'claim') return want.sheetId ? [want.sheetId] : [];
  if (want.kind !== 'world') return [];
  const op = want.op;
  if (op.op === 'act') {
    const told = Object.values(op.intent.inputs ?? {}).flatMap(value => (value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value).filter(id => !isNobody(id)) : []));
    return [op.intent.fromId, ...op.intent.toIds.filter(id => !isNobody(id)), ...Object.keys(op.intent.claims ?? {}), ...told];
  }
  if (op.op === 'turn') return [...(op.order ?? []), ...(op.who ?? [])];
  if (op.op === 'group') return [op.sheetId, ...(op.group ? [op.group] : [])];
  return 'sheetId' in op ? [op.sheetId] : [];
};

export function unseenSheet(room: Room, userId: string, want: Want): string | null {
  const me = room.members.find(member => member.userId === userId);
  if (!me || me.role === 'gm' || !room.scene) return null;
  const viewer = { gm: false, sheetId: me.sheetId };
  const hidden = namedBy(want).find(id => sideOf(room, viewer, id) === 'off');
  if (hidden !== undefined) return noSheetHere(hidden);
  if (want.kind !== 'world' || want.op.op !== 'act') return null;
  const sent = Object.values(want.op.intent.inputs ?? {}).flatMap(value => (typeof value === 'string' ? [value]
    : value && typeof value === 'object' && !Array.isArray(value) ? Object.values(value).filter((item): item is string => typeof item === 'string') : []));
  const veiled = sent.find(id => room.sheets.some(sheet => sheet.id === id) && sideOf(room, viewer, id) === 'off');
  return veiled === undefined ? null : noSheetHere(veiled);
}

export function authorize(room: Room, userId: string, want: Want): string | null {
  const me = room.members.find(member => member.userId === userId);
  if (!me) return tr`вы не в этой комнате`;
  if (want.kind === 'close') return me.role === 'gm' || room.solo ? null : tr`убрать стол может только ведущий`;
  if (want.kind === 'cancel') return me.role === 'gm' || room.solo ? null : tr`отменить действие может только ведущий`;
  if (want.kind === 'answer') return room.solo ? null : maySheet(room, me, want.sheetId);
  if (want.kind === 'place') {
    const sheet = room.sheets.find(s => s.id === want.sheetId);
    if (!sheet) return tr`в комнате нет листа «${want.sheetId}»`;
    if (isDesk(sheet) || isGroup(sheet, room.sheets)) return tr`стол и группа на поле не стоят`;
    if (!room.system.grid) return tr`в правилах нет сетки поля`;
    if (me.role === 'gm' || me.sheetId === want.sheetId) return null;
    return me.sheetId ? tr`это чужая фишка — двигает её владелец или ведущий` : tr`сначала выберите своего персонажа — двигать можно только его`;
  }
  if (want.kind === 'rules') return me.role === 'gm' ? null : tr`правила стола меняет ведущий`;
  if (want.kind === 'upgrade') return me.role === 'gm' || room.solo ? null : tr`на новую версию правил стол переводит ведущий`;
  if (want.kind === 'items') {
    if (me.role !== 'gm') return tr`разрешает ведущий`;
    const who = room.members.find(member => member.userId === want.userId);
    if (!who) return tr`такого участника за столом нет`;
    return who.role === 'gm' ? tr`ведущему разрешать не нужно` : null;
  }
  if (want.kind === 'claim') {
    if (room.solo && me.role !== 'gm') return want.sheetId === me.sheetId ? null : tr`лист без стола один — другого здесь не выбрать`;
    if (!want.sheetId) return null;
    if (room.scene && me.role !== 'gm' && want.sheetId !== me.sheetId) {
      const side = sideOf(room, { gm: false, sheetId: me.sheetId }, want.sheetId);
      if (side === 'off') return noSheetHere(want.sheetId);
      if (side === 'foe' || side === 'npc') return byGm();
    }
    const sheet = room.sheets.find(s => s.id === want.sheetId);
    if (!sheet) return tr`в комнате нет листа «${want.sheetId}»`;
    if (isDesk(sheet)) return tr`стол общий — за ним не играют, его правит ведущий`;
    if (room.members.some(other => other.userId !== userId && other.sheetId === want.sheetId)) return tr`этим листом уже играет кто-то другой`;
    return null;
  }
  if (want.hidden && me.role !== 'gm') return tr`втайне бросает только ведущий`;
  if (want.op.op === 'act' && want.op.intent.waive && me.role !== 'gm') return tr`без платы действие проводит только ведущий`;
  if (want.op.op === 'act' && room.solo && me.role !== 'gm' && want.op.intent.toIds.some(id => !isNobody(id) && id !== me.sheetId)) {
    return tr`без стола действуют на себя или без цели`;
  }
  if (want.op.op === 'act' && want.op.intent.toIds.some(isNobody) && me.role !== 'gm' && !room.solo) return tr`без цели за столом действует только ведущий`;
  if (want.op.op === 'set' || want.op.op === 'shift') {
    if (me.role !== 'gm' && !room.solo && room.payment !== 'trust' && turnMarks(room.system).some(mark => mark.tag === (want.op as { tag: string }).tag)) {
      return tr`что потрачено за ход, отмечает ведущий — игрок сам только при плате «на доверии»`;
    }
    return parseItemTag(want.op.tag) ? mayItem(room, me, want.op.sheetId) : mayField(room, me, want.op.sheetId, want.op.tag);
  }
  if (want.op.op === 'roll' && me.role !== 'gm') {
    const { sheetId, tag, second } = want.op;
    const why = maySheet(room, me, sheetId);
    if (why) return why;
    const unseen = [tag, ...(second ? [second] : [])].some(name => {
      const field = fieldOf(room.system, name);
      return field && !shows(room.sheets, { gm: false, sheetId: me.sheetId }, { id: holderOf(room.system, room.sheets, sheetId, name) }, field);
    });
    return unseen ? fieldUnseen() : null;
  }
  if (want.op.op === 'archive' && me.role !== 'gm') {
    const { sheetId, tag } = want.op;
    const why = maySheet(room, me, sheetId);
    if (why) return why;
    const holder = room.sheets.find(sheet => sheet.id === sheetId);
    const entry = holder?.archive?.find(one => one.tag === tag);
    return entry && !archiveShown(room.sheets, { gm: false, sheetId: me.sheetId }, holder!, entry) ? noArchived(holder!.name) : null;
  }
  if (want.op.op === 'group' && want.op.group !== null && me.role !== 'gm') return groupByGm();
  if (want.op.op === 'turn' && me.role !== 'gm') {
    if (want.op.turn !== 'next') return tr`бой, отдых и сцену ведёт ведущий`;
    return me.sheetId && room.clock?.active === me.sheetId ? null : tr`следующий ход передаёт ведущий или тот, чей сейчас ход`;
  }
  if (room.solo && me.role !== 'gm' && (want.op.op === 'sheet' || want.op.op === 'drop')) return tr`лист без стола один: второй не завести, а убирают его целиком`;
  if (want.op.op === 'sheet' && me.role !== 'gm') return mayMake(room, want.op.of);
  if (want.op.op === 'kind' && want.op.of && me.role !== 'gm' && !room.solo) {
    const why = maySheet(room, me, want.op.sheetId) ?? mayMake(room, want.op.of);
    if (why) return why;
  }
  if (want.op.op === 'drop') {
    if (me.role === 'gm') return null;
    return me.sheetId === want.op.sheetId ? null : tr`убрать лист может ведущий или тот, кто им играет`;
  }
  if (want.op.op === 'belonging' && want.op.list === 'effects' && me.role !== 'gm' && !room.solo) {
    const rule = room.states ?? 'self';
    if (rule === 'gm') return statesByGm();
    if (rule === 'any' && me.sheetId !== want.op.sheetId) return mayState(room, me, want.op);
  }
  const subject = subjectOf(want.op);
  return subject ? maySheet(room, me, subject) : null;
}
