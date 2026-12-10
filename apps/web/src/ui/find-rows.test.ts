import { describe, it, expect } from 'vitest';
import { findRows, flipOrder, groupRows, marks, matchRows, sortRows } from './find-rows.ts';
import type { FindColumn } from './find-rows.ts';

interface Row { id: string; title: string; system: string; count: number; at: string }

const rows: Row[] = [
  { id: 'a', title: 'Импланты', system: 'Киберпанк RED', count: 0, at: '2026-12-06' },
  { id: 'b', title: 'Книга «Киберпанк»', system: 'Киберпанк RED', count: 4, at: '2026-12-02' },
  { id: 'c', title: 'Ёлки', system: 'Фэнтези', count: 12, at: '2026-11-20' },
];

const columns: FindColumn<Row>[] = [
  { key: 'title', text: row => row.title },
  { key: 'system', text: row => row.system },
  { key: 'count', text: row => String(row.count), order: row => row.count, kind: 'number' },
  { key: 'at', text: row => row.at, kind: 'date' },
];

describe('поиск и порядок строк списка', () => {
  it('ищет по всем колонкам, без регистра и без различия е/ё, слова — все сразу', () => {
    expect(matchRows(rows, columns, 'КИБЕР').map(row => row.id)).toEqual(['a', 'b']);
    expect(matchRows(rows, columns, 'елки').map(row => row.id)).toEqual(['c']);
    expect(matchRows(rows, columns, 'кибер импл').map(row => row.id)).toEqual(['a']);
    expect(matchRows(rows, columns, 'елки 12').map(row => row.id)).toEqual(['c']);
    expect(matchRows(rows, columns, '  ').length).toBe(3);
    expect(matchRows(rows, columns, 'болота')).toEqual([]);
  });

  it('порядок по колонке: числа — как числа, текст — по-русски, обратный — вторым щелчком', () => {
    expect(sortRows(rows, columns, { key: 'count', dir: 'asc' }).map(row => row.id)).toEqual(['a', 'b', 'c']);
    expect(sortRows(rows, columns, { key: 'count', dir: 'desc' }).map(row => row.id)).toEqual(['c', 'b', 'a']);
    expect(sortRows(rows, columns, { key: 'title', dir: 'asc' }).map(row => row.id)).toEqual(['c', 'a', 'b']);
    expect(sortRows(rows, columns, null).map(row => row.id)).toEqual(['a', 'b', 'c']);
  });

  it('равные значения остаются в прежнем порядке', () => {
    expect(sortRows(rows, columns, { key: 'system', dir: 'desc' }).map(row => row.id)).toEqual(['c', 'a', 'b']);
  });

  it('щелчок: новая колонка — свой первый порядок (текст вверх, число и дата вниз), та же — наоборот', () => {
    expect(flipOrder(null, 'title', 'text')).toEqual({ key: 'title', dir: 'asc' });
    expect(flipOrder(null, 'at', 'date')).toEqual({ key: 'at', dir: 'desc' });
    expect(flipOrder({ key: 'at', dir: 'desc' }, 'at', 'date')).toEqual({ key: 'at', dir: 'asc' });
    expect(flipOrder({ key: 'at', dir: 'asc' }, 'title', 'text')).toEqual({ key: 'title', dir: 'asc' });
  });

  it('найденное сортируется так же', () => {
    expect(findRows(rows, columns, 'кибер', { key: 'at', dir: 'asc' }).map(row => row.id)).toEqual(['b', 'a']);
  });

  it('подсветка делит текст на куски, слова подсвечиваются каждое', () => {
    expect(marks('Киберпанк RED', 'кибер')).toEqual([{ text: 'Кибер', hit: true }, { text: 'панк RED', hit: false }]);
    expect(marks('Киберпанк RED', 'red кибер')).toEqual([{ text: 'Кибер', hit: true }, { text: 'панк ', hit: false }, { text: 'RED', hit: true }]);
    expect(marks('Ёлки', 'елк')).toEqual([{ text: 'Ёлк', hit: true }, { text: 'и', hit: false }]);
    expect(marks('Мир', '')).toEqual([{ text: 'Мир', hit: false }]);
  });

  it('группы идут в заданном порядке, пустые пропускаются', () => {
    const parts = groupRows(rows, row => (row.count > 3 ? 'many' : 'few'), ['none', 'many', 'few']);
    expect(parts.map(part => [part.key, part.items.map(row => row.id)])).toEqual([['many', ['b', 'c']], ['few', ['a']]]);
  });
});
