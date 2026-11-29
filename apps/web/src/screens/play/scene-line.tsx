import type { RoomState, SceneState, Sheet } from '@vtt/schema';
import { tableSocket } from '../../api/socket.ts';
import { useT } from '../../i18n/play.ts';
import { Select } from '../../ui/primitives.tsx';
import { SIDES, addCast, removeCast, setHidden, setSide } from './scene-cast.ts';
import type { CastAs } from './scene-cast.ts';

type Place = CastAs | 'hidden' | 'reserve';

export function placeOf(scene: SceneState, id: string): Place {
  const entry = scene.cast.find(one => one.sheet === id);
  return entry ? (entry.hidden ? 'hidden' : entry.as) : 'reserve';
}

export function placeAt(scene: SceneState, id: string, place: Place): SceneState {
  if (place === 'reserve') return removeCast(scene, id);
  const base = addCast(scene, id);
  if (place === 'hidden') return setHidden(base, id, true);
  return setHidden(setSide(base, id, place), id, false);
}

export function SceneLine({ room, sheet }: { room: RoomState; sheet: Sheet }) {
  const t = useT('play');
  const scene = room.scene;
  if (!scene) return null;
  const options: (readonly [Place, string])[] = [
    ...SIDES.map(side => [side, t(`scene.side.${side}`)] as const),
    ['hidden', t('sheet.onScene.hidden')],
    ['reserve', t('sheet.onScene.reserve')],
  ];
  return (
    <div className="inline inline--tight">
      <span className="faint">{t('sheet.onScene.label')}</span>
      <Select<Place>
        value={placeOf(scene, sheet.id)}
        label={t('sheet.onScene.label')}
        options={options}
        onChange={next => tableSocket.setScene(room.id, placeAt(scene, sheet.id, next))}
      />
    </div>
  );
}
