import piecesData from '../../../../samples/pieces.json' with { type: 'json' };
import { SAMPLE_WORLDS } from './systems.ts';
import { blockParts, bringIn, closure, dropPart, hasPart, partValue, resetPart } from './bring.ts';
import type { Brought, Part } from './bring.ts';
import type { Compendium, System } from './types.ts';
import { lintCompendium, lintSystem } from './lint.ts';
import type { Problem } from './lint.ts';
import { tidyLayout } from './layout.ts';
import { isSingle } from './sheet-columns.ts';

export type Root =
  | { block: string } | { effects: string } | { effect: string }
  | { recordKind: string } | { rollEdit: string } | { table: string } | { record: string } | { field: string };

export interface Piece {
  id: string;
  donor: string;
  label: string;
  hint: string;
  take: Root[];
  grants?: string[];
  version?: number;
  system?: System;
  said?: { ru: string; en: string };
}

export const PIECES: Piece[] = piecesData as Piece[];

export function donorOf(piece: Piece): System | undefined {
  if (piece.system) return piece.system;
  const world = SAMPLE_WORLDS.find(w => w.system.id === piece.donor);
  if (!world) return undefined;
  return { ...world.system, library: [...world.system.library ?? [], ...world.compendium.records ?? []] };
}

export function rootsOf(donor: System, piece: Piece): Part[] {
  return piece.take.flatMap((root): Part[] => {
    if ('block' in root) return blockParts(donor, root.block);
    if ('effects' in root) {
      return Object.entries(donor.effects).filter(([, e]) => e.group === root.effects).map(([key]) => ({ kind: 'effect', key }));
    }
    if ('effect' in root) return [{ kind: 'effect', key: root.effect }];
    if ('recordKind' in root) return [{ kind: 'recordKind', key: root.recordKind }];
    if ('rollEdit' in root) return [{ kind: 'rollEdit', key: root.rollEdit }];
    if ('record' in root) return [{ kind: 'record', key: root.record }];
    if ('field' in root) return [{ kind: 'field', key: root.field }];
    return [{ kind: 'table', key: root.table }];
  });
}

export function bringPiece(target: System, piece: Piece): Brought {
  const donor = donorOf(piece);
  if (!donor) return { system: target, added: [], kept: [] };
  return bringIn(target, donor, rootsOf(donor, piece), piece.grants ?? []);
}

type Entry = NonNullable<System['pieces']>[number];

export type PieceStatus = 'on' | 'changed' | 'off' | 'none';

export interface PieceState { piece: Piece; status: PieceStatus; recorded: boolean; changed: Part[]; missing: Part[] }

export interface Kept { part: Part; why: 'changed' | 'needed'; by?: string }

export interface DropPlan { system: System; removed: Part[]; kept: Kept[]; breaks: Problem[] }

const keyOf = (part: Part): string => `${part.kind}:${part.key}`;

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const versionOf = (piece: Piece): number => piece.version ?? 1;

const CONTENT = new Map<string, Piece>();

const pieceBy = (id: string): Piece | undefined => PIECES.find(piece => piece.id === id) ?? CONTENT.get(id);

export function knowContent(pieces: readonly Piece[]): void {
  for (const piece of pieces) {
    CONTENT.set(piece.id, piece);
    for (const key of [...CLOSURES.keys()]) if (key.startsWith(`${piece.id}@`)) CLOSURES.delete(key);
  }
}

export function forgetContent(ids?: readonly string[]): void {
  for (const id of ids ?? [...CONTENT.keys()]) {
    CONTENT.delete(id);
    for (const key of [...CLOSURES.keys()]) if (key.startsWith(`${id}@`)) CLOSURES.delete(key);
  }
}

export const knownContent = (): Piece[] => [...CONTENT.values()];

const CLOSURES = new Map<string, Part[]>();

export function partsOf(piece: Piece): Part[] {
  const cached = `${piece.id}@${versionOf(piece)}`;
  const known = CLOSURES.get(cached);
  if (known) return known;
  const donor = donorOf(piece);
  const parts = donor ? closure(donor, [...rootsOf(donor, piece), ...(piece.grants ?? []).map(key => ({ kind: 'effect' as const, key }))]) : [];
  CLOSURES.set(cached, parts);
  return parts;
}

const withBook = (system: System, book?: Compendium | null): System =>
  (book?.records?.length ? { ...system, library: [...system.library ?? [], ...book.records] } : system);

const GROWTH = new Set(['grow', 'grows', 'grown']);

