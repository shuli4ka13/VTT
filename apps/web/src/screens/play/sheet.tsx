import { sideOf, claimWords, blockLabel, blockNames, blockOf, NO_BLOCK, availableActions, recordsOf, isItem, sheetKinds, sheetKindOf, shownOn, recordKindOf, fieldsFor, livesOn, isGroup, sharedOf, isDesk as atDesk, fieldsOf, itemCells, blockOfList, pagesOf, SHEET_LIST_KEYS, fieldShown, givenRecords } from '@vtt/engine';
import { Fragment, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useRoom } from '../../store/room.ts';
import { tableSocket } from '../../api/socket.ts';
import { useReader } from '../../engine/use-calc.ts';
import { secretNow } from '../../engine/rules.ts';
import { maySheet, mayKind, mayField, mayLook, mayArchive, seesField, mayState } from '../../engine/rights.ts';
import { Columns, List, ListItem } from '../../ui/layout.tsx';
import { Card, CardHead, DangerButton, Empty, Fold, Chip, Input, Button, Field, Select, Verdict } from '../../ui/primitives.tsx';
import { SheetView } from '../../sheet/sheet-view.tsx';
import { recordDetails } from '../../sheet/record-view.tsx';
import { useSession } from '../../store/session.ts';
import { SceneLine } from './scene-line.tsx';
import { NewSheet } from './new-sheet.tsx';
import { Lobby } from './lobby.tsx';
import { useShownRoom, LangSwitch } from './shown.tsx';
import { Hanging } from './hanging.tsx';
import { StatesHost } from './states.tsx';
import { hangable } from './states-kit.ts';
import { useAim } from './aim.tsx';
import { HealthLine, closedTags, sceneRoom, viewerOf } from './health.tsx';
import { LooksEditor } from './looks-edit.tsx';
import { ArchiveSection } from './archive.tsx';
import { Journal } from './journal.tsx';
import { Badges } from '../../ui/badges.tsx';
import { useNarrow } from '../../ui/narrow.ts';
import { Face } from '../../ui/face.tsx';
import { BarSpace } from './bar.tsx';
import { SoloActions, SoloTop } from './solo-actions.tsx';
import type { Sheet, System, RoomState, Owned, CompendiumRecord, SheetList } from '@vtt/schema';
import { ThingsList, ThingLine } from '../../sheet/things-list.tsx';
import { FieldCell } from '../../sheet/field-cell.tsx';
import { missingOf } from '../../sheet/missing.ts';
import { courseOf } from '../../sheet/growth.ts';
import type { GrowthControls } from '../../sheet/growth-bar.tsx';
import { useT } from '../../i18n/play.ts';
import { Frozen } from '../../ui/frozen.ts';
import { SheetTurnStrip } from './turn-strip.tsx';

export function SheetScreen() {
  const room = useShownRoom();
  return (
    <>
      <SheetScreenBody />
      {room ? <StatesHost room={room} /> : null}
    </>
  );
}

function SheetScreenBody() {
  const t = useT('play');
  const room = useShownRoom();
  const mySheetId = useRoom(s => s.mySheetId);
  const pickSheet = useRoom(s => s.pickSheet);
  const narrow = useNarrow();
  const me = useSession(s => s.userId);

  if (!room) return <Lobby />;
  if (room.solo) return <SoloSheet room={room} />;
  if (narrow) return <NarrowSheets room={room} />;

  const sheet = room.sheets.find(s => s.id === mySheetId) ?? null;

  const mineNow = room.members.find(member => member.userId === me);
  const newLabel = mineNow?.role !== 'gm' && !mineNow?.sheetId ? t('table.newSheet.player') : t('sheet.add');
  const rest = sheet && !atDesk(sheet) ? sideLists(room.system as System, !isGroup(sheet, room.sheets)) : [];

  return (
    <Columns
      left={{
        head: t('sheet.tableSheets'),
        tools: <LangSwitch />,
        body: (
          <>
            {room.sheets.length === 0
              ? <Empty
                  title={t('sheet.none')}
                  hint={t('sheet.noneHint')}
                  action={<NewSheet room={room} label={newLabel} />}
                />
              : (
                <List>
                  {room.sheets.map(item => (
                    <ListItem
                      key={item.id}
                      name={item.name ?? item.id}
                      meta={atDesk(item) ? t('sheet.shared') : isGroup(item, room.sheets) ? t('sheet.group') : sheetKindOf(room.system as System, item)?.label ?? t('sheet.badge.sheet')}
                      active={item.id === mySheetId}
                      onClick={() => pickSheet(item.id)}
                    />
                  ))}
                </List>
              )}
            {room.sheets.length === 0 ? null : <NewSheet room={room} label={newLabel} />}
          </>
        ),
      }}
      main={{
        body: sheet
          ? <SheetBody key={sheet.id} room={room} sheet={sheet} />
          : <Empty title={t('sheet.pickLeft')} hint={t('sheet.pickLeftHint')} />,
      }}
      right={sheet && !atDesk(sheet) && rest.length ? { head: t('sheet.side'), body: <SidePanel room={room} sheet={sheet} lists={rest} /> } : undefined}
    />
  );
}

