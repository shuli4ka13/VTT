import type { System } from '@vtt/schema';
import { listOf, AND, OR } from '@vtt/engine';
import { formulaWords, everyFunction } from './formula-lang.ts';
import { choiceTableOf } from './formula-words.ts';
import { plain } from './formula-resolve.ts';

export interface RowChoice { key: string; label: string; raw: boolean }

export interface ValueSpot { options: RowChoice[]; at: number; opened: string; tail: (after: string) => number }

export interface ChoiceWord { from: number; to: number; typed: string; tag: string; put: string | null; typing: boolean }

const WORD = '[\\p{L}\\p{N}_ ]';
const REF = '@([\\p{L}\\p{N}_.]+)';
const OP = '(?:==|!=)';
const CLOSERS: Record<string, string> = { '"': '"', '«': '»' };

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const joiners = (): string => [...new Set([formulaWords().and, formulaWords().or, AND, OR])].map(escaped).join('|');

export const rowsOfChoice = (system: System, tag: string, tables?: ReadonlyMap<string, string>): RowChoice[] | null => {
  const rows = listOf(system, choiceTableOf(system, tag, tables));
  return rows?.length ? rows.map(row => ({ key: String(row.value), label: row.label, raw: typeof row.value === 'number' })) : null;
};

export const rowPiece = (row: RowChoice): string => (row.raw ? row.key : `"${row.key}"`);

const sorted = (rows: RowChoice[], needle: string): RowChoice[] => {
  const want = plain(needle);
  const rank = (row: RowChoice): number => (plain(row.label).startsWith(want) ? 0 : 1);
  return rows.filter(row => !want || plain(row.label).includes(want)).sort((a, b) => rank(a) - rank(b)).slice(0, 30);
};

const hasJoiner = (needle: string): boolean => new RegExp(`(?:^|\\s)(?:${joiners()})(?:\\s|$)`, 'iu').test(needle);

const tailOf = (opened: string) => (after: string): number => {
  const closer = CLOSERS[opened];
  if (closer) return new RegExp(`^[^${closer}]*${closer}`, 'u').exec(after)?.[0].length ?? 0;
  return /^[\p{L}\p{N}_]*/u.exec(after)?.[0].length ?? 0;
};

export function valueSpot(system: System, before: string, after: string, tables?: ReadonlyMap<string, string>): ValueSpot | null {
  const forward = new RegExp(`(?:${REF}\\s*${OP}|(?:${everyFunction('has')})\\(\\s*${REF}\\s*,)\\s*(["«]?)(${WORD}*)$`, 'u').exec(before);
  let tag = forward ? forward[1] ?? forward[2]! : null;
  let opened = forward?.[3] ?? '';
  let needle = forward?.[4] ?? '';
  let size = forward ? opened.length + needle.length : 0;
  if (!forward) {
    const lead = new RegExp(`(?:^|[(,]\\s*|(?:^|\\s)(?:${joiners()})\\s+)(["«]?)(${WORD}*)$`, 'iu').exec(before);
    if (!lead) return null;
    opened = lead[1]!;
    needle = lead[2]!;
    size = opened.length + needle.length;
    const closing = new RegExp(`^\\s*${OP}\\s*${REF}`, 'u').exec(after.slice(tailOf(opened)(after)));
    tag = closing ? closing[1]! : null;
  }
  if (!tag || hasJoiner(needle)) return null;
  const rows = rowsOfChoice(system, tag, tables);
  if (!rows) return null;
  const options = sorted(rows, needle);
  if (needle && !opened && options.length === 1 && options[0]!.raw && options[0]!.key === needle.trim()) return null;
  return { options, at: before.length - size, opened, tail: tailOf(opened) };
}

const bareStops = (): string => `(?=\\s*$|\\s*[,)+\\-*/<>=!]|\\s+(?:${joiners()})(?:\\s|$))`;

const rowKeyOf = (rows: RowChoice[], typed: string): RowChoice | undefined =>
  rows.find(row => row.key === typed) ?? rows.find(row => plain(row.label) === plain(typed));

const labelsFirst = (rows: RowChoice[]): { row: RowChoice; text: string }[] =>
  rows.flatMap(row => [{ row, text: row.label }, { row, text: row.key }])
    .filter(one => one.text.trim()).sort((a, b) => b.text.length - a.text.length);

const wordsRegex = (text: string): string => text.trim().split(/\s+/u).map(escaped).join('\\s+');