const ordered = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(ordered);
  if (!value || typeof value !== 'object') return value;
  const source = value as Record<string, unknown>;
  return Object.fromEntries(Object.keys(source).sort().filter(key => source[key] !== undefined && !GROWTH.has(key)).map(key => [key, ordered(source[key])]));
};

const same = (a: unknown, b: unknown): boolean => JSON.stringify(ordered(a)) === JSON.stringify(ordered(b));

const changedIn = (system: System, donor: System, part: Part): boolean => {
  const original = partValue(donor, part);
  const own = partValue(system, part);
  return original !== undefined && own !== undefined && !same(own, original);
};

const stands = (system: System, piece: Piece): boolean => {
  if (piece.donor !== system.id) return false;
  const parts = partsOf(piece).filter(part => part.kind !== 'record');
  return parts.length > 0 && parts.every(part => hasPart(system, part));
};

const rootParts = (piece: Piece): Part[] => {
  const donor = donorOf(piece);
  return donor ? [...rootsOf(donor, piece), ...(piece.grants ?? []).map(key => ({ kind: 'effect' as const, key }))] : [];
};

function ownersOf(system: System): Map<string, string> {
  const out = new Map<string, string>();
  const entries = system.pieces ?? [];
  const recorded = new Set(entries.map(entry => entry.id));
  const standing = PIECES.filter(piece => !recorded.has(piece.id) && stands(system, piece));
  for (const entry of entries) for (const part of entry.parts) if (!out.has(keyOf(part))) out.set(keyOf(part), entry.id);
  const homes = new Set<string>();
  for (const entry of entries) {
    const piece = pieceBy(entry.id);
    if (!piece) continue;
    for (const part of rootParts(piece)) {
      const key = keyOf(part);
      if (!out.has(key) || homes.has(key)) continue;
      out.set(key, piece.id);
      homes.add(key);
    }
  }
  for (const piece of standing) for (const part of rootParts(piece)) if (!out.has(keyOf(part))) out.set(keyOf(part), piece.id);
  for (const piece of standing) for (const part of partsOf(piece)) if (!out.has(keyOf(part))) out.set(keyOf(part), piece.id);
  return out;
}

function adopt(system: System): void {
  const entries = system.pieces ?? [];
  const recorded = new Set(entries.map(entry => entry.id));
  const standing = PIECES.filter(piece => !recorded.has(piece.id) && stands(system, piece));
  if (!standing.length) return;
  const owners = ownersOf(system);
  const held = new Set(entries.flatMap(entry => entry.parts.map(keyOf)));
  const fresh: Entry[] = standing.map(piece => ({
    id: piece.id, version: versionOf(piece),
    parts: clone(partsOf(piece).filter(part => owners.get(keyOf(part)) === piece.id && !held.has(keyOf(part)) && hasPart(system, part))),
  }));
  system.pieces = [...entries, ...fresh];
}

function sweep(system: System): { removed: Part[]; kept: Kept[] } {
  const entries = system.pieces ?? [];
  const needed = new Map<string, string>();
  for (const entry of entries) {
    const piece = entry.off ? undefined : pieceBy(entry.id);
    if (!piece) continue;
    for (const part of partsOf(piece)) if (!needed.has(keyOf(part))) needed.set(keyOf(part), piece.id);
  }
  const removed: Part[] = [];
  const kept: Kept[] = [];
  const seen = new Set<string>();
  const gone = new Map<string, Entry>();
  for (const entry of entries) {
    const piece = entry.off ? pieceBy(entry.id) : undefined;
    const donor = piece ? donorOf(piece) : undefined;
    if (!donor) continue;
    for (const part of entry.parts) {
      const key = keyOf(part);
      if (seen.has(key) || !hasPart(system, part)) continue;
      seen.add(key);
      const by = needed.get(key);
      if (by) { kept.push({ part, why: 'needed', by }); continue; }
      if (changedIn(system, donor, part)) { kept.push({ part, why: 'changed' }); continue; }
      if (part.kind === 'table' && isSingle(system.tables?.[part.key])) continue;
      removed.push(part);
      gone.set(key, entry);
    }
  }
  if (!removed.length) return { removed, kept };
  const out = (): { removed: Part[]; kept: Kept[] } => ({ removed: removed.filter(part => !hasPart(system, part)), kept });
  const columns = (tableKey: string): Set<string> => new Set((system.tables?.[tableKey]?.columns ?? []).map(column => column.key));
  for (const part of removed) {
    if (part.kind === 'effect') {
      const entry = entries.find(one => one.off && (pieceBy(one.id)?.grants ?? []).includes(part.key)) ?? gone.get(keyOf(part))!;
      const note = (sheet?: string): void => {
        const given = (entry.given ??= []);
        if (!given.some(one => one.effect === part.key && one.sheet === sheet)) given.push(sheet ? { effect: part.key, sheet } : { effect: part.key });
      };
      if ((system.grants ?? []).includes(part.key)) {
        note();
        system.grants = system.grants!.filter(id => id !== part.key);
        if (!system.grants.length) delete system.grants;
      }
      for (const [kind, sheet] of Object.entries(system.sheets ?? {})) {
        if (!(sheet.grants ?? []).includes(part.key)) continue;
        note(kind);
        sheet.grants = sheet.grants!.filter(id => id !== part.key);
        if (!sheet.grants.length) delete sheet.grants;
      }
    }
    dropPart(system, part);
  }
  for (const [key, roll] of Object.entries(system.rolls ?? {})) {
    const fields = roll.fields.filter(one => columns(one.table).has(one.column));
    if (fields.length === roll.fields.length) continue;
    if (fields.length || !gone.has(keyOf({ kind: 'roll', key }))) { roll.fields = fields; continue; }
    delete system.rolls![key];
  }
  tidyLayout(system);
  const empty = new Set(removed.filter(part => part.kind === 'block').map(part => part.key));
  for (let size = -1; system.blocks && empty.size && system.blocks.length !== size;) {
    const blocks = system.blocks;
    size = blocks.length;
    system.blocks = blocks.filter(block => !empty.has(block.key) || block.parts.length > 0 || block.list || blocks.some(other => other.parent === block.key));
  }
  return out();
}