const NONE_KIND = '';

function NarrowSheets({ room }: { room: RoomState }) {
  const t = useT('play');
  const me = useSession(s => s.userId);
  const mySheetId = useRoom(s => s.mySheetId);
  const pickSheet = useRoom(s => s.pickSheet);
  const system = room.system as System;
  const gm = room.members.some(member => member.userId === me && member.role === 'gm');
  const [kindAt, setKindAt] = useState<string | null>(null);
  const mine = room.members.find(member => member.userId === me)?.sheetId ?? null;
  const shown = gm ? room.sheets.find(sheet => sheet.id === mySheetId) : room.sheets.find(sheet => sheet.id === mine);
  const kinds = sheetKinds(system);
  const rest = shown && !atDesk(shown) ? sideLists(system, !isGroup(shown, room.sheets)) : [];

  if (shown) {
    return (
      <Columns main={{
        body: (
          <>
            {gm ? <div><Button size="sm" variant="ghost" onClick={() => pickSheet(null)}>{t('shell.sheets.back')}</Button></div> : null}
            <SheetBody key={shown.id} room={room} sheet={shown} />
            {rest.length ? <SidePanel room={room} sheet={shown} lists={rest} /> : null}
            <BarSpace />
          </>
        ),
      }} />
    );
  }

  const row = (sheet: Sheet, meta: string | undefined, onClick: () => void) => (
    <ListItem key={sheet.id} icon={<Face sheet={sheet} name={sheet.name ?? sheet.id} className="face--sm" />} name={sheet.name ?? sheet.id} meta={meta} onClick={onClick} />
  );

  if (!gm) {
    const free = room.sheets.filter(sheet => !atDesk(sheet) && !isGroup(sheet, room.sheets)
      && !room.members.some(member => member.sheetId === sheet.id)
      && !(room.scene && sideOf(sceneRoom(room), viewerOf(room, me), sheet.id) !== 'ally'));
    return (
      <Columns main={{
        body: (
          <>
            <span className="faint">{t('shell.mine.pick')}</span>
            {free.length === 0
              ? <Empty title={t('shell.mine.none')} action={<NewSheet room={room} label={t('table.newSheet.player')} />} />
              : <List>{free.map(sheet => row(sheet, t('sheet.claim.free'), () => tableSocket.claimSheet(room.id, sheet.id)))}</List>}
            {free.length === 0 ? null : <NewSheet room={room} label={t('table.newSheet.player')} />}
            <BarSpace />
          </>
        ),
      }} />
    );
  }

  const people = room.sheets.filter(sheet => !atDesk(sheet));
  const desk = room.sheets.find(atDesk);
  const known = new Set(kinds.map(([key]) => key));
  const kindOf = (sheet: Sheet) => (sheet.of && known.has(sheet.of) ? sheet.of : NONE_KIND);
  const items = [
    ...kinds.map(([key, kind]) => ({ key, label: kind.label ?? key, count: people.filter(sheet => kindOf(sheet) === key).length })),
    ...(people.some(sheet => kindOf(sheet) === NONE_KIND) && kinds.length ? [{ key: NONE_KIND, label: t('shell.sheets.noKind'), count: people.filter(sheet => kindOf(sheet) === NONE_KIND).length }] : []),
  ];
  const at = kindAt !== null && items.some(item => item.key === kindAt) ? kindAt : items[0]?.key ?? NONE_KIND;
  const list = (kinds.length ? people.filter(sheet => kindOf(sheet) === at) : people)
    .map(sheet => row(sheet, isGroup(sheet, room.sheets) ? t('sheet.group') : undefined, () => pickSheet(sheet.id)));
  const listing = <List>{list}</List>;
  const plus = <NewSheet room={room} kind={at} inline label={t('table.newSheet.plus')} ariaLabel={t('table.newSheet.title')} />;
  const add = <NewSheet room={room} label={t('sheet.add')} />;
  return (
    <Columns main={{
      body: (
        <>
          {desk ? <List>{row(desk, t('sheet.shared'), () => pickSheet(desk.id))}</List> : null}
          {room.sheets.length === 0 ? <Empty title={t('shell.sheets.none')} hint={t('sheet.noneHint')} action={add} /> : null}
          {items.length ? (
            <Badges items={items} value={at} onChange={setKindAt} label={t('shell.bar.sheets')} trail={plus}>{listing}</Badges>
          ) : <>{listing}{room.sheets.length === 0 ? null : add}</>}
          <BarSpace />
        </>
      ),
    }} />
  );
}

