import { availableActions, isDesk, isGroup, fieldsFor, sheetKinds, distanceOf, distanceWords, fieldsOf, baseValue, shiftOf, Views, isService, isSecret, healthSpec } from '@vtt/engine';
import { UpgradeNote } from './upgrade.tsx';
import { SceneSection, HealthRules } from './scene.tsx';
import { shownDigest, toneOf } from './health.tsx';
import { mayAnswer, mayAllowItems, mayField, seesField } from '../../engine/rights.ts';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useRoom } from '../../store/room.ts';
import { tableSocket } from '../../api/socket.ts';
import { Dock } from './dock.tsx';
import { SheetDrawer, DrawerQueue } from '../../ui/sheet-drawer.tsx';
import { Columns } from '../../ui/layout.tsx';
import { Badges } from '../../ui/badges.tsx';
import { useNarrow } from '../../ui/narrow.ts';
import { Card, CardHead, Button, Empty, Verdict, Chip, Input, Select } from '../../ui/primitives.tsx';
import { Lobby } from './lobby.tsx';
import { useShownRoom, LangSwitch } from './shown.tsx';
import { useSession } from '../../store/session.ts';
import { Face } from '../../ui/face.tsx';
import type { RoomState, Sheet, System, LogEntry } from '@vtt/schema';
import { useReader } from '../../engine/use-calc.ts';
import { FieldCell } from '../../sheet/field-cell.tsx';
import { CombatBar } from './combat.tsx';
import { Journal } from './journal.tsx';
import { SceneTurn } from './turn-strip.tsx';
import { Prompt } from './prompt.tsx';
import { StatesHost } from './states.tsx';
import { useHold } from './hold.ts';
import { Hanging } from './hanging.tsx';
import { QUESTION_ID, answersMine } from './pending-bar.tsx';
import { useT } from '../../i18n/play.ts';
import { useAim } from './aim.tsx';
import type { Aim } from './aim.tsx';
import { castRows, isDense, onSceneIds } from './cast-rows.ts';
import type { CastRows } from './cast-rows.ts';
import { BarSpace } from './bar.tsx';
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
      <StatesHost room={room} />
    </DrawerQueue>
  );
}