const errorsOf = (system: System, book?: Compendium | null): Problem[] => {
  const found = [...lintSystem(system, book ?? undefined), ...(book ? lintCompendium(system, book) : [])];
  return found.filter(problem => problem.level === 'error');
};

const problemKey = (problem: Problem): string => `${JSON.stringify(problem.where)}|${problem.text}`;

export function pieceStates(system: System, book?: Compendium | null): PieceState[] {
  const entries = new Map((system.pieces ?? []).map(entry => [entry.id, entry] as const));
  const owners = ownersOf(system);
  const seen = withBook(system, book);
  return [...PIECES, ...CONTENT.values()].map(piece => {
    const donor = donorOf(piece);
    const entry = entries.get(piece.id);
    const derived = !entry && Boolean(donor) && stands(system, piece);
    if (!donor || (!entry && !derived)) return { piece, status: 'none', recorded: Boolean(entry), changed: [], missing: [] };
    if (entry?.off) {
      return { piece, status: 'off', recorded: true, changed: entry.parts.filter(part => hasPart(system, part) && changedIn(system, donor, part)), missing: [] };
    }
    const all = new Map([...rootParts(piece), ...(entry ? entry.parts : partsOf(piece))].map(part => [keyOf(part), part] as const));
    const own = [...all.values()].filter(part => owners.get(keyOf(part)) === piece.id);
    const changed = own.filter(part => hasPart(system, part) && changedIn(system, donor, part));
    const held = new Set((entry?.parts ?? []).map(keyOf));
    const missing = own.filter(part => (part.kind !== 'record' || held.has(keyOf(part))) && !hasPart(seen, part));
    return { piece, status: changed.length || missing.length ? 'changed' : 'on', recorded: Boolean(entry), changed, missing };
  });
}

function settleGrants(system: System, before: System, piece: Piece, given: Entry['given']): void {
  const wanted = piece.grants ?? [];
  if (!wanted.length) return;
  const had = new Set(before.grants ?? []);
  const places = new Map<string, (string | undefined)[]>();
  for (const one of given ?? []) places.set(one.effect, [...places.get(one.effect) ?? [], one.sheet]);
  for (const id of wanted) {
    const onSheet = Object.values(system.sheets ?? {}).some(sheet => (sheet.grants ?? []).includes(id));
    const back = places.get(id);
    const sheets = (back ?? []).filter((kind): kind is string => Boolean(kind && system.sheets?.[kind]));
    for (const kind of sheets) {
      const sheet = system.sheets![kind]!;
      if (!(sheet.grants ?? []).includes(id)) sheet.grants = [...sheet.grants ?? [], id];
    }
    const toAll = back ? back.includes(undefined) || !sheets.length : !onSheet;
    if (!toAll && !had.has(id) && (system.grants ?? []).includes(id)) {
      system.grants = system.grants!.filter(one => one !== id);
      if (!system.grants.length) delete system.grants;
    }
  }
}

