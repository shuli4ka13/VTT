import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointer } from 'react';
import { asksOf, distanceOf, distanceWords, faceOf, isGroup } from '@vtt/engine';
import type { RoomState, Sheet, System } from '@vtt/schema';
import { tableSocket } from '../../../api/socket.ts';
import { useSession } from '../../../store/session.ts';
import { useT } from '../../../i18n/play.ts';
import { Face, usePicture } from '../../../ui/face.tsx';
import { StateIcon } from '../../../ui/state-icon.tsx';
import { Button } from '../../../ui/primitives.tsx';
import { hangingOf } from '../hanging.tsx';
import { shownDigest, toneOf } from '../health.tsx';
import { Note, Piece, usePinned } from '../piece.tsx';
import { useTokenStyle, tokenStyleOf } from '../token-style.ts';
import { useActive } from '../../../store/modules.ts';
import type { Pick } from '../piece.tsx';
import { isDense } from '../cast-rows.ts';
import type { CastRows } from '../cast-rows.ts';
import { cellAt, clamp, fit, panBy, zoomAt } from './camera.ts';
import type { Camera, View } from './camera.ts';
import { mapFrame } from './frame.ts';
import type { Frame, FramePiece } from './frame.ts';
import { HOLD_AFTER, IDLE, gesture } from './gesture.ts';
import type { GestureOut, GestureState, PointerIn } from './gesture.ts';
import { makeBrush } from './brush.ts';
import type { Brush } from './brush.ts';
import { paintFrame } from './paint.ts';
import type { Carry } from './paint.ts';

const ZOOM_STEP = 1.25;

export const isMap = (room: RoomState): boolean => room.scene?.mode === 'map';

const cellStyle = (piece: FramePiece, zoom: number): CSSProperties =>
  ({ left: piece.x * zoom, top: piece.y * zoom, width: zoom, height: zoom, '--cell': `${zoom}px` }) as CSSProperties;
const worldStyle = (camera: Camera): CSSProperties => ({ transform: `translate(${camera.x}px, ${camera.y}px)` });
const sizeStyle = (width: number, height: number | undefined): CSSProperties => ({ width, ...(height ? { height } : {}) });

const FALLBACK: View = { w: 800, h: 480 };
const NAME_FROM = 40;

function useBox(): { ref: React.RefObject<HTMLDivElement | null>; view: View } {
  const ref = useRef<HTMLDivElement | null>(null);
  const [view, setView] = useState<View>(FALLBACK);
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const read = () => {
      const box = node.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) setView(was => (was.w === box.width && was.h === box.height ? was : { w: box.width, h: box.height }));
    };
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(read);
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  return { ref, view };
}

function MapPiece({ piece, room, pinned, zoom, carried }: { piece: FramePiece; room: RoomState; pinned: string; zoom: number; carried: boolean }) {
  const t = useT('play');
  const userId = useSession(s => s.userId);
  const digest = shownDigest(room, userId, piece.id);
  const tone = digest?.step ? toneOf(room.system as System, digest.step) : null;
  const number = usePinned(room, piece.id, pinned, Boolean(digest));
  const sheet = room.sheets.find(one => one.id === piece.id)!;
  const style = useTokenStyle(room, piece.id);
  const title = `${piece.picked ? t('table.piece.actor') : piece.target ? t('table.piece.target') : piece.name}${piece.hidden ? ` · ${t('scene.hidden')}` : ''}`;
  const classes = [
    'mapp',
    piece.side === 'none' ? '' : `mapp--${piece.side}`,
    piece.hidden ? 'mapp--hidden' : '',
    carried ? 'mapp--carried' : '',
  ].filter(Boolean).join(' ');
  return (
    <div
      className={classes}
      data-x={piece.x}
      data-y={piece.y}
      data-id={piece.id}
      title={title}
      style={cellStyle(piece, zoom)}
    >
      <Face sheet={sheet} name={piece.name} className="mapp__face">
        {tone ? <span className={`token__dot health-dot health-dot--${tone}`} aria-hidden="true" /> : null}
        {style.frame ? <img className="token__frame" src={style.frame} alt="" draggable={false} /> : null}
      </Face>
      {zoom >= NAME_FROM ? <span className="mapp__name">{piece.name}</span> : null}
      {pinned && !digest ? <span className="token__hp num mapp__hp">{String(number?.value ?? '—')}</span> : null}
      {digest?.value !== undefined ? <span className="token__hp num mapp__hp">{String(digest.value)}</span> : null}
      {piece.icons.length ? (
        <span className="hang hang--compact mapp__icons">
          {piece.icons.map(one => <StateIcon key={one.key} icon={one.icon} art={one.effect ? style.icons[one.effect] : undefined} label={one.label} left={one.left} size="token" />)}
          {piece.more ? <span className="state-icon state-icon--token state-icon--more">+{piece.more}</span> : null}
        </span>
      ) : null}
      {piece.note ? <Note text={piece.note} /> : null}
    </div>
  );
}