interface Parts {
  gm: boolean;
  scene: ReactNode;
  journal: ReactNode;
  members: ReactNode;
  cast: ReactNode;
  rules: ReactNode;
  health: ReactNode;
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

function useParts(room: RoomState, aim: Aim, narrow: boolean): Parts {
  const t = useT('play');
  const log = useRoom(s => s.log);
  const error = useRoom(s => s.error);
  const setError = useRoom(s => s.setError);
  const leave = useRoom(s => s.leave);

  const { to, pinned, moving, setMoving } = aim;
  const [acted, setActed] = useState(false);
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
  const deskFields = fieldsOf(room.system).filter(f => f.lives === 'desk');
  const grid = narrow ? null : room.system.grid ?? null;
  const rows = useMemo(
    () => castRows({ sheets: room.sheets, scene: room.scene, members: room.members, gm }),
    [room.sheets, room.scene, room.members, gm],
  );
  const standing = useMemo(() => onSceneIds(rows), [rows]);
  const party = room.scene
    ? new Set(rows.bottom.map(one => one.sheet.id))
    : new Set(room.members.map(member => member.sheetId).filter((id): id is string => Boolean(id)));
  const pieces = people.filter(sheet => !isGroup(sheet, room.sheets) && standing.has(sheet.id));
  const offRows: CastRows = grid
    ? { top: rows.top.filter(one => !room.places?.[one.sheet.id]), bottom: rows.bottom.filter(one => !room.places?.[one.sheet.id]) }
    : rows;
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

  const scene = (
    <>
      {error && !(acted && sender) ? <Verdict tone="bad">{error}</Verdict> : null}

      <CombatBar room={room} onError={elsewhere} />
      <SceneTurn room={room} />
      {pending && !(narrow && askMine) ? <div id={QUESTION_ID}><Prompt room={room} onError={elsewhere} /></div> : null}
      {pending && narrow && askMine ? (
        <SheetDrawer slot="prompt" open={closedAsk !== pending.id} onClose={() => closeAsk(pending.id)} label={pending.question}>
          <div id={QUESTION_ID}><Prompt room={room} onError={elsewhere} /></div>
        </SheetDrawer>
      ) : null}

      <Card>
        <CardHead
          title={t('table.tokens')}
          actions={
            <>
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
                  .map(f => <option key={f.tag} value={f.tag}>{f.label}</option>)}
              </select>
            </>
          }
        />
        {people.length ? null : <Empty title={t('table.nobody')} hint={t('table.nobodyHint')} />}
        {grid ? (
          <Field
            room={room}
            people={pieces}
            pick={pick}
            pinned={pinned}
            sender={sender && !isGroup(sender, room.sheets) ? sender : null}
            targets={targets}
            moving={moving}
            setMoving={setMoving}
          />
        ) : null}
        <div
          className={`tokens cast ${grid ? 'tokens--off' : ''}`}
          onDragOver={grid ? (e => e.preventDefault()) : undefined}
          onDrop={grid ? (e => {
            e.preventDefault();
            const id = e.dataTransfer.getData('text/plain');
            if (id && room.places?.[id]) tableSocket.placePiece(room.id, id, null);
          }) : undefined}
        >
          {grid ? <span className="faint tokens__label">{t('table.offField')}</span> : null}
          {([['foes', offRows.top], ['party', offRows.bottom]] as const).map(([key, list]) => (list.length ? (
            <div key={key} className={`cast__row cast__row--${key}${isDense(list) ? ' cast__row--dense' : ''}`}>
              {list.map(one => <Piece key={one.sheet.id} sheet={one.sheet} room={room} pick={pick} pinned={pinned} hidden={one.hidden} fixed={!grid || isGroup(one.sheet, room.sheets)} dense={isDense(list)} />)}
            </div>
          ) : null))}
        </div>
        <NewSheet room={room} />
      </Card>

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
    rules: gm ? <TableRules room={room} /> : null,
    health: gm ? <HealthRules room={room} /> : null,
    hasHealth: Boolean(healthSpec(room.system as System)),
    leave,
  };
}

function WideTable({ room, parts }: { room: RoomState; parts: Parts }) {
  const t = useT('play');
  return (
    <div className="at-table">
      <Columns
        left={{
          head: room.title,
          tools: <><LangSwitch /><Button size="sm" variant="ghost" onClick={parts.leave}>{t('table.leave')}</Button></>,
          body: (
            <div className="stack stack--tight">
              {parts.members}
              {parts.itemRights}
              {parts.upgrade}
              {parts.cast}
              {parts.rules}
              {parts.health}
            </div>
          ),
        }}
        main={{ body: parts.scene }}
        right={{ head: t('table.journal'), pinned: true, body: parts.journal }}
      />
    </div>
  );
}

type DeskAt = 'scene' | 'visible' | 'rules';

function NarrowTable({ room, parts }: { room: RoomState; parts: Parts }) {
  const t = useT('play');
  const [params] = useSearchParams();
  const view = params.get('view');
  const [deskAt, setDeskAt] = useState<DeskAt>('scene');
  let body: ReactNode = parts.scene;
  if (view === 'chat') {
    body = <Badges items={[{ key: 'system', label: t('shell.chat.system') }]} value="system" onChange={() => undefined} label={t('shell.bar.chat')}>{parts.journal}</Badges>;
  } else if (view === 'desk' && parts.gm) {
    const items: { key: DeskAt; label: string }[] = [
      { key: 'scene', label: t('shell.desk.scene') },
      ...(parts.hasHealth ? [{ key: 'visible' as const, label: t('shell.desk.health') }] : []),
      { key: 'rules', label: t('shell.desk.rules') },
    ];
    const at = items.some(item => item.key === deskAt) ? deskAt : 'scene';
    body = (
      <Badges items={items} value={at} onChange={setDeskAt} label={t('shell.bar.desk')}>
        <div className="stack stack--tight">
          {at === 'scene' ? parts.cast : null}
          {at === 'visible' ? parts.health : null}
          {at === 'rules' ? <>{parts.members}{parts.itemRights}{parts.upgrade}{parts.rules}</> : null}
        </div>
      </Badges>
    );
  }
  return <Columns main={{ body: <>{body}<BarSpace /></> }} key={room.id} />;
}

