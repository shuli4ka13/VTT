export type Dir = 'asc' | 'desc';

export type Kind = 'text' | 'number' | 'date';

export interface FindColumn<T> {
  key: string;
  text: (item: T) => string;
  order?: (item: T) => string | number;
  kind?: Kind;
}

export interface Order {
  key: string;
  dir: Dir;
}

export interface Piece {
  text: string;
  hit: boolean;
}

const wordsOf = (query: string): string[] => query.toLowerCase().split(/\s+/).filter(Boolean);

const YO = String.fromCharCode(0x451);
const YE = String.fromCharCode(0x435);

const fold = (text: string): string => text.toLowerCase().replaceAll(YO, YE);

export const firstDir = (kind: Kind | undefined): Dir => (kind === 'text' || kind === undefined ? 'asc' : 'desc');

export function flipOrder(current: Order | null, key: string, kind: Kind | undefined): Order {
  if (current && current.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  return { key, dir: firstDir(kind) };
}

export function matchRows<T>(items: readonly T[], columns: readonly FindColumn<T>[], query: string): T[] {
  const words = wordsOf(fold(query));
  if (!words.length) return [...items];
  return items.filter(item => {
    const line = fold(columns.map(column => column.text(item)).join('\n'));
    return words.every(word => line.includes(word));
  });
}

const compare = (x: string | number, y: string | number): number =>
  typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'ru');

export function sortRows<T>(items: readonly T[], columns: readonly FindColumn<T>[], order: Order | null): T[] {
  const column = order ? columns.find(one => one.key === order.key) : undefined;
  if (!order || !column) return [...items];
  const value = column.order ?? column.text;
  const sign = order.dir === 'asc' ? 1 : -1;
  return items
    .map((item, at) => ({ item, at }))
    .sort((x, y) => sign * compare(value(x.item), value(y.item)) || x.at - y.at)
    .map(one => one.item);
}

export function findRows<T>(items: readonly T[], columns: readonly FindColumn<T>[], query: string, order: Order | null): T[] {
  return sortRows(matchRows(items, columns, query), columns, order);
}

export function marks(text: string, query: string): Piece[] {
  const words = wordsOf(fold(query));
  if (!words.length || !text) return [{ text, hit: false }];
  const line = fold(text);
  const hit = new Array<boolean>(text.length).fill(false);
  for (const word of words) {
    for (let from = line.indexOf(word); from >= 0; from = line.indexOf(word, from + 1)) {
      for (let at = from; at < from + word.length; at += 1) hit[at] = true;
    }
  }
  const out: Piece[] = [];
  for (let at = 0; at < text.length; at += 1) {
    const last = out[out.length - 1];
    if (last && last.hit === hit[at]) last.text += text[at];
    else out.push({ text: text[at]!, hit: hit[at]! });
  }
  return out;
}

export function groupRows<T>(items: readonly T[], keyOf: (item: T) => string, keys: readonly string[]): { key: string; items: T[] }[] {
  return keys.map(key => ({ key, items: items.filter(item => keyOf(item) === key) })).filter(part => part.items.length);
}
