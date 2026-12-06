import { flattenSystem } from './inherit.ts';
import { withLibrary, recordsOf } from './owned.ts';
import type { Compendium, Effect, System, TagContract } from './types.ts';

export type BookOrigin = { shelf: true } | { record: string };

const views = new WeakSet<System>();
const origins = new WeakMap<System, Map<string, BookOrigin>>();
const tagOrigins = new WeakMap<System, Set<string>>();
const made = new WeakMap<System, WeakMap<Compendium, System>>();
const libraries = new WeakMap<System, WeakMap<Compendium, Compendium>>();
const bare = new WeakMap<System, Compendium>();

export function libraryOf(system: System, compendium: Compendium | null | undefined): Compendium {
  if (!compendium) {
    const known = bare.get(system);
    if (known) return known;
    const made = withLibrary(system, compendium);
    bare.set(system, made);
    return made;
  }
  let byBook = libraries.get(system);
  const known = byBook?.get(compendium);
  if (known) return known;
  const made = withLibrary(system, compendium);
  if (!byBook) libraries.set(system, byBook = new WeakMap());
  byBook.set(compendium, made);
  return made;
}

export function bookEffects(compendium: Compendium | null | undefined): [string, Effect, BookOrigin][] {
  const out: [string, Effect, BookOrigin][] = [];
  for (const [key, effect] of Object.entries(compendium?.effects ?? {})) out.push([key, effect, { shelf: true }]);
  for (const record of recordsOf(compendium)) {
    for (const [key, effect] of Object.entries(record.effects ?? {})) out.push([key, effect, { record: record.id }]);
  }
  return out;
}

export function joinBooks(books: readonly Compendium[]): Compendium {
  const out: Compendium = { records: [] };
  for (const book of books) {
    out.records!.push(...recordsOf(book));
    if (book.effects) out.effects = { ...out.effects, ...book.effects };
    if (book.tags) out.tags = { ...out.tags, ...book.tags };
  }
  return out;
}

export const hasBookEffects = (compendium: Compendium | null | undefined): boolean =>
  Object.keys(compendium?.effects ?? {}).length > 0 || Object.keys(compendium?.tags ?? {}).length > 0
  || recordsOf(compendium).some(record => Object.keys(record.effects ?? {}).length > 0);

export function bookView(system: System, given: Compendium | null | undefined): System {
  if (views.has(system)) return system;
  const compendium = system.library?.length ? libraryOf(system, given) : given;
  if (!compendium || !hasBookEffects(compendium)) return system;
  let byBook = made.get(system);
  const known = byBook?.get(compendium);
  if (known) return known;
  const effects: Record<string, Effect> = { ...system.effects };
  const where = new Map<string, BookOrigin>();
  for (const [key, effect, origin] of bookEffects(compendium)) {
    if (where.has(key)) continue;
    if (system.effects[key]) {
      if (JSON.stringify(system.effects[key]) === JSON.stringify(effect)) where.set(key, origin);
      continue;
    }
    effects[key] = effect;
    where.set(key, origin);
  }
  const tags: Record<string, TagContract> = { ...system.tags };
  const bookTags = new Set<string>();
  for (const [key, tag] of Object.entries(compendium.tags ?? {})) {
    if (system.tags?.[key]) {
      if (JSON.stringify(system.tags[key]) === JSON.stringify(tag)) bookTags.add(key);
      continue;
    }
    tags[key] = tag;
    bookTags.add(key);
  }
  const view: System = { ...system, effects, ...(bookTags.size || system.tags ? { tags } : {}) };
  views.add(view);
  origins.set(view, where);
  tagOrigins.set(view, bookTags);
  if (!byBook) made.set(system, byBook = new WeakMap());
  byBook.set(compendium, view);
  return view;
}

export function withBook(system: System, compendium: Compendium | null | undefined, lenient = false): { system: System; compendium: Compendium } {
  const flat = flattenSystem(system, lenient);
  const book = libraryOf(flat, compendium);
  return { system: bookView(flat, book), compendium: book };
}

export const bookOrigin = (system: System, key: string): BookOrigin | undefined => origins.get(system)?.get(key);

export const isBookTag = (system: System, key: string): boolean => Boolean(tagOrigins.get(system)?.has(key));
