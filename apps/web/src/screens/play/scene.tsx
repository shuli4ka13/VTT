import { useEffect, useState } from 'react';
import { expandScene, healthSpec, rulesOf, tidyRules, WAYS, isDesk, isGroup } from '@vtt/engine';
import type { RoomState, SceneState, System, TableRules } from '@vtt/schema';
import { tableSocket } from '../../api/socket.ts';
import { Button, DangerButton, Select } from '../../ui/primitives.tsx';
import { Face } from '../../ui/face.tsx';
import { useT } from '../../i18n/play.ts';
import { useRoom, useAheadRules, sendRules } from '../../store/room.ts';
import { sceneRoom } from './health.tsx';
import { SIDES, addCast, frameChoice, mixedSides, moveCast, onlyIn, partyLeft, removeCast, reserveOf, sameScene, setFrame, setHidden, setMode, setSide, viewOf } from './scene-cast.ts';
import type { CastAs, Frame, View } from './scene-cast.ts';
import { useAim } from './aim.tsx';

const VIEWS: readonly View[] = ['tokens', 'novel', 'map'];

function ModeSwitch({ scene, send, grid }: { scene: SceneState | null; send: (next: SceneState) => void; grid: boolean }) {
  const t = useT('play');
  const now = viewOf(scene);
  return (
    <div className="scene__mode">
      <div className="inline inline--tight" role="group" aria-label={t('scene.mode.label')}>
        {VIEWS.map(view => {
          const closed = view === 'map' && !grid;
          return (
            <Button
              key={view}
              size="sm"
              variant={now === view ? 'primary' : 'ghost'}
              disabled={!scene || closed}
              title={closed ? t('scene.mode.noGrid') : !scene ? t('scene.mode.first') : undefined}
              onClick={() => { if (scene && now !== view) send(setMode(scene, view)); }}
            >
              {t(`scene.mode.${view}`)}
            </Button>
          );
        })}
      </div>
      {scene ? null : <span className="faint">{t('scene.mode.first')}</span>}
      {grid ? null : <span className="faint">{t('scene.mode.noGridWhere')}</span>}
    </div>
  );
}

const FRAMES: readonly Frame[] = ['auto', 'left', 'right', 'out'];

function FrameControls({ scene, id, name, send }: { scene: SceneState; id: string; name: string; send: (next: SceneState) => void }) {
  const t = useT('play');
  return (
    <div className="scene__frame">
      <span className="faint">{t('scene.frame.label')}</span>
      <Select<Frame>
        value={frameChoice(scene, id)}
        label={t('scene.frame.of', { name })}
        options={FRAMES.map(key => [key, t(`scene.frame.${key}`)] as const)}
        onChange={next => send(setFrame(scene, id, next))}
      />
    </div>
  );
}

