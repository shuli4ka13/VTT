import { availableActions, isDesk, fieldsFor, fieldsOf, fieldShown, isService, isSecret, healthSpec, tableColumnsOf } from '@vtt/engine';
import { UpgradeNote } from './upgrade.tsx';
import { TableRulesEditor } from '../../ui/table-rules.tsx';
import type { Field as FieldModel } from '@vtt/engine';
import { SceneSection, SceneViewTop, HealthRules } from './scene.tsx';
import { mayAnswer, mayAllowItems, mayField, seesField } from '../../engine/rights.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useInRouterContext, useNavigate, useSearchParams } from 'react-router';
import { useRoom, useAheadRules, sendRules } from '../../store/room.ts';
import { tableSocket } from '../../api/socket.ts';
import { Stage, BackdropPanel } from './backdrop.tsx';
import { ModulesPanel } from './modules.tsx';
import { Dock } from './dock.tsx';
import { NewSheet } from './new-sheet.tsx';
import { SheetDrawer, DrawerQueue } from '../../ui/sheet-drawer.tsx';
import { Columns } from '../../ui/layout.tsx';
import { Badges } from '../../ui/badges.tsx';
import { useNarrow } from '../../ui/narrow.ts';
import { Card, CardHead, Button, Empty, Verdict, Chip } from '../../ui/primitives.tsx';
import { Lobby } from './lobby.tsx';
import { SheetPeek } from './sheet.tsx';
import { useShownRoom, LangSwitch } from './shown.tsx';
import { useSession } from '../../store/session.ts';
import { useActive } from '../../store/modules.ts';
import type { RoomState, Sheet, System, LogEntry } from '@vtt/schema';
import { useReader } from '../../engine/use-calc.ts';
import { FieldCell } from '../../sheet/field-cell.tsx';
import { CombatBar } from './combat.tsx';
import { Journal } from './journal.tsx';
import { SceneTurn } from './turn-strip.tsx';
import { Prompt } from './prompt.tsx';
import { StatesHost } from './states.tsx';
import { Piece } from './piece.tsx';
import { NovelScene, isNovel } from './novel.tsx';
import { MapScene, isMap } from './map/map.tsx';
import type { Pick } from './piece.tsx';
import { QUESTION_ID, answersMine } from './pending-bar.tsx';
import { useT } from '../../i18n/play.ts';
import { useAim } from './aim.tsx';
import type { Aim } from './aim.tsx';
import { castRows, isDense } from './cast-rows.ts';
import { BarSpace } from './bar.tsx';
import { ShowLayer } from './show-layer.tsx';
import { WidgetStrip, useWidgets, hasWidget } from './widgets.tsx';
import './table.css';

export function TableScreen() {
  const room = useShownRoom();
  return room ? <RoomTable key={room.id} room={room} /> : <Lobby />;
}

function RoomTable({ room }: { room: RoomState }) {
  const narrow = useNarrow();
  const aim = useAim(room.id);
  const parts = useParts(room, aim, narrow);
  return (
    <DrawerQueue>
      {narrow ? <NarrowTable room={room} parts={parts} /> : <WideTable room={room} parts={parts} />}
      {parts.peek}
      <StatesHost room={room} />
      <ShowLayer />
    </DrawerQueue>
  );
}

interface Parts {
  gm: boolean;
  peek: ReactNode;
  scene: ReactNode;
  journal: ReactNode;
  members: ReactNode;
  cast: ReactNode;
  view: ReactNode;
  rules: ReactNode;
  health: ReactNode;
  backdrop: ReactNode;
  modules: ReactNode;
  hasHealth: boolean;
  upgrade: ReactNode;
  itemRights: ReactNode;
  leave: () => void;
}

const NOTE_MS = 4000;
const NOTE_LEN = 40;