function SoloSheet({ room }: { room: RoomState }) {
  const t = useT('play');
  const ts = useT('sheet');
  const me = useSession(s => s.userId);
  const leave = useRoom(s => s.leave);
  const offline = useRoom(s => s.offline);
  const holder = room.members.find(m => m.userId === me)?.sheetId;
  const sheet = room.sheets.find(s => s.id === holder) ?? null;
  const rest = sheet ? sideLists(room.system as System, !isGroup(sheet, room.sheets)) : [];
  return (
    <Columns
      main={{
        body: (
          <>
            <div className="solo-head">
              <Button size="sm" variant="quiet" onClick={leave}>{`← ${t('sheet.solo.back')}`}</Button>
              <div className="solo-head__title">
                <b>{ts('solo.title', { name: room.title })}</b>
                <span className="faint">{ts('solo.sub')}</span>
              </div>
              <LangSwitch />
            </div>
            {offline ? <Verdict tone="warn">{t('sheet.solo.offline')}</Verdict> : null}
            <Frozen.Provider value={offline}>
              <div className="solo-frozen">
                {sheet ? <SheetBody key={sheet.id} room={room} sheet={sheet} /> : <Empty title={t('sheet.none')} />}
              </div>
            </Frozen.Provider>
          </>
        ),
      }}
      right={sheet && rest.length ? { head: t('sheet.side'), body: <Frozen.Provider value={offline}><div className="solo-frozen"><SidePanel room={room} sheet={sheet} lists={rest} /></div></Frozen.Provider> } : undefined}
    />
  );
}

export function SheetPeek({ room, sheet }: { room: RoomState; sheet: Sheet }) {
  const rest = atDesk(sheet) ? [] : sideLists(room.system as System, !isGroup(sheet, room.sheets));
  return (
    <div className="stack">
      <SheetBody key={sheet.id} room={room} sheet={sheet} />
      {rest.length ? <SidePanel room={room} sheet={sheet} lists={rest} /> : null}
    </div>
  );
}

function useEditing(sheetId: string): boolean {
  return useRoom(s => !s.offline && (s.editingId === sheetId || s.filling === sheetId));
}

