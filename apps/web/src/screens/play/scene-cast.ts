import type { SceneState, Sheet } from '@vtt/schema';

export type CastAs = SceneState['cast'][number]['as'];

export const SIDES: readonly CastAs[] = ['foe', 'npc', 'pc'];

type Entry = SceneState['cast'][number];

export type CastAt = 'left' | 'right' | 'auto';

const rewrite = (scene: SceneState, id: string, change: (entry: Entry) => Entry): SceneState => ({
  ...scene,
  cast: scene.cast.map(entry => (entry.sheet === id ? change(entry) : entry)),
});

const withRow = (scene: SceneState, id: string): SceneState =>
  (scene.cast.some(entry => entry.sheet === id) ? scene : { ...scene, cast: [...scene.cast, { sheet: id, as: 'pc' }] });

export function moveCast(scene: SceneState, id: string, other: string): SceneState {
  const at = scene.cast.findIndex(entry => entry.sheet === id);
  const to = scene.cast.findIndex(entry => entry.sheet === other);
  if (at < 0 || to < 0 || at === to) return scene;
  const cast = [...scene.cast];
  [cast[at], cast[to]] = [cast[to]!, cast[at]!];
  return { ...scene, cast };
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
  return { ...scene, cast: scene.cast.filter(entry => entry.sheet !== id) };
}

export function addCast(scene: SceneState, id: string): SceneState {
  if (scene.cast.some(entry => entry.sheet === id)) return scene;
  return { ...scene, cast: [...scene.cast, { sheet: id, as: 'foe' }] };
}

export type View = 'tokens' | 'novel' | 'map';

export const viewOf = (scene: SceneState | null): View => scene?.mode ?? 'tokens';

export function setMode(scene: SceneState, view: View): SceneState {
  const { mode: _, ...rest } = scene;
  return view === 'tokens' ? rest : { ...rest, mode: view };
}

export function setAt(scene: SceneState, id: string, at: CastAt): SceneState {
  return rewrite(withRow(scene, id), id, entry => {
    const { at: _, ...rest } = entry;
    return at === 'auto' ? rest : { ...rest, at };
  });
}

export function setAside(scene: SceneState, id: string, aside: boolean): SceneState {
  return rewrite(withRow(scene, id), id, entry => {
    const { aside: _, ...rest } = entry;
    return aside ? { ...rest, aside: true } : rest;
  });
}

export type Frame = CastAt | 'out';

export function frameChoice(scene: SceneState, id: string): Frame {
  const entry = scene.cast.find(one => one.sheet === id);
  return entry?.aside === true ? 'out' : entry?.at ?? 'auto';
}

export function setFrame(scene: SceneState, id: string, frame: Frame): SceneState {
  if (frame === 'out') return setAside(scene, id, true);
  return setAt(setAside(scene, id, false), id, frame);
}

export function partyLeft(scene: SceneState, players: readonly string[] = []): SceneState {
  const listed = new Set(scene.cast.map(entry => entry.sheet));
  const added: Entry[] = players.filter(id => !listed.has(id)).map(id => ({ sheet: id, as: 'pc' }));
  return {
    ...scene,
    cast: [...scene.cast, ...added].map((entry): Entry => ({ ...entry, at: entry.as === 'pc' ? 'left' : 'right' })),
  };
}

export function mixedSides(scene: SceneState): SceneState {
  return { ...scene, cast: scene.cast.map(({ at: _, ...entry }) => entry) };
}

export function onlyIn(scene: SceneState, keep: ReadonlySet<string>, players: readonly string[] = []): SceneState {
  const listed = new Set(scene.cast.map(entry => entry.sheet));
  const added: Entry[] = players.filter(id => !listed.has(id)).map(id => ({ sheet: id, as: 'pc' }));
  return {
    ...scene,
    cast: [...scene.cast, ...added].map(({ aside: _, ...entry }) => (keep.has(entry.sheet) ? entry : { ...entry, aside: true })),
  };
}

export function reserveOf(scene: SceneState, sheets: readonly Sheet[], played: ReadonlySet<string>, skip: (sheet: Sheet) => boolean): Sheet[] {
  const cast = new Set(scene.cast.map(entry => entry.sheet));
  return sheets.filter(sheet => !skip(sheet) && !cast.has(sheet.id) && !played.has(sheet.id));
}

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)].filter(key => left[key] !== undefined || right[key] !== undefined));
  return [...keys].every(key => same(left[key], right[key]));
};

export const sameScene = (a: SceneState | null, b: SceneState | null): boolean => same(a, b);