const unquote = (raw: string): string => (CLOSERS[raw[0] ?? ''] ? raw.slice(1, -1) : raw);

const YES_NO = (): string[] => {
  const words = formulaWords();
  return [words.yes, words.no, 'true', 'false'].map(one => one.toLowerCase());
};

export function choiceWords(system: System, text: string, tables?: ReadonlyMap<string, string>, caret?: number): ChoiceWord[] {
  const out: ChoiceWord[] = [];
  const seen = new Set<number>();
  const quotedAt = (at: number): string | null => {
    const open = text[at];
    if (!open || !CLOSERS[open]) return null;
    const end = text.indexOf(CLOSERS[open]!, at + 1);
    return end < 0 ? null : text.slice(at, end + 1);
  };
  const take = (tag: string, from: number, whole: string, rows: RowChoice[]) => {
    if (seen.has(from)) return;
    seen.add(from);
    const to = from + whole.length;
    if (caret !== undefined && caret >= from && caret <= to + (/^ */u.exec(text.slice(to))?.[0].length ?? 0)) {
      out.push({ from, to, typed: unquote(whole), tag, put: null, typing: true });
      return;
    }
    const typed = unquote(whole).trim();
    const hit = rowKeyOf(rows, typed);
    out.push({ from, to, typed, tag, put: hit ? rowPiece(hit) : null, typing: false });
  };
  const bareAt = (tag: string, at: number, rows: RowChoice[]) => {
    const quoted = quotedAt(at);
    if (quoted) { take(tag, at, quoted, rows); return; }
    if (!/^[\p{L}_]/u.test(text.slice(at))) return;
    for (const one of labelsFirst(rows)) {
      const found = new RegExp(`^${wordsRegex(one.text)}(?![\\p{L}\\p{N}_])`, 'iu').exec(text.slice(at));
      if (found) { take(tag, at, found[0], rows); return; }
    }
    const lazy = new RegExp(`^[\\p{L}_][\\p{L}\\p{N}_ ]*?${bareStops()}`, 'u').exec(text.slice(at));
    if (lazy && !YES_NO().includes(lazy[0].toLowerCase()) && !new RegExp(`^(?:${joiners()})$`, 'iu').test(lazy[0])) take(tag, at, lazy[0], rows);
  };
  const forward = new RegExp(`(?:${REF}\\s*${OP}|(?:${everyFunction('has')})\\(\\s*${REF}\\s*,)\\s*`, 'gu');
  for (const found of text.matchAll(forward)) {
    const tag = found[1] ?? found[2]!;
    const rows = rowsOfChoice(system, tag, tables);
    if (rows) bareAt(tag, found.index! + found[0].length, rows);
  }
  const reverse = new RegExp(`${OP}\\s*${REF}`, 'gu');
  for (const found of text.matchAll(reverse)) {
    const rows = rowsOfChoice(system, found[1]!, tables);
    if (!rows) continue;
    const head = text.slice(0, found.index!);
    const closed = /\s*$/u.exec(head)![0].length;
    const body = head.slice(0, head.length - closed);
    const quoted = /(["«])[^"»]*["»]$/u.exec(body);
    if (quoted) { take(found[1]!, quoted.index, quoted[0], rows); continue; }
    const bare = new RegExp(`(?:^|[(,]\\s*|(?:^|\\s)(?:${joiners()})\\s+)([\\p{L}_][\\p{L}\\p{N}_ ]*)$`, 'iu').exec(body);
    if (bare && !YES_NO().includes(bare[1]!.toLowerCase())) take(found[1]!, body.length - bare[1]!.length, bare[1]!, rows);
  }
  return out.sort((a, b) => a.from - b.from);
}

export function settleChoices(system: System, text: string, tables?: ReadonlyMap<string, string>): string {
  let out = text;
  for (const word of choiceWords(system, text, tables).filter(one => one.put !== null).sort((a, b) => b.from - a.from)) {
    out = out.slice(0, word.from) + word.put + out.slice(word.to);
  }
  return out;
}

export const choiceMiss = (system: System, text: string, tables?: ReadonlyMap<string, string>): ChoiceWord | undefined =>
  choiceWords(system, text, tables).find(word => word.put === null);

export const choiceRanges = (words: readonly ChoiceWord[]): { from: number; to: number }[] =>
  words.map(word => ({ from: word.from, to: word.to }));