function useTargetNotes(roomId: string, log: LogEntry[], mineFrom: string | null): Record<string, string> {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const known = useRef(new Set(log.map(one => one.id)));
  const top = useRef(log.reduce((most, one) => Math.max(most, one.seq ?? -1), -1));
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const mine = useRef(mineFrom);
  mine.current = mineFrom;
  useEffect(() => {
    const fresh = log.filter(one => !known.current.has(one.id) && (one.seq === undefined || one.seq > top.current));
    for (const one of log) known.current.add(one.id);
    top.current = log.reduce((most, one) => Math.max(most, one.seq ?? -1), top.current);
    for (const head of fresh) {
      if (head.hidden || !head.to || !head.lines?.length || (head.from && mine.current === head.from)) continue;
      const text = head.lines.at(-1)!;
      const short = text.length > NOTE_LEN ? `…${text.slice(1 - NOTE_LEN)}` : text;
      const to = head.to;
      setNotes(was => ({ ...was, [to]: short }));
      const timer = setTimeout(() => {
        timers.current.delete(timer);
        setNotes(was => {
          if (was[to] !== short) return was;
          const { [to]: _gone, ...rest } = was;
          return rest;
        });
      }, NOTE_MS);
      timers.current.add(timer);
    }
  }, [log]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); timers.current.clear(); }, []);
  useEffect(() => { setNotes({}); }, [roomId]);
  return notes;
}

function PeekWhole({ id }: { id: string }) {
  const t = useT('play');
  const inRouter = useInRouterContext();
  return inRouter ? <PeekWholeLink id={id} label={t('table.peek.whole')} /> : null;
}

function PeekWholeLink({ id, label }: { id: string; label: string }) {
  const navigate = useNavigate();
  return <Button size="sm" onClick={() => { useRoom.getState().pickSheet(id); navigate('/play/sheet'); }}>{label}</Button>;
}

