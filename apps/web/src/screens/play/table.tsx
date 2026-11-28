import { aimOf, expectAction, availableActions, isDesk, isGroup, fieldsFor, sheetKinds, distanceOf, distanceWords, fieldsOf, claimWords, baseValue, shiftOf, Views, isService, isSecret, healthSpec } from '@vtt/engine';
import { UpgradeNote } from './upgrade.tsx';
import { SceneSection, HealthRules } from './scene.tsx';
import { shownDigest, toneOf } from './health.tsx';
import { mayAnswer, mayAllowItems, mayField, seesField } from '../../engine/rights.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useRoom } from '../../store/room.ts';
import { tableSocket } from '../../api/socket.ts';
import { ActionForm } from './action-form.tsx';
import type { ActionRequest } from './action-form.tsx';
import { Columns } from '../../ui/layout.tsx';
import { Badges } from '../../ui/badges.tsx';
import { useNarrow } from '../../ui/narrow.ts';
import { Card, CardHead, Button, Empty, Verdict, Chip, Fold, Input, Select } from '../../ui/primitives.tsx';
import { Lobby } from './lobby.tsx';
import { useShownRoom, LangSwitch } from './shown.tsx';
import { useSession } from '../../store/session.ts';
import { Face } from '../../ui/face.tsx';
import type { RoomState, Sheet, System } from '@vtt/schema';
import { useReader } from '../../engine/use-calc.ts';
import { FieldCell } from '../../sheet/field-cell.tsx';
import { CombatBar } from './combat.tsx';
import { Journal } from './journal.tsx';
import { SceneTurn } from './turn-strip.tsx';
import { Prompt } from './prompt.tsx';
import { claimsOf, ClaimWordsRow, listActions, unpaidWhy, isBlind } from './action-kit.tsx';
import { Hanging } from './hanging.tsx';
import { QUESTION_ID } from './pending-bar.tsx';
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
  return narrow ? <NarrowTable room={room} parts={parts} /> : <WideTable room={room} parts={parts} />;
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

function useParts(room: RoomState, aim: Aim, narrow: boolean): Parts {
  const t = useT('play');
  const log = useRoom(s => s.log);
  const error = useRoom(s => s.error);
  const setError = useRoom(s => s.setError);
  const leave = useRoom(s => s.leave);

  const { from, to, pinned, moving, setMoving } = aim;
  const [acted, setActed] = useState(false);
  const elsewhere = (message: string | null) => { setActed(false); setError(message); };
  const viewerId = useSession(s => s.userId);
  const gm = room.members.some(member => member.userId === viewerId && member.role === 'gm');

  const sender = room.sheets.find(s => s.id === from) ?? null;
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
  const clock = room.clock;
  const turn = clock && clock.round > 0 ? clock.active : null;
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
  const me = room.members.find(member => member.userId === viewerId)?.sheetId ?? null;
  const pick: Pick = {
    from, to, turn, party, me,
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
      {room.pending ? <div id={QUESTION_ID}><Prompt room={room} onError={elsewhere} /></div> : null}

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
              {list.map(one => <Piece key={one.sheet.id} sheet={one.sheet} room={room} pick={pick} pinned={pinned} hidden={one.hidden} fixed={!grid || isGroup(one.sheet, room.sheets)} />)}
            </div>
          ) : null))}
        </div>
        <NewSheet room={room} />
      </Card>

      {desk && deskFields.length ? <DeskPanel room={room} desk={desk} /> : null}

      {people.length ? <Actions
        room={room}
        sender={sender}
        targets={targets}
        to={to}
        repeating={repeating}
        mine={aim.mine}
        theirs={aim.theirs}
        setMine={aim.setMine}
        setTheirs={aim.setTheirs}
        onDrop={index => aim.setTo(ids => ids.filter((_, at) => at !== index))}
        places={room.places}
        refused={acted ? error : null}
        onError={message => { setActed(true); setError(message); }}
        onClear={aim.clear}
        onSelf={() => { if (sender) aim.setTo(ids => (ids.includes(sender.id) ? ids : [...ids, sender.id])); }}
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
  onPick: (id: string) => void;
}