export function SceneSection({ room }: { room: RoomState }) {
  const t = useT('play');
  const error = useRoom(s => s.error);
  const setError = useRoom(s => s.setError);
  const [ahead, setAhead] = useState<{ scene: SceneState | null } | null>(null);
  const [marking, setMarking] = useState<ReadonlySet<string> | null>(null);
  const seen = room.scene ?? null;
  const scene = ahead ? ahead.scene : seen;
  useEffect(() => {
    if (error) setAhead(null);
  }, [error]);
  useEffect(() => {
    setAhead(was => (was && sameScene(was.scene, seen) ? null : was));
  }, [room.scene]);
  const send = (next: SceneState | null) => {
    setError(null);
    if (!sameScene(next, scene)) setAhead({ scene: next });
    tableSocket.setScene(room.id, next);
  };
  const aim = useAim(room.id);
  if (!scene) {
    return (
      <div className="stack stack--tight scene">
        <span className="faint">{t('scene.title')}</span>
        <span className="faint">{t('scene.none')}</span>
        <ModeSwitch scene={null} send={send} grid={Boolean(room.system.grid)} />
        <div><Button size="sm" onClick={() => send(expandScene(sceneRoom(room)))}>{t('scene.build')}</Button></div>
      </div>
    );
  }
  const played = new Set(room.members.map(member => member.sheetId).filter((id): id is string => Boolean(id)));
  const byId = new Map(room.sheets.map(sheet => [sheet.id, sheet]));
  const listed = scene.cast.filter(entry => !played.has(entry.sheet) && byId.has(entry.sheet));
  const party = [...played].map(id => byId.get(id)?.name ?? '').filter(Boolean);
  const reserve = reserveOf(scene, room.sheets, played, sheet => isDesk(sheet) || isGroup(sheet, room.sheets));
  const novel = scene.mode === 'novel';
  const sideOptions = SIDES.map(key => [key, t(`scene.side.${key}`)] as const);
  const standable = (id: string) => {
    const sheet = byId.get(id);
    return Boolean(sheet) && !isDesk(sheet!) && !isGroup(sheet!, room.sheets);
  };
  const players = [...played].filter(standable);
  const marks = novel ? marking : null;
  const markable = [...players, ...listed.map(entry => entry.sheet).filter(standable)];
  const startMarking = () => setMarking(new Set(markable.filter(id => scene.cast.find(entry => entry.sheet === id)?.aside !== true)));
  const toggleMark = (id: string, on: boolean) => setMarking(was => {
    const next = new Set(was ?? []);
    if (on) next.add(id); else next.delete(id);
    return next;
  });
  return (
    <div className="stack stack--tight scene">
      <span className="faint">{t('scene.title')}</span>
      <ModeSwitch scene={scene} send={send} grid={Boolean(room.system.grid)} />
      {novel ? (
        <div className="stack stack--tight">
          <span className="faint">{t('scene.framePresets')}</span>
          {marks ? (
            <div className="stack stack--tight scene__marking">
              <span className="faint">{t('scene.chosen.title')}</span>
              <div className="inline inline--tight">
                <Button size="sm" variant="primary" onClick={() => { send(onlyIn(scene, marks, players)); setMarking(null); }}>{t('scene.chosen.show')}</Button>
                <Button size="sm" variant="ghost" disabled={marks.size === 0} onClick={() => setMarking(new Set())}>{t('scene.chosen.none')}</Button>
                <Button size="sm" variant="ghost" onClick={() => setMarking(null)}>{t('scene.chosen.cancel')}</Button>
              </div>
              {markable.map(id => {
                const name = byId.get(id)?.name ?? '';
                return (
                  <label key={id} className="scene__hide">
                    <input type="checkbox" checked={marks.has(id)} aria-label={t('scene.chosen.of', { name })} onChange={event => toggleMark(id, event.target.checked)} />
                    <span>{name}</span>
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="inline inline--tight">
              <Button size="sm" onClick={() => send(partyLeft(scene, players))}>{t('scene.preset.party')}</Button>
              <Button size="sm" onClick={() => send(mixedSides(scene))}>{t('scene.preset.mixed')}</Button>
              <Button size="sm" onClick={startMarking}>{t('scene.preset.chosen')}</Button>
            </div>
          )}
        </div>
      ) : null}
      {party.length ? <span className="faint">{t('scene.party', { names: party.join(', ') })}</span> : null}
      {marks ? null : [...played].flatMap(id => (byId.get(id) ? [byId.get(id)!] : [])).map(sheet => (
        <div key={sheet.id} className="scene__row scene__row--party">
          <span className="scene__who"><Face sheet={sheet} name={sheet.name ?? ''} className="face--sm" /><span>{sheet.name}</span></span>
          {novel && standable(sheet.id) ? <FrameControls scene={scene} id={sheet.id} name={sheet.name ?? ''} send={send} /> : null}
          <Button size="sm" variant="ghost" ariaLabel={t('states.openOf', { name: sheet.name ?? '' })} onClick={() => aim.setStates(sheet.id)}>{t('states.open')}</Button>
        </div>
      ))}
      {marks ? null : listed.length === 0 ? <span className="faint">{t('scene.empty')}</span> : null}
      {marks ? null : listed.map((entry, index) => {
        const sheet = byId.get(entry.sheet)!;
        const name = sheet.name ?? '';
        const above = listed[index - 1];
        const below = listed[index + 1];
        return (
          <div key={entry.sheet} className="scene__row">
            <span className="scene__who"><Face sheet={sheet} name={name} className="face--sm" /><span>{name}</span></span>
            <div className={`scene__pair${novel ? ' scene__pair--two' : ''}`}>
              <Select<CastAs>
                value={entry.as}
                label={t('scene.sideOf', { name })}
                options={sideOptions}
                onChange={next => send(setSide(scene, entry.sheet, next))}
              />
              {novel ? <FrameControls scene={scene} id={entry.sheet} name={name} send={send} /> : null}
            </div>
            <div className="scene__tail">
              <label className="scene__hide">
                <input
                  type="checkbox"
                  checked={entry.hidden === true}
                  aria-label={t('scene.hiddenOf', { name })}
                  onChange={event => send(setHidden(scene, entry.sheet, event.target.checked))}
                />
                <span>{t('scene.hidden')}</span>
              </label>
              <div className="inline inline--tight">
                <Button size="sm" variant="ghost" ariaLabel={t('states.openOf', { name })} onClick={() => aim.setStates(entry.sheet)}>{t('states.open')}</Button>
                <Button size="sm" variant="ghost" ariaLabel={t('scene.up', { name })} disabled={!above} onClick={() => { if (above) send(moveCast(scene, entry.sheet, above.sheet)); }}>↑</Button>
                <Button size="sm" variant="ghost" ariaLabel={t('scene.down', { name })} disabled={!below} onClick={() => { if (below) send(moveCast(scene, entry.sheet, below.sheet)); }}>↓</Button>
                <Button size="sm" variant="ghost" ariaLabel={t('scene.removeOf', { name })} onClick={() => send(removeCast(scene, entry.sheet))}>{t('scene.remove')}</Button>
              </div>
            </div>
          </div>
        );
      })}
      <span className="faint">{t('scene.reserve')}</span>
      {reserve.length === 0 ? <span className="faint">{t('scene.reserveNone')}</span> : null}
      {reserve.map(sheet => (
        <div key={sheet.id} className="scene__row scene__row--reserve">
          <span className="scene__who"><Face sheet={sheet} name={sheet.name ?? ''} className="face--sm" /><span>{sheet.name}</span></span>
          <Button size="sm" variant="ghost" ariaLabel={t('scene.addOf', { name: sheet.name ?? '' })} onClick={() => send(addCast(scene, sheet.id))}>{t('scene.add')}</Button>
        </div>
      ))}
      <div><DangerButton size="sm" onConfirm={() => send(null)}>{t('scene.disband')}</DangerButton></div>
    </div>
  );
}

type Side = 'foe' | 'npc' | 'ally';

export function withWays(system: System, rules: TableRules, side: Side, ways: readonly (typeof WAYS)[number][]): TableRules {
  return tidyRules(system, { ...rules, health: { ...(rules.health ?? {}), [side]: WAYS.filter(way => ways.includes(way)) } });
}

export function HealthRules({ room }: { room: RoomState }) {
  const t = useT('play');
  const rules = useAheadRules(room);
  if (!healthSpec(room.system as System)) return null;
  const acting = rulesOf(room.system as System, rules);
  if (!room.scene) {
    return (
      <div className="stack stack--tight table-rules">
        <span className="faint">{t('health.title')}</span>
        <span className="faint">{t('health.afterScene')}</span>
      </div>
    );
  }
  return (
    <div className="stack stack--tight table-rules">
      <span className="faint">{t('health.title')}</span>
      {(['foe', 'npc', 'ally'] as const).map(side => {
        const now = rules.health?.[side] ?? acting.health[side];
        return (
          <div key={side} className="table-rules__pick">
            <span>{t(`health.side.${side}`)}</span>
            <div className="inline inline--tight">
              {WAYS.map(way => (
                <label key={way} className="table-rules__row">
                  <input
                    type="checkbox"
                    checked={now.includes(way)}
                    aria-label={t('health.wayOf', { side: t(`health.side.${side}`), way: t(`health.way.${way}`) })}
                    onChange={() => sendRules(room.id, withWays(room.system as System, rules, side, now.includes(way) ? now.filter(one => one !== way) : [...now, way]))}
                  />
                  <span>{t(`health.way.${way}`)}</span>
                </label>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