function useParts(room: RoomState, aim: Aim, narrow: boolean): Parts {
  const t = useT('play');
  const log = useRoom(s => s.log);
  const error = useRoom(s => s.error);
  const setError = useRoom(s => s.setError);
  const leave = useRoom(s => s.leave);

  const { to, pinned, moving, setMoving } = aim;
  const [acted, setActed] = useState(false);
  const [peeking, setPeeking] = useState(false);
  const [backdropAsking, setBackdropAsking] = useState(false);
  const elsewhere = (message: string | null) => { setActed(false); setError(message); };
  const viewerId = useSession(s => s.userId);
  const gm = room.members.some(member => member.userId === viewerId && member.role === 'gm');

  const me = room.members.find(member => member.userId === viewerId)?.sheetId ?? null;
  const turn = room.clock && room.clock.round > 0 ? room.clock.active : null;
  const derived = gm ? turn ?? me : me;
  const from = aim.from ?? (aim.freed || !derived || !room.sheets.some(s => s.id === derived) ? null : derived);
  const sender = room.sheets.find(s => s.id === from) ?? null;
  const lastFrom = useRef(from);
  const { follow, release, markTurn, seen } = aim;
  useEffect(() => {
    if (!seen) { markTurn(turn); }
    else if (seen.turn !== turn) {
      const next = derived && room.sheets.some(s => s.id === derived) ? derived : null;
      if (!gm && me && aim.from === me) release(turn);
      else follow(next, lastFrom.current !== next, turn);
    }
    lastFrom.current = from;
  });
  const targets = room.sheets.filter(s => to.includes(s.id));
  const repeating = useMemo(() => {
    if (!sender) return false;
    try {
      return availableActions(sender, { system: room.system, compendium: room.compendium })
        .some(action => (room.system.effects?.[action.effect]?.params ?? []).some(param => param.kind === 'sheet' && param.repeat));
    } catch { return false; }
  }, [sender, room.system, room.compendium]);
  const people = room.sheets.filter(s => !isDesk(s));
  const desk = room.sheets.find(isDesk) ?? null;
  const deskFields = fieldsOf(room.system).filter(f => f.lives === 'desk' && !hasWidget(f, gm));
  const widgets = useWidgets(room, narrow);
  const rows = useMemo(
    () => castRows({ sheets: room.sheets, scene: room.scene, members: room.members, gm }),
    [room.sheets, room.scene, room.members, gm],
  );
  const party = room.scene
    ? new Set(rows.bottom.map(one => one.sheet.id))
    : new Set(room.members.map(member => member.sheetId).filter((id): id is string => Boolean(id)));
  const notes = useTargetNotes(room.id, log, aim.sent?.from ?? null);
  const { sent, setSent, setResult } = aim;
  const waiting = Boolean(room.pending);
  useEffect(() => {
    if (!sent || waiting) return;
    let entry: LogEntry | undefined;
    log.forEach((one, index) => {
      if (one.lines?.length && one.from === sent.from && (one.seq === undefined ? index >= sent.at : one.seq > sent.seq)) entry = one;
    });
    if (!entry) return;
    setResult(entry);
    setSent(null);
  }, [sent, waiting, log, setSent, setResult]);
  const pending = room.pending ?? null;
  const closedAsk = useRoom(s => s.closedAsk);
  const closeAsk = useRoom(s => s.closeAsk);
  const hiddenAsk = Boolean(pending && (pending.sheetId === '' || (pending.options.length === 0 && pending.hidden)));
  const askMine = Boolean(pending && !hiddenAsk && answersMine(room, viewerId));
  const pick: Pick = {
    from, to, turn, party, me, notes,
    onStates: id => aim.setStates(id),
    onPick: id => {
      if (id === from) { aim.setFrom(null); setMoving(false); return; }
      if (!from) { aim.setFrom(id); aim.setTo(ids => ids.filter(one => one !== id)); return; }
      aim.setTo(ids => (ids.includes(id) && !repeating ? ids.filter(one => one !== id) : [...ids, id]));
    },
  };

  const peekSheet = gm ? sender : room.sheets.find(s => s.id === me) ?? null;
  const peekOpen = peeking && peekSheet !== null;
  const peekClose = () => setPeeking(false);
  const peekTitle = peekSheet ? peekSheet.name ?? peekSheet.id : '';
  const peekPlayer = peekSheet ? room.members.find(member => member.sheetId === peekSheet.id && member.role !== 'gm')?.name ?? null : null;

  const peek = peekSheet ? (
    <>
      {narrow ? (
        <SheetDrawer slot="sheet" open={peekOpen} onClose={peekClose} title={peekTitle}>
          <SheetPeek room={room} sheet={peekSheet} />
        </SheetDrawer>
      ) : peekOpen ? (
        <aside className="sheet-peek" role="dialog" aria-label={peekTitle}>
          <div className="sheet-peek__head">
            <span className="sheet-peek__title">{peekTitle}</span>
            <span className="sheet-peek__kind">{t('table.peek.kind')}</span>
            {peekPlayer ? <span className="sheet-peek__who">{t('table.peek.plays', { name: peekPlayer })}</span> : null}
            <span className="spacer" />
            <Button size="sm" variant="ghost" ariaLabel={t('table.peek.close')} onClick={peekClose}>×</Button>
          </div>
          <div className="sheet-peek__body"><SheetPeek room={room} sheet={peekSheet} /></div>
          <div className="sheet-peek__foot">
            <PeekWhole id={peekSheet.id} />
            <span className="faint">{t('table.peek.stays')}</span>
          </div>
        </aside>
      ) : null}
    </>
  ) : null;

  const novel = isNovel(room);
  const mapped = isMap(room);
  const scene = (
    <>
      {error && !(acted && sender) && !backdropAsking ? <Verdict tone="bad">{error}</Verdict> : null}

      <CombatBar room={room} onError={elsewhere} />
      <SceneTurn room={room} />
      {pending && !(narrow && askMine) ? <div id={QUESTION_ID}><Prompt room={room} onError={elsewhere} /></div> : null}
      {pending && narrow && askMine ? (
        <SheetDrawer slot="prompt" open={closedAsk !== pending.id} onClose={() => closeAsk(pending.id)} label={pending.question}>
          <div id={QUESTION_ID}><Prompt room={room} onError={elsewhere} /></div>
        </SheetDrawer>
      ) : null}

      <WidgetStrip room={room} list={widgets.top} at="top" />
      <div className={widgets.side.length ? 'scene-side' : 'scene-plain'}>
      <WidgetStrip room={room} list={widgets.side} at="side" />
      <Card>
        <CardHead
          title={novel ? t('novel.title') : mapped ? t('table.map') : t('table.tokens')}
          actions={(
            <>
              {peekSheet ? <Button size="sm" onClick={() => setPeeking(!peeking)}>{t('table.peek.open')}</Button> : null}
              <span className="faint">{t('table.show')}</span>
              <select
                className="select tokens__pin"
                value={pinned}
                onChange={e => aim.setPinned(e.target.value)}
              >
                <option value="">{t('table.nothing')}</option>
                {fieldsOf(room.system)
                  .filter(f => f.lives !== 'desk' && f.value.kind === 'stored' && f.value.type === 'number')
                  .filter(f => !isService(f) && (gm || !isSecret(f)))
                  .filter(f => people.some(sheet => fieldShown(room.system, sheet, f)))
                  .map(f => <option key={f.tag} value={f.tag}>{f.label}</option>)}
              </select>
            </>
          )}
        />
        {people.length ? null : <Empty title={t('table.nobody')} hint={t('table.nobodyHint')} />}
        {novel ? <NovelScene room={room} pick={pick} pinned={pinned} /> : mapped ? (
          <MapScene
            room={room}
            rows={rows}
            pick={pick}
            pinned={pinned}
            gm={gm}
            sender={sender}
            targets={targets}
            moving={moving}
            setMoving={setMoving}
            action={aim.action}
          />
        ) : (
        <Stage art={room.backdrop?.art}>
        <div className="tokens cast">
          {([['foes', rows.top], ['party', rows.bottom]] as const).map(([key, list]) => (list.length ? (
            <div key={key} className={`cast__row cast__row--${key}${isDense(list) ? ' cast__row--dense' : ''}`}>
              {list.map(one => <Piece key={one.sheet.id} sheet={one.sheet} room={room} pick={pick} pinned={pinned} hidden={one.hidden} fixed dense={isDense(list)} />)}
            </div>
          ) : null))}
        </div>
        </Stage>
        )}
        <NewSheet room={room} label={t('sheet.add')} />
      </Card>
      </div>

      {desk && deskFields.length ? <DeskPanel room={room} desk={desk} /> : null}

      {people.length ? <Dock
        room={room}
        narrow={narrow}
        sender={sender}
        targets={targets}
        to={to}
        repeating={repeating}
        mine={aim.mine}
        theirs={aim.theirs}
        setMine={aim.setMine}
        setTheirs={aim.setTheirs}
        onDrop={index => aim.setTo(ids => ids.filter((_, at) => at !== index))}
        refused={acted ? error : null}
        onError={message => { setActed(true); setError(message); }}
        onClear={aim.clear}
        onSelf={() => { if (sender) aim.setTo(ids => (ids.includes(sender.id) ? ids : [...ids, sender.id])); }}
        onSent={id => {
          const now = useRoom.getState().log;
          aim.setResult(null);
          setSent({ from: id, seq: now.reduce((most, one) => Math.max(most, one.seq ?? -1), -1), at: now.length });
        }}
        action={aim.action}
        setAction={aim.setAction}
        more={aim.more}
        setMore={aim.setMore}
        result={aim.result}
        onCloseResult={() => aim.setResult(null)}
      /> : null}
    </>
  );

  return {
    gm,
    peek,
    scene,
    journal: <Journal log={log} />,
    members: (
      <>
        <span className="faint">{t('table.atTable')}</span>
        <div className="inline inline--tight">
          {room.members.map(member => <Chip key={member.userId}>{member.name}</Chip>)}
        </div>
      </>
    ),
    itemRights: <ItemRights room={room} />,
    upgrade: gm ? <UpgradeNote room={room} solo={false} /> : null,
    cast: gm ? <SceneSection room={room} /> : null,
    view: gm ? <SceneViewTop room={room} /> : null,
    rules: gm ? <TableRules room={room} /> : null,
    health: gm ? <HealthRules room={room} /> : null,
    backdrop: gm ? <BackdropPanel room={room} onAsking={setBackdropAsking} /> : null,
    modules: <ModulesPanel room={room} gm={gm} />,
    hasHealth: Boolean(healthSpec(room.system as System)),
    leave,
  };
}