export function MapScene({ room, rows, pick, pinned, gm, sender, targets, moving, setMoving, action }: {
  room: RoomState;
  rows: CastRows;
  pick: Pick;
  pinned: string;
  gm: boolean;
  sender: Sheet | null;
  targets: Sheet[];
  moving: boolean;
  setMoving: (on: boolean) => void;
  action: string | null;
}) {
  const t = useT('play');
  const system = room.system as System;
  const userId = useSession(s => s.userId);
  const { ref, view } = useBox();
  const art = room.backdrop?.art;
  const cell = room.backdrop?.cell;
  const [loaded, setLoaded] = useState<{ art: string; width: number; height: number } | null>(null);
  const size = art && loaded?.art === art ? loaded : null;
  const frame: Frame = mapFrame({
    sheets: room.sheets,
    places: room.places,
    rows,
    backdrop: { art, cell },
    size,
    from: pick.from,
    to: pick.to,
    turn: pick.turn,
    me: pick.me,
    party: pick.party,
    notes: pick.notes,
    healthOf: id => shownDigest(room, userId, id),
    statesOf: sheet => hangingOf(room, sheet).map(one => ({ key: one.key, effect: one.entry.effectId, label: one.label, icon: one.icon, left: one.left })),
    faceOf: sheet => faceOf(sheet, room.faces?.[sheet.id]).art,
  });
  const field = { cols: frame.cols, rows: frame.rows };
  const [moved, setMoved] = useState<Camera | null>(null);
  const fieldKey = `${field.cols}x${field.rows}`;
  useEffect(() => { setMoved(null); }, [fieldKey]);
  const focus = frame.pieces.find(one => one.id === (pick.from ?? pick.me)) ?? frame.pieces.find(one => one.id === pick.me) ?? null;
  const camera = moved ? clamp(moved, view, field) : fit(view, field, focus);
  const live = useRef(camera);
  live.current = camera;
  const [carry, setCarry] = useState<Carry | null>(null);
  const state = useRef<GestureState>(IDLE);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ frame, field, view, pick, room, moving, gm });
  latest.current = { frame, field, view, pick, room, moving, gm };

  const put = (id: string, x: number, y: number) => {
    const now = latest.current;
    if (x < 0 || y < 0 || x >= now.field.cols || y >= now.field.rows) return;
    if (now.frame.pieces.some(one => one.id !== id && one.x === x && one.y === y)) return;
    tableSocket.placePiece(now.room.id, id, { x, y });
    setMoving(false);
  };

  const apply = (out: GestureOut) => {
    const now = latest.current;
    if (out.type === 'pan') {
      live.current = panBy(live.current, out.dx, out.dy, now.view, now.field);
      setMoved(live.current);
    } else if (out.type === 'zoom') {
      live.current = zoomAt(live.current, out.x, out.y, out.factor, now.view, now.field);
      setMoved(live.current);
    } else if (out.type === 'carry') {
      setCarry({ id: out.id, x: out.x, y: out.y, cell: out.cell });
    } else if (out.type === 'carried') {
      setCarry(null);
    } else if (out.type === 'move') {
      put(out.id, out.to.x, out.to.y);
    } else if (out.type === 'tapPiece') {
      now.pick.onPick(out.id);
    } else if (out.type === 'tapCell') {
      if (now.moving && now.pick.from) put(now.pick.from, out.cell.x, out.cell.y);
    } else if (out.type === 'hold') {
      now.pick.onStates(out.id);
    }
  };

  const feed = (input: PointerIn) => {
    const [next, outs] = gesture(state.current, input);
    state.current = next;
    outs.forEach(apply);
  };
  const feedRef = useRef(feed);
  feedRef.current = feed;

  const local = (event: { clientX: number; clientY: number }) => {
    const box = ref.current?.getBoundingClientRect();
    return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) };
  };
  const pieceAt = (x: number, y: number) => {
    const at = cellAt(live.current, field, x, y);
    return { at, piece: at ? frame.pieces.find(one => one.x === at.x && one.y === at.y) ?? null : null };
  };
  const stopTimer = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stopTimer, []);
  const idOf = (event: ReactPointer<HTMLDivElement>) => event.pointerId ?? 0;

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const at = local(event);
      feedRef.current({ kind: 'wheel', x: at.x, y: at.y, delta: event.deltaY });
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  const down = (event: ReactPointer<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const at = local(event);
    const found = pieceAt(at.x, at.y);
    try { event.currentTarget.setPointerCapture?.(idOf(event)); } catch { void 0; }
    stopTimer();
    feed({ kind: 'down', pointer: idOf(event), x: at.x, y: at.y, t: Date.now(), piece: found.piece?.id ?? null, movable: Boolean(found.piece && (gm || found.piece.mine)), cell: found.at });
    if (found.piece) timer.current = setTimeout(() => { timer.current = null; feed({ kind: 'tick', t: Date.now() }); }, HOLD_AFTER);
  };
  const move = (event: ReactPointer<HTMLDivElement>) => {
    const at = local(event);
    feed({ kind: 'move', pointer: idOf(event), x: at.x, y: at.y, t: Date.now(), cell: cellAt(live.current, field, at.x, at.y) });
    if (state.current.mode !== 'press') stopTimer();
  };
  const up = (event: ReactPointer<HTMLDivElement>) => {
    const at = local(event);
    stopTimer();
    feed({ kind: 'up', pointer: idOf(event), x: at.x, y: at.y, t: Date.now(), cell: cellAt(live.current, field, at.x, at.y) });
  };
  const cancel = (event: ReactPointer<HTMLDivElement>) => {
    stopTimer();
    feed({ kind: 'cancel', pointer: idOf(event) });
  };

  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [brush, setBrush] = useState<Brush | null>(null);
  useEffect(() => {
    const node = canvas.current;
    if (!node || typeof CanvasRenderingContext2D === 'undefined') return undefined;
    let alive = true;
    let made: Brush | null = null;
    void makeBrush(node).then(one => {
      if (!one) return;
      if (alive) { made = one; setBrush(one); } else one.dispose();
    });
    return () => { alive = false; made?.dispose(); };
  }, []);
  const actives = useActive();
  const bars = Object.fromEntries(frame.pieces.map(one => {
    const style = tokenStyleOf(actives, room, one.id);
    return [one.id, { color: style.barColor, height: style.barHeight }] as const;
  }));
  const near = (() => {
    if (!action) return false;
    try { return asksOf(action, { system, compendium: room.compendium }).some(param => param.measure && param.kind === 'boolean'); } catch { return false; }
  })();
  useEffect(() => {
    if (brush) paintFrame(brush, frame, view, camera, { near, carry, bars });
  });

  const stands = sender && !isGroup(sender, room.sheets) ? sender : null;
  const places = room.places ?? {};
  const aims = stands && places[stands.id]
    ? targets.filter(sheet => sheet.id !== stands.id).flatMap(sheet => {
      const distance = distanceOf(system, places, stands.id, sheet.id);
      return distance === null ? [] : [t('table.field.aim', { name: sheet.name, from: stands.name, words: distanceWords(system, distance) })];
    })
    : [];
  const zoom = camera.zoom;
  const whole = fit(view, field, null);
  const zoomBy = (factor: number) => {
    live.current = zoomAt(live.current, view.w / 2, view.h / 2, factor, view, field);
    setMoved(live.current);
  };
  const pictureW = cell && size ? (size.width / cell) * zoom : frame.cols * zoom;
  const pictureH = cell && size ? (size.height / cell) * zoom : undefined;
  const picture = usePicture(frame.picture?.art);

  return (
    <div className="map">
      <div className="map__bar">
        <span className="faint">{system.grid ? t('table.field.cell', { words: distanceWords(system, system.grid.step) }) : null}</span>
        <span className="spacer" />
        {stands ? (
          <>
            <Button size="sm" variant={moving ? 'primary' : undefined} onClick={() => setMoving(!moving)}>
              {moving ? t('table.field.where', { name: stands.name }) : t('table.field.move', { name: stands.name })}
            </Button>
            {places[stands.id] ? <Button size="sm" variant="ghost" onClick={() => { tableSocket.placePiece(room.id, stands.id, null); setMoving(false); }}>{t('table.field.remove')}</Button> : null}
          </>
        ) : null}
        <span className="map__zoom" role="group" aria-label={t('table.field.zoomGroup')}>
          <button type="button" aria-label={t('table.field.zoomOut')} onClick={() => zoomBy(1 / ZOOM_STEP)}>−</button>
          <button type="button" className="num" title={t('table.field.zoomFit')} onClick={() => setMoved(null)}>{Math.round((camera.zoom / whole.zoom) * 100)}%</button>
          <button type="button" aria-label={t('table.field.zoomIn')} onClick={() => zoomBy(ZOOM_STEP)}>+</button>
        </span>
      </div>
      <div
        ref={ref}
        className="map__view"
        role="group"
        aria-label={t('table.field.label')}
        title={t('table.field.zoom')}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
        onContextMenu={event => {
          event.preventDefault();
          const at = local(event);
          const found = pieceAt(at.x, at.y);
          if (found.piece) pick.onStates(found.piece.id);
        }}
      >
        <div className="map__world" style={worldStyle(camera)}>
          {picture.shown ? (
            <img
              className="map__img"
              src={picture.shown}
              alt=""
              draggable={false}
              referrerPolicy="no-referrer"
              style={sizeStyle(pictureW, pictureH)}
              onError={picture.fail}
              onLoad={event => {
                const { naturalWidth, naturalHeight } = event.currentTarget;
                if (art && naturalWidth > 0 && naturalHeight > 0) setLoaded({ art, width: naturalWidth, height: naturalHeight });
              }}
            />
          ) : null}
        </div>
        <canvas ref={canvas} className="map__canvas" style={sizeStyle(view.w, view.h)} aria-hidden="true" />
        <div className="map__world map__world--pieces" style={worldStyle(camera)}>
          {frame.pieces.map(piece => <MapPiece key={piece.id} piece={piece} room={room} pinned={pinned} zoom={zoom} carried={carry?.id === piece.id} />)}
        </div>
      </div>
      {aims.map(line => <span key={line} className="faint">{line}</span>)}
      {frame.off.length ? (
        <div className="map__off cast">
          <span className="faint">{t('table.offField')}</span>
          <div className={`cast__row${isDense(frame.off) ? ' cast__row--dense' : ''}`}>
            {frame.off.map(id => {
              const sheet = room.sheets.find(one => one.id === id)!;
              const one = [...rows.top, ...rows.bottom].find(row => row.sheet.id === id);
              return <Piece key={id} sheet={sheet} room={room} pick={pick} pinned={pinned} hidden={one?.hidden ?? false} fixed dense={isDense(frame.off)} />;
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
