import { isGroup } from '@vtt/engine';
import type { Sheet } from '@vtt/schema';
import type { CastRows } from '../cast-rows.ts';

export const DEFAULT_COLS = 20;
export const DEFAULT_ROWS = 12;
export const FIELD_MAX = 200;
export const ICONS_SHOWN = 3;

export type Side = 'ally' | 'foe' | 'none';

export interface FrameState {
  key: string;
  effect?: string;
  label: string;
  icon: string | undefined;
  left: string | null;
}

export interface FramePiece {
  id: string;
  x: number;
  y: number;
  name: string;
  face: string | undefined;
  side: Side;
  mine: boolean;
  turn: boolean;
  target: boolean;
  picked: boolean;
  hidden: boolean;
  health?: { share: number };
  icons: FrameState[];
  more: number;
  note?: string;
}

export interface Frame {
  cols: number;
  rows: number;
  picture?: { art: string; cell?: number };
  pieces: FramePiece[];
  off: string[];
}

export interface FrameInput {
  sheets: readonly Sheet[];
  places: Record<string, { x: number; y: number }> | undefined;
  rows: CastRows;
  backdrop?: { art?: string | undefined; cell?: number | undefined } | undefined;
  size?: { width: number; height: number } | null | undefined;
  from: string | null;
  to: readonly string[];
  turn: string | null;
  me: string | null;
  party: ReadonlySet<string>;
  notes: Record<string, string>;
  healthOf: (id: string) => { value?: number; max?: number; share?: number } | null;
  statesOf: (sheet: Sheet) => FrameState[];
  faceOf: (sheet: Sheet) => string | undefined;
}

export function fieldSize(
  backdrop: FrameInput['backdrop'],
  size: FrameInput['size'],
  standing: readonly { x: number; y: number }[],
): { cols: number; rows: number } {
  let cols = DEFAULT_COLS;
  let rows = DEFAULT_ROWS;
  if (backdrop?.art && backdrop.cell && size && size.width > 0 && size.height > 0) {
    cols = Math.ceil(size.width / backdrop.cell);
    rows = Math.ceil(size.height / backdrop.cell);
  }
  for (const spot of standing) {
    cols = Math.max(cols, spot.x + 1);
    rows = Math.max(rows, spot.y + 1);
  }
  return { cols: Math.min(FIELD_MAX, Math.max(1, cols)), rows: Math.min(FIELD_MAX, Math.max(1, rows)) };
}

export function mapFrame(input: FrameInput): Frame {
  const { sheets, rows, places = {}, from, to, turn, me, party, notes } = input;
  const seen = new Set<string>();
  const listed = [...rows.top, ...rows.bottom].filter(one => {
    if (seen.has(one.sheet.id)) return false;
    seen.add(one.sheet.id);
    return true;
  });
  const pieces: FramePiece[] = [];
  const off: string[] = [];
  for (const one of listed) {
    const { sheet } = one;
    const spot = places[sheet.id];
    if (!spot || isGroup(sheet, sheets)) { off.push(sheet.id); continue; }
    const states = input.statesOf(sheet);
    const newest = [...states].reverse();
    const digest = input.healthOf(sheet.id);
    const share = digest ? (digest.share ?? (digest.value !== undefined && digest.max ? Math.round((digest.value / digest.max) * 100) : undefined)) : undefined;
    pieces.push({
      id: sheet.id,
      x: spot.x,
      y: spot.y,
      name: sheet.name ?? sheet.id,
      face: input.faceOf(sheet),
      side: party.size ? (party.has(sheet.id) ? 'ally' : 'foe') : 'none',
      mine: sheet.id === me,
      turn: sheet.id === turn,
      target: to.includes(sheet.id),
      picked: sheet.id === from,
      hidden: one.hidden,
      ...(share === undefined ? {} : { health: { share: Math.max(0, Math.min(100, share)) } }),
      icons: newest.slice(0, ICONS_SHOWN),
      more: Math.max(0, newest.length - ICONS_SHOWN),
      ...(notes[sheet.id] ? { note: notes[sheet.id]! } : {}),
    });
  }
  const { cols, rows: height } = fieldSize(input.backdrop, input.size, pieces);
  const art = input.backdrop?.art;
  return {
    cols,
    rows: height,
    ...(art ? { picture: { art, ...(input.backdrop?.cell ? { cell: input.backdrop.cell } : {}) } } : {}),
    pieces,
    off,
  };
}