function bringRecorded(system: System, piece: Piece): System {
  const donor = donorOf(piece);
  if (!donor) return system;
  const start = clone(system);
  adopt(start);
  const was = (start.pieces ?? []).find(entry => entry.id === piece.id);
  const brought = bringIn(start, donor, rootsOf(donor, piece), piece.grants ?? []);
  const next = brought.system;
  settleGrants(next, start, piece, was?.given);
  const parts = [...was?.parts ?? []];
  const owned = new Set((next.pieces ?? []).flatMap(entry => entry.parts.map(keyOf)));
  const extra = was ? new Set(brought.added.filter(part => part.kind === 'record' && !owned.has(keyOf(part))).map(part => part.key)) : new Set<string>();
  if (extra.size && next.library) {
    next.library = next.library.filter(record => !extra.has(record.id));
    if (!next.library.length) delete next.library;
  }
  for (const part of brought.added) if (!owned.has(keyOf(part)) && !extra.has(part.key)) parts.push(part);
  const entry: Entry = { id: piece.id, version: versionOf(piece), parts: clone(parts) };
  next.pieces = was
    ? (next.pieces ?? []).map(one => (one.id === piece.id ? entry : one))
    : [...next.pieces ?? [], entry];
  sweep(next);
  return next;
}

export function takePiece(system: System, piece: Piece): System {
  return bringRecorded(system, piece);
}

export function returnPiece(system: System, id: string): System {
  const piece = pieceBy(id);
  return piece ? bringRecorded(system, piece) : system;
}

export function dropPlan(system: System, id: string, book?: Compendium | null): DropPlan {
  const before = clone(system);
  adopt(before);
  const next = clone(before);
  const entry = (next.pieces ?? []).find(one => one.id === id);
  if (!entry || entry.off || !pieceBy(id)) return { system, removed: [], kept: [], breaks: [] };
  entry.off = true;
  const { removed, kept } = sweep(next);
  const known = new Set(errorsOf(before, book).map(problemKey));
  const breaks = errorsOf(next, book).filter(problem => !known.has(problemKey(problem)));
  return { system: next, removed, kept, breaks };
}

export function restorePart(system: System, id: string, part: Part): System {
  const piece = pieceBy(id);
  const donor = piece ? donorOf(piece) : undefined;
  if (!donor) return system;
  const next = clone(system);
  adopt(next);
  resetPart(next, donor, part, new Set(rootsOf(donor, piece!).map(one => `${one.kind}:${one.key}`)));
  sweep(next);
  return next;
}

export function originOf(system: System): Map<string, string> {
  const out = new Map<string, string>();
  const off = new Set((system.pieces ?? []).filter(entry => entry.off).map(entry => entry.id));
  for (const [key, id] of ownersOf(system)) {
    const piece = off.has(id) ? undefined : pieceBy(id);
    const donor = piece ? donorOf(piece) : undefined;
    if (!donor) continue;
    const at = key.indexOf(':');
    const part = { kind: key.slice(0, at), key: key.slice(at + 1) } as Part;
    if (hasPart(system, part) && !changedIn(system, donor, part)) out.set(key, id);
  }
  return out;
}

interface ContentPack {
  key: string;
  label: { ru: string; en: string };
  tables?: Record<string, unknown>;
  effects?: Record<string, unknown>;
  records?: { id: string }[];
  blocks?: { key: string }[];
}

const versionNumber = (version: string): number => {
  const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
  return 1 + major * 1_000_000 + minor * 1_000 + patch;
};

export function contentPiece(module: { id: string; version: string; description: { ru: string; en: string } }, pack: ContentPack): Piece {
  const take: Root[] = [
    ...Object.keys(pack.tables ?? {}).map(table => ({ table })),
    ...Object.keys(pack.effects ?? {}).map(effect => ({ effect })),
    ...(pack.records ?? []).map(record => ({ record: record.id })),
    ...(pack.blocks ?? []).map(block => ({ block: block.key })),
  ];
  const system = {
    id: module.id, name: pack.label.ru,
    effects: (pack.effects ?? {}) as System['effects'],
    ...(pack.tables ? { tables: pack.tables as System['tables'] } : {}),
    ...(pack.blocks ? { blocks: pack.blocks as System['blocks'] } : {}),
    ...(pack.records ? { library: pack.records as System['library'] } : {}),
  } as System;
  return {
    id: `${module.id}:${pack.key}`, donor: module.id, label: pack.label.ru, hint: module.description.ru,
    take, version: versionNumber(module.version), system, said: pack.label,
  };
}
