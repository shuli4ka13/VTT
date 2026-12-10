import type { RoomDelta, RoomState, Sheet, System, Compendium, SceneState, TableRules, ClockState, Places, HealthDigest, BackdropSeen } from '@vtt/schema';
import { sheetsFor, sheetsOnScene, closedOf, healthFor, facesFor, unveil, mainLang } from '@vtt/engine';
import { sayIn } from '../common/words.ts';
import type { Viewer, SceneRoom } from '@vtt/engine';

export const hiddenWords = (system: System): string => sayIn(mainLang(system))`Ведущий бросает втайне`;

export interface Sight extends Viewer {
  system: System;
  sheets: readonly Sheet[];
  compendium?: Compendium;
  members?: readonly { sheetId: string | null }[];
  scene?: SceneState | null;
  rules?: TableRules;
}

type Viewable = Pick<RoomState, 'log'> & {
  pending?: RoomState['pending']; sheets?: Sheet[]; clock?: ClockState; places?: Places; scene?: SceneState; health?: Record<string, HealthDigest>; backdrop?: BackdropSeen;
};

const roomOf = (sight: Sight): SceneRoom => ({
  system: sight.system, sheets: sight.sheets, members: sight.members ?? [], scene: sight.scene ?? null, health: sight.rules?.health ?? null, looks: sight.rules?.looks ?? null,
});

export const hiddenAsk = (system: System): string => sayIn(mainLang(system))`Стол ждёт решения ведущего`;

export function placesSeen(places: Places, sight: Sight): Places {
  if (sight.gm || !sight.scene) return places;
  const room = roomOf(sight);
  return Object.fromEntries(Object.entries(places).filter(([id]) => !closedOf(room, sight, id).all));
}

export function seenBy<T extends Viewable | RoomDelta>(payload: T, sight: Sight): T {
  const room = roomOf(sight);
  const off = (id: string): boolean => closedOf(room, sight, id).all;
  const opened = (sheetId: string, tag: string): boolean => {
    if (sight.gm) return true;
    const closed = closedOf(room, sight, sheetId);
    return !closed.all && !closed.tags.has(tag);
  };
  const plain = (text: string): string => unveil(text, opened);
  const bare = <V>(value: V): V => (typeof value === 'string' ? plain(value) as V
    : Array.isArray(value) ? value.map(bare) as V
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, bare(one)])) as V
    : value);
  const named = <E extends { from?: string; to?: string }>(entry: E): E => {
    if (sight.gm || !sight.scene || (!entry.from && !entry.to)) return entry;
    const { from, to, ...rest } = entry;
    return { ...rest, ...(from && !off(from) ? { from } : {}), ...(to && !off(to) ? { to } : {}) } as E;
  };
  const log = payload.log.map(entry => (!sight.gm && entry.hidden
    ? { id: entry.id, at: entry.at, text: hiddenWords(sight.system), hidden: true, ...(entry.opens ? { opens: true as const } : {}) }
    : named({ ...entry, text: plain(entry.text), ...(entry.lines ? { lines: entry.lines.map(plain) } : {}), ...(entry.card ? { card: bare(entry.card) } : {}) })));
  const asked = payload.pending;
  const veiledAsk = Boolean(asked) && !sight.gm && Boolean(sight.scene) && off(asked!.sheetId);
  const pending = asked
    ? (veiledAsk
      ? { id: asked.id, sheetId: '', stage: asked.stage, question: hiddenAsk(sight.system), options: [], preview: [], hidden: true }
      : { ...asked, preview: !sight.gm && asked.hidden ? [] : asked.preview.map(plain) })
    : asked;
  const sheets = payload.sheets
    ? (sight.gm ? payload.sheets : sheetsOnScene(room, sight, sheetsFor(sight.system, payload.sheets, sight, sight.sheets)))
    : undefined;
  const digest = payload.sheets ? healthFor(room, sight, sight.compendium) : null;
  const faces = payload.sheets ? facesFor(room, sight, sight.compendium) : null;
  const viewed = payload as Viewable;
  const clock = viewed.clock && !sight.gm && sight.scene
    ? {
      ...viewed.clock, order: viewed.clock.order.filter(id => !off(id)),
      active: viewed.clock.active && off(viewed.clock.active) ? null : viewed.clock.active,
      ...(viewed.clock.scores ? { scores: Object.fromEntries(Object.entries(viewed.clock.scores).filter(([id]) => !off(id))) } : {}),
    }
    : viewed.clock;
  const places = viewed.places ? placesSeen(viewed.places, sight) : viewed.places;
  const scene = viewed.scene && !sight.gm ? { ...viewed.scene, cast: viewed.scene.cast.filter(entry => !entry.hidden) } : viewed.scene;
  const backdrop = viewed.backdrop && !sight.gm ? (viewed.backdrop.art ? { art: viewed.backdrop.art, ...(viewed.backdrop.cell ? { cell: viewed.backdrop.cell } : {}) } : undefined) : viewed.backdrop;
  const played = (payload as RoomDelta).shows;
  const shows = played
    ? played.flatMap(one => {
      if (sight.gm) return [one];
      if (one.hidden) return [];
      const from = one.from && !off(one.from) ? one.from : null;
      const to = one.to.filter(id => !off(id));
      if (one.to.length && !to.length) return [];
      return from || to.length ? [{ id: one.id, fx: one.fx, ...(one.own ? { own: one.own } : {}), from, to }] : [];
    })
    : undefined;
  const { backdrop: _backdrop, ...rest } = payload as T & { backdrop?: BackdropSeen };
  return {
    ...(rest as T), log,
    ...(pending !== undefined ? { pending } : {}),
    ...(sheets ? { sheets } : {}),
    ...(digest ? { health: digest } : {}),
    ...(faces ? { faces } : {}),
    ...(clock !== undefined ? { clock } : {}),
    ...(places !== undefined ? { places } : {}),
    ...(scene !== undefined ? { scene } : {}),
    ...(backdrop ? { backdrop } : {}),
    ...(shows ? { shows } : {}),
  };
}
