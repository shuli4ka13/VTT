import type { SceneState, Sheet } from '@vtt/schema';

export type CastAs = SceneState['cast'][number]['as'];

export const SIDES: readonly CastAs[] = ['foe', 'npc', 'pc'];

const rewrite = (scene: SceneState, id: string, change: (entry: SceneState['cast'][number]) => SceneState['cast'][number]): SceneState => ({
  cast: scene.cast.map(entry => (entry.sheet === id ? change(entry) : entry)),
});

export function moveCast(scene: SceneState, id: string, by: -1 | 1): SceneState {
  const at = scene.cast.findIndex(entry => entry.sheet === id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= scene.cast.length) return scene;
  const cast = [...scene.cast];
  [cast[at], cast[to]] = [cast[to]!, cast[at]!];
  return { cast };
}

export function setSide(scene: SceneState, id: string, as: CastAs): SceneState {
  return rewrite(scene, id, entry => ({ ...entry, as }));
}

export function setHidden(scene: SceneState, id: string, hidden: boolean): SceneState {
  return rewrite(scene, id, entry => {
    const { hidden: _, ...rest } = entry;
    return hidden ? { ...rest, hidden: true } : rest;
  });
}

export function removeCast(scene: SceneState, id: string): SceneState {
  return { cast: scene.cast.filter(entry => entry.sheet !== id) };
}

export function addCast(scene: SceneState, id: string): SceneState {
  if (scene.cast.some(entry => entry.sheet === id)) return scene;
  return { cast: [...scene.cast, { sheet: id, as: 'foe' }] };
}

export function reserveOf(scene: SceneState, sheets: readonly Sheet[], played: ReadonlySet<string>, skip: (sheet: Sheet) => boolean): Sheet[] {
  const cast = new Set(scene.cast.map(entry => entry.sheet));
  return sheets.filter(sheet => !skip(sheet) && !cast.has(sheet.id) && !played.has(sheet.id));
}