function WideTable({ room, parts }: { room: RoomState; parts: Parts }) {
  const t = useT('play');
  const [open, setOpen] = useState(false);
  return (
    <div className="at-table">
      <Columns
        main={{
          body: (
            <>
              <div className="table-top">
                <span className="table-top__title">{room.title}</span>
                <span className="spacer" />
                {parts.view}
                <LangSwitch />
                <Button size="sm" onClick={() => setOpen(true)}>{t('table.settings.open')}</Button>
                <Button size="sm" variant="ghost" onClick={parts.leave}>{t('table.leave')}</Button>
              </div>
              {parts.scene}
            </>
          ),
        }}
        right={{ head: t('table.journal'), pinned: true, body: parts.journal }}
      />
      {open ? <TableSettings parts={parts} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

type SettingsAt = 'scene' | 'backdrop' | 'visible' | 'rules' | 'people' | 'modules';

function TableSettings({ parts, onClose }: { parts: Parts; onClose: () => void }) {
  const t = useT('play');
  const items: { key: SettingsAt; label: string; body: ReactNode }[] = [
    { key: 'scene' as const, label: t('shell.desk.scene'), body: parts.cast },
    { key: 'backdrop' as const, label: t('shell.desk.backdrop'), body: parts.backdrop },
    { key: 'visible' as const, label: t('shell.desk.health'), body: parts.hasHealth ? parts.health : null },
    { key: 'rules' as const, label: t('shell.desk.rules'), body: parts.rules || parts.itemRights || parts.upgrade ? <>{parts.itemRights}{parts.upgrade}{parts.rules}</> : null },
    { key: 'people' as const, label: t('table.settings.people'), body: parts.members },
    { key: 'modules' as const, label: t('shell.desk.modules'), body: parts.modules },
  ].filter(item => Boolean(item.body));
  const [at, setAt] = useState<SettingsAt>(items[0]?.key ?? 'modules');
  const shown = items.find(item => item.key === at) ?? items[0];
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="table-settings" role="presentation" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="table-settings__box" role="dialog" aria-modal="true" aria-label={t('table.settings.title')}>
        <div className="table-settings__head">
          <h2 className="table-settings__title">{t('table.settings.title')}</h2>
          {parts.gm ? <span className="faint">{t('table.settings.gmOnly')}</span> : null}
          <span className="spacer" />
          <Button size="sm" variant="ghost" aria-label={t('table.settings.close')} onClick={onClose}>×</Button>
        </div>
        <Badges items={items.map(({ key, label }) => ({ key, label }))} value={shown?.key ?? 'modules'} onChange={setAt} label={t('table.settings.title')}>
          <div className="stack stack--tight table-settings__body">{shown?.body}</div>
        </Badges>
      </section>
    </div>
  );
}

type DeskAt = 'scene' | 'backdrop' | 'visible' | 'rules' | 'modules';

function NarrowTable({ room, parts }: { room: RoomState; parts: Parts }) {
  const t = useT('play');
  const [params] = useSearchParams();
  const view = params.get('view');
  const [deskAt, setDeskAt] = useState<DeskAt>(params.get('module') ? 'modules' : 'scene');
  let body: ReactNode = parts.scene;
  if (view === 'chat') {
    body = <Badges items={[{ key: 'system', label: t('shell.chat.system') }]} value="system" onChange={() => undefined} label={t('shell.bar.chat')}>{parts.journal}</Badges>;
  } else if ((view === 'desk' || params.get('module')) && !parts.gm) {
    body = <div className="stack stack--tight">{parts.modules}</div>;
  } else if (view === 'desk' || params.get('module')) {
    const items: { key: DeskAt; label: string }[] = [
      { key: 'scene', label: t('shell.desk.scene') },
      { key: 'backdrop', label: t('shell.desk.backdrop') },
      ...(parts.hasHealth ? [{ key: 'visible' as const, label: t('shell.desk.health') }] : []),
      { key: 'modules', label: t('shell.desk.modules') },
      { key: 'rules', label: t('shell.desk.rules') },
    ];
    const at = items.some(item => item.key === deskAt) ? deskAt : 'scene';
    body = (
      <Badges items={items} value={at} onChange={setDeskAt} label={t('shell.bar.desk')}>
        <div className="stack stack--tight">
          {at === 'scene' ? parts.cast : null}
          {at === 'backdrop' ? parts.backdrop : null}
          {at === 'visible' ? parts.health : null}
          {at === 'modules' ? parts.modules : null}
          {at === 'rules' ? <>{parts.members}{parts.itemRights}{parts.upgrade}{parts.rules}</> : null}
        </div>
      </Badges>
    );
  }
  return <Columns main={{ body: <>{body}<BarSpace /></> }} key={room.id} />;
}

function DeskPanel({ room, desk }: { room: RoomState; desk: Sheet }) {
  const t = useT('play');
  useActive();
  const userId = useSession(s => s.userId);
  const gm = room.members.some(m => m.userId === userId && m.role === 'gm');
  const system = room.system as System;
  const reader = useReader(system, desk, room.compendium, null, 'desk');
  return (
    <Card>
      <CardHead title={t('table.desk.title')} actions={<span className="faint">{gm ? t('table.desk.mine') : t('table.desk.gm')}</span>} />
      <div className="row">
        {fieldsFor(system, 'desk').filter(field => !hasWidget(field, gm) && seesField(room, userId, desk.id, field)).map(field => {
          const open = gm && mayField(room, userId, desk.id, field.tag);
          return (
            <FieldCell
              key={field.tag} field={field} system={system} sheet={desk} reader={reader}
              onChange={open ? (tag, value) => tableSocket.setValue(room.id, desk.id, tag, value) : undefined}
              onShift={open ? (tag, by) => tableSocket.shiftValue(room.id, desk.id, tag, by) : undefined}
            />
          );
        })}
      </div>
    </Card>
  );
}

export { mayAnswer };

function ItemRights({ room }: { room: RoomState }) {
  const t = useT('play');
  const myId = useSession(s => s.userId);
  const players = room.members.filter(member => member.role !== 'gm');
  const allowers = players.filter(member => mayAllowItems(room, myId, member.userId));
  if (allowers.length) {
    return (
      <div className="inline inline--tight">
        <span className="faint">{t('table.items.byGm')}</span>
        {players.map(member => (
          <Chip
            key={member.userId}
            active={Boolean(member.editsItems)}
            title={t('table.items.toggle')}
            onClick={() => tableSocket.allowItems(room.id, member.userId, !member.editsItems)}
          >
            {member.name}
          </Chip>
        ))}
      </div>
    );
  }
  const names = [t('table.items.gm'), ...players.filter(member => member.editsItems).map(member => member.name)];
  return <span className="faint">{t('table.items.byList', { names: names.join(', ') })}</span>;
}

function TableRules({ room }: { room: RoomState }) {
  const t = useT('play');
  const userId = useSession(s => s.userId);
  const system = room.system as System;
  const rules = useAheadRules(room);
  const desk = room.sheets.find(isDesk) ?? null;
  const settings = useMemo(() => settingFields(system), [system]);
  const reader = useReader(system, desk, room.compendium, null, 'desk');
  return (
    <div className="stack stack--tight table-rules">
      <span className="faint">{t('table.rules.title')}</span>
      <TableRulesEditor
        system={system}
        rules={rules}
        sheets={room.sheets}
        onChange={next => sendRules(room.id, next)}
      />
      {desk && settings.length ? (
        <>
          <span className="faint">{t('table.rules.system')}</span>
          <div className="row">
            {settings.map(field => {
              const open = mayField(room, userId, desk.id, field.tag);
              return (
                <FieldCell
                  key={field.tag} field={field} system={system} sheet={desk} reader={reader}
                  onChange={open ? (tag, value) => tableSocket.setValue(room.id, desk.id, tag, value) : undefined}
                  onShift={open ? (tag, by) => tableSocket.shiftValue(room.id, desk.id, tag, by) : undefined}
                />
              );
            })}
          </div>
        </>
      ) : null}
    </div>
  );
}

export function settingFields(system: System): FieldModel[] {
  return fieldsFor(system, 'desk').filter(field => {
    const table = system.tables?.[field.home];
    return table?.owner === 'desk' && tableColumnsOf(system, table)?.some(column => column.key === field.tag && column.setting === true);
  });
}