function Piece({ sheet, room, pick, pinned, field, fixed, hidden }: {
  sheet: Sheet; room: RoomState; pick: Pick; pinned: string; field?: boolean; fixed?: boolean; hidden?: boolean;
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
  return (
    <button
      type="button"
      draggable={!fixed}
      onDragStart={fixed ? undefined : e => { e.dataTransfer.setData('text/plain', sheet.id); e.dataTransfer.effectAllowed = 'move'; }}
      className={`token ${field ? 'token--field' : 'token--cast'} ${hidden ? 'token--hidden' : ''} ${party.size ? (party.has(sheet.id) ? 'token--ally' : 'token--foe') : ''} ${sheet.id === from ? 'token--from' : ''} ${to.includes(sheet.id) ? 'token--to' : ''} ${sheet.id === turn ? 'token--turn' : ''}`}
      title={field
        ? (sheet.id === turn ? t('table.piece.turnOf', { name }) : name)
        : `${sheet.id === from ? t('table.piece.actor') : to.includes(sheet.id) ? t('table.piece.target') : t('table.piece.click')}${word ? ` · ${word}` : ''}${hidden ? ` · ${t('scene.hidden')}` : ''}`}
      onClick={() => pick.onPick(sheet.id)}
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
      {field || !word ? null : <span className="token__step">{word}</span>}
      {field ? null : sheet.id === turn ? <span className="token__turn">{t('table.piece.turn')}</span> : null}
      {field || !pinned || digest ? null : <span className="token__hp num">{String(shown?.value ?? '—')}</span>}
      {field || digest?.value === undefined ? null : <span className="token__hp num">{String(digest.value)}</span>}
      {field || digest?.share === undefined || digest.value !== undefined ? null : <span className="token__bar" role="img" aria-label={t('health.share', { n: digest.share })}><span className="token__bar-fill" style={{ width: `${digest.share}%` }} /></span>}
      {field || !pinned || !shown?.by ? null : <span className="token__shift">{shown.by > 0 ? '↑ +' : '↓ −'}{Math.abs(shown.by)}</span>}
      {field ? null : <Hanging room={room} sheet={sheet} compact limit={3} />}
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

function Actions({ room, sender, targets, to, repeating, mine, theirs, setMine, setTheirs, onDrop, places, refused, onError, onClear, onSelf }: {
  room: RoomState;
  to: string[];
  mine: string[];
  theirs: string[];
  setMine: (words: string[]) => void;
  setTheirs: (words: string[]) => void;
  repeating: boolean;
  onDrop: (index: number) => void;
  places?: RoomState['places'];
  sender: Sheet | null;
  targets: Sheet[];
  refused: string | null;
  onClear: () => void;
  onSelf: () => void;
  onError: (message: string | null) => void;
}) {
  const t = useT('play');
  const said = useRef<HTMLDivElement>(null);
  useEffect(() => { if (refused) said.current?.scrollIntoView?.({ block: 'nearest' }); }, [refused]);
  const aimed = JSON.stringify(to);
  const myId = useSession(s => s.userId);
  const leading = room.members.some(m => m.userId === myId && m.role === 'gm');
  const blind = useMemo(() => isBlind(room.system as System, leading), [leading, room.system]);
  const unpaid = useMemo(() => {
    const out = new Map<string, string>();
    if (!sender || blind) return out;
    for (const action of listActions(room, sender)) {
      const why = unpaidWhy(room, sender.id, action.manual ? [] : JSON.parse(aimed) as string[], action.id);
      if (why) out.set(action.id, why);
    }
    return out;
  }, [room, sender, aimed, blind]);
  const secret = useRoom(s => s.secret) && leading;
  const setSecret = useRoom(s => s.setSecret);
  const claimable = claimWords(room.system as System);
  const wordOf = (key: string) => claimable.find(([one]) => one === key)?.[1] ?? key;
  const flip = (list: string[], key: string) =>
    (list.includes(key) ? list.filter(k => k !== key) : [...list, key]);

  if (!sender) {
    return <Empty title={t('table.actions.who')} hint={t('table.actions.whoHint')} />;
  }

  let available: { id: string; label: string; manual?: string }[] = [];
  try {
    available = availableActions(sender, { system: room.system, compendium: room.compendium });
  } catch (err) {
    onError((err as Error).message);
  }

  const strict = room.rules?.payment === 'strict';
  const note = leading ? null : t(room.rules?.payment === 'trust' ? 'table.actions.payTrust' : 'table.actions.payAsk');
  const ready = available.filter(action => !unpaid.has(action.id));
  const reasons = [...new Set(available.flatMap(action => unpaid.get(action.id) ?? []))];
  const form = (action: { id: string; label: string; manual?: string }) => (
    <ActionForm
      key={action.id}
      system={room.system as System}
      compendium={room.compendium}
      actor={sender}
      targets={targets}
      places={places}
      picked={to.length}
      {...(action.manual ? { manual: true } : {
      aim: (request: ActionRequest) => aimOf(
        { system: room.system as System, compendium: room.compendium, clock: room.clock ?? null, sheets: room.sheets },
        { actionId: request.actionId, fromId: sender.id, toIds: [], ...(request.inputs ? { inputs: request.inputs } : {}) }) })}
      actionId={action.id}
      label={action.label}
      disabled={Boolean(room.pending)}
      blocked={strict ? unpaid.get(action.id) ?? null : null}
      soft={strict ? null : unpaid.get(action.id) ?? null}
      strict={strict}
      note={note}
      canWaive={leading}
      refuse={request => (blind ? null : unpaidWhy(room, sender.id, action.manual ? [] : to, request.actionId, request.inputs))}
      expect={request => {
        if (!sender || blind) return null;
        const chosen = to;
        const found = expectAction(
          { system: room.system as never, compendium: room.compendium as never, clock: room.clock ?? null },
          room.sheets as never,
          {
            actionId: request.actionId, fromId: sender.id, toIds: chosen,
            ...(request.inputs ? { inputs: request.inputs } : {}),
            ...claimsOf(sender.id, targets, mine, theirs),
          });
        return found.trouble ? t('table.actions.wontWork', { why: found.trouble }) : found.lines.join('\n');
      }}
      onAct={request => {
        onError(null);
        tableSocket.act({
          roomId: room.id, actionId: request.actionId,
          fromId: sender.id, toIds: action.manual ? [] : to,
          ...(request.waive ? { waive: true } : {}),
          ...(request.inputs ? { inputs: request.inputs } : {}),
          ...claimsOf(sender.id, targets, mine, theirs),
          ...(secret ? { hidden: true } : {}),
        });
        setMine([]);
        setTheirs([]);
      }}
    />
  );

  return (
    <Card>
      <CardHead
        title={t('table.actions.acts', { name: sender.name })}
        badge={targets.length
          ? <span className="inline inline--tight aim-chips">{to.map((id, index) => {
            const name = room.sheets.find(sheet => sheet.id === id)?.name ?? id;
            return repeating
              ? <Chip key={`${id}|${index}`} onRemove={() => onDrop(index)}>{t('table.actions.at', { name })}</Chip>
              : <Chip key={id}>{t('table.actions.at', { name })}</Chip>;
          })}</span>
          : <span className="faint">{t('table.actions.noTargets')}</span>}
        actions={<>
          {targets.some(sheet => sheet.id === sender.id) ? null : <Button size="sm" variant="ghost" onClick={onSelf}>{t('table.actions.self')}</Button>}
          <Button size="sm" variant="ghost" onClick={onClear}>{t('table.actions.clear')}</Button>
        </>}
      />
      {claimable.length && available.length ? (
        <Fold
          title={t('table.actions.edits')}
          summary={[...mine, ...theirs].length
            ? [...mine.map(k => `${sender.name}: ${wordOf(k)}`), ...theirs.map(k => t('table.actions.theirs', { word: wordOf(k) }))].join(', ')
            : t('table.actions.nothingClaimed')}
        >
          <div className="stack stack--tight">
            <ClaimWordsRow label={t('table.actions.rollsOf', { name: sender.name })} words={claimable} picked={mine} onToggle={key => setMine(flip(mine, key))} />
            {targets.length ? <ClaimWordsRow label={t('table.actions.rollsTargets')} words={claimable} picked={theirs} onToggle={key => setTheirs(flip(theirs, key))} /> : null}
          </div>
        </Fold>
      ) : null}
      {leading ? (
        <div className="inline inline--tight">
          <Chip active={secret} onClick={() => setSecret(!secret)}>{t('table.actions.secret')}</Chip>
          <span className="faint">{secret ? t('table.actions.secretOn') : t('table.actions.secretOff')}</span>
        </div>
      ) : null}
      {refused ? <div ref={said}><Verdict tone="bad">{refused}</Verdict></div> : null}
      {available.length === 0
        ? <span className="faint">
            {t('table.actions.none')}
          </span>
        : (
          <>
            {ready.length ? <div className="inline inline--tight actions">{ready.map(form)}</div> : null}
            {reasons.map(reason => (
              <div key={reason} className="actions-off">
                <span className="faint">{reason}</span>
                {!strict && note ? <span className="faint">{note}</span> : null}
                <div className="inline inline--tight actions">{available.filter(action => unpaid.get(action.id) === reason).map(form)}</div>
              </div>
            ))}
          </>
        )}
    </Card>
  );
}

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
    </div>
  );
}