interface Pick {
  me: string | null;
  from: string | null;
  to: string[];
  turn: string | null;
  party: Set<string>;
  notes: Record<string, string>;
  onPick: (id: string) => void;
  onStates: (id: string) => void;
}

function Note({ text }: { text: string }) {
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

function Piece({ sheet, room, pick, pinned, field, fixed, hidden, dense }: {
  sheet: Sheet; room: RoomState; pick: Pick; pinned: string; field?: boolean; fixed?: boolean; hidden?: boolean; dense?: boolean;
}) {
  const t = useT('play');
  const { from, to, turn, party, me } = pick;
  const name = sheet.name ?? sheet.id;
  const userId = useSession(s => s.userId);
  const digest = shownDigest(room, userId, sheet.id);
  const shown = useMemo(() => {
    if (field || !pinned || digest) return undefined;
    try {
      const views = new Views(room.system, room.compendium);
      const shift = shiftOf(room.system, pinned, views.of(room.sheets, views.holderOf(room.sheets, sheet.id, pinned)));
      if (shift && typeof shift.total === 'number' && typeof shift.base === 'number') return { value: shift.total, by: shift.total - shift.base };
      return { value: baseValue(room.system, room.compendium, room.sheets, sheet.id, pinned), by: 0 };
    } catch { return undefined; }
  }, [field, pinned, digest, room.system, room.compendium, room.sheets, sheet.id]);
  const tone = digest?.step ? toneOf(room.system as System, digest.step) : null;
  const word = digest?.step?.label;
  const hold = useHold(() => pick.onStates(sheet.id));
  return (
    <button
      type="button"
      {...hold.handlers}
      draggable={!fixed}
      onDragStart={fixed ? undefined : e => { e.dataTransfer.setData('text/plain', sheet.id); e.dataTransfer.effectAllowed = 'move'; }}
      className={`token ${field ? 'token--field' : 'token--cast'} ${hidden ? 'token--hidden' : ''} ${party.size ? (party.has(sheet.id) ? 'token--ally' : 'token--foe') : ''} ${sheet.id === from ? 'token--from' : ''} ${to.includes(sheet.id) ? 'token--to' : ''} ${sheet.id === turn ? 'token--turn' : ''}`}
      title={field
        ? (sheet.id === turn ? t('table.piece.turnOf', { name }) : name)
        : `${sheet.id === from ? t('table.piece.actor') : to.includes(sheet.id) ? t('table.piece.target') : t('table.piece.click')}${word ? ` · ${word}` : ''}${hidden ? ` · ${t('scene.hidden')}` : ''}`}
      onClick={() => { if (hold.consumed()) return; pick.onPick(sheet.id); }}
    >
      <Face sheet={sheet} name={name} className="token__face">
        {to.includes(sheet.id) ? <span className="token__aim">◎</span> : null}
        {tone ? <span className={`token__dot health-dot health-dot--${tone}`} aria-hidden="true" /> : null}
      </Face>
      {field || (sheet.id !== me && !to.includes(sheet.id)) ? null : (
        <span className="token__tags">
          {sheet.id === me ? <span className="token__tag token__tag--you">{t('table.piece.you')}</span> : null}
          {to.includes(sheet.id) ? <span className="token__tag token__tag--aim">{t('table.piece.aimed')}</span> : null}
        </span>
      )}
      {field ? null : <span className="token__name">{name}</span>}
      {pick.notes[sheet.id] ? <Note text={pick.notes[sheet.id]!} /> : null}
      {field || !word ? null : <span className="token__step">{word}</span>}
      {field ? null : sheet.id === turn ? <span className="token__turn">{t('table.piece.turn')}</span> : null}
      {field || !pinned || digest ? null : <span className="token__hp num">{String(shown?.value ?? '—')}</span>}
      {field || digest?.value === undefined ? null : <span className="token__hp num">{String(digest.value)}</span>}
      {field || digest?.share === undefined || digest.value !== undefined ? null : <span className="token__bar" role="img" aria-label={t('health.share', { n: digest.share })}><span className="token__bar-fill" style={{ width: `${digest.share}%` }} /></span>}
      {field || !pinned || !shown?.by ? null : <span className="token__shift">{shown.by > 0 ? '↑ +' : '↓ −'}{Math.abs(shown.by)}</span>}
      {field ? null : <Hanging room={room} sheet={sheet} compact limit={dense ? 2 : 3} />}
    </button>
  );
}

const FIELD_COLS = 20;
const FIELD_ROWS = 12;

function Field({ room, people, pick, pinned, sender, targets, moving, setMoving }: {
  room: RoomState;
  people: Sheet[];
  pick: Pick;
  pinned: string;
  sender: Sheet | null;
  targets: Sheet[];
  moving: boolean;
  setMoving: (on: boolean) => void;
}) {
  const t = useT('play');
  const system = room.system as System;
  const places = room.places ?? {};
  const standing = people.filter(sheet => places[sheet.id]);
  const cols = Math.max(FIELD_COLS, ...standing.map(sheet => places[sheet.id]!.x + 1));
  const rows = Math.max(FIELD_ROWS, ...standing.map(sheet => places[sheet.id]!.y + 1));
  const at = new Map(standing.map(sheet => [`${places[sheet.id]!.x},${places[sheet.id]!.y}`, sheet]));
  const put = (id: string, x: number, y: number) => {
    tableSocket.placePiece(room.id, id, { x, y });
    setMoving(false);
  };
  const aims = sender && places[sender.id]
    ? targets.filter(sheet => sheet.id !== sender.id).flatMap(sheet => {
      const distance = distanceOf(system, places, sender.id, sheet.id);
      return distance === null ? [] : [t('table.field.aim', { name: sheet.name, from: sender.name, words: distanceWords(system, distance) })];
    })
    : [];
  return (
    <div className="stack stack--tight">
      {sender ? (
        <div className="inline inline--tight">
          <Button size="sm" variant={moving ? 'primary' : 'ghost'} onClick={() => setMoving(!moving)}>
            {moving ? t('table.field.where', { name: sender.name }) : t('table.field.move', { name: sender.name })}
          </Button>
          {places[sender.id] ? <Button size="sm" variant="ghost" onClick={() => { tableSocket.placePiece(room.id, sender.id, null); setMoving(false); }}>{t('table.field.remove')}</Button> : null}
        </div>
      ) : null}
      <div className="field-board" aria-label={t('table.field.label')}>
        <div className="field-board__grid" style={{ gridTemplateColumns: `repeat(${cols}, 40px)`, gridTemplateRows: `repeat(${rows}, 40px)` }}>
          {Array.from({ length: rows * cols }, (_, i) => {
            const x = i % cols;
            const y = Math.floor(i / cols);
            const here = at.get(`${x},${y}`);
            return (
              <div
                key={i}
                className={`field-cell ${moving && !here ? 'field-cell--free' : ''}`}
                data-x={x}
                data-y={y}
                onClick={() => { if (moving && !here && pick.from) put(pick.from, x, y); }}
                onDragOver={e => e.preventDefault()}
                onDrop={e => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData('text/plain');
                  if (id) put(id, x, y);
                }}
              >
                {here ? <Piece sheet={here} room={room} pick={pick} pinned={pinned} field /> : null}
              </div>
            );
          })}
        </div>
      </div>
      {aims.map(line => <span key={line} className="faint">{line}</span>)}
    </div>
  );
}

