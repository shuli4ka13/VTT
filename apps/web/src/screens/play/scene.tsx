import { expandScene, healthSpec, HEALTH_DEFAULT, WAYS, isDesk, isGroup } from '@vtt/engine';
import type { RoomState, SceneState, System, TableRules } from '@vtt/schema';
import { tableSocket } from '../../api/socket.ts';
import { Button, DangerButton, Select } from '../../ui/primitives.tsx';
import { Face } from '../../ui/face.tsx';
import { useT } from '../../i18n/play.ts';
import { sceneRoom } from './health.tsx';
import { SIDES, addCast, moveCast, removeCast, reserveOf, setHidden, setSide } from './scene-cast.ts';
import type { CastAs } from './scene-cast.ts';
import { useAim } from './aim.tsx';

export function SceneSection({ room }: { room: RoomState }) {
  const t = useT('play');
  const scene = room.scene ?? null;
  const send = (next: SceneState | null) => tableSocket.setScene(room.id, next);
  const aim = useAim(room.id);
  if (!scene) {
    return (
      <div className="stack stack--tight scene">
        <span className="faint">{t('scene.title')}</span>
        <span className="faint">{t('scene.none')}</span>
        <div><Button size="sm" onClick={() => send(expandScene(sceneRoom(room)))}>{t('scene.build')}</Button></div>
      </div>
    );
  }
  const played = new Set(room.members.map(member => member.sheetId).filter((id): id is string => Boolean(id)));
  const byId = new Map(room.sheets.map(sheet => [sheet.id, sheet]));
  const listed = scene.cast.filter(entry => !played.has(entry.sheet) && byId.has(entry.sheet));
  const party = [...played].map(id => byId.get(id)?.name ?? '').filter(Boolean);
  const reserve = reserveOf(scene, room.sheets, played, sheet => isDesk(sheet) || isGroup(sheet, room.sheets));
  const sideOptions = SIDES.map(key => [key, t(`scene.side.${key}`)] as const);
  return (
    <div className="stack stack--tight scene">
      <span className="faint">{t('scene.title')}</span>
      {party.length ? <span className="faint">{t('scene.party', { names: party.join(', ') })}</span> : null}
      {[...played].flatMap(id => (byId.get(id) ? [byId.get(id)!] : [])).map(sheet => (
        <div key={sheet.id} className="scene__row scene__row--party">
          <span className="scene__who"><Face sheet={sheet} name={sheet.name ?? ''} className="face--sm" /><span>{sheet.name}</span></span>
          <Button size="sm" variant="ghost" ariaLabel={t('states.openOf', { name: sheet.name ?? '' })} onClick={() => aim.setStates(sheet.id)}>{t('states.open')}</Button>
        </div>
      ))}
      {listed.length === 0 ? <span className="faint">{t('scene.empty')}</span> : null}
      {listed.map((entry, index) => {
        const sheet = byId.get(entry.sheet)!;
        const name = sheet.name ?? '';
        return (
          <div key={entry.sheet} className="scene__row">
            <span className="scene__who"><Face sheet={sheet} name={name} className="face--sm" /><span>{name}</span></span>
            <Select<CastAs>
              value={entry.as}
              label={t('scene.sideOf', { name })}
              options={sideOptions}
              onChange={next => send(setSide(scene, entry.sheet, next))}
            />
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
              <Button size="sm" variant="ghost" ariaLabel={t('scene.up', { name })} disabled={index === 0} onClick={() => send(moveCast(scene, entry.sheet, -1))}>↑</Button>
              <Button size="sm" variant="ghost" ariaLabel={t('scene.down', { name })} disabled={index === listed.length - 1} onClick={() => send(moveCast(scene, entry.sheet, 1))}>↓</Button>
              <Button size="sm" variant="ghost" ariaLabel={t('scene.removeOf', { name })} onClick={() => send(removeCast(scene, entry.sheet))}>{t('scene.remove')}</Button>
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

export function sameWays(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every(way => b.includes(way));
}

export function withWays(rules: TableRules, side: Side, ways: readonly (typeof WAYS)[number][]): TableRules {
  const { health, ...rest } = rules;
  const { [side]: _, ...others } = health ?? {};
  const next = sameWays(ways, HEALTH_DEFAULT[side]) ? others : { ...others, [side]: WAYS.filter(way => ways.includes(way)) };
  return Object.keys(next).length ? { ...rest, health: next } : rest;
}

export function HealthRules({ room }: { room: RoomState }) {
  const t = useT('play');
  if (!healthSpec(room.system as System)) return null;
  const rules = room.rules ?? {};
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
        const now = rules.health?.[side] ?? HEALTH_DEFAULT[side];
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
                    onChange={() => tableSocket.setRules(room.id, withWays(rules, side, now.includes(way) ? now.filter(one => one !== way) : [...now, way]))}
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