function SheetBody({ room, sheet }: { room: RoomState; sheet: Sheet }) {
  const t = useT('play');
  const ts = useT('sheet');
  const editing = useEditing(sheet.id);
  const setEditing = (next: boolean) => useRoom.getState().editSheet(next ? sheet.id : null);
  const me = useSession(s => s.userId);
  const isDesk = atDesk(sheet);
  const asGroup = !isDesk && isGroup(sheet, room.sheets);
  const shared = useMemo(() => sharedOf(room.system as System, room.sheets), [room.system, room.sheets]);
  const system = room.system as System;
  const scope = isDesk ? 'desk' : asGroup ? 'group' : 'sheet';
  const every = useMemo(() => fieldsFor(system, scope), [system, scope]);
  const closed = useMemo(() => closedTags(room, me, sheet.id), [room, me, sheet.id]);
  const fields = useMemo(() => every.filter(field => seesField(room, me, sheet.id, field) && !closed.has(field.tag) && fieldShown(system, sheet, field)), [every, room, me, sheet, closed, system]);
  const reader = useReader(system, sheet, room.compendium, isDesk || asGroup ? null : shared, isDesk ? 'desk' : undefined);
  const kinds = sheetKinds(room.system as System);
  const kind = sheetKindOf(room.system as System, sheet);
  const hasGroups = fieldsOf(system).some(field => livesOn(field) === 'group');
  const only = kind?.blocks?.length ? fields.filter(shownOn(system, sheet)).map(f => f.tag) : undefined;
  const offline = useRoom(state => state.offline);
  const editable = !offline && maySheet(room, me, sheet.id);
  const mine = room.members.find(m => m.userId === me);
  const mayDrop = !isDesk && !room.solo && (mine?.role === 'gm' || mine?.sheetId === sheet.id);
  const [claims, setClaims] = useState<string[]>([]);
  const claimable = useMemo(() => claimWords(system), [system]);
  const [second, setSecond] = useState('');
  const [versus, setVersus] = useState('');
  const pairs = useMemo(() => pairFields(system), [system]);
  const openRolls = useMemo(() => fieldsOf(system).some(openRoll), [system]);
  const [at, setAt] = useState<string | null>(null);
  const paged = !isDesk && !asGroup && pagesOf(system).length > 0;
  const own = !isDesk && !asGroup;
  const inBlock = (list: SheetList) => own && blockOfList(system, list) !== undefined;
  const pieces = useSheetPieces(room, sheet);
  const left = useMemo(() => (only ? fields.filter(field => only.includes(field.tag)) : fields)
    .filter(field => mayField(room, me, sheet.id, field.tag) && missingOf(system, sheet, field)).length, [fields, only, room, me, sheet, system]);

  const log = useRoom(s => s.log);
  const roomError = useRoom(s => s.error);
  const course = own ? courseOf(system, sheet) : null;
  const grow: GrowthControls | undefined = course?.level && editable && mayField(room, me, sheet.id, course.level.tag) ? {
    compendium: room.compendium,
    error: roomError,
    onLevel: (tag, value) => tableSocket.setValue(room.id, sheet.id, tag, value),
    onPick: (slot, record, on, inst) => tableSocket.setBelonging(room.id, sheet.id, 'has', record, on, undefined, on ? { pick: slot } : inst ? { inst } : {}),
  } : undefined;

  return (
    <>
      {room.solo ? <SoloTop room={room} /> : null}
      {isDesk ? <span className="faint">{t('sheet.deskNote')}</span> : (
        <div className="inline">
          {room.solo ? null : <ClaimRow room={room} sheet={sheet} />}
          <span className="spacer" />
          {editable ? (
            <Button size="sm" variant={editing ? 'primary' : undefined} title={ts('shift.editHint')} onClick={() => setEditing(!editing)}>
              {editing ? ts('shift.done') : left ? ts('shift.editLeft', { count: left }) : ts('shift.edit')}
            </Button>
          ) : null}
          {mayDrop ? <DangerButton size="sm" onConfirm={() => tableSocket.dropSheet(room.id, sheet.id)}>{t('sheet.drop')}</DangerButton> : null}
        </div>
      )}
      {!isDesk && editable && (claimable.length || pairs.length || openRolls) ? (
        <div className="inline inline--tight roll-claims">
          {claimable.length ? <span className="faint">{t('sheet.claimsFor')}</span> : null}
          {claimable.map(([key, label]) => (
            <Chip key={key} active={claims.includes(key)} onClick={() => setClaims(claims.includes(key) ? claims.filter(one => one !== key) : [...claims, key])}>{label}</Chip>
          ))}
          {pairs.length ? (
            <>
              <span className="faint">{t('sheet.second')}</span>
              <Select value={second} options={[['', t('sheet.same')], ...pairs.map(field => [field.tag, field.label ?? field.tag] as const)] as never} onChange={setSecond} />
            </>
          ) : null}
          {openRolls ? (
            <>
              <span className="faint">{t('sheet.difficulty')}</span>
              <Input type="number" value={versus} onChange={setVersus} />
            </>
          ) : null}
        </div>
      ) : null}
      {!isDesk && !asGroup && hasGroups && mine?.role === 'gm' ? (
        <Field label={t('sheet.groupLabel')}>
          <Select
            value={sheet.group ?? ''}
            options={[['', t('sheet.noGroup')], ...room.sheets
              .filter(other => other.id !== sheet.id && !atDesk(other) && !other.group)
              .map(other => [other.id, other.name ?? other.id] as const)] as never}
            onChange={next => tableSocket.setSheetGroup(room.id, sheet.id, next || null)}
          />
        </Field>
      ) : null}
      {!isDesk && kinds.length && editable ? (
        <Field label={t('sheet.kind')}>
          <Select
            value={sheet.of ?? ''}
            options={[['', t('sheet.noKind')], ...kinds.filter(([key]) => key === sheet.of || mayKind(room, me, sheet.id, key)).map(([key, k]) => [key, k.label ?? key] as const)] as never}
            onChange={next => tableSocket.setSheetKind(room.id, sheet.id, next || null)}
          />
        </Field>
      ) : null}
      {!isDesk && !inBlock('hanging') ? pieces.hangingNow : null}
      {isDesk ? null : <HealthLine room={room} sheet={sheet} />}
      {isDesk || asGroup ? null : <SheetTurnStrip room={room} sheet={sheet} />}
      <SheetView
        system={system}
        fields={fields}
        sheet={sheet}
        reader={reader}
        only={only}
        {...(grow ? { grow } : {})}
        {...(paged ? { pages: { at, onAt: setAt } } : {})}
        {...(own ? { lists: pieces.bare } : {})}
        badge={isDesk ? t('sheet.badge.desk') : kind?.label ?? t('sheet.badge.sheet')}
        onChange={editable ? (tag, value) => tableSocket.setValue(room.id, sheet.id, tag, value) : undefined}
        onShift={editable ? (tag, by) => tableSocket.shiftValue(room.id, sheet.id, tag, by) : undefined}
        mayEdit={tag => mayField(room, me, sheet.id, tag)}
        editing={editing}
        {...(!offline && mayLook(room, me, sheet.id) ? { onLook: (id: string) => tableSocket.setLooks(room.id, sheet.id, sheet.looks ?? [], id) } : {})}
        onRoll={offline ? undefined : tag => {
          const rolled = fieldsOf(system).find(field => field.tag === tag);
          const pair = rolled?.roll?.pair === true && second !== '' ? second : undefined;
          const named = rolled !== undefined && openRoll(rolled) && versus.trim() !== '' && Number.isFinite(Number(versus)) ? Number(versus) : undefined;
          tableSocket.rollField(room.id, sheet.id, tag, secretNow(room, useRoom.getState().secret) && room.members.some(m => m.userId === useSession.getState().userId && m.role === 'gm'), claims, pair, named);
          setClaims([]);
          setSecond('');
          setVersus('');
        }}
      />
      {!isDesk && !asGroup && editing && mayLook(room, me, sheet.id) ? <LooksEditor key={sheet.id} roomId={room.id} sheet={sheet} byHealth={sheet.looks?.find(look => look.id === room.faces?.[sheet.id])?.label ?? null} /> : null}
      {!isDesk && !asGroup && editing ? <ArchiveSection roomId={room.id} sheet={sheet} may={mayArchive(room, me, sheet.id)} /> : null}
      {room.solo ? (
        <Card>
          <CardHead title={t('sheet.solo.journal')} />
          <Journal log={log} still empty={t('sheet.solo.journalEmpty')} />
        </Card>
      ) : null}
    </>
  );
}

