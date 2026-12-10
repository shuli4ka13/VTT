import { tr } from './tongue.ts';

const OPEN = '';
const SEP = '';
const CLOSE = '';

let marking: ReadonlySet<string> | null = null;

export function veiling<T>(tags: ReadonlySet<string> | null | undefined, run: () => T): T {
  const was = marking;
  marking = tags && tags.size ? tags : null;
  try { return run(); } finally { marking = was; }
}

export const veiled = (sheetId: string, tag: string, open: string, shut: string): string =>
  (marking?.has(tag) ? `${OPEN}${sheetId}${SEP}${tag}${SEP}${open}${SEP}${shut}${CLOSE}` : open);

const MARK = new RegExp(`${OPEN}([^${SEP}${CLOSE}]*)${SEP}([^${SEP}${CLOSE}]*)${SEP}([^${SEP}${CLOSE}]*)${SEP}([^${SEP}${CLOSE}]*)${CLOSE}`, 'gu');

export const hasVeil = (text: string): boolean => text.includes(OPEN) || text.includes(SEP) || text.includes(CLOSE);

export function unveil(text: string, opened: (sheetId: string, tag: string) => boolean): string {
  if (!text.includes(OPEN)) return text;
  return text.replace(MARK, (_all, sheetId: string, tag: string, open: string, shut: string) => (opened(sheetId, tag) ? open : shut));
}

export const turnWord = (from: unknown, to: unknown): string =>
  (typeof from === 'number' && typeof to === 'number' ? (to < from ? tr`меньше` : tr`больше`) : tr`изменилось`);
