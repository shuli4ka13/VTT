import type { System, Sheet, Compendium, Field } from './types.ts';
import { DESK_ID, isDesk } from '../engine/owners.ts';
import { compile } from '../formula/index.ts';
import { fieldsOf } from './sheet-columns.ts';
import { healthOf, healthSpec, healthSteps } from './health.ts';
import type { HealthStep } from './health.ts';
import type { Viewer } from './roles.ts';
import { lookOf } from './looks.ts';

export type Way = 'number' | 'bar' | 'words' | 'dot';

export type CastAs = 'foe' | 'npc' | 'pc';

export interface CastEntry { sheet: string; as: CastAs; hidden?: true; at?: 'left' | 'right'; aside?: true }

export interface Scene { cast: CastEntry[]; mode?: 'novel' | 'map' }

export interface HealthRule { foe?: Way[]; npc?: Way[]; ally?: Way[] }

export type Side = 'gm' | 'open' | 'self' | 'ally' | 'foe' | 'npc' | 'off';

export interface SceneRoom {
  system: System;
  sheets: readonly Sheet[];
  members: readonly { sheetId: string | null; role?: string }[];
  scene?: Scene | null;
  health?: HealthRule | null;
  looks?: Record<string, string | null> | null;
}

export interface HealthDigest { value?: number; max?: number; share?: number; step?: HealthStep }

export const WAYS: readonly Way[] = ['number', 'bar', 'words', 'dot'];

export const HEALTH_DEFAULT: Required<HealthRule> = { foe: ['words', 'dot'], npc: ['words', 'dot'], ally: ['number', 'bar', 'words', 'dot'] };

const isHolder = (sheet: Sheet, sheets: readonly Sheet[]): boolean => sheets.some(other => other.group === sheet.id);

export function sideOf(room: SceneRoom, viewer: Viewer, sheetId: string): Side {
  if (viewer.gm) return 'gm';
  if (!room.scene) return 'open';
  if (viewer.sheetId === sheetId) return 'self';
  const sheet = room.sheets.find(one => one.id === sheetId);
  if (sheetId === DESK_ID || (sheet && (isDesk(sheet) || isHolder(sheet, room.sheets)))) return 'open';
  if (room.members.some(member => member.role !== 'gm' && member.sheetId === sheetId)) return 'ally';
  const entry = room.scene.cast.find(one => one.sheet === sheetId);
  if (!sheet || !entry || entry.hidden) return 'off';
  return entry.as === 'pc' ? 'ally' : entry.as;
}

export const onScene = (room: SceneRoom, viewer: Viewer, sheetId: string): boolean => sideOf(room, viewer, sheetId) !== 'off';

export function waysOf(room: SceneRoom, side: Side): readonly Way[] | null {
  if (side === 'gm' || side === 'open' || side === 'self') return null;
  if (side === 'off') return [];
  if (!healthSpec(room.system)) return null;
  return room.health?.[side] ?? HEALTH_DEFAULT[side];
}

const CLOSED = new WeakMap<readonly Field[], ReadonlySet<string>>();

const depsOf = (field: Field): readonly string[] => {
  const source = field.value.kind === 'formula' ? field.value.expr : field.value.start;
  if (!source) return [];
  try { return compile(source).deps; } catch { return []; }
};

export function healthTags(system: System): ReadonlySet<string> {
  const spec = healthSpec(system);
  if (!spec) return new Set();
  const fields = fieldsOf(system);
  const known = CLOSED.get(fields);
  if (known) return known;
  const closed = new Set<string>([spec.value, spec.max]);
  for (let grew = true; grew;) {
    grew = false;
    for (const field of fields) {
      if (closed.has(field.tag)) continue;
      if (depsOf(field).some(dep => closed.has(dep) || closed.has(dep.split('.')[0]!))) { closed.add(field.tag); grew = true; }
    }
  }
  CLOSED.set(fields, closed);
  return closed;
}

const stepStates = (system: System): ReadonlySet<string> => new Set(healthSteps(system).flatMap(one => (one.state ? [one.state] : [])));

export interface Closed { all: boolean; tags: ReadonlySet<string> }

const NOTHING: ReadonlySet<string> = new Set();

export function closedOf(room: SceneRoom, viewer: Viewer, sheetId: string): Closed {
  const side = sideOf(room, viewer, sheetId);
  if (side === 'off') return { all: true, tags: NOTHING };
  const ways = waysOf(room, side);
  return { all: false, tags: ways === null || ways.includes('number') ? NOTHING : healthTags(room.system) };
}