function ClaimRow({ room, sheet }: { room: RoomState; sheet: Sheet }) {
  const t = useT('play');
  const userId = useSession(s => s.userId);
  const me = room.members.find(m => m.userId === userId);
  const holder = room.members.find(m => m.sheetId === sheet.id);
  if (me?.role === 'gm') {
    if (holder) {
      return (
        <div className="inline inline--tight">
          <span className="faint">{t('sheet.claim.playing', { name: holder.name })}</span>
          {room.scene && !isGroup(sheet, room.sheets) ? <span className="faint">{t('sheet.onScene.label')}: {t('scene.side.pc')}</span> : null}
        </div>
      );
    }
    if (room.scene && !isGroup(sheet, room.sheets)) return <SceneLine room={room} sheet={sheet} />;
    return <span className="faint">{t('sheet.claim.unclaimed')}</span>;
  }
  if (holder && holder.userId === userId) {
    return (
      <div className="inline inline--tight">
        <Chip active>{t('sheet.claim.yours')}</Chip>
        <Button size="sm" variant="ghost" onClick={() => tableSocket.claimSheet(room.id, null)}>{t('sheet.claim.release')}</Button>
      </div>
    );
  }
  if (holder) return <span className="faint">{t('sheet.claim.playingOnly', { name: holder.name })}</span>;
  if (room.scene && userId && sideOf(sceneRoom(room), viewerOf(room, userId), sheet.id) !== 'ally') return null;
  return (
    <div className="inline inline--tight">
      <span className="faint">{t('sheet.claim.free')}</span>
      <Button size="sm" onClick={() => tableSocket.claimSheet(room.id, sheet.id)}>{t('sheet.claim.take')}</Button>
    </div>
  );
}

