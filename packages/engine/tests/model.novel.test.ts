import { describe, it, expect } from 'vitest';
import { novelFrame } from '../src/model/novel.ts';
import { tidyScene } from '../src/model/scene.ts';
import type { Scene, SceneRoom } from '../src/model/scene.ts';
import type { System, Sheet } from '../src/model/types.ts';

const system = { id: 'с', name: 'с', tables: {}, effects: {} } as unknown as System;
const sheet = (id: string, group?: string): Sheet => ({ id, systemId: 'с', name: id, values: {}, has: [], effects: [], ...(group ? { group } : {}) } as Sheet);
const foes = ['в1', 'в2', 'в3', 'в4', 'в5', 'в6', 'в7', 'в8'];
const party = ['п1', 'п2', 'п3', 'п4', 'п5'];

const room = (scene: Scene, players: string[] = []): SceneRoom => ({
  system,
  sheets: [...foes, ...party, 'отряд', 'desk'].map(id => sheet(id)).concat(sheet('в_отряде', 'отряд')),
  members: [{ sheetId: null, role: 'gm' }, ...players.map(sheetId => ({ sheetId, role: 'player' }))],
  scene,
});
const foe = (id: string, extra: object = {}) => ({ sheet: id, as: 'foe' as const, ...extra });
const pc = (id: string, extra: object = {}) => ({ sheet: id, as: 'pc' as const, ...extra });

describe('кадр новеллы', () => {
  it('без сцены кадра нет', () => {
    expect(novelFrame({ ...room({ cast: [] }), scene: null })).toEqual({ left: [], right: [], more: [] });
  });

  it('один лист — один в кадре; двое разных сторон — друг против друга', () => {
    expect(novelFrame(room({ cast: [foe('в1')] }))).toEqual({ left: [], right: ['в1'], more: [] });
    expect(novelFrame(room({ cast: [foe('в1'), pc('п1')] }))).toEqual({ left: ['п1'], right: ['в1'], more: [] });
    expect(novelFrame(room({ cast: [foe('в1'), foe('в2')] }))).toEqual({ left: ['в2'], right: ['в1'], more: [] });
  });

  it('восемь врагов и пять персонажей без настройки: места сначала персонажам, с каждой стороны не больше трёх', () => {
    const frame = novelFrame(room({ cast: [...foes.map(id => foe(id)), ...party.map(id => pc(id))] }));
    expect(frame.left).toEqual(['п1', 'п3', 'п5']);
    expect(frame.right).toEqual(['п2', 'п4', 'в1']);
    expect(frame.more).toEqual(['в2', 'в3', 'в4', 'в5', 'в6', 'в7', 'в8']);
  });

  it('лист игрока на сцене и без строки состава — он в кадре как персонаж', () => {
    const frame = novelFrame(room({ cast: [foe('в1')] }, ['п1']));
    expect(frame).toEqual({ left: ['п1'], right: ['в1'], more: [] });
  });

  it('заданная сторона сильнее «авто» и получает место первой; лишние с той же стороны — в «ещё»', () => {
    const cast = [...foes.slice(0, 5).map(id => foe(id, { at: 'right' as const })), ...party.slice(0, 2).map(id => pc(id, { at: 'left' as const }))];
    const frame = novelFrame(room({ cast }));
    expect(frame.right).toEqual(['в1', 'в2', 'в3']);
    expect(frame.left).toEqual(['п1', 'п2']);
    expect(frame.more).toEqual(['в4', 'в5']);
  });

  it('скрытые и убранные из кадра мест не занимают — они в «ещё»', () => {
    const frame = novelFrame(room({ cast: [foe('в1', { hidden: true }), foe('в2', { aside: true }), foe('в3'), pc('п1')] }));
    expect(frame).toEqual({ left: ['п1'], right: ['в3'], more: ['в1', 'в2'] });
  });

  it('скрытая строка у листа игрока кадра не меняет: у ведущего и у игрока (ему скрытые строки не приходят) кадр один', () => {
    const cast = [foe('в1'), pc('п1', { hidden: true as const }), foe('в2', { hidden: true as const })];
    const forGm = novelFrame(room({ cast }, ['п1']));
    const forPlayer = novelFrame(room({ cast: cast.filter(entry => !('hidden' in entry)) }, ['п1']));
    expect(forGm.left).toEqual(['п1']);
    expect(forGm.right).toEqual(['в1']);
    expect(forPlayer.left).toEqual(forGm.left);
    expect(forPlayer.right).toEqual(forGm.right);
    expect(forGm.more).toEqual(['в2']);
  });

  it('стол, группа и пропавший лист в кадр не попадают', () => {
    const frame = novelFrame(room({ cast: [foe('в1'), foe('нет'), foe('отряд'), foe('desk')] }));
    expect(frame).toEqual({ left: [], right: ['в1'], more: [] });
  });

  it('уборка состава сохраняет режим и поля строк', () => {
    const scene: Scene = { mode: 'novel', cast: [foe('в1', { at: 'left' as const }), foe('нет'), pc('п1', { aside: true as const })] };
    expect(tidyScene(scene, [sheet('в1'), sheet('п1')])).toEqual({ mode: 'novel', cast: [foe('в1', { at: 'left' }), pc('п1', { aside: true })] });
  });
});