export const coarseShare = (share: number): number => (share <= 0 ? 0 : Math.min(100, Math.ceil(share / 10) * 10));

export function healthFor(room: SceneRoom, viewer: Viewer, compendium?: Compendium): Record<string, HealthDigest> | null {
  if (!room.scene || !healthSpec(room.system)) return null;
  const out: Record<string, HealthDigest> = {};
  for (const sheet of room.sheets) {
    if (isDesk(sheet) || isHolder(sheet, room.sheets)) continue;
    const side = sideOf(room, viewer, sheet.id);
    if (side === 'off') continue;
    const ways = waysOf(room, side) ?? WAYS;
    const health = healthOf(room.system, sheet, { ...(compendium ? { compendium } : {}), shared: room.sheets });
    if (!health) continue;
    const digest: HealthDigest = {};
    if (ways.includes('number')) {
      if (health.value !== null) digest.value = health.value;
      if (health.max !== null) digest.max = health.max;
    }
    if (ways.includes('bar') && health.share !== null) digest.share = ways.includes('number') ? health.share : coarseShare(health.share);
    if ((ways.includes('words') || ways.includes('dot')) && health.step) digest.step = health.step;
    out[sheet.id] = digest;
  }
  return out;
}

export function facesFor(room: SceneRoom, viewer: Viewer, compendium?: Compendium): Record<string, string> {
  const out: Record<string, string> = {};
  const rule = room.looks;
  if (!rule || !healthSpec(room.system)) return out;
  if (!Object.values(rule).some(Boolean)) return out;
  for (const sheet of room.sheets) {
    if (!sheet.looks?.length || isDesk(sheet) || isHolder(sheet, room.sheets)) continue;
    if (sideOf(room, viewer, sheet.id) === 'off') continue;
    const step = healthOf(room.system, sheet, { ...(compendium ? { compendium } : {}), shared: room.sheets })?.step;
    const label = step ? rule[step.key] : null;
    if (!label) continue;
    const look = sheet.looks.find(one => one.label === label);
    if (look && look.id !== lookOf(sheet)?.id) out[sheet.id] = look.id;
  }
  return out;
}

export function sheetsOnScene(room: SceneRoom, viewer: Viewer, sheets: readonly Sheet[] = room.sheets): Sheet[] {
  if (viewer.gm || !room.scene) return [...sheets];
  return sheets.flatMap(sheet => {
    const closed = closedOf(room, viewer, sheet.id);
    if (closed.all) return [];
    if (!closed.tags.size) return [sheet];
    const values = Object.fromEntries(Object.entries(sheet.values).filter(([tag]) => !closed.tags.has(tag)));
    const ways = waysOf(room, sideOf(room, viewer, sheet.id)) ?? WAYS;
    const states = ways.includes('words') || ways.includes('dot') ? null : stepStates(room.system);
    const effects = states ? sheet.effects.filter(entry => !states.has(entry.effectId)) : sheet.effects;
    const { archive, ...rest } = sheet;
    const kept = (archive ?? []).filter(entry => !closed.tags.has(entry.tag));
    return [{ ...rest, values, effects, ...(kept.length ? { archive: kept } : {}) }];
  });
}

export function expandScene(room: SceneRoom): Scene {
  if (room.scene) return room.scene;
  const played = new Set(room.members.filter(member => member.role !== 'gm').map(member => member.sheetId));
  return {
    cast: room.sheets
      .filter(sheet => !isDesk(sheet) && !isHolder(sheet, room.sheets) && !played.has(sheet.id))
      .map(sheet => ({ sheet: sheet.id, as: 'foe' as const })),
  };
}

export function sceneProblem(scene: unknown, sheets: readonly Sheet[]): string | null {
  if (!scene || typeof scene !== 'object' || !Array.isArray((scene as Scene).cast)) return 'cast';
  const seen = new Set<string>();
  for (const entry of (scene as Scene).cast) {
    const sheet = sheets.find(one => one.id === entry.sheet);
    if (!sheet || isDesk(sheet) || isHolder(sheet, sheets) || seen.has(entry.sheet)) return entry.sheet;
    seen.add(entry.sheet);
  }
  return null;
}

export const tidyScene = (scene: Scene, sheets: readonly Sheet[]): Scene =>
  ({ ...scene, cast: scene.cast.filter(entry => sheets.some(sheet => sheet.id === entry.sheet)) });