function actionsOf(sheet: Sheet, room: RoomState): { id: string; label: string }[] {
  try {
    return availableActions(sheet, { system: room.system, compendium: room.compendium });
  } catch {
    return [];
  }
}

function shelvesOf<T extends CompendiumRecord>(system: System, items: readonly T[], query: string): [string, T[]][] {
  const needle = query.trim().toLocaleLowerCase('ru');
  const order = blockNames(system);
  const shelves = new Map<string, T[]>();
  for (const item of items) {
    if (needle && !(item.label ?? item.id).toLocaleLowerCase('ru').includes(needle)) continue;
    const block = blockOf(system, recordKindOf(system, item.table)) ?? NO_BLOCK;
    shelves.set(block, [...(shelves.get(block) ?? []), item]);
  }
  const at = (block: string) => (block === NO_BLOCK ? Infinity : order.indexOf(block) < 0 ? order.length : order.indexOf(block));
  return [...shelves].sort(([a], [b]) => at(a) - at(b));
}

const sideLists = (system: System, own: boolean): SheetList[] =>
  SHEET_LIST_KEYS.filter(list => !own || blockOfList(system, list) === undefined);

function SidePanel({ room, sheet, lists }: { room: RoomState; sheet: Sheet; lists: SheetList[] }) {
  const pieces = useSheetPieces(room, sheet);
  return (
    <>
      {lists.includes('actions') ? pieces.actions : null}
      {lists.includes('things') ? pieces.things : null}
    </>
  );
}

