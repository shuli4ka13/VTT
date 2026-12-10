import { isGroup } from '@vtt/engine';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { RoomState, Sheet } from '@vtt/schema';
import { tableSocket } from '../../api/socket.ts';
import { useRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { mayState } from '../../engine/rights.ts';
import { useT } from '../../i18n/play.ts';
import { useT as useCommon } from '../../i18n/index.ts';
import { useNarrow } from '../../ui/narrow.ts';
import { SheetDrawer } from '../../ui/sheet-drawer.tsx';
import { Badges } from '../../ui/badges.tsx';
import { Face } from '../../ui/face.tsx';
import { StateIcon } from '../../ui/state-icon.tsx';
import { Input, Verdict } from '../../ui/primitives.tsx';
import { hangingOf } from './hanging.tsx';
import { biggest, foldersOf, hangable, inFight, lastsOf, pushRecent, readRecent } from './states-kit.ts';
import type { LastsPick } from './states-kit.ts';
import { useAim } from './aim.tsx';
import { justHeld } from './hold.ts';
import './states.css';

const PICKS: LastsPick[] = ['rules', 'turn', 'rounds', 'forever'];

function StatesBody({ room, sheet, narrow, expanded, pick, rounds, onLasts }: {
  room: RoomState; sheet: Sheet; narrow: boolean; expanded: boolean;
  pick: LastsPick; rounds: string; onLasts: (pick: LastsPick, rounds: string) => void;
}) {
  const t = useT('play');
  const me = useSession(s => s.userId);
  const error = useRoom(s => s.error);
  const system = room.system;
  const list = useMemo(() => hangable(system, sheet), [system, sheet]);
  const placeable = (id: string, on: boolean, inst?: string) => mayState(room, me, sheet.id, id, on, inst);
  const canPlace = list.some(([id]) => placeable(id, true));
  const worn = hangingOf(room, sheet);
  const [open, setOpen] = useState(!narrow || expanded || !canPlace);
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState(() => readRecent(room.id));
  const other = t('states.other');
  const folders = useMemo(() => foldersOf(system, list, other), [system, list, other]);
  const [folder, setFolder] = useState(() => biggest(folders));
  const group = isGroup(sheet, room.sheets);
  const fight = inFight(room.clock) && !room.solo;
  const inOrder = Boolean(room.clock?.order.includes(sheet.id));
  const options = PICKS.filter(one => !group || one === 'rules' || one === 'forever');
  const chosen = fight && options.includes(pick) && !(pick === 'turn' && !inOrder) ? pick : 'rules';
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? list.filter(([id, effect]) => (effect.label ?? id).toLowerCase().includes(needle))
    : (folders.find(one => one.key === folder) ?? folders[0])?.list ?? [];
  const recents = recent.map(id => list.find(([key]) => key === id)).filter((one): one is (typeof list)[number] => Boolean(one));

  const place = (id: string) => {
    useRoom.getState().setError(null);
    const mine = worn.filter(one => one.entry.effectId === id);
    const stack = system.effects[id]?.reapply === 'stack';
    if (mine.length && !stack) {
      tableSocket.setBelonging(room.id, sheet.id, 'effects', id, false);
      return;
    }
    const lasts = lastsOf(chosen, rounds);
    tableSocket.setBelonging(room.id, sheet.id, 'effects', id, true, undefined, lasts ? { lasts } : {});
    setRecent(was => pushRecent(room.id, was, id));
  };

  const tile = ([id, effect]: [string, (typeof list)[number][1]], mini = false) => {
    const label = effect.label ?? id;
    const count = worn.filter(one => one.entry.effectId === id).length;
    const allowed = placeable(id, count === 0 || effect.reapply === 'stack');
    if (mini) {
      return (
        <button
          key={id}
          type="button"
          className={`states__mini${count ? ' states__mini--on' : ''}`}
          aria-pressed={count > 0}
          aria-label={label}
          disabled={!allowed}
          title={label}
          onClick={() => place(id)}
        >
          <StateIcon icon={effect.icon} label={label} size="row" decorative />
        </button>
      );
    }
    return (
      <button
        key={id}
        type="button"
        className={`states__tile${count ? ' states__tile--on' : ''}`}
        aria-pressed={count > 0}
        disabled={!allowed}
        title={effect.description ?? label}
        onClick={() => place(id)}
      >
        <StateIcon icon={effect.icon} label={label} size="grid" decorative />
        <span className="states__cap">{label}</span>
        {count > 1 ? <span className="states__n">×{count}</span> : null}
      </button>
    );
  };

  const hanging = (
    <div className="states__hanging">
      {worn.length === 0 ? <span className="faint">{t('states.none')}</span> : (
        <>
          {narrow && canPlace ? (
            <button type="button" className="states__fold" aria-expanded={open} onClick={() => setOpen(on => !on)}>
              {t('states.hanging', { n: worn.length })}
            </button>
          ) : <span className="states__fold states__fold--plain">{t('states.hanging', { n: worn.length })}</span>}
          {open ? (
            <div className="states__rows">
              {worn.map(one => (
                <div key={one.key} className="states__row">
                  <StateIcon icon={one.icon} label={one.label} size="row" decorative />
                  <span className="states__what">
                    <span className="states__name">{one.label}</span>
                    {one.description ? <span className="faint states__desc">{one.description}</span> : null}
                    {one.held ? <span className="faint">{t('states.heldBy', { name: one.held })}</span> : null}
                  </span>
                  <span className="faint states__left">{one.left ?? one.reminder ?? t('hanging.forever')}</span>
                  {placeable(one.entry.effectId, false, one.entry.inst) ? (
                    <button
                      type="button"
                      className="hang__x"
                      title={t('hanging.remove')}
                      aria-label={t('hanging.removeNamed', { name: one.label })}
                      onClick={() => { useRoom.getState().setError(null); tableSocket.setBelonging(room.id, sheet.id, 'effects', one.entry.effectId, false, undefined, one.entry.inst ? { inst: one.entry.inst } : {}); }}
                    >{t('states.remove')}</button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  if (!canPlace) {
    return (
      <div className="states">
        {error ? <Verdict tone="bad">{error}</Verdict> : null}
        {narrow || !worn.length ? null : <p className="states__hint">{t('states.hintLook', { n: worn.length })}</p>}
        {hanging}
        <span className="faint">{t('states.readOnly')}</span>
      </div>
    );
  }

  const grid = shown.length ? shown.map(one => tile(one)) : <span className="faint">{t('states.nothing')}</span>;
  return (
    <div className="states">
      {error ? <Verdict tone="bad">{error}</Verdict> : null}
      {narrow ? null : <p className="states__hint">{worn.length ? t('states.hint', { n: worn.length }) : t('states.hintNone')}</p>}
      {hanging}
      {fight ? (
        <div className="states__lastline">
        <span className="states__label">{t('states.lasts.label')}</span>
        <div className="states__lasts" role="group" aria-label={t('states.lasts.label')}>
          {options.map(one => {
            const off = one === 'turn' && !inOrder;
            return (
              <Fragment key={one}>
                <button
                  type="button"
                  className={`chip chip--action states__pick${chosen === one ? ' chip--on' : ''}`}
                  aria-pressed={chosen === one}
                  disabled={off}
                  title={off ? t('states.lasts.notInOrder') : undefined}
                  onClick={() => onLasts(one, rounds)}
                >{t(`states.lasts.${one}`)}</button>
                {one === 'rounds' && chosen === 'rounds' ? (
                  <input
                    className="input states__rounds"
                    type="text"
                    inputMode="numeric"
                    value={rounds}
                    aria-label={t('states.lasts.count')}
                    onChange={event => onLasts('rounds', event.target.value.replace(/\D/g, '').slice(0, 2))}
                  />
                ) : null}
              </Fragment>
            );
          })}
        </div>
        </div>
      ) : null}
      <Input value={query} onChange={setQuery} placeholder={t('states.find')} />
      {recents.length && !needle ? (
        <div className="states__recent" role="group" aria-label={t('states.recent')}>
          <span className="states__label">{t('states.recent')}</span>
          <div className="states__recent-row">
            {recents.map(one => tile(one, true))}
          </div>
        </div>
      ) : null}
      {folders.length > 1 && !needle ? <span className="states__label">{t('states.folders')}</span> : null}
      {folders.length > 1 && !needle ? (
        <Badges items={folders.map(one => ({ key: one.key, label: one.label, count: one.list.length }))} value={folder} onChange={setFolder} label={t('states.folders')} still>
          <div className="states__grid">{grid}</div>
        </Badges>
      ) : <div className="states__grid">{grid}</div>}
    </div>
  );
}

function WideWindow({ onClose, title, children }: { onClose: () => void; title: ReactNode; children: ReactNode }) {
  const common = useCommon('common');
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="states-win">
      <div className="states-win__scrim" data-testid="states-scrim" onClick={onClose} />
      <div className="states-win__panel" role="dialog" aria-modal="true">
        <div className="states-win__head">
          <span className="states-win__title">{title}</span>
          <button type="button" className="states-win__close" aria-label={common('close')} onClick={onClose}>×</button>
        </div>
        <div className="states-win__body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function StatesHost({ room }: { room: RoomState }) {
  const t = useT('play');
  const aim = useAim(room.id);
  const narrow = useNarrow();
  const setError = useRoom(s => s.setError);
  const { states, setStates } = aim;
  const sheet = states ? room.sheets.find(one => one.id === states.sheet) ?? null : null;
  const wanted = states?.sheet ?? null;
  useEffect(() => { if (wanted) setError(null); }, [wanted, setError]);
  const closer = useRef(setStates);
  closer.current = setStates;
  const missing = Boolean(states && !sheet);
  useEffect(() => { if (missing) closer.current(null); }, [missing]);
  useEffect(() => () => closer.current(null), []);
  if (!states || !sheet) return null;
  const name = sheet.name ?? sheet.id;
  const close = () => { if (!justHeld()) setStates(null); };
  const title = <span className="states__who"><Face sheet={sheet} name={name} className="face--sm" /><span>{name}</span></span>;
  const heading = t('states.openOf', { name });
  const body = (
    <div className="states-guard" onClickCapture={event => { if (justHeld()) { event.stopPropagation(); event.preventDefault(); } }}>
      <StatesBody key={sheet.id} room={room} sheet={sheet} narrow={narrow} expanded={states.expanded} pick={states.lasts} rounds={states.rounds} onLasts={aim.setLasts} />
    </div>
  );
  return narrow
    ? <SheetDrawer slot="states" open onClose={close} label={name} title={title}>{body}</SheetDrawer>
    : <WideWindow onClose={close} title={heading}>{body}</WideWindow>;
}