function NewSheet({ room }: { room: RoomState }) {
  const t = useT('play');
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const kinds = sheetKinds(room.system as System);
  const [of, setOf] = useState(kinds[0]?.[0] ?? '');
  const create = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    useRoom.getState().expectSheet(trimmed, of || undefined);
    tableSocket.createSheet(room.id, trimmed, of || undefined);
    setName('');
  };
  if (!open) return <div><Button size="sm" variant="ghost" onClick={() => setOpen(true)}>{t('sheet.add')}</Button></div>;
  return (
    <div className="new-sheet">
      <Input value={name} onChange={setName} placeholder={t('table.newSheet.name')} autoFocus
        onKeyDown={e => { if (e.key === 'Enter') create(); if (e.key === 'Escape') setOpen(false); }} />
      {kinds.length ? (
        <Select
          value={of}
          label={t('table.newSheet.kind')}
          options={[['', t('sheet.noKind')], ...kinds.map(([key, kind]) => [key, kind.label ?? key] as const)] as never}
          onChange={setOf}
        />
      ) : null}
      <Button size="sm" variant="primary" disabled={!name.trim()} onClick={create}>{t('table.newSheet.create')}</Button>
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>{t('table.newSheet.done')}</Button>
    </div>
  );
}

function DeskPanel({ room, desk }: { room: RoomState; desk: Sheet }) {
  const t = useT('play');
  const userId = useSession(s => s.userId);
  const gm = room.members.some(m => m.userId === userId && m.role === 'gm');
  const system = room.system as System;
  const reader = useReader(system, desk, room.compendium, null, 'desk');
  return (
    <Card>
      <CardHead title={t('table.desk.title')} actions={<span className="faint">{gm ? t('table.desk.mine') : t('table.desk.gm')}</span>} />
      <div className="row">
        {fieldsFor(system, 'desk').filter(field => seesField(room, userId, desk.id, field)).map(field => {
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
  const rules = room.rules ?? {};
  const flip = (key: 'reactionRolls' | 'reactionUseful') => tableSocket.setRules(room.id, { ...rules, [key]: !rules[key] });
  return (
    <div className="stack stack--tight table-rules">
      <span className="faint">{t('table.rules.title')}</span>
      {(['reactionRolls', 'reactionUseful'] as const).map(key => (
        <label key={key} className="table-rules__row">
          <input type="checkbox" checked={Boolean(rules[key])} onChange={() => flip(key)} />
          <span>{t(`table.rules.${key}`)}</span>
        </label>
      ))}
      <div className="table-rules__pick">
        <span>{t('table.rules.payment')}</span>
        <Select<string>
          value={rules.payment ?? ''}
          label={t('table.rules.payment')}
          options={[['', t('table.rules.payAsk')], ['trust', t('table.rules.payTrust')], ['strict', t('table.rules.payStrict')]]}
          onChange={next => {
            const { payment: _, ...rest } = rules;
            tableSocket.setRules(room.id, next ? { ...rest, payment: next as 'trust' | 'strict' } : rest);
          }}
        />
      </div>
      <span className="faint">{t('table.rules.paymentHint')}</span>
      <div className="table-rules__pick">
        <span>{t('table.rules.states')}</span>
        <Select<string>
          value={rules.states && rules.states !== 'self' ? rules.states : ''}
          label={t('table.rules.states')}
          options={[['', t('table.rules.statesSelf')], ['gm', t('table.rules.statesGm')], ['any', t('table.rules.statesAny')]]}
          onChange={next => {
            const { states: _, ...rest } = rules;
            tableSocket.setRules(room.id, next ? { ...rest, states: next as 'gm' | 'any' } : rest);
          }}
        />
      </div>
      <span className="faint">{t('table.rules.statesHint')}</span>
    </div>
  );
}