function useSheetPieces(room: RoomState, sheet: Sheet): { hangingNow: ReactNode; hanging: ReactNode; things: ReactNode; actions: ReactNode; bare: Record<SheetList, ReactNode> } {
  const editing = useEditing(sheet.id);
  const t = useT('play');
  const ts = useT('sheet');
  const aim = useAim(room.id);
  const me = useSession(s => s.userId);
  const [query, setQuery] = useState('');
  const [picking, setPicking] = useState(false);
  const available = actionsOf(sheet, room);

  const system = room.system as System;
  const records = recordsOf(room.compendium);
  const owned = (id: string) => (sheet.has ?? []).find(entry => entry.of === id);
  const copies = (id: string) => (sheet.has ?? []).filter(entry => entry.of === id);
  const keyOf = (entry: { of: string; id?: string }) => entry.id ?? entry.of;
  const labelOf = (key: string) => {
    const entry = (sheet.has ?? []).find(one => keyOf(one) === key);
    const record = entry ? records.find(one => one.id === entry.of) : undefined;
    const same = entry ? copies(entry.of) : [];
    return `${record?.label ?? key}${same.length > 1 ? ` №${same.indexOf(entry!) + 1}` : ''}`;
  };
  const inside = (key: string): Set<string> => {
    const out = new Set([key]);
    for (let grew = true; grew;) {
      grew = false;
      for (const one of sheet.has ?? []) if (one.in && out.has(one.in) && !out.has(keyOf(one))) { out.add(keyOf(one)); grew = true; }
    }
    return out;
  };
  const belong = (id: string, entry: { of: string; id?: string }, change: { on: boolean; off?: boolean; in?: string | null }) =>
    tableSocket.setBelonging(room.id, sheet.id, 'has', id, change.on, change.off, { inst: keyOf(entry), ...(change.in !== undefined ? { in: change.in } : {}) });

  const toggle = (list: 'has' | 'effects', id: string, on: boolean, off?: boolean) =>
    tableSocket.setBelonging(room.id, sheet.id, list, id, on, off);

  const items = records.filter(record => isItem(system, record));
  const actions = records.filter(record => !isItem(system, record));
  const granted = useMemo(() => new Set(givenRecords(system, sheet)), [system, sheet]);
  const carried = items.filter(item => owned(item.id) || granted.has(item.id)).length;
  const known = actions.filter(action => owned(action.id) || granted.has(action.id)).length;
  const shared = useMemo(() => sharedOf(system, room.sheets), [system, room.sheets]);
  const reader = useReader(system, sheet, room.compendium, isGroup(sheet, room.sheets) ? null : shared);
  const itemDetails = (item: (typeof items)[number], entry: Owned): string =>
    recordDetails(item, system, room.compendium, { entry, ...(reader.measure ? { count: reader.measure } : {}) })
      .map(line => `${line.label}: ${line.value}`).join(' · ');

  const add = (id: string) => (copies(id).length
    ? tableSocket.setBelonging(room.id, sheet.id, 'has', id, true, false, { add: true })
    : toggle('has', id, true));
  const hints = useMemo(() => new Map(records.filter(record => isItem(system, record))
    .map(item => [item.id, recordDetails(item, system, room.compendium).map(line => `${line.label}: ${line.value}`).join(' · ')])), [records, system, room.compendium]);
  const shelves = shelvesOf(system, items, query);

  const mine = items.filter(item => copies(item.id).length || granted.has(item.id));

  const hangList = hangable(system, sheet);

  const hangOpen = (
    <Button size="sm" variant="ghost" ariaLabel={t('states.openOf', { name: sheet.name ?? sheet.id })} onClick={() => aim.setStates(sheet.id, true)}>{t('states.open')}</Button>
  );
  const hangFold = hangList.length || (sheet.effects ?? []).length ? hangOpen : null;
  const hangingNow = hangFold ? (
    <Card>
      <CardHead title={t('sheet.hangingNow')} actions={hangOpen} />
      <Hanging
        room={room} sheet={sheet}
        onRemove={entry => tableSocket.setBelonging(room.id, sheet.id, 'effects', entry.effectId, false, undefined, entry.inst ? { inst: entry.inst } : {})}
        may={entry => mayState(room, me, sheet.id, entry.effectId, false, entry.inst)}
      />
    </Card>
  ) : null;
  const hanging = hangingNow;
  const thingsKinds = (system.blocks ?? []).find(block => block.list === 'things')?.kinds;
  const thingsBody = (
    <>
        {items.length === 0
          ? <span className="faint">{t('sheet.noItems')}</span>
          : (
            <div className="stack stack--tight">
              <ThingsList system={system} kinds={thingsKinds} records={mine} row={item => (!copies(item.id).length ? [{ of: item.id }] : copies(item.id)).map((entry, at) => {
                if (!copies(item.id).length) return <ThingLine key={item.id} label={`${item.label ?? item.id} · ${ts('grow.fromClass')}`} active details={itemDetails(item, entry)} />;
                const hosts = (sheet.has ?? []).filter(one => !inside(keyOf(entry)).has(keyOf(one)));
                const cells = itemCells(system, room.compendium, sheet, keyOf(entry));
                const may = cells.length > 0 && mayField(room, me, sheet.id, cells[0]!.tag);
                return (
                  <ThingLine key={keyOf(entry)} label={labelOf(keyOf(entry))} active={!entry.off} details={itemDetails(item, entry)}
                    more={may ? (
                      <Fold title={t('sheet.values')} count={cells.length}>
                        <div className="stack stack--tight">
                          {cells.map(cell => (
                            <FieldCell
                              key={cell.tag} field={cell.field} system={system} sheet={sheet}
                              reader={{ ...reader, storedOf: () => cell.value }}
                              editing={editing}
                              onChange={(tag, value) => tableSocket.setValue(room.id, sheet.id, tag, value)}
                            />
                          ))}
                        </div>
                      </Fold>
                    ) : null}
                    actions={<>
                      <Chip onClick={() => belong(item.id, entry, { on: true, off: !entry.off })}>{entry.off ? t('sheet.bag') : t('sheet.worn')}</Chip>
                      <Chip onClick={() => belong(item.id, entry, { on: false })}>{t('sheet.dropItem')}</Chip>
                      {at === 0 ? <Chip onClick={() => add(item.id)}>{t('sheet.another')}</Chip> : null}
                      {hosts.length ? (
                        <Select
                          value={entry.in ?? ''}
                          options={[['', t('sheet.standsAlone')], ...hosts.map(one => [keyOf(one), t('sheet.inside', { name: labelOf(keyOf(one)) })] as const)] as never}
                          onChange={next => belong(item.id, entry, { on: true, off: Boolean(entry.off), in: next || null })}
                        />
                      ) : null}
                    </>} />
                );
              })} />
              {mine.length === 0 ? <span className="faint">{t('sheet.noGear')}</span> : null}
              <div className="inline inline--tight">
                <Chip active={picking} onClick={() => setPicking(!picking)}>{picking ? t('sheet.closePick') : t('sheet.addItem')}</Chip>
              </div>
              {picking ? (
                <div className="stack stack--tight">
                  <Input value={query} onChange={setQuery} placeholder={t('sheet.findByName')} />
                  {shelves.length === 0
                    ? <span className="faint">{t('sheet.nothingFound')}</span>
                    : shelves.map(([block, list]) => (
                      <Fragment key={block}>
                        <h4 className="sheet-section__title">{blockLabel(room.system, block)}</h4>
                        <div className="inline inline--tight">
                          {list.map(item => (
                            <Chip key={item.id} active={copies(item.id).length > 0} title={hints.get(item.id) || undefined} onClick={() => add(item.id)}>
                              {item.label ?? item.id}
                            </Chip>
                          ))}
                        </div>
                      </Fragment>
                    ))}
                </div>
              ) : null}
            </div>
          )}
    </>
  );
  const things = <Fold title={t('sheet.gear')} count={carried}>{thingsBody}</Fold>;
  const actionsList = (
    <>
      <Fold title={t('sheet.apply')} count={available.length} open>
        {room.solo
          ? <SoloActions room={room} sheet={sheet} />
          : available.length === 0
          ? <span className="faint">{t('sheet.nothingToApply')}</span>
          : available.map(action => (
            <Card key={action.id} tone="flat">
              <span className="nowrap" title={t('sheet.appliesAtTable')}>{action.label}</span>
            </Card>
          ))}
      </Fold>

      <Fold title={t('sheet.known')} count={known}>
        {actions.length === 0
          ? <span className="faint">{t('sheet.noActions')}</span>
          : (
            <div className="inline inline--tight">
              {actions.map(action => (granted.has(action.id) ? (
                <Chip key={action.id} active>{action.label ?? action.id} · {ts('grow.fromClass')}</Chip>
              ) : (
                <Chip
                  key={action.id}
                  active={Boolean(owned(action.id))}
                  onClick={() => toggle('has', action.id, !owned(action.id))}
                >
                  {action.label ?? action.id}
                </Chip>
              )))}
            </div>
          )}
      </Fold>
    </>
  );
  const bare = {
    hanging: (
      <>
        {(sheet.effects ?? []).length
          ? <Hanging room={room} sheet={sheet} onRemove={entry => tableSocket.setBelonging(room.id, sheet.id, 'effects', entry.effectId, false, undefined, entry.inst ? { inst: entry.inst } : {})}
        may={entry => mayState(room, me, sheet.id, entry.effectId, false, entry.inst)} />
          : <span className="faint">{t('hanging.none')}</span>}
        {hangFold}
      </>
    ),
    things: thingsBody,
    actions: actionsList,
  };
  return { hangingNow, hanging, things, actions: actionsList, bare };
}

export function pairFields(system: System) {
  return fieldsOf(system).filter(field => field.roll?.pair === true);
}

export function openRoll(field: { roll?: { threshold?: unknown; under?: unknown } }): boolean {
  return field.roll !== undefined && field.roll.threshold === undefined && !field.roll.under;
}
